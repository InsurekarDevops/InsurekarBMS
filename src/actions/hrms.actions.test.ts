import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockRequireSession,
  mockAssertTeamLeadOrAbove,
  mockAssertManagementOrAdmin,
  mockInsertValues,
  mockUpdateSetWhere,
  mockFindExpense,
  mockFindProfile,
} = vi.hoisted(() => ({
  mockRequireSession: vi.fn(),
  mockAssertTeamLeadOrAbove: vi.fn(),
  mockAssertManagementOrAdmin: vi.fn(),
  mockInsertValues: vi.fn(),
  mockUpdateSetWhere: vi.fn(),
  mockFindExpense: vi.fn(),
  mockFindProfile: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/rbac", () => ({
  requireSession: mockRequireSession,
  assertTeamLeadOrAbove: mockAssertTeamLeadOrAbove,
  assertManagementOrAdmin: mockAssertManagementOrAdmin,
  assertCanManageEmployee: vi.fn().mockResolvedValue({
    profileId: "11111111-1111-4111-8111-111111111111",
    role: "team_lead",
    teamId: "22222222-2222-4222-8222-222222222222",
  }),
}));

vi.mock("@/db", () => ({
  db: {
    query: {
      employeeExpenses: { findFirst: mockFindExpense },
      profiles: { findFirst: mockFindProfile },
    },
    insert: vi.fn(() => ({ values: mockInsertValues })),
    update: vi.fn(() => ({
      set: vi.fn(() => ({ where: mockUpdateSetWhere })),
    })),
  },
}));

import {
  advanceExpenseStatusAction,
  submitExpenseAction,
} from "./hrms.actions";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";
const OTHER_UUID = "22222222-2222-4222-8222-222222222222";

describe("HRMS RBAC scoping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInsertValues.mockResolvedValue(undefined);
    mockUpdateSetWhere.mockResolvedValue(undefined);
    mockFindExpense.mockResolvedValue({
      id: VALID_UUID,
      profileId: OTHER_UUID,
      status: "submitted",
    });
    mockFindProfile.mockResolvedValue({
      id: OTHER_UUID,
      teamId: OTHER_UUID,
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
    expect(mockUpdateSetWhere).not.toHaveBeenCalled();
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
    expect(mockUpdateSetWhere).toHaveBeenCalledTimes(1);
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
