# Calculation Metrics: Old Lovable CRM/BMS vs New Next.js BMS

**Purpose:** Client confirmation of all calculation differences before sign-off.  
**Old reference:** `Lovable BMS/` (old CRM/BMS, read-only production reference).  
**New reference:** current Next.js BMS.  
**Date:** 2026-12-23

---

## 1. Per-Deal Premium & Commission Formula

This is the formula the client sent and confirmed. **The new app matches this formula.** The old CRM matched it except for the B2B Commission sign (see §1.1).

### Fields (inputs)

| Field | Type | Notes |
|---|---|---|
| Gross Premium | PKR | Clamped to `>= 0` |
| Net Premium | PKR | Manually entered, independent of Gross; clamped to `>= 0` |
| Commission Percentage | % | Clamped to `>= 0` |
| Marketing Budget Percentage | % | Clamped to `>= 0` |
| Loading | PKR | Clamped to `>= 0` |
| B2B Commission | PKR | Clamped to `>= 0` |
| Base Percentage | % | Configurable; default `13` |

### Auto calculations

| Metric | Formula | Old CRM | New BMS |
|---|---|---|---|
| Commission Before Tax | `Commission % × Gross Premium ÷ 100` | Same | Same |
| Commission Tax | `Commission Before Tax × 17%` | Same | Same (fixed 17%) |
| Commission After Tax | `Commission Before Tax − Commission Tax` | Same | Same |
| Marketing Before Tax | `Marketing % × Gross Premium ÷ 100` | Same | Same |
| Marketing Tax | `Marketing Before Tax × 9%` | Same | Same (fixed 9%) |
| Marketing After Tax | `Marketing Before Tax − Marketing Tax` | Same | Same |
| **Total Income** | `Commission After Tax + Marketing After Tax + Loading + B2B Commission` | **Subtracted B2B** (`… + Loading − B2B`) | **Adds B2B** (`… + Loading + B2B`) |
| Income Percentage | `(Total Income ÷ Gross Premium) × 100` | Same | Same |
| Tagged Premium Percentage | `(Income Percentage ÷ Base Percentage) × 100` | Same | Same |
| Tagged Premium | If Tagged Premium % `< 100`: `(Tagged Premium % ÷ 100) × Gross Premium`; else `Gross Premium` | Same | Same |

### 1.1 B2B Commission sign — **CONFIRMED (ADD)**

- Client confirmed: use the formula with **B2B Commission added as an option** in Total Income, not subtracted.
- Confirmed formula: **Total Income = Commission After Tax + Marketing Budget After Tax + Loading + B2B Commission**.
- New BMS: **adds** B2B Commission (matches the confirmed formula; migration `0046_deal_formula_additive_b2b.sql`).
- Old CRM: **subtracted** B2B Commission (`commission_after_tax + marketing_after_tax + loading − b2b_commission`).
- Impact: every deal with B2B Commission > 0 has a different Total Income, Income %, Tagged %, and Tagged Premium between old and new.

### 1.2 Tagged Premium percentage-to-amount conversion — **CONFIRM INTERPRETATION**

The client sheet writes `Tagged Premium = Tagged Premium Percentage × Gross Premium`.  
Taken literally that would be 100× too large (e.g. 50% × gross = 50 × gross). Both old and new apps implement the standard percentage form:

> `Tagged Premium = (Tagged Premium Percentage ÷ 100) × Gross Premium` when % `< 100`, otherwise `Gross Premium`.

The new app matches the old app on this point; please confirm the client agrees with the `/100` interpretation.

---

## 2. Observed Data Snapshot (at time of audit)

These figures are for reference only and may change as deals are updated.

| Metric | Old CRM/BMS | New BMS (stored) | New BMS (dashboard recognised Won) |
|---|---|---|---|
| Tagged Premium total | 49,598,079.59 | 49,958,286.04 | 44,627,703 |
| Total Income total | 7,350,420.24 | 7,544,640.85 | 6,903,644 |

Reasons for differences:
1. Newer data/updated records in the target database.
2. Additive B2B Commission in new formula vs subtractive in old.
3. Paid-instalment recognition in new dashboard vs full stored values in old.

---

## 3. Items Requiring Client Confirmation

> **Confirmed:** B2B Commission is **added** to Total Income as an option, not subtracted (see §1.1).

1. **Tagged Premium conversion:** confirm `(Tagged Premium % ÷ 100) × Gross Premium` for `% < 100`, else Gross Premium.
2. **Instalment recognition:** should income and tagged premium count only paid instalments (`paidRatio`) across dashboard, deals, analytics and HRMS, or full deal value? New BMS currently uses paid ratio.
3. **Dashboard KPI scope:** should Gross/Net/Tagged KPIs show Won deals only (new) or all non-lost deals (old)?
4. **Pending Commission (Income page):** old used `Total Income × 35%`; new sums recognised income of non-Won active deals. Confirm which is required.
5. **Rounding rule:** confirm component-wise 2dp rounding (new) vs full-precision rounding at end (old).
6. **Tax rates:** confirm fixed 17% commission tax and 9% marketing tax (both old and new use these).
7. **Base Percentage:** confirm default 13% and whether it remains configurable per deal / app setting.
8. **Dashboard period date rule:** confirm which date should assign an instalment deal to a month (creation date, payment receive date, or each paid instalment's paid date).
