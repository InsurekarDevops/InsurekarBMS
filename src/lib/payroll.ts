export interface PayrollPeriodAmount {
  profileId: string;
  periodMonth: number;
  periodYear: number;
  netSalary: string | number | null;
}

export function payrollPeriodKey(
  row: Pick<PayrollPeriodAmount, "profileId" | "periodMonth" | "periodYear">,
): string {
  return `${row.profileId}|${row.periodYear}|${row.periodMonth}`;
}

/**
 * HRMS payslips supersede legacy payroll_runs for the same employee + month.
 * Keeping both would double-count salary in Employee Cost and Operations Reports.
 */
export function mergePayrollPeriodRows<T extends PayrollPeriodAmount>(
  legacy: readonly T[],
  active: readonly T[],
): T[] {
  const activeKeys = new Set(active.map((row) => payrollPeriodKey(row)));
  return [...legacy.filter((row) => !activeKeys.has(payrollPeriodKey(row))), ...active];
}
