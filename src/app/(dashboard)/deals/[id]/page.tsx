import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  dealDocuments,
  dealInstallments,
  dealPolicies,
  dealStageHistory,
  dealStageRemarks,
  dealStages,
  deals,
  emailHistory,
  insuranceCompanies,
  insuranceTypes,
  invoices,
  leadSources,
  profiles,
  tasks,
  teams,
  tickets,
  travelPostingDeliveryStatus,
  travelPostingRows,
  travelPostingTransfers,
  travelPostings,
  travelTransfers,
} from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { toDateInput } from "@/lib/format";
import { readDealCorrectionValues } from "@/lib/deal-correction";
import { postingSentStatus } from "@/lib/travel-posting-status";
import { DealDetailClient } from "@/components/deals/DealDetailClient";

export const dynamic = "force-dynamic";

export default async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const scope = await getServerVisibilityScope();

  const scopeWhere = scope.all
    ? and(eq(deals.id, id), isNull(deals.deletedAt))
    : scope.role === "team_lead"
      ? scope.ledTeamIds.length > 0
        ? and(
            eq(deals.id, id),
            isNull(deals.deletedAt),
            or(
              inArray(deals.teamId, scope.ledTeamIds),
              eq(deals.teamLeadId, scope.profileId),
              eq(deals.assignedDoId, scope.profileId),
            ),
          )
        : and(
            eq(deals.id, id),
            isNull(deals.deletedAt),
            or(eq(deals.teamLeadId, scope.profileId), eq(deals.assignedDoId, scope.profileId)),
          )
      : and(eq(deals.id, id), isNull(deals.deletedAt), eq(deals.assignedDoId, scope.profileId));

  const deal = await db.query.deals.findFirst({ where: scopeWhere });
  if (!deal) {
    notFound();
  }

  const canSeeHistory = scope.role === "admin" || scope.role === "management";

  // Run in small batches (<= 2 concurrent queries) so Supavisor transaction
  // pooling never stalls or times out on a large parallel connection burst.
  const [stages, companies] = await Promise.all([
    db
      .select({
        id: dealStages.id,
        name: dealStages.name,
        isWon: dealStages.isWon,
        isLost: dealStages.isLost,
      })
      .from(dealStages)
      .orderBy(asc(dealStages.sortOrder)),
    db
      .select({ id: insuranceCompanies.id, name: insuranceCompanies.name })
      .from(insuranceCompanies)
      .where(eq(insuranceCompanies.active, true))
      .orderBy(asc(insuranceCompanies.name)),
  ]);
  const [types, sources] = await Promise.all([
    db
      .select({ id: insuranceTypes.id, name: insuranceTypes.name })
      .from(insuranceTypes)
      .where(eq(insuranceTypes.active, true))
      .orderBy(asc(insuranceTypes.name)),
    db
      .select({ id: leadSources.id, name: leadSources.name })
      .from(leadSources)
      .where(eq(leadSources.active, true))
      .orderBy(asc(leadSources.name)),
  ]);

  const [teamRows, profileRows] = await Promise.all([
    db.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name)),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
      })
      .from(profiles)
      .orderBy(asc(profiles.fullName)),
  ]);
  const [instRows, clientRow] = await Promise.all([
    db
      .select({
        id: dealInstallments.id,
        installmentNumber: dealInstallments.installmentNumber,
        label: dealInstallments.label,
        dueDate: dealInstallments.dueDate,
        amount: dealInstallments.amount,
        grossPremium: dealInstallments.grossPremium,
        netPremium: dealInstallments.netPremium,
        loading: dealInstallments.loading,
        commission: dealInstallments.commission,
        marketingBudget: dealInstallments.marketingBudget,
        commissionPercentage: dealInstallments.commissionPercentage,
        marketingPercentage: dealInstallments.marketingPercentage,
        b2bCommission: dealInstallments.b2bCommission,
        paidAmount: dealInstallments.paidAmount,
        paidDate: dealInstallments.paidDate,
        paymentStatus: dealInstallments.paymentStatus,
        taggedMonth: dealInstallments.taggedMonth,
        taggedYear: dealInstallments.taggedYear,
        taggedManually: dealInstallments.taggedManually,
        paymentMode: dealInstallments.paymentMode,
        transactionReference: dealInstallments.transactionReference,
        paymentReference: dealInstallments.paymentReference,
        receiptUrl: dealInstallments.receiptUrl,
        paymentRemarks: dealInstallments.paymentRemarks,
      })
      .from(dealInstallments)
      .where(eq(dealInstallments.dealId, deal.id))
      .orderBy(asc(dealInstallments.installmentNumber)),
    deal.clientId
      ? db
          .select({
            id: clients.id,
            companyName: clients.companyName,
            fullName: clients.fullName,
          })
          .from(clients)
          .where(eq(clients.id, deal.clientId))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
  ]);

  const [historyRows, taskRows] = await Promise.all([
    canSeeHistory
      ? db
          .select({
            id: dealStageHistory.id,
            fromStageId: dealStageHistory.fromStageId,
            toStageId: dealStageHistory.toStageId,
            changedBy: dealStageHistory.changedBy,
            note: dealStageHistory.note,
            createdAt: dealStageHistory.createdAt,
          })
          .from(dealStageHistory)
          .where(eq(dealStageHistory.dealId, deal.id))
          .orderBy(desc(dealStageHistory.createdAt))
      : Promise.resolve([]),
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        assignedTo: tasks.assignedTo,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
        status: tasks.status,
        createdAt: tasks.createdAt,
      })
      .from(tasks)
      .where(eq(tasks.dealId, deal.id))
      .orderBy(desc(tasks.createdAt)),
  ]);
  const [ticketRows, documentRows] = await Promise.all([
    db
      .select({
        id: tickets.id,
        ticketNumber: tickets.ticketNumber,
        subject: tickets.subject,
        priority: tickets.priority,
        status: tickets.status,
        createdAt: tickets.createdAt,
      })
      .from(tickets)
      .where(and(eq(tickets.dealId, deal.id), isNull(tickets.deletedAt)))
      .orderBy(desc(tickets.createdAt)),
    db
      .select({
        id: dealDocuments.id,
        fileName: dealDocuments.fileName,
        docType: dealDocuments.docType,
        storagePath: dealDocuments.storagePath,
        createdAt: dealDocuments.createdAt,
      })
      .from(dealDocuments)
      .where(and(eq(dealDocuments.dealId, deal.id), isNull(dealDocuments.deletedAt)))
      .orderBy(desc(dealDocuments.createdAt)),
  ]);
  const travelPostingRow = await db.query.travelPostings.findFirst({
    where: eq(travelPostings.dealId, deal.id),
  });
  const canTrackPosting =
    scope.role === "admin" || scope.role === "management";

  const [travelRowItems, postingStatusRow] = await Promise.all([
    travelPostingRow
      ? db
          .select()
          .from(travelPostingRows)
          .where(eq(travelPostingRows.postingId, travelPostingRow.id))
          .orderBy(asc(travelPostingRows.createdAt))
      : Promise.resolve([] as (typeof travelPostingRows.$inferSelect)[]),
    travelPostingRow && canTrackPosting
      ? db.query.travelPostingDeliveryStatus.findFirst({
          where: eq(travelPostingDeliveryStatus.postingId, travelPostingRow.id),
        })
      : Promise.resolve(undefined),
  ]);
  const [policyItems, invoiceItems] = await Promise.all([
    db
      .select()
      .from(dealPolicies)
      .where(eq(dealPolicies.dealId, deal.id))
      .orderBy(asc(dealPolicies.createdAt)),
    db
      .select()
      .from(invoices)
      .where(eq(invoices.dealId, deal.id))
      .orderBy(desc(invoices.createdAt)),
  ]);
  const [remarkRows, emailRows] = await Promise.all([
    db
      .select()
      .from(dealStageRemarks)
      .where(eq(dealStageRemarks.dealId, deal.id))
      .orderBy(desc(dealStageRemarks.createdAt)),
    db
      .select()
      .from(emailHistory)
      .where(eq(emailHistory.dealId, deal.id))
      .orderBy(desc(emailHistory.createdAt))
      .limit(50),
  ]);
  const [transferRows, legacyTransferRows] = await Promise.all([
    db
      .select()
      .from(travelTransfers)
      .where(and(eq(travelTransfers.dealId, deal.id), isNull(travelTransfers.deletedAt)))
      .orderBy(asc(travelTransfers.transferDate)),
    travelPostingRow
      ? db
          .select()
          .from(travelPostingTransfers)
          .where(eq(travelPostingTransfers.postingId, travelPostingRow.id))
          .orderBy(asc(travelPostingTransfers.transferDate))
      : Promise.resolve([] as (typeof travelPostingTransfers.$inferSelect)[]),
  ]);

  const stageMap = new Map(stages.map((s) => [s.id, s.name]));
  const companyMap = new Map(companies.map((c) => [c.id, c.name]));
  const typeMap = new Map(types.map((t) => [t.id, t.name]));
  const sourceMap = new Map(sources.map((s) => [s.id, s.name]));
  const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));
  const profileMap = new Map(profileRows.map((p) => [p.id, p.fullName || p.email]));

  return (
    <DealDetailClient
      userRole={scope.role}
      correctionValues={
        scope.role === "admin" || scope.role === "management"
          ? readDealCorrectionValues(deal as unknown as Record<string, unknown>)
          : undefined
      }
      travelPostingApprovalRequired={travelRowItems.some((r) => r.commissionApproval)}
      travelPostingId={travelPostingRow?.id ?? null}
      travelPostingSentStatus={postingSentStatus(postingStatusRow?.sentStatus)}
      canManagePostingStatus={canTrackPosting}
      travelPostingHeader={
        travelPostingRow
          ? {
              totalPolicyAmount: String(travelPostingRow.totalPolicyAmount ?? "0"),
              totalPostingAmount: String(travelPostingRow.totalPostingAmount ?? "0"),
              postingFrom: toDateInput(travelPostingRow.postingFrom) || null,
              postingTo: toDateInput(travelPostingRow.postingTo) || null,
              status: travelPostingRow.status,
            }
          : null
      }
      travelRows={travelRowItems.map((r) => ({
        id: r.id,
        srNo: r.srNo === null || r.srNo === undefined ? null : String(r.srNo),
        travelAgent: r.travelAgent ?? "",
        dateIssued: toDateInput(r.dateIssued) || null,
        policyNumber: r.policyNumber,
        premium: String(r.premium),
        commissionPercentage: String(r.commissionPercentage),
        payableOwn: r.payableOwn === null ? null : String(r.payableOwn),
        payableInsurance: r.payableInsurance === null ? null : String(r.payableInsurance),
        agentName: r.agentName,
        commissionApproval: r.commissionApproval,
        remarks: r.remarks,
      }))}
      travelTransfers={[
        ...transferRows.map((t) => ({
          id: t.id,
          transferDate: toDateInput(t.transferDate),
          transferMode: t.transferMode,
          transferRef: t.transferRef,
          bankName: t.bankName,
          agent: t.agent,
          amount: String(t.amount),
          remarks: t.remarks,
          paymentDestination: t.paymentDestination,
        })),
        ...legacyTransferRows
          .filter((t) => !transferRows.some((nt) => nt.id === t.id))
          .map((t) => ({
          id: t.id,
          transferDate: toDateInput(t.transferDate),
          transferMode: "bank_transfer",
          transferRef: t.tid,
          bankName: t.bankName,
          agent: t.agent,
          amount: String(t.amount),
          remarks: t.remarks,
          paymentDestination: t.paymentDestination || "company",
        })),
      ]}
      dealPolicies={policyItems.map((p) => ({
        id: p.id,
        coverNoteNumber: p.coverNoteNumber,
        policyNumber: p.policyNumber,
        remarks: p.remarks,
        grossPremium: String(p.grossPremium),
        netPremium: String(p.netPremium),
      }))}
      dealInvoices={invoiceItems.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        status: "Issued",
        totalAmount: String(inv.totalAmount),
        issuedAt: inv.issueDate ? toDateInput(inv.issueDate) : null,
      }))}
      stageRemarks={remarkRows.map((r) => ({
        id: r.id,
        stageName: r.stageId ? (stageMap.get(r.stageId) ?? "Stage") : "Stage",
        remark: r.remark,
        createdByName: r.createdBy ? (profileMap.get(r.createdBy) ?? "User") : "User",
        createdAt: r.createdAt.toISOString(),
      }))}
      emailLog={emailRows.map((entry) => ({
        id: entry.id,
        recipient: entry.recipient,
        subject: entry.subject,
        body: entry.body,
        status: entry.status,
        sentByName: entry.sentBy ? (profileMap.get(entry.sentBy) ?? "User") : "System",
        createdAt: entry.createdAt.toISOString(),
      }))}
      deal={{
        id: deal.id,
        dealNumber: deal.dealNumber,
        dealType: deal.dealType,
        policyMode: deal.policyMode,
        policyType: deal.policyType,
        coverNoteNumber: deal.coverNoteNumber,
        policyNumber: deal.policyNumber,
        clientName: clientRow?.companyName || clientRow?.fullName || "—",
        insuranceCompanyId: deal.insuranceCompanyId,
        companyName: deal.insuranceCompanyId
          ? (companyMap.get(deal.insuranceCompanyId) ?? "—")
          : "—",
        insuranceTypeId: deal.insuranceTypeId,
        typeName: deal.insuranceTypeId ? (typeMap.get(deal.insuranceTypeId) ?? "—") : "—",
        sourceId: deal.sourceId,
        sourceName: deal.sourceId ? (sourceMap.get(deal.sourceId) ?? "—") : "—",
        stageId: deal.stageId,
        stageName: deal.stageId ? (stageMap.get(deal.stageId) ?? "—") : "—",
        assignedDoId: deal.assignedDoId,
        doName: deal.assignedDoId ? (profileMap.get(deal.assignedDoId) ?? "—") : "—",
        teamLeadId: deal.teamLeadId,
        teamLeadName: deal.teamLeadId ? (profileMap.get(deal.teamLeadId) ?? "—") : "—",
        teamId: deal.teamId,
        teamName: deal.teamId ? (teamMap.get(deal.teamId) ?? "—") : "—",
        policyStartDate: toDateInput(deal.policyStartDate) || null,
        policyEndDate: toDateInput(deal.policyEndDate) || null,
        dealDate: toDateInput(deal.dealDate) || null,
        renewalDate: toDateInput(deal.renewalDate) || null,
        paymentSchedule: deal.paymentSchedule,
        grossPremium: deal.grossPremium,
        netPremium: deal.netPremium,
        underwrittenPremium: deal.underwrittenPremium,
        basePercentage: deal.basePercentage,
        taggedPremium: deal.taggedPremium,
        commissionPercentage:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.commissionPercentage
            : "0",
        marketingBudgetPercentage:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.marketingBudgetPercentage
            : "0",
        loading:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.loading
            : "0",
        b2bCommission:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.b2bCommission
            : "0",
        b2bTakerName:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.b2bTakerName
            : null,
        commissionBeforeTax:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.commissionBeforeTax
            : "0",
        commissionTax:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.commissionTax
            : "0",
        commissionAfterTax:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.commissionAfterTax
            : "0",
        marketingBeforeTax:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.marketingBeforeTax
            : "0",
        marketingTax:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.marketingTax
            : "0",
        marketingAfterTax:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.marketingAfterTax
            : "0",
        totalIncome:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.totalIncome
            : "0",
        incomePercentage:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? deal.incomePercentage
            : "0",
        wonDate: toDateInput(deal.wonDate) || null,
        lostReason: deal.lostReason ?? null,
        city: deal.city ?? null,
        paymentDestination:
          deal.paymentDestination === "insurance_company" ? "insurance_company" : "company",
        paymentMode: deal.paymentMode ?? null,
        paymentReceiveDate: toDateInput(deal.paymentReceiveDate) || null,
        taggedMonth: deal.taggedMonth ?? null,
        taggedYear: deal.taggedYear ?? null,
        taggedManually: deal.taggedManually,
        transactionReference: deal.transactionReference ?? null,
        paymentRemarks: deal.paymentRemarks ?? null,
        isWon: !!deal.stageId && stages.some((s) => s.id === deal.stageId && s.isWon),
        notes: deal.notes,
        createdAt: deal.createdAt.toISOString(),
      }}
      lookups={{
        stages: stages.map((s) => ({ value: s.id, label: s.name })),
        stagesMeta: stages.map((s) => ({
          id: s.id,
          name: s.name,
          isWon: s.isWon,
          isLost: s.isLost,
        })),
        companies: companies.map((c) => ({ value: c.id, label: c.name })),
        types: types.map((t) => ({ value: t.id, label: t.name })),
        sources: sources.map((s) => ({ value: s.id, label: s.name })),
        teams: teamRows.map((t) => ({ value: t.id, label: t.name })),
        profiles: profileRows.map((p) => ({
          value: p.id,
          label: p.fullName || p.email,
        })),
      }}
      installments={instRows.map((i) => ({
        id: i.id,
        installmentNumber: i.installmentNumber,
        label: i.label,
        dueDate: toDateInput(i.dueDate) || null,
        amount: i.amount,
        grossPremium: i.grossPremium,
        netPremium: i.netPremium,
        loading:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? i.loading
            : "0",
        commission:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? i.commission
            : "0",
        marketingBudget:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? i.marketingBudget
            : "0",
        commissionPercentage:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? i.commissionPercentage
            : "0",
        marketingPercentage:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? i.marketingPercentage
            : "0",
        b2bCommission:
          scope.role === "admin" || scope.role === "management" || scope.role === "accounts"
            ? i.b2bCommission
            : "0",
        paidAmount: i.paidAmount,
        paidDate: toDateInput(i.paidDate) || null,
        paymentStatus: i.paymentStatus,
        taggedMonth: i.taggedMonth,
        taggedYear: i.taggedYear,
        taggedManually: i.taggedManually,
        paymentMode: i.paymentMode,
        transactionReference: i.transactionReference,
        paymentReference: i.paymentReference,
        receiptUrl: i.receiptUrl,
        paymentRemarks: i.paymentRemarks,
      }))}
      stageHistory={historyRows.map((h) => ({
        id: h.id,
        fromStageName: h.fromStageId ? (stageMap.get(h.fromStageId) ?? "—") : "Initial",
        toStageName: stageMap.get(h.toStageId) ?? "—",
        changedByName: h.changedBy ? (profileMap.get(h.changedBy) ?? "System") : "System",
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      }))}
      tasks={taskRows.map((t) => ({
        id: t.id,
        title: t.title,
        assignedToName: t.assignedTo ? (profileMap.get(t.assignedTo) ?? "—") : "—",
        priority: t.priority,
        dueDate: toDateInput(t.dueDate) || null,
        status: t.status,
        createdAt: t.createdAt.toISOString(),
      }))}
      tickets={ticketRows.map((t) => ({
        id: t.id,
        ticketNumber: t.ticketNumber,
        subject: t.subject,
        priority: t.priority,
        status: t.status,
        createdAt: t.createdAt.toISOString(),
      }))}
      documents={documentRows.map((d) => ({
        id: d.id,
        fileName: d.fileName,
        docType: d.docType,
        storagePath: d.storagePath,
        createdAt: d.createdAt.toISOString(),
      }))}
    />
  );
}
