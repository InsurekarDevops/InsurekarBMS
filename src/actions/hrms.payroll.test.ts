import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAssertPermission,
  mockFindRun,
  mockFindExistingExpense,
  mockFindCategory,
  mockUpdateSet,
  mockUpdateWhere,
  mockUpdateReturning,
  mockSelectFrom,
  mockSelectWhere,
  mockInsertValues,
  mockTx,
  mockDb,
} = vi.hoisted(() => {
  const mockUpdateSet = vi.fn();
  const mockUpdateWhere = vi.fn();
  const mockUpdateReturning = vi.fn();
  const mockSelectFrom = vi.fn();
  const mockSelectWhere = vi.fn();
  const mockInsertValues = vi.fn();
  const mockFindRun = vi.fn();
  const mockFindExistingExpense = vi.fn();
  const mockFindCategory = vi.fn();

  const mockTx = {
    update: vi.fn(() => ({ set: mockUpdateSet })),
    select: vi.fn(() => ({ from: mockSelectFrom })),
    insert: vi.fn(() => ({ values: mockInsertValues })),
    query: {
      expenses: { findFirst: mockFindExistingExpense },
      expenseCategories: { findFirst: mockFindCategory },
    },
  };

  const mockDb = {
    query: {
      hrmsPayrollRuns: { findFirst: mockFindRun },
    },
    transaction: vi.fn(),
  };

  return {
    mockAssertPermission: vi.fn(),
    mockFindRun,
    mockFindExistingExpense,
    mockFindCategory,
    mockUpdateSet,
    mockUpdateWhere,
    mockUpdateReturning,
    mockSelectFrom,
    mockSelectWhere,
    mockInsertValues,
    mockTx,
    mockDb,
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ todayInKarachi: vi.fn(() => "2026-12-21") }));
vi.mock("@/lib/rbac", () => ({
  requireSession: vi.fn(),
  assertAdmin: vi.fn(),
  assertCanManageEmployee: vi.fn(),
  assertManagementOrAdmin: vi.fn(),
  assertPermission: mockAssertPermission,
}));
vi.mock("@/db", () => ({ db: mockDb }));

import { markPayrollRunPaidAction } from "./hrms.actions";

const RUN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";

describe("markPayrollRunPaidAction ledger posting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAssertPermission.mockResolvedValue({
      profileId: ADMIN_ID,
      role: "accounts",
      teamId: null,
    });
    mockFindRun.mockResolvedValue({ status: "approved", month: 12, year: 2026 });
    mockFindExistingExpense.mockResolvedValue(undefined);
    mockFindCategory.mockResolvedValue({ id: CATEGORY_ID });
    mockUpdateSet.mockReturnValue({ where: mockUpdateWhere });
    mockUpdateWhere.mockReturnValue({ returning: mockUpdateReturning });
    mockUpdateReturning.mockResolvedValue([{ id: RUN_ID }]);
    mockSelectFrom.mockReturnValue({ where: mockSelectWhere });
    mockSelectWhere.mockResolvedValue([
      { profileId: "p1", loanDeduction: "0", netPay: "1000.00" },
      { profileId: "p2", loanDeduction: "0", netPay: "250.50" },
    ]);
    mockInsertValues.mockResolvedValue(undefined);
    mockDb.transaction.mockImplementation(async (callback: (tx: typeof mockTx) => unknown) =>
      callback(mockTx),
    );
  });

  it("marks the run paid and posts one paid salary expense for the total net pay", async () => {
    const result = await markPayrollRunPaidAction({ runId: RUN_ID });

    expect(result).toEqual({ data: { updated: true } });
    expect(mockAssertPermission).toHaveBeenCalledWith("hrms.payroll", "edit");
    expect(mockUpdateSet).toHaveBeenCalledWith(
      expect.objectContaining({ status: "paid", paidAt: expect.any(Date) }),
    );
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        expenseCode: "SAL-HRMS-202612-AAAAAAAA",
        categoryId: CATEGORY_ID,
        amount: "1250.50",
        taxAmount: "0.00",
        paymentMethod: "Bank Transfer",
        paymentDate: "2026-12-21",
        expenseDate: "2026-12-21",
        approvalStatus: "paid",
        approvedBy: ADMIN_ID,
        createdBy: ADMIN_ID,
      }),
    );
  });

  it("does not duplicate the salary expense if the run's expense code already exists", async () => {
    mockFindExistingExpense.mockResolvedValue({ id: "existing-expense" });

    const result = await markPayrollRunPaidAction({ runId: RUN_ID });

    expect(result).toEqual({ data: { updated: true } });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it("skips the expense when the run has zero net pay", async () => {
    mockSelectWhere.mockResolvedValue([
      { profileId: "p1", loanDeduction: "0", netPay: "0.00" },
    ]);

    const result = await markPayrollRunPaidAction({ runId: RUN_ID });

    expect(result).toEqual({ data: { updated: true } });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it("refuses callers without hrms.payroll edit permission", async () => {
    mockAssertPermission.mockRejectedValue(new Error("Forbidden: no payroll access"));

    const result = await markPayrollRunPaidAction({ runId: RUN_ID });

    expect(result.error).toMatch(/Forbidden/i);
    expect(mockDb.transaction).not.toHaveBeenCalled();
  });
});
