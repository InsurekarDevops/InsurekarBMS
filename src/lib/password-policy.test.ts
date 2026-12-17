import { describe, expect, it } from "vitest";
import {
  formatAuthProviderError,
  strongPasswordSchema,
  validatePassword,
} from "./password-policy";

describe("password-policy", () => {
  it("accepts a compliant password", () => {
    expect(validatePassword("Insure@2026")).toBeNull();
    expect(strongPasswordSchema.safeParse("Insure@2026").success).toBe(true);
  });

  it("rejects passwords shorter than 8 characters", () => {
    expect(validatePassword("Aa1@567")).toContain("at least 8 characters");
  });

  it("rejects passwords missing uppercase, lowercase, number, or special character", () => {
    expect(validatePassword("insure@2026")).toContain("1 uppercase letter");
    expect(validatePassword("INSURE@2026")).toContain("1 lowercase letter");
    expect(validatePassword("Insure@abcd")).toContain("1 number");
    expect(validatePassword("Insure2026")).toContain("1 special character");
  });

  it("maps known provider codes to clean messages with no mention of Clerk", () => {
    const pwned = formatAuthProviderError(
      { errors: [{ code: "form_password_pwned", longMessage: "Clerk says pwned" }] },
      "Fallback",
    );
    expect(pwned).toContain("data breach");
    expect(pwned.toLowerCase()).not.toContain("clerk");
  });

  it("hides raw or vendor-branded provider messages behind the fallback", () => {
    const msg = formatAuthProviderError(
      { errors: [{ message: "Clerk API error: 422 Unprocessable Entity" }] },
      "Unable to update password. Please try a different password.",
    );
    expect(msg).toBe("Unable to update password. Please try a different password.");
    expect(msg.toLowerCase()).not.toContain("clerk");
  });
});
