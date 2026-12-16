import { describe, expect, it } from "vitest";
import { normalizeImportDate, parseTravelImport, parseTravelSheetRows } from "./travel-import";

describe("normalizeImportDate", () => {
  it("accepts ISO and day-first spellings", () => {
    expect(normalizeImportDate("2026-12-15")).toBe("2026-12-15");
    expect(normalizeImportDate("15/12/2026")).toBe("2026-12-15");
    expect(normalizeImportDate("15-12-26")).toBe("2026-12-15");
    expect(normalizeImportDate("15.12.2026")).toBe("2026-12-15");
  });

  it("returns an empty string for blanks and nonsense", () => {
    expect(normalizeImportDate("")).toBe("");
    expect(normalizeImportDate("sometime in December")).toBe("");
  });
});

describe("parseTravelSheetRows", () => {
  let counter = 0;
  const nextId = () => `sheet-${++counter}`;

  it("maps columns by header and reads policies plus transfers", () => {
    const { policies, transfers, errors } = parseTravelSheetRows(
      [
        ["Travel Agent", "Policy Issue Date", "Policy No", "Premium", "Payable to UIC", "Remarks"],
        ["Al-Haram Travel", new Date(2026, 11, 15), "TP-1", 125000, 100000, ""],
        ["Falcon Travel", "14/12/2026", "TP-2", "80,000", "64,000", ""],
        ["Total", "", "", 205000, 164000, ""],
        ["Transfer Date", "Mode", "TID / Reference", "Amount", "Remarks"],
        ["2026-12-15", "Bank Transfer", "TXN-99", 164000, "settled"],
      ],
      nextId,
    );

    expect(errors).toEqual([]);
    expect(policies).toHaveLength(2);
    expect(policies[0]).toMatchObject({
      policyIssueDate: "2026-12-15",
      policyNumber: "TP-1",
      premium: "125000.00",
      commissionPercentage: "20.00",
    });
    expect(policies[1]).toMatchObject({ premium: "80000.00", commissionPercentage: "20.00" });
    expect(transfers).toHaveLength(1);
    expect(transfers[0]).toMatchObject({
      transferDate: "2026-12-15",
      transferMode: "bank_transfer",
      transferRef: "TXN-99",
      amount: "164000.00",
    });
  });

  it("understands Excel serial dates and 0.2 style commission", () => {
    const { policies, errors } = parseTravelSheetRows(
      [
        ["Policy No", "Issue Date", "Premium", "Commission"],
        ["TP-9", 46341, 50000, 0.2],
      ],
      nextId,
    );
    expect(errors).toEqual([]);
    expect(policies[0].policyIssueDate).toBe("2026-11-15");
    expect(policies[0].commissionPercentage).toBe("20.00");
  });

  it("derives commission from payable when the commission cell is blank or zero", () => {
    const { policies, errors } = parseTravelSheetRows(
      [
        ["Sr. No.", "Travel Agent Name", "Date of Issue", "Policy No.", "Premium", "Commission %", "Payable to UIC"],
        ["1", "Al-Haram Travel", "15/12/2026", "TP-10", 100000, "", 80000],
        ["2", "Falcon Travel", "2026-12-14", "TP-11", 50000, 0, 42500],
        ["3", "Star Travel", "2026-12-13", "TP-12", 60000, 15, 51000],
      ],
      nextId,
    );
    expect(errors).toEqual([]);
    expect(policies.map((p) => p.commissionPercentage)).toEqual(["20.00", "15.00", "15.00"]);
  });

  it("parses transfer destination and multi-line headers", () => {
    const { policies, transfers, errors } = parseTravelSheetRows(
      [
        ["Policy Number", "Premium (PKR)", "Payable to Insurance Co."],
        ["TP-1", 100000, 80000],
        ["Transfer Date", "Bank Name", "TID / Reference", "Amount", "Paid To", "Remarks"],
        ["2026-12-15", "HBL", "TXN-1", 80000, "Paid directly to Insurance Company", "settled"],
        ["2026-12-16", "Meezan", "TXN-2", 20000, "Paid to Company (receivable)", ""],
      ],
      nextId,
    );
    expect(errors).toEqual([]);
    expect(policies[0].commissionPercentage).toBe("20.00");
    expect(transfers).toHaveLength(2);
    expect(transfers[0]).toMatchObject({
      transferMode: "bank_transfer",
      paymentDestination: "insurance_company",
    });
    expect(transfers[1]).toMatchObject({ paymentDestination: "company" });
  });

  it("reports rows it cannot use and flags a missing header", () => {
    const missingHeader = parseTravelSheetRows([["a", "b"], ["c", "d"]], nextId);
    expect(missingHeader.errors[0]).toContain("No policy header row");

    const { policies, errors } = parseTravelSheetRows(
      [
        ["Policy No", "Premium"],
        ["", 5000],
        ["TP-3", 5000],
      ],
      nextId,
    );
    expect(policies).toHaveLength(1);
    expect(errors[0]).toContain("policy number is missing");
  });
});

  let counter = 0;
  const nextId = () => `row-${++counter}`;

  it("parses comma separated rows, skipping the header", () => {
    const { rows, errors } = parseTravelImport(
      [
        "Travel Agent,Issue Date,Policy Number,Premium,Commission %",
        "Al-Haram Travel,15/12/2026,TP-10231,125,000.00,20",
        "Falcon Travel,2026-12-14,TP-10232,80000,17.5",
      ].join("\n"),
      nextId,
    );

    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      serialNumber: "1",
      travelAgentName: "Al-Haram Travel",
      policyIssueDate: "2026-12-15",
      policyNumber: "TP-10231",
      premium: "125000.00",
      commissionPercentage: "20.00",
    });
    expect(rows[1]).toMatchObject({ serialNumber: "2", premium: "80000.00" });
  });

  it("accepts tab separated pastes from Excel", () => {
    const { rows, errors } = parseTravelImport(
      "Falcon Travel\t2026-12-14\tTP-1\t50000\t17.5",
      nextId,
    );
    expect(errors).toEqual([]);
    expect(rows[0].policyNumber).toBe("TP-1");
  });

  it("reports lines that cannot be imported", () => {
    const { rows, errors } = parseTravelImport(
      ["Falcon Travel,2026-12-14,,50000,17.5", "Falcon Travel,31/02/2026,TP-9,50000,17.5"].join(
        "\n",
      ),
      nextId,
    );
    expect(rows).toHaveLength(0);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain("policy number is missing");
    expect(errors[1]).toContain("is not a readable date");
  });
