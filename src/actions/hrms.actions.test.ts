import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockRequireSession,
  mockAssertTeamLeadOrAbove,
  mockAssertManagementOrAdmin,
  mockAssertPermission,
  mockFindExpense,
  mockFindProfile,
  mockFindLedgerExpense,
  mockInsertValues,
  mockInsertReturning,
  mockUpdateSet,
  mockUpdateWhere,
  mockUpdateReturning,
  mockSelectFrom,
  mockSelectWhere,
  mockDb,
} = vi.hoisted(() => {
  const mockUpdateSet = vi.fn();
  const mockUpdateWhere = vi.fn();
  const mockUpdateReturning = vi.fn();
  const mockInsertValues = vi.fn();
  const mockInsertReturning = vi.fn();
  const mockSelectFrom = vi.fn();
  const mockSelectWhere = vi.fn();
  const mockFindExpense = vi.fn();
  const mockFindProfile = vi.fn();
  const mockFindLedgerExpense = vi.fn();

  const mockDb = {
    query: {
      employeeExpenses: { findFirst: mockFindExpense },
      expenses: { findFirst: mockFindLedgerExpense },
      profiles: { findFirst: mockFindProfile },
    },
    select: vi.fn(() => ({ from: mockSelectFrom })),
    insert: vi.fn(() => ({ values: mockInsertValues })),
    update: vi.fn(() => ({ set: mockUpdateSet })),
    delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })),
    transaction: vi.fn(),
  };

  return {
    mockRequireSession: vi.fn(),
    mockAssertTeamLeadOrAbove: vi.fn(),
    mockAssertManagementOrAdmin: vi.fn(),
    mockAssertPermission: vi.fn(),
    mockFindExpense,
    mockFindProfile,
    mockFindLedgerExpense,
    mockInsertValues,
    mockInsertReturning,
    mockUpdateSet,
    mockUpdateWhere,
    mockUpdateReturning,
    mockSelectFrom,
    mockSelectWhere,
    mockDb,
  };
});

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({
  todayInKarachi: vi.fn(() => "2026-12-21"),
}));

vi.mock("@/lib/rbac", () => ({
  requireSession: mockRequireSession,
  assertTeamLeadOrAbove: mockAssertTeamLeadOrAbove,
  assertManagementOrAdmin: mockAssertManagementOrAdmin,
  assertPermission: mockAssertPermission,
  assertCanManageEmployee: vi.fn().mockResolvedValue({
    profileId: "11111111-1111-4111-8111-111111111111",
    role: "team_lead",
    teamId: "22222222-2222-4222-8222-222222222222",
  }),
}));

vi.mock("@/db", () => ({
  db: mockDb,
}));

import { advanceExpenseStatusAction, submitExpenseAction } from "./hrms.actions";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";
const OTHER_UUID = "22222222-2222-4222-8222-222222222222";

describe("HRMS RBAC scoping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectFrom.mockReturnValue({ where: mockSelectWhere });
    mockSelectWhere.mockResolvedValue([]);
    mockInsertValues.mockReturnValue({ returning: mockInsertReturning });
    mockInsertReturning.mockResolvedValue([{ id: VALID_UUID }]);
    mockUpdateSet.mockReturnValue({ where: mockUpdateWhere });
    mockUpdateWhere.mockReturnValue({ returning: mockUpdateReturning });
    mockUpdateReturning.mockResolvedValue([{ id: VALID_UUID }]);
    mockDb.transaction.mockImplementation(async (callback: (tx: typeof mockDb) => unknown) =>
      callback(mockDb),
    );
    mockFindExpense.mockResolvedValue({
      id: VALID_UUID,
      profileId: OTHER_UUID,
      status: "submitted",
    });
    mockFindLedgerExpense.mockResolvedValue(undefined);
    mockFindProfile.mockResolvedValue({
      id: OTHER_UUID,
      teamId: OTHER_UUID,
      fullName: "Ali Raza",
      email: "ali@example.com",
    });
  });

  it("blocks a Team Lead from performing Admin/Ops or Accounts expense settlement", async () => {
    const tlSession = {
      profileId: VALID_UUID,
      role: "team_lead" as const,
      teamId: OTHER_UUID,
    };
    mockRequireSession.mockResolvedValue(tlSession);
    mockAssertTeamLeadOrAbove.mockResolvedValue(tlSession);
    mockFindExpense.mockResolvedValue({
      id: VALID_UUID,
      profileId: OTHER_UUID,
      status: "admin_ops_approved",
    });

    const res = await advanceExpenseStatusAction({
      expenseId: VALID_UUID,
      nextStatus: "accounts_settled",
    });

    expect(res.error).toMatch(/Forbidden/i);
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });

  it("allows a Team Lead to perform Line Manager approval", async () => {
    const tlSession = {
      profileId: VALID_UUID,
      role: "team_lead" as const,
      teamId: OTHER_UUID,
    };
    mockRequireSession.mockResolvedValue(tlSession);
    mockAssertTeamLeadOrAbove.mockResolvedValue(tlSession);

    const res = await advanceExpenseStatusAction({
      expenseId: VALID_UUID,
      nextStatus: "line_manager_approved",
    });

    expect(res.error).toBeUndefined();
    expect(res.data?.updated).toBe(true);
    expect(mockUpdateSet).toHaveBeenCalledTimes(1);
  });

  it("settles an approved expense and posts exactly one ledger expense in the same transaction", async () => {
    mockRequireSession.mockResolvedValue({
      profileId: VALID_UUID,
      role: "admin",
      teamId: null,
    });
    mockAssertTeamLeadOrAbove.mockResolvedValue({
      profileId: VALID_UUID,
      role: "admin",
      teamId: null,
    });
    mockFindExpense.mockResolvedValue({
      id: VALID_UUID,
      profileId: OTHER_UUID,
      status: "admin_ops_approved",
      amount: "1250.50",
      expenseType: "reimbursement",
      description: "Taxi fare",
      expenseCategoryId: null,
    });

    const res = await advanceExpenseStatusAction({
      expenseId: VALID_UUID,
      nextStatus: "accounts_settled",
    });

    expect(res.error).toBeUndefined();
    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        employeeExpenseId: VALID_UUID,
        amount: "1250.50",
        paymentDate: "2026-12-21",
        approvalStatus: "paid",
        createdBy: VALID_UUID,
      }),
    );
    // The payable is created by tg_expense_to_payable; the action only enriches it.
    expect(mockUpdateSet).toHaveBeenCalledWith(
      expect.objectContaining({ payeeProfileId: OTHER_UUID }),
    );
  });

  it("keeps the status transition rolled back when ledger posting fails", async () => {
    mockRequireSession.mockResolvedValue({
      profileId: VALID_UUID,
      role: "admin",
      teamId: null,
    });
    mockAssertTeamLeadOrAbove.mockResolvedValue({
      profileId: VALID_UUID,
      role: "admin",
      teamId: null,
    });
    mockFindExpense.mockResolvedValue({
      id: VALID_UUID,
      profileId: OTHER_UUID,
      status: "admin_ops_approved",
      amount: "1250.50",
      expenseType: "reimbursement",
      description: "Taxi fare",
      expenseCategoryId: null,
    });
    mockInsertReturning.mockRejectedValue(new Error("unique violation"));

    const res = await advanceExpenseStatusAction({
      expenseId: VALID_UUID,
      nextStatus: "accounts_settled",
    });

    expect(res.error).toBeTruthy();
    expect(mockInsertReturning).toHaveBeenCalled();
    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
  });

  it("forces DO expense submissions to tag their own profileId even if targetProfileId is passed", async () => {
    mockRequireSession.mockResolvedValue({
      profileId: VALID_UUID,
      role: "do",
      teamId: null,
    });

    const res = await submitExpenseAction({
      targetProfileId: OTHER_UUID,
      expenseType: "reimbursement",
      projectTag: "Client Visit",
      amount: "2500",
    });

    expect(res.error).toBeUndefined();
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        profileId: VALID_UUID,
      }),
    );
  });

  it("allows Admin to tag an expense to another employee via targetProfileId", async () => {
    mockRequireSession.mockResolvedValue({
      profileId: VALID_UUID,
      role: "admin",
      teamId: null,
    });

    const res = await submitExpenseAction({
      targetProfileId: OTHER_UUID,
      expenseType: "advance",
      projectTag: "Travel Advance",
      amount: "15000",
    });

    expect(res.error).toBeUndefined();
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        profileId: OTHER_UUID,
      }),
    );
  });
});
