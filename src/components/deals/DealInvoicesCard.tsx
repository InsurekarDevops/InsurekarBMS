"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtDate, fmtPKR } from "@/lib/format";

export interface DealInvoiceItem {
  id: string;
  invoiceNumber: string;
  status: string;
  totalAmount: string;
  issuedAt: string | null;
}

export function DealInvoicesCard({ invoices }: { invoices: DealInvoiceItem[] }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Deal Invoices ({invoices.length})</CardTitle>
      </CardHeader>
      <CardContent>
        {invoices.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No invoices linked to this deal.
          </p>
        ) : (
          <div className="border rounded-md overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Invoice #</th>
                  <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                  <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total Amount</th>
                  <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Issued</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-t">
                    <td className="p-2 font-medium">{inv.invoiceNumber}</td>
                    <td className="p-2">
                      <Badge variant="secondary">{inv.status}</Badge>
                    </td>
                    <td className="p-2 text-right">
                      {fmtPKR(Number(inv.totalAmount))}
                    </td>
                    <td className="p-2 text-right">
                      {inv.issuedAt ? fmtDate(inv.issuedAt) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
