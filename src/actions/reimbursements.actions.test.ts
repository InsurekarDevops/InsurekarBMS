import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAssertManagementOrAdmin,
  mockFindClaim,
  mockFindExpense,
  mockFindProfile,
  mockFindCategory,
  mockInsertValues,
  mockTxInsert,
  mockTxUpdate,
  mockUpdateSet,
  mockUpdateWhere,
  mockReturning,
  mockTx,
  mockTransaction,
} = vi.hoisted(() => {
  const mockUpdateSet = vi.fn();
  const mockUpdateWhere = vi.fn();
  const mockReturning = vi.fn();
  const mockInsertValues = vi.fn();
  const mockFindClaim = vi.fn();
  const mockFindExpense = vi.fn();
  const mockFindProfile = vi.fn();
  const mockFindCategory = vi.fn();
  const mockTxUpdate = vi.fn();
  const mockTxInsert = vi.fn();
  const mockTx = {
    query: {
      reimbursements: { findFirst: mockFindClaim },
      expenses: { findFirst: mockFindExpense },
      profiles: { findFirst: mockFindProfile },
      expenseCategories: { findFirst: mockFindCategory },
    },
    update: mockTxUpdate,
    insert: mockTxInsert,
  };
  const mockTransaction = vi.fn();
  return {
    mockAssertManagementOrAdmin: vi.fn(),
    mockFindClaim,
    mockFindExpense,
    mockFindProfile,
    mockFindCategory,
    mockInsertValues,
    mockTxInsert,
    mockTxUpdate,
    mockUpdateSet,
    mockUpdateWhere,
    mockReturning,
    mockTx,
    mockTransaction,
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
  requireSession: vi.fn(),
  assertAdmin: vi.fn(),
  assertManagementOrAdmin: mockAssertManagementOrAdmin,
}));

vi.mock("@/db", () => ({
  db: {
    transaction: mockTransaction,
  },
}));

import { markReimbursementPaidAction } from "./reimbursements.actions";

const CLAIM_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const EMPLOYEE_ID = "33333333-3333-4333-8333-333333333333";
const CATEGORY_ID = "44444444-4444-4444-8444-444444444444";

const paidClaim = {
  id: CLAIM_ID,
  requestCode: "RMB-2026-000099",
  employeeId: EMPLOYEE_ID,
  categoryId: null,
  description: "Taxi fare for client visit",
  amount: "1250.50",
  expenseDate: "2026-12-20",
  attachmentUrl: "reimbursements/employee/bill.jpeg",
  remarks: "Client meeting",
  status: "paid",
  reviewedBy: ADMIN_ID,
  createdBy: EMPLOYEE_ID,
  paymentMethod: "cash",
  paidAt: new Date("2026-12-21T05:00:00.000Z"),
};

describe("markReimbursementPaidAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAssertManagementOrAdmin.mockResolvedValue({
      profileId: ADMIN_ID,
      role: "admin",
      teamId: null,
    });
    mockFindClaim.mockResolvedValue({ id: CLAIM_ID, status: "approved" });
    mockFindExpense.mockResolvedValue(undefined);
    mockFindProfile.mockResolvedValue({ fullName: "Ali Raza", email: "ali@example.com" });
    mockFindCategory.mockResolvedValue({ id: CATEGORY_ID });
    mockTxUpdate.mockReturnValue({ set: mockUpdateSet });
    mockUpdateSet.mockReturnValue({ where: mockUpdateWhere });
    mockUpdateWhere.mockReturnValue({ returning: mockReturning });
    mockReturning.mockResolvedValue([paidClaim]);
    mockTxInsert.mockReturnValue({ values: mockInsertValues });
    mockInsertValues.mockResolvedValue([]);
    mockTransaction.mockImplementation(async (callback: (tx: typeof mockTx) => unknown) =>
      callback(mockTx),
    );
  });

  it("marks an approved claim paid and posts one paid expense to the ledger", async () => {
    const result = await markReimbursementPaidAction({
      id: CLAIM_ID,
      paymentMethod: "cash",
      paymentReference: "Voucher 12",
    });

    expect(result).toEqual({ data: { status: "paid" } });
    expect(mockUpdateSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "paid",
        paidBy: ADMIN_ID,
        paymentMethod: "cash",
        paymentReference: "Voucher 12",
      }),
    );
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        expenseCode: "EXP-RMB-2026-000099",
        reimbursementId: CLAIM_ID,
        categoryId: CATEGORY_ID,
        amount: "1250.50",
        taxAmount: "0.00",
        vendor: "Ali Raza",
        paymentMethod: "cash",
        paymentDate: "2026-12-21",
        expenseDate: "2026-12-20",
        attachmentUrl: "reimbursements/employee/bill.jpeg",
        approvalStatus: "paid",
        approvedBy: ADMIN_ID,
        createdBy: EMPLOYEE_ID,
        remarks: "Reimbursement RMB-2026-000099: Taxi fare for client visit\nRemarks: Client meeting",
      }),
    );
  });

  it("refuses to pay a claim that is not approved", async () => {
    mockFindClaim.mockResolvedValue({ id: CLAIM_ID, status: "submitted" });

    const result = await markReimbursementPaidAction({ id: CLAIM_ID });

    expect(result.error).toMatch(/Only approved claims can be paid/i);
    expect(mockUpdateSet).not.toHaveBeenCalled();
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it("does not post a duplicate expense when the claim is already linked", async () => {
    mockFindExpense.mockResolvedValue({ id: "55555555-5555-4555-8555-555555555555" });

    const result = await markReimbursementPaidAction({ id: CLAIM_ID });

    expect(result).toEqual({ data: { status: "paid" } });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it("enforces Admin/Management access before touching the database", async () => {
    mockAssertManagementOrAdmin.mockRejectedValue(
      new Error("Forbidden: Admin or Management access required."),
    );

    const result = await markReimbursementPaidAction({ id: CLAIM_ID });

    expect(result.error).toMatch(/Forbidden/i);
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});
