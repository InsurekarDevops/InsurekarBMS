import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_POLICY_HINT =
  "Must be at least 8 characters and include 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character.";

export interface PasswordRequirementCheck {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
}

export function checkPasswordRequirements(password: string): PasswordRequirementCheck {
  return {
    minLength: password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };
}

/**
 * Validates a password against the platform password policy.
 * Returns a clean user-facing error message if invalid, or null if valid.
 */
export function validatePassword(password: string): string | null {
  if (!password || password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must be at most ${PASSWORD_MAX_LENGTH} characters long.`;
  }

  const missing: string[] = [];
  if (!/[A-Z]/.test(password)) missing.push("1 uppercase letter");
  if (!/[a-z]/.test(password)) missing.push("1 lowercase letter");
  if (!/[0-9]/.test(password)) missing.push("1 number");
  if (!/[^A-Za-z0-9]/.test(password)) missing.push("1 special character");

  if (missing.length > 0) {
    return `Password must include at least ${missing.join(", ")}.`;
  }

  return null;
}

export const strongPasswordSchema = z.string().superRefine((val, ctx) => {
  const err = validatePassword(val);
  if (err) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Validation: ${err}`,
    });
  }
});

const KNOWN_AUTH_ERROR_CODES: Record<string, string> = {
  form_password_pwned:
    "This password has appeared in a known data breach and cannot be used. Please choose a different password.",
  form_password_not_strong_enough:
    "This password is too weak. Please choose a stronger password with mixed letters, numbers, and symbols.",
  form_password_length_too_short: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
  form_password_length_too_long: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long.`,
  form_password_no_uppercase: "Password must include at least 1 uppercase letter.",
  form_password_no_lowercase: "Password must include at least 1 lowercase letter.",
  form_password_no_number: "Password must include at least 1 number.",
  form_password_no_special_char: "Password must include at least 1 special character.",
  form_password_incorrect: "The current password you entered is incorrect.",
  form_identifier_exists: "An account with this email address already exists.",
  form_param_format_invalid: "Please enter a valid email address and password.",
  form_code_incorrect: "The verification code is incorrect. Please check and try again.",
  verification_expired: "The verification code has expired. Please request a new code.",
  too_many_requests: "Too many attempts. Please wait a moment and try again.",
};

/**
 * Converts authentication provider errors into clean, user-friendly messages
 * without exposing raw error objects, stack traces, or vendor names.
 */
export function formatAuthProviderError(err: unknown, fallback: string): string {
  const providerErr = err as {
    errors?: Array<{ code?: string; longMessage?: string; message?: string }>;
  } | null;

  const first = providerErr?.errors?.[0];
  if (first?.code && KNOWN_AUTH_ERROR_CODES[first.code]) {
    return KNOWN_AUTH_ERROR_CODES[first.code];
  }

  const rawMsg = (first?.longMessage || first?.message || "").trim();
  if (rawMsg) {
    // Never leak vendor names, stack traces, HTTP/status jargon, or raw JSON.
    const looksRaw =
      /\bclerk\b/i.test(rawMsg) ||
      /status\s*\d{3}/i.test(rawMsg) ||
      /unprocessable|bad request|internal server/i.test(rawMsg) ||
      rawMsg.includes("{") ||
      rawMsg.length > 220;
    if (!looksRaw) {
      return rawMsg;
    }
  }

  return fallback;
}
