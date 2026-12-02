import { desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { deals, clients, profiles } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { B2BCommissionClient } from "@/components/accounts/B2BCommissionClient";

export const dynamic = "force-dynamic";

/**
 * B2B Commission Tax & Transfer Management Page
 * 
 * Access: Admin & Management only
 * Purpose: Manage tax deduction and transfer status for B2B commissions
 * 
 * UI Principles:
 * - Soft header background on table
 * - Right-aligned numbers
 * - Color-coded pill badges for status
 * - Icon buttons for actions
 */
export default async function B2BCommissionPage() {
  await assertManagementOrAdmin();

  const dealsWithB2B = await db
    .select({
      id: deals.id,
      dealNumber: deals.dealNumber,
      grossPremium: deals.grossPremium,
      b2bCommission: deals.b2bCommission,
      b2bCommissionType: deals.b2bCommissionType,
      b2bCommissionPercentage: deals.b2bCommissionPercentage,
      b2bTakerId: deals.b2bTakerId,
      b2bTakerName: deals.b2bTakerName,
      b2bTaxDeduct: deals.b2bTaxDeduct,
      b2bTaxRate: deals.b2bTaxRate,
      b2bTaxAmount: deals.b2bTaxAmount,
      b2bNetAmount: deals.b2bNetAmount,
      b2bTransferStatus: deals.b2bTransferStatus,
      b2bTransferDate: deals.b2bTransferDate,
      clientId: deals.clientId,
      createdAt: deals.createdAt,
    })
    .from(deals)
    .where(gt(deals.b2bCommission, "0"))
    .orderBy(desc(deals.createdAt))
    .limit(500);

  const clientIds = [
    ...new Set(
      dealsWithB2B.map((d) => d.clientId).filter((id): id is string => !!id)
    ),
  ];
  const takerIds = [
    ...new Set(
      dealsWithB2B.map((d) => d.b2bTakerId).filter((id): id is string => !!id)
    ),
  ];

  const [clientRows, takerRows] = await Promise.all([
    clientIds.length > 0
      ? db
          .select({
            id: clients.id,
            companyName: clients.companyName,
            fullName: clients.fullName,
          })
          .from(clients)
          .where(
            eq(
              clients.id,
              db.raw(`ANY(ARRAY[${clientIds.map((id) => `'${id}'`).join(",")}]::uuid[])`)
            )
          )
      : Promise.resolve([]),
    takerIds.length > 0
      ? db
          .select({
            id: profiles.id,
            fullName: profiles.fullName,
          })
          .from(profiles)
          .where(
            eq(
              profiles.id,
              db.raw(`ANY(ARRAY[${takerIds.map((id) => `'${id}'`).join(",")}]::uuid[])`)
            )
          )
      : Promise.resolve([]),
  ]);

  const clientMap = new Map(
    clientRows.map((c) => [c.id, c.companyName || c.fullName])
  );
  const takerMap = new Map(takerRows.map((t) => [t.id, t.fullName]));

  const enrichedDeals = dealsWithB2B.map((d) => ({
    ...d,
    clientName: d.clientId ? clientMap.get(d.clientId) ?? null : null,
    takerName: d.b2bTakerId
      ? takerMap.get(d.b2bTakerId) ?? null
      : d.b2bTakerName,
  }));

  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          B2B Commission Management
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Tax deduction and transfer tracking for Business-to-Business
          commissions
        </p>
      </div>

      <B2BCommissionClient deals={enrichedDeals} />
    </div>
  );
}
