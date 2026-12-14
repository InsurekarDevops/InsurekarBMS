import { Card, CardContent } from "@/components/ui/card";

interface KPIProps {
  label: string;
  value: string;
  /** Secondary line, e.g. the unpaid remainder of a commission. */
  sub?: string;
  /** `danger` tints the value red for overdue/negative figures. */
  tone?: "danger";
}

/**
 * Compact metric tile used by B2B commissions and the review screen. Both
 * pages previously carried their own near-identical copy.
 */
export function KPI({ label, value, sub, tone }: KPIProps) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-[11px] uppercase text-muted-foreground tracking-wide">{label}</div>
        <div
          className={`text-lg font-semibold mt-1 tabular-nums ${tone === "danger" ? "text-destructive" : ""}`}
        >
          {value}
        </div>
        {sub ? <div className="text-[11px] text-muted-foreground mt-0.5">{sub}</div> : null}
      </CardContent>
    </Card>
  );
}
