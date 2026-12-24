import Link from "next/link";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { and, desc, eq, isNull } from "drizzle-orm";
import { ArrowLeft, Building2, Eye, FileText, Mail, MapPin, Phone, Ticket, User } from "lucide-react";
import { db } from "@/db";
import {
  clients,
  dealStages,
  deals,
  insuranceCompanies,
  insuranceTypes,
  profiles,
  tickets,
  travelExcessPayments,
} from "@/db/schema";
import { buildClientScopeWhere } from "@/db/queries/clients.queries";
import { buildDealScopeWhere, getDealPlanRatios } from "@/db/queries/deals.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { fmtDate, fmtPKR } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EditClientButton } from "@/components/clients/EditClientButton";

export const dynamic = "force-dynamic";

export default async function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const scope = await getServerVisibilityScope();

  const client = await db.query.clients.findFirst({
    where: and(eq(clients.id, id), buildClientScopeWhere(scope)),
  });

  if (!client) {
    notFound();
  }

  const [clientDeals, clientTickets, stages, companies, types, staffRows, openCredits] = await Promise.all([
    db
      .select({
        id: deals.id,
        dealNumber: deals.dealNumber,
        stageId: deals.stageId,
        insuranceCompanyId: deals.insuranceCompanyId,
        insuranceTypeId: deals.insuranceTypeId,
        assignedDoId: deals.assignedDoId,
        grossPremium: deals.grossPremium,
        netPremium: deals.netPremium,
        taggedPremium: deals.taggedPremium,
        policyNumber: deals.policyNumber,
        createdAt: deals.createdAt,
      })
      .from(deals)
      .where(and(eq(deals.clientId, client.id), buildDealScopeWhere(scope)))
      .orderBy(desc(deals.createdAt)),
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
      .where(and(eq(tickets.clientId, client.id), isNull(tickets.deletedAt)))
      .orderBy(desc(tickets.createdAt))
      .limit(25),
    db
      .select({
        id: dealStages.id,
        name: dealStages.name,
        isWon: dealStages.isWon,
        isLost: dealStages.isLost,
      })
      .from(dealStages),
    db.select({ id: insuranceCompanies.id, name: insuranceCompanies.name }).from(insuranceCompanies),
    db.select({ id: insuranceTypes.id, name: insuranceTypes.name }).from(insuranceTypes),
    db
      .select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email })
      .from(profiles),
    db
      .select({
        id: travelExcessPayments.id,
        dealId: travelExcessPayments.dealId,
        dealNumber: deals.dealNumber,
        excessAmount: travelExcessPayments.excessAmount,
        notes: travelExcessPayments.notes,
      })
      .from(travelExcessPayments)
      .innerJoin(deals, eq(travelExcessPayments.dealId, deals.id))
      .where(
        and(
          eq(travelExcessPayments.clientId, client.id),
          eq(travelExcessPayments.disposition, "carry_forward"),
          isNull(travelExcessPayments.consumedByDealId),
        ),
      )
      .orderBy(desc(travelExcessPayments.createdAt)),
  ]);

  const stageMap = new Map(stages.map((s) => [s.id, s]));
  const companyMap = new Map(companies.map((c) => [c.id, c.name]));
  const typeMap = new Map(types.map((t) => [t.id, t.name]));
  const staffMap = new Map(staffRows.map((p) => [p.id, p.fullName || p.email]));

  const wonDeals = clientDeals.filter((d) => d.stageId && stageMap.get(d.stageId)?.isWon);
  const nonLostDeals = clientDeals.filter(
    (d) => !(d.stageId && stageMap.get(d.stageId)?.isLost),
  );
  const planRatios = await getDealPlanRatios(nonLostDeals.map((d) => d.id));
  const totalGross = nonLostDeals.reduce(
    (sum, d) => sum.plus(new Decimal(d.grossPremium || 0)),
    new Decimal(0),
  );
  // Tagged premium follows the same "tag only when paid" recognition as the
  // dashboard, pipeline and deals list.
  const totalTagged = nonLostDeals.reduce(
    (sum, d) =>
      sum.plus(
        new Decimal(d.taggedPremium || 0).times(planRatios.get(d.id) ?? new Decimal(1)),
      ),
    new Decimal(0),
  );
  const displayName = client.companyName || client.fullName || "Client";

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href="/clients"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Clients
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">{displayName}</h1>
            <StatusBadge status={client.clientType} />
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Client since {fmtDate(client.createdAt)}
            {client.city ? ` · ${client.city}` : ""}
            {client.renewalDate ? ` · Renewal: ${fmtDate(client.renewalDate)}` : ""}
          </p>
        </div>
        <EditClientButton
          client={{
            id: client.id,
            clientType: client.clientType === "individual" ? "individual" : "corporate",
            companyName: client.companyName,
            fullName: client.fullName,
            phone: client.phone,
            email: client.email,
            cnic: client.cnic,
            city: client.city,
            address: client.address,
            renewalDate: client.renewalDate ? String(client.renewalDate) : null,
            pocName: client.pocName,
            pocNumber: client.pocNumber,
            pocEmail: client.pocEmail,
            pocDesignation: client.pocDesignation,
            pocDepartment: client.pocDepartment,
            pocAddress: client.pocAddress,
          }}
        />
      </div>

      {openCredits.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/40 p-4 space-y-1.5">
          <div className="text-sm font-semibold text-amber-900 dark:text-amber-200">
            Carry-Forward Credit Available:{" "}
            {fmtPKR(
              openCredits.reduce((sum, c) => sum + Number(c.excessAmount || 0), 0),
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-amber-900/90 dark:text-amber-100">
            {openCredits.map((c) => (
              <span key={c.id}>
                <span className="font-semibold tabular-nums">
                  {fmtPKR(Number(c.excessAmount || 0))}
                </span>{" "}
                remaining from{" "}
                <Link
                  href={`/deals/${c.dealId}`}
                  className="font-semibold underline hover:text-amber-700"
                >
                  {c.dealNumber}
                </Link>
                {c.notes ? ` (${c.notes})` : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Total Deals
            </div>
            <div className="text-2xl font-semibold tabular-nums mt-1">{clientDeals.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Won Deals
            </div>
            <div className="text-2xl font-semibold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
              {wonDeals.length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Total Gross Premium
            </div>
            <div className="text-2xl font-semibold tabular-nums mt-1">
              {fmtPKR(totalGross.toNumber())}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Total Tagged Premium
            </div>
            <div className="text-2xl font-semibold tabular-nums mt-1">
              {fmtPKR(totalTagged.toNumber())}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Client Profile & Point of Contact */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Building2 className="h-4 w-4 text-muted-foreground" />
              Client Details
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Company / Full Name</div>
              <div className="font-medium">{displayName}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Client Type</div>
              <div className="font-medium capitalize">{client.clientType}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Phone</div>
              <div className="font-medium tabular-nums flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                {client.phone || "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Email</div>
              <div className="font-medium flex items-center gap-1.5 break-all">
                <Mail className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                {client.email || "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">CNIC</div>
              <div className="font-medium tabular-nums">{client.cnic || "—"}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">City</div>
              <div className="font-medium flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                {client.city || "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Renewal Date</div>
              <div className="font-medium">
                {client.renewalDate ? fmtDate(client.renewalDate) : "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Created</div>
              <div className="font-medium">{fmtDate(client.createdAt)}</div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-xs text-muted-foreground">Address</div>
              <div className="font-medium">{client.address || "—"}</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" />
              Point of Contact (POC)
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">POC Name</div>
              <div className="font-medium">{client.pocName || "—"}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Designation</div>
              <div className="font-medium">{client.pocDesignation || "—"}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Department</div>
              <div className="font-medium">{client.pocDepartment || "—"}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">POC Phone</div>
              <div className="font-medium tabular-nums">{client.pocNumber || "—"}</div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-xs text-muted-foreground">POC Email</div>
              <div className="font-medium break-all">{client.pocEmail || "—"}</div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-xs text-muted-foreground">POC Address</div>
              <div className="font-medium">{client.pocAddress || "—"}</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Linked Deals */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <FileText className="h-4 w-4 text-muted-foreground" />
            Deals ({clientDeals.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">Deal #</th>
                <th className="text-left px-4 py-2.5 font-semibold">Product</th>
                <th className="text-left px-4 py-2.5 font-semibold">Insurer</th>
                <th className="text-left px-4 py-2.5 font-semibold">Stage</th>
                <th className="text-left px-4 py-2.5 font-semibold">Assigned DO</th>
                <th className="text-right px-4 py-2.5 font-semibold">Gross Premium</th>
                <th className="text-right px-4 py-2.5 font-semibold">Tagged Premium</th>
                <th className="text-left px-4 py-2.5 font-semibold">Created</th>
                <th className="text-right px-4 py-2.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {clientDeals.map((d) => {
                const st = d.stageId ? stageMap.get(d.stageId) : null;
                return (
                  <tr key={d.id} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5 font-mono font-medium">
                      <Link href={`/deals/${d.id}`} className="text-primary hover:underline">
                        {d.dealNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {d.insuranceTypeId ? (typeMap.get(d.insuranceTypeId) ?? "—") : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {d.insuranceCompanyId ? (companyMap.get(d.insuranceCompanyId) ?? "—") : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={st?.isWon ? "success" : "neutral"}>
                        {st?.name ?? "—"}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {d.assignedDoId ? (staffMap.get(d.assignedDoId) ?? "—") : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                      {fmtPKR(Number(d.grossPremium || 0))}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {fmtPKR(Number(d.taggedPremium || 0))}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                      {fmtDate(d.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link href={`/deals/${d.id}`}>
                        <Button size="icon" variant="ghost" title="View deal">
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {clientDeals.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                    No deals linked to this client yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Linked Tickets (when present) */}
      {clientTickets.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Ticket className="h-4 w-4 text-muted-foreground" />
              Service Tickets ({clientTickets.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold">Ticket #</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Subject</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Priority</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Status</th>
                  <th className="text-left px-4 py-2.5 font-semibold">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {clientTickets.map((t) => (
                  <tr key={t.id} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5 font-mono font-medium">
                      <Link href={`/tickets/${t.id}`} className="text-primary hover:underline">
                        {t.ticketNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">{t.subject}</td>
                    <td className="px-4 py-2.5 capitalize">{t.priority}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                      {fmtDate(t.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
