import { asc, desc, isNull } from "drizzle-orm";
import { db } from "@/db";
import { deals, exGratiaPayments, profiles } from "@/db/schema";
import { assertOperationsOrAbove } from "@/lib/rbac";
import { toDateInput } from "@/lib/format";
import { ExGratiaClient } from "@/components/operations/ExGratiaClient";

export const dynamic = "force-dynamic";

export default async function OperationsExGratiaPage() {
  await assertOperationsOrAbove();

  const [rows, empRows, dealRows] = await Promise.all([
    db.select().from(exGratiaPayments).orderBy(desc(exGratiaPayments.paymentDate)),
    db
      .select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email })
      .from(profiles)
      .orderBy(asc(profiles.fullName)),
    db
      .select({ id: deals.id, dealNumber: deals.dealNumber })
      .from(deals)
      .where(isNull(deals.deletedAt))
      .orderBy(desc(deals.createdAt))
      .limit(300),
  ]);

  const empMap = new Map(empRows.map((p) => [p.id, p.fullName || p.email]));
  const dealMap = new Map(dealRows.map((d) => [d.id, d.dealNumber]));

  return (
    <ExGratiaClient
      rows={rows.map((r) => ({
        id: r.id,
        employeeName: empMap.get(r.employeeId) ?? "Unknown",
        dealNumber: r.dealId ? (dealMap.get(r.dealId) ?? null) : null,
        amount: String(r.amount),
        paymentDate: toDateInput(r.paymentDate),
        reason: r.reason,
      }))}
      employeeOptions={empRows.map((p) => ({ value: p.id, label: p.fullName || p.email }))}
      dealOptions={dealRows.map((d) => ({ value: d.id, label: d.dealNumber }))}
    />
  );
}
