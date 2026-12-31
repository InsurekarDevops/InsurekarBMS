import { notFound, redirect } from "next/navigation";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import {
  appSettings,
  clients,
  dealInstallments,
  dealStages,
  deals,
  insuranceCompanies,
  insuranceTypes,
  leadSources,
  profiles,
  teams,
} from "@/db/schema";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { toDateInput } from "@/lib/format";
import { NewDealClient } from "@/components/deals/NewDealClient";

export const dynamic = "force-dynamic";

export default async function EditDealPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const scope = await getServerVisibilityScope();
  const scopeWhere = buildDealScopeWhere(scope);

  const deal = await db.query.deals.findFirst({
    where: scopeWhere ? and(eq(deals.id, id), scopeWhere) : eq(deals.id, id),
  });
  if (!deal) {
    notFound();
  }

  if (deal.stageId && scope.role !== "admin" && scope.role !== "management") {
    const st = await db.query.dealStages.findFirst({
      where: eq(dealStages.id, deal.stageId),
      columns: { isWon: true },
    });
    if (st?.isWon) {
      redirect(`/deals/${deal.id}`);
    }
  }

  // Load sequentially so Supavisor (transaction pooler) reuses one connection.
  const installmentRows = await db
    .select()
    .from(dealInstallments)
    .where(eq(dealInstallments.dealId, deal.id))
    .orderBy(asc(dealInstallments.installmentNumber));
  const clientRows = await db.select().from(clients).where(isNull(clients.deletedAt)).orderBy(asc(clients.companyName));
  const companyRows = await db
    .select()
    .from(insuranceCompanies)
    .where(eq(insuranceCompanies.active, true))
    .orderBy(asc(insuranceCompanies.name));
  const typeRows = await db
    .select()
    .from(insuranceTypes)
    .where(eq(insuranceTypes.active, true))
    .orderBy(asc(insuranceTypes.name));
  const stageRows = await db.select().from(dealStages).orderBy(asc(dealStages.sortOrder));
  const sourceRows = await db
    .select()
    .from(leadSources)
    .where(eq(leadSources.active, true))
    .orderBy(asc(leadSources.name));
  const staffRows = scope.all
    ? await db.select().from(profiles).orderBy(asc(profiles.fullName))
    : scope.role === "team_lead"
      ? await db
          .select()
          .from(profiles)
          .where(
            scope.ledTeamIds.length > 0
              ? or(inArray(profiles.teamId, scope.ledTeamIds), eq(profiles.id, scope.profileId))
              : eq(profiles.id, scope.profileId),
          )
          .orderBy(asc(profiles.fullName))
      : await db.select().from(profiles).where(eq(profiles.id, scope.profileId));
  const teamRows = await db.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name));
  const baseSetting = await db.query.appSettings.findFirst({
    where: eq(appSettings.key, "tagged_premium_base_percentage"),
  });
  const matrixSetting = await db.query.appSettings.findFirst({
    where: eq(appSettings.key, "commission_matrix"),
  });

  const defaultBasePercentage =
    typeof baseSetting?.value === "number" || typeof baseSetting?.value === "string"
      ? String(baseSetting.value)
      : "25";

  const commissionMatrix =
    matrixSetting?.value && typeof matrixSetting.value === "object"
      ? (matrixSetting.value as Record<string, Record<string, string>>)
      : {};

  const normalizePaymentMode = (raw: string | null | undefined): string => {
    const v = (raw ?? "").trim().toLowerCase().replace(/[\s/-]+/g, "_");
    if (!v) return "";
    if (v === "bank_transfer" || v === "bank" || v === "wire") return "bank_transfer";
    if (v === "ibft") return "ibft";
    if (v === "cheque" || v === "check") return "cheque";
    if (v === "cash") return "cash";
    if (v === "online" || v === "online_card" || v === "online_transfer" || v === "card") return "online";
    if (v === "other") return "other";
    return v;
  };
  const firstPaidInst = installmentRows.find((i) => i.paidDate || i.paymentMode);
  const effectivePaymentMode = normalizePaymentMode(deal.paymentMode || firstPaidInst?.paymentMode);
  const effectivePaymentReceiveDate =
    toDateInput(deal.paymentReceiveDate) ||
    toDateInput(firstPaidInst?.paidDate) ||
    toDateInput(deal.wonDate);

  return (
    <NewDealClient
      role={scope.role}
      currentUserId={scope.profileId}
      defaultBasePercentage={defaultBasePercentage}
      commissionMatrix={commissionMatrix}
      editDeal={{
        id: deal.id,
        dealNumber: deal.dealNumber,
        dealType: deal.dealType === "renewal" ? "renewal" : "fresh",
        clientId: deal.clientId ?? "",
        stageId: deal.stageId ?? "",
        companyId: deal.insuranceCompanyId ?? "",
        typeId: deal.insuranceTypeId ?? "",
        sourceId: deal.sourceId ?? "",
        assignedDoId: deal.assignedDoId ?? scope.profileId,
        teamId: deal.teamId ?? "",
        teamLeadId: deal.teamLeadId ?? "",
        policyMode: deal.policyMode === "takaful" ? "takaful" : "conventional",
        policyType: deal.policyType === "bulk" ? "bulk" : "single",
        policyNumber: deal.policyNumber ?? "",
        coverNoteNumber: deal.coverNoteNumber ?? "",
        dealDate: toDateInput(deal.dealDate),
        policyStartDate: toDateInput(deal.policyStartDate),
        policyEndDate: toDateInput(deal.policyEndDate),
        renewalDate: toDateInput(deal.renewalDate),
        paymentSchedule: deal.paymentSchedule || "Annually",
        grossPremium: String(deal.grossPremium ?? "0"),
        netPremium: String(deal.netPremium ?? "0"),
        underwrittenPremium: deal.underwrittenPremium ? String(deal.underwrittenPremium) : "",
        commissionPercentage: String(deal.commissionPercentage ?? "0"),
        marketingBudgetPercentage: String(deal.marketingBudgetPercentage ?? "0"),
        loading: String(deal.loading ?? "0"),
        b2bCommissionType: deal.b2bCommissionType === "percentage" ? "percentage" : "fixed",
        b2bCommission: String(deal.b2bCommission ?? "0"),
        b2bCommissionPercentage: String(deal.b2bCommissionPercentage ?? "0"),
        b2bTakerName: deal.b2bTakerName ?? "",
        paymentDestination:
          deal.paymentDestination === "insurance_company" ? "insurance_company" : "company",
        paymentMode: effectivePaymentMode,
        paymentReceiveDate: effectivePaymentReceiveDate,
        transactionReference: deal.transactionReference ?? "",
        paymentRemarks: deal.paymentRemarks ?? "",
        taggedMonth: deal.taggedMonth ?? null,
        taggedYear: deal.taggedYear ?? null,
        taggedManually: deal.taggedManually,
        lostReason: deal.lostReason ?? "",
        city: deal.city ?? "",
        notes: deal.notes ?? "",
        installments: installmentRows.map((i) => ({
          id: i.id,
          label: i.label ?? undefined,
          dueDate: toDateInput(i.dueDate) ?? "",
          amount: String(i.amount ?? "0"),
          grossPremium: String(i.grossPremium ?? "0"),
          netPremium: String(i.netPremium ?? "0"),
          underwrittenAmount: String(i.underwrittenAmount ?? "0"),
          commissionPercentage: String(i.commissionPercentage ?? "0"),
          marketingBudgetPercentage: String(i.marketingPercentage ?? "0"),
          loading: String(i.loading ?? "0"),
          b2bCommission: String(i.b2bCommission ?? "0"),
          b2bCommissionType:
            i.b2bCommissionType === "percentage" ? ("percentage" as const) : ("fixed" as const),
          b2bCommissionPercentage: String(i.b2bCommissionPercentage ?? "0"),
          b2bTakerName: i.b2bTakerName ?? "",
          paidDate: toDateInput(i.paidDate) ?? "",
          paidAmount: String(i.paidAmount ?? "0"),
          paymentStatus:
            i.paymentStatus === "paid"
              ? ("paid" as const)
              : i.paymentStatus === "partial"
                ? ("partial" as const)
                : i.paymentStatus === "overdue"
                  ? ("overdue" as const)
                  : ("due" as const),
          paymentDestination:
            i.paymentDestination === "insurance_company"
              ? ("insurance_company" as const)
              : ("company" as const),
          paymentMode: i.paymentMode ?? "",
          transactionReference: i.transactionReference ?? "",
          paymentRemarks: i.paymentRemarks ?? "",
          taggedMonth: i.taggedMonth ?? null,
          taggedYear: i.taggedYear ?? null,
          taggedManually: i.taggedManually,
          receiptUrl: i.receiptUrl ?? "",
        })),
      }}
      clientOptions={clientRows.map((c) => ({
        value: c.id,
        label: c.companyName || c.fullName || c.email || "Unnamed Client",
        subtitle: [c.clientType, c.city].filter(Boolean).join(" · "),
      }))}
      companyOptions={companyRows.map((c) => ({ value: c.id, label: c.name }))}
      typeOptions={typeRows.map((t) => ({ value: t.id, label: t.name }))}
      stageOptions={stageRows.map((s) => ({ value: s.id, label: s.name }))}
      lostStageIds={stageRows.filter((s) => s.isLost).map((s) => s.id)}
      wonStageIds={stageRows.filter((s) => s.isWon).map((s) => s.id)}
      sourceOptions={sourceRows.map((s) => ({ value: s.id, label: s.name }))}
      doOptions={staffRows.map((p) => ({
        value: p.id,
        label: p.fullName || p.email,
        subtitle: p.designation || p.email,
      }))}
      teamOptions={teamRows.map((t) => ({ value: t.id, label: t.name }))}
    />
  );
}
