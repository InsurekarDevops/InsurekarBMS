import { describe, expect, it } from "vitest";
import { mergePayrollPeriodRows } from "./payroll";

const base = { netSalary: "0.00" };

describe("mergePayrollPeriodRows", () => {
  it("keeps legacy rows that have no active HRMS payslip", () => {
    const legacy = [
      { ...base, profileId: "emp-1", periodYear: 2026, periodMonth: 11, netSalary: "100.00" },
    ];
    const active = [
      { ...base, profileId: "emp-2", periodYear: 2026, periodMonth: 11, netSalary: "200.00" },
    ];

    expect(mergePayrollPeriodRows(legacy, active)).toHaveLength(2);
  });

  it("prefers the active HRMS payslip when the same employee + month exists in both", () => {
    const legacy = [
      { ...base, profileId: "emp-1", periodYear: 2026, periodMonth: 11, netSalary: "100.00" },
    ];
    const active = [
      { ...base, profileId: "emp-1", periodYear: 2026, periodMonth: 11, netSalary: "150.00" },
    ];

    const merged = mergePayrollPeriodRows(legacy, active);
    expect(merged).toHaveLength(1);
    expect(merged[0].netSalary).toBe("150.00");
  });

  it("treats different months or employees as separate payroll rows", () => {
    const legacy = [
      { ...base, profileId: "emp-1", periodYear: 2026, periodMonth: 10, netSalary: "100.00" },
      { ...base, profileId: "emp-1", periodYear: 2026, periodMonth: 11, netSalary: "100.00" },
      { ...base, profileId: "emp-2", periodYear: 2026, periodMonth: 11, netSalary: "100.00" },
    ];
    const active = [
      { ...base, profileId: "emp-1", periodYear: 2026, periodMonth: 11, netSalary: "150.00" },
    ];

    expect(mergePayrollPeriodRows(legacy, active)).toHaveLength(3);
  });
});
