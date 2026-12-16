import { describe, expect, it } from "vitest";
import { normalizeTravelPostingImport } from "./travel-posting-import";

const empty = { rows: [], transfers: [] };

describe("travel posting bulk import", () => {
  it("imports rows and sums the premium without float drift", () => {
    const result = normalizeTravelPostingImport({
      ...empty,
      rows: [
        { travelAgent: "Ali", premium: "0.10", commissionPercentage: "10" },
        { travelAgent: "Sara", premium: "0.20", commissionPercentage: "12.5" },
      ],
    });
    expect(result.rows).toHaveLength(2);
    expect(result.totalPremium).toBe("0.30");
    expect(result.rows[1].commissionPercentage).toBe("12.5000");
    expect(result.skipped).toBe(0);
  });

  it("skips blank rows instead of failing the whole sheet", () => {
    const result = normalizeTravelPostingImport({
      rows: [
        { travelAgent: "  ", premium: "5000", commissionPercentage: "10" },
        { travelAgent: "Bilal", premium: "5000", commissionPercentage: "10" },
      ],
      transfers: [],
    });
    expect(result.rows.map((row) => row.travelAgent)).toEqual(["Bilal"]);
    expect(result.skipped).toBe(1);
  });

  it("flags commission above 45% without touching the premium or percentage", () => {
    const result = normalizeTravelPostingImport({
      rows: [
        { travelAgent: "Exact", premium: "100000", commissionPercentage: "45" },
        { travelAgent: "High", premium: "100000", commissionPercentage: "45.01" },
      ],
      transfers: [],
    });
    expect(result.rows[0].commissionApproval).toBe(false);
    expect(result.rows[1].commissionApproval).toBe(true);
    expect(result.rows[1].premium).toBe("100000.00");
    expect(result.rows[1].commissionPercentage).toBe("45.0100");
  });

  it("keeps positive transfers and skips zero or undated ones", () => {
    const result = normalizeTravelPostingImport({
      rows: [],
      transfers: [
        {
          transferDate: "2026-12-16",
          transferMode: "bank_transfer",
          transferRef: "TID-1",
          amount: "250000",
          paymentDestination: "insurance_company",
        },
        { transferDate: "2026-12-16", transferMode: "cash", amount: "0" },
        { transferDate: "", transferMode: "cheque", amount: "90000" },
      ],
    });
    expect(result.transfers).toHaveLength(1);
    expect(result.transfers[0].amount).toBe("250000.00");
    expect(result.transfers[0].paymentDestination).toBe("insurance_company");
    expect(result.skipped).toBe(2);
    expect(result.totalPremium).toBe("0.00");
  });
});
