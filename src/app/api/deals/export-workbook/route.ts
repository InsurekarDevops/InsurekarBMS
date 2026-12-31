import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { and, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  dealDocuments,
  dealInstallments,
  dealPolicies,
  dealStages,
  deals,
  insuranceCompanies,
  insuranceTypes,
  profiles,
  teams,
  travelPostingRows,
  travelPostingTransfers,
  travelPostings,
} from "@/db/schema";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { toDateInput } from "@/lib/format";

export const dynamic = "force-dynamic";

function styleHeaderRow(ws: ExcelJS.Worksheet) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F2C59" } };
  row.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  row.height = 24;
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

export async function GET(req: NextRequest) {
  try {
    const scope = await getServerVisibilityScope();
    const scopeWhere = buildDealScopeWhere(scope);

    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode") || "all";
    const month = searchParams.get("month") || ""; // YYYY-MM
    const from = searchParams.get("from") || ""; // YYYY-MM-DD
    const to = searchParams.get("to") || ""; // YYYY-MM-DD

    const conditions = [];
    if (scopeWhere) conditions.push(scopeWhere);
    conditions.push(isNull(deals.deletedAt));

    if (mode === "month" && /^\d{4}-\d{2}$/.test(month)) {
      const [y, m] = month.split("-").map(Number);
      const startDate = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
      const endDate = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
      conditions.push(gte(deals.createdAt, startDate));
      conditions.push(lte(deals.createdAt, endDate));
    } else if (mode === "range") {
      if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
        conditions.push(gte(deals.createdAt, new Date(`${from}T00:00:00.000Z`)));
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        conditions.push(lte(deals.createdAt, new Date(`${to}T23:59:59.999Z`)));
      }
    }

    const dealRows = await db
      .select()
      .from(deals)
      .where(and(...conditions))
      .orderBy(desc(deals.createdAt));

    const dealIds = dealRows.map((d) => d.id);
    const dealNumberById = new Map(dealRows.map((d) => [d.id, d.dealNumber]));
    const clientIds = Array.from(
      new Set(dealRows.map((d) => d.clientId).filter((v): v is string => Boolean(v))),
    );

    // Lookup tables (sequential/small batches for Supavisor pooler stability)
    const [stageRows, companyRows, typeRows, profileRows, teamRows] = await Promise.all([
      db.select({ id: dealStages.id, name: dealStages.name }).from(dealStages),
      db.select({ id: insuranceCompanies.id, name: insuranceCompanies.name }).from(insuranceCompanies),
      db.select({ id: insuranceTypes.id, name: insuranceTypes.name }).from(insuranceTypes),
      db.select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email }).from(profiles),
      db.select({ id: teams.id, name: teams.name }).from(teams),
    ]);

    const stageMap = new Map(stageRows.map((s) => [s.id, s.name]));
    const companyMap = new Map(companyRows.map((c) => [c.id, c.name]));
    const typeMap = new Map(typeRows.map((t) => [t.id, t.name]));
    const profileMap = new Map(profileRows.map((p) => [p.id, p.fullName || p.email]));
    const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));

    const clientRows =
      clientIds.length > 0
        ? await db.select().from(clients).where(inArray(clients.id, clientIds))
        : [];
    const clientMap = new Map(
      clientRows.map((c) => [c.id, c.companyName || c.fullName || c.email || "Unnamed"]),
    );

    const installmentRows =
      dealIds.length > 0
        ? await db
            .select()
            .from(dealInstallments)
            .where(inArray(dealInstallments.dealId, dealIds))
        : [];

    const bulkPolicyRows =
      dealIds.length > 0
        ? await db.select().from(dealPolicies).where(inArray(dealPolicies.dealId, dealIds))
        : [];

    const postingRows =
      dealIds.length > 0
        ? await db.select().from(travelPostings).where(inArray(travelPostings.dealId, dealIds))
        : [];
    const postingIds = postingRows.map((p) => p.id);
    const postingDealMap = new Map(postingRows.map((p) => [p.id, dealNumberById.get(p.dealId) ?? ""]));

    const travelPolicyRows =
      postingIds.length > 0
        ? await db
            .select()
            .from(travelPostingRows)
            .where(inArray(travelPostingRows.postingId, postingIds))
        : [];

    const travelTransferRows =
      postingIds.length > 0
        ? await db
            .select()
            .from(travelPostingTransfers)
            .where(inArray(travelPostingTransfers.postingId, postingIds))
        : [];

    const docRows =
      dealIds.length > 0
        ? await db
            .select()
            .from(dealDocuments)
            .where(and(inArray(dealDocuments.dealId, dealIds), isNull(dealDocuments.deletedAt)))
        : [];

    const wb = new ExcelJS.Workbook();
    wb.creator = "Insurekar BMS";
    wb.created = new Date();

    // 1. Deals
    const wsDeals = wb.addWorksheet("Deals");
    wsDeals.columns = [
      { header: "Deal #", key: "dealNumber", width: 16 },
      { header: "Client", key: "client", width: 24 },
      { header: "Stage", key: "stage", width: 16 },
      { header: "Product", key: "product", width: 18 },
      { header: "Insurer", key: "insurer", width: 22 },
      { header: "Assigned DO", key: "doName", width: 20 },
      { header: "Team", key: "team", width: 16 },
      { header: "Deal Type", key: "dealType", width: 12 },
      { header: "Policy #", key: "policyNumber", width: 18 },
      { header: "Tag Month", key: "tagMonth", width: 12 },
      { header: "Schedule", key: "schedule", width: 14 },
      { header: "Gross Premium", key: "gross", width: 16 },
      { header: "Net Premium", key: "net", width: 16 },
      { header: "Tagged Premium", key: "tagged", width: 16 },
      { header: "Total Income", key: "income", width: 16 },
      { header: "Payment Mode", key: "paymentMode", width: 15 },
      { header: "Payment Receive Date", key: "paymentReceiveDate", width: 18 },
      { header: "Policy Start", key: "policyStart", width: 14 },
      { header: "Policy End", key: "policyEnd", width: 14 },
      { header: "Renewal Date", key: "renewalDate", width: 14 },
      { header: "Created At", key: "createdAt", width: 14 },
    ];
    styleHeaderRow(wsDeals);
    for (const d of dealRows) {
      wsDeals.addRow({
        dealNumber: d.dealNumber,
        client: d.clientId ? (clientMap.get(d.clientId) ?? "") : "",
        stage: d.stageId ? (stageMap.get(d.stageId) ?? "") : "",
        product: d.insuranceTypeId ? (typeMap.get(d.insuranceTypeId) ?? "") : "",
        insurer: d.insuranceCompanyId ? (companyMap.get(d.insuranceCompanyId) ?? "") : "",
        doName: d.assignedDoId ? (profileMap.get(d.assignedDoId) ?? "") : "",
        team: d.teamId ? (teamMap.get(d.teamId) ?? "") : "",
        dealType: d.dealType,
        policyNumber: d.policyNumber ?? "",
        tagMonth:
          d.taggedYear && d.taggedMonth
            ? `${d.taggedYear}-${String(d.taggedMonth).padStart(2, "0")}`
            : "",
        schedule: d.paymentSchedule ?? "",
        gross: Number(d.grossPremium ?? 0),
        net: Number(d.netPremium ?? 0),
        tagged: Number(d.taggedPremium ?? 0),
        income: Number(d.totalIncome ?? 0),
        paymentMode: d.paymentMode ?? "",
        paymentReceiveDate: toDateInput(d.paymentReceiveDate),
        policyStart: toDateInput(d.policyStartDate),
        policyEnd: toDateInput(d.policyEndDate),
        renewalDate: toDateInput(d.renewalDate),
        createdAt: toDateInput(d.createdAt),
      });
    }

    // 2. Clients
    const wsClients = wb.addWorksheet("Clients");
    wsClients.columns = [
      { header: "Company Name", key: "companyName", width: 26 },
      { header: "Full Name", key: "fullName", width: 22 },
      { header: "Client Type", key: "clientType", width: 14 },
      { header: "Phone", key: "phone", width: 18 },
      { header: "Email", key: "email", width: 24 },
      { header: "City", key: "city", width: 16 },
      { header: "Renewal Date", key: "renewalDate", width: 14 },
    ];
    styleHeaderRow(wsClients);
    for (const c of clientRows) {
      wsClients.addRow({
        companyName: c.companyName ?? "",
        fullName: c.fullName ?? "",
        clientType: c.clientType ?? "",
        phone: c.phone ?? "",
        email: c.email ?? "",
        city: c.city ?? "",
        renewalDate: toDateInput(c.renewalDate),
      });
    }

    // 3. Installments
    const wsInst = wb.addWorksheet("Installments");
    wsInst.columns = [
      { header: "Deal #", key: "dealNumber", width: 16 },
      { header: "Inst #", key: "num", width: 10 },
      { header: "Label", key: "label", width: 18 },
      { header: "Due Date", key: "dueDate", width: 14 },
      { header: "Status", key: "status", width: 12 },
      { header: "Amount", key: "amount", width: 15 },
      { header: "Gross Premium", key: "gross", width: 15 },
      { header: "Net Premium", key: "net", width: 15 },
      { header: "Paid Amount", key: "paidAmount", width: 15 },
      { header: "Paid Date", key: "paidDate", width: 14 },
      { header: "Tag Month", key: "tagMonth", width: 12 },
      { header: "Payment Mode", key: "paymentMode", width: 15 },
      { header: "Reference", key: "ref", width: 18 },
    ];
    styleHeaderRow(wsInst);
    for (const i of installmentRows) {
      wsInst.addRow({
        dealNumber: dealNumberById.get(i.dealId) ?? "",
        num: i.installmentNumber,
        label: i.label ?? "",
        dueDate: toDateInput(i.dueDate),
        status: i.paymentStatus,
        amount: Number(i.amount ?? 0),
        gross: Number(i.grossPremium ?? 0),
        net: Number(i.netPremium ?? 0),
        paidAmount: Number(i.paidAmount ?? 0),
        paidDate: toDateInput(i.paidDate),
        tagMonth:
          i.taggedYear && i.taggedMonth
            ? `${i.taggedYear}-${String(i.taggedMonth).padStart(2, "0")}`
            : "",
        paymentMode: i.paymentMode ?? "",
        ref: i.transactionReference ?? i.paymentReference ?? "",
      });
    }

    // 4. Bulk Policies
    const wsBulk = wb.addWorksheet("Bulk Policies");
    wsBulk.columns = [
      { header: "Deal #", key: "dealNumber", width: 16 },
      { header: "Cover Note", key: "coverNote", width: 18 },
      { header: "Policy #", key: "policyNumber", width: 20 },
      { header: "Gross Premium", key: "gross", width: 15 },
      { header: "Net Premium", key: "net", width: 15 },
      { header: "Remarks", key: "remarks", width: 28 },
    ];
    styleHeaderRow(wsBulk);
    for (const b of bulkPolicyRows) {
      wsBulk.addRow({
        dealNumber: dealNumberById.get(b.dealId) ?? "",
        coverNote: b.coverNoteNumber ?? "",
        policyNumber: b.policyNumber ?? "",
        gross: Number(b.grossPremium ?? 0),
        net: Number(b.netPremium ?? 0),
        remarks: b.remarks ?? "",
      });
    }

    // 5. Travel Postings
    const wsPostings = wb.addWorksheet("Travel Postings");
    wsPostings.columns = [
      { header: "Deal #", key: "dealNumber", width: 16 },
      { header: "Total Policy Amount", key: "totalPolicy", width: 20 },
      { header: "Total Posting Amount", key: "totalPosting", width: 20 },
      { header: "Created At", key: "createdAt", width: 14 },
    ];
    styleHeaderRow(wsPostings);
    for (const p of postingRows) {
      wsPostings.addRow({
        dealNumber: dealNumberById.get(p.dealId) ?? "",
        totalPolicy: Number(p.totalPolicyAmount ?? 0),
        totalPosting: Number(p.totalPostingAmount ?? 0),
        createdAt: toDateInput(p.createdAt),
      });
    }

    // 6. Travel Policies
    const wsTravelPolicies = wb.addWorksheet("Travel Policies");
    wsTravelPolicies.columns = [
      { header: "Deal #", key: "dealNumber", width: 16 },
      { header: "Agent / Client", key: "agent", width: 22 },
      { header: "Issue Date", key: "issueDate", width: 14 },
      { header: "Policy #", key: "policyNumber", width: 20 },
      { header: "Premium", key: "premium", width: 15 },
      { header: "Comm %", key: "commPct", width: 12 },
      { header: "Comm Amt", key: "commAmt", width: 15 },
      { header: "Payable Own", key: "payableOwn", width: 15 },
      { header: "Remarks", key: "remarks", width: 24 },
    ];
    styleHeaderRow(wsTravelPolicies);
    for (const r of travelPolicyRows) {
      const prem = Number(r.premium ?? 0);
      const commPct = Number(r.commissionPercentage ?? 0);
      wsTravelPolicies.addRow({
        dealNumber: postingDealMap.get(r.postingId) ?? "",
        agent: r.travelAgent ?? r.agentName ?? "",
        issueDate: toDateInput(r.dateIssued),
        policyNumber: r.policyNumber ?? "",
        premium: prem,
        commPct,
        commAmt: Number(((prem * commPct) / 100).toFixed(2)),
        payableOwn: Number(r.payableCompany ?? 0),
        remarks: r.remarks ?? "",
      });
    }

    // 7. Travel Transfers
    const wsTransfers = wb.addWorksheet("Travel Transfers");
    wsTransfers.columns = [
      { header: "Deal #", key: "dealNumber", width: 16 },
      { header: "Transfer Date", key: "transferDate", width: 14 },
      { header: "Bank / Destination", key: "mode", width: 20 },
      { header: "TID / Ref", key: "tid", width: 20 },
      { header: "Amount", key: "amount", width: 15 },
      { header: "Remarks", key: "remarks", width: 24 },
    ];
    styleHeaderRow(wsTransfers);
    for (const t of travelTransferRows) {
      wsTransfers.addRow({
        dealNumber: postingDealMap.get(t.postingId) ?? "",
        transferDate: toDateInput(t.transferDate),
        mode: [t.bankName, t.paymentDestination].filter(Boolean).join(" / "),
        tid: t.tid ?? "",
        amount: Number(t.amount ?? 0),
        remarks: t.remarks ?? "",
      });
    }

    // 8. Documents
    const wsDocs = wb.addWorksheet("Documents");
    wsDocs.columns = [
      { header: "Deal #", key: "dealNumber", width: 16 },
      { header: "File Name", key: "fileName", width: 32 },
      { header: "Doc Type", key: "docType", width: 18 },
      { header: "Uploaded At", key: "createdAt", width: 14 },
    ];
    styleHeaderRow(wsDocs);
    for (const doc of docRows) {
      wsDocs.addRow({
        dealNumber: dealNumberById.get(doc.dealId) ?? "",
        fileName: doc.fileName,
        docType: doc.docType ?? "",
        createdAt: toDateInput(doc.createdAt),
      });
    }

    const buffer = await wb.xlsx.writeBuffer();
    const suffix =
      mode === "month" && month
        ? month
        : mode === "range" && (from || to)
          ? `${from || "start"}_to_${to || "end"}`
          : "all-dates";

    return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="insurekar-deals-workbook-${suffix}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[deals/export-workbook]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export workbook" },
      { status: 500 },
    );
  }
}
