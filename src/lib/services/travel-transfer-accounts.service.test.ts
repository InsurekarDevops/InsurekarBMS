import { describe, expect, it } from "vitest";
import {
  effectiveDealPaymentDestination,
  isTransferLinkedToAccounts,
} from "./travel-transfer-accounts.service";

describe("travel transfer accounts linkage", () => {
  it("treats company transfers as linked to Accounts", () => {
    expect(isTransferLinkedToAccounts("company")).toBe(true);
    expect(isTransferLinkedToAccounts("insurance_company")).toBe(false);
  });

  it("excludes a deal only when every transfer went directly to the insurer", () => {
    expect(effectiveDealPaymentDestination([])).toBe("company");
    expect(
      effectiveDealPaymentDestination(["insurance_company", "insurance_company"]),
    ).toBe("insurance_company");
    expect(
      effectiveDealPaymentDestination(["insurance_company", "company"]),
    ).toBe("company");
    expect(effectiveDealPaymentDestination(["company"])).toBe("company");
  });
});
