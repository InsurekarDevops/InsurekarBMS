import { describe, expect, it } from "vitest";
import { isMissingRelation, PG_UNDEFINED_TABLE } from "./db-errors";

describe("isMissingRelation", () => {
  it("recognises the PostgreSQL undefined_table code and bare message", () => {
    expect(isMissingRelation({ code: PG_UNDEFINED_TABLE })).toBe(true);
    expect(isMissingRelation(new Error('relation "renewal_reminders" does not exist'))).toBe(true);
  });

  it("recognises the wrapped drizzle message", () => {
    const error = new Error(
      'Failed query: select * from "renewal_reminders"\n' +
        'cause: relation "renewal_reminders" does not exist',
    );
    expect(isMissingRelation(error)).toBe(true);
  });

  it("follows the cause chain", () => {
    const wrapped = { message: "outer", cause: { code: PG_UNDEFINED_TABLE } };
    expect(isMissingRelation(wrapped)).toBe(true);
  });

  it("does not swallow real query bugs", () => {
    expect(isMissingRelation(new Error('column "bogus" does not exist'))).toBe(false);
    expect(isMissingRelation({ code: "42703" })).toBe(false);
    expect(isMissingRelation(null)).toBe(false);
    expect(isMissingRelation(undefined)).toBe(false);
  });

  it("stops walking a cyclic cause chain", () => {
    const loop: { cause?: unknown } = {};
    loop.cause = loop;
    expect(isMissingRelation(loop)).toBe(false);
  });
});
