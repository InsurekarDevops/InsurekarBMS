import { z } from "zod";

/**
 * Client form schemas.
 *
 * They live in a plain module (not the `"use server"` action file) so the
 * create/edit contracts can be unit-tested without pulling the database in.
 */

export const ClientTypeSchema = z.enum(["corporate", "individual"]);

export const CreateClientSchema = z.object({
  clientType: ClientTypeSchema.default("corporate"),
  companyName: z.string().trim().min(1, "Validation: Company/Client name is required"),
  fullName: z.string().trim().optional().nullable(),
  cnic: z.string().trim().optional().nullable(),
  ntn: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  address: z.string().trim().optional().nullable(),
  city: z.string().trim().optional().nullable(),
  industry: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  renewalDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid renewal date")
    .optional()
    .nullable()
    .or(z.literal("")),
  // Point of contact — kept separate from the client's own phone/email so the
  // person we actually call is not confused with the company switchboard.
  pocName: z.string().trim().max(120).optional().nullable(),
  pocNumber: z.string().trim().max(40).optional().nullable(),
  pocEmail: z
    .string()
    .trim()
    .email("Validation: Invalid POC email")
    .max(160)
    .optional()
    .nullable()
    .or(z.literal("")),
  pocDesignation: z.string().trim().max(120).optional().nullable(),
  pocDepartment: z.string().trim().max(120).optional().nullable(),
  pocAddress: z.string().trim().max(500).optional().nullable(),
});

/**
 * Delta contract for an edit: only the fields the form touched.
 *
 * Zod keeps a field's `.default()` through `.partial()`, so deriving this from
 * the create schema injected `clientType: "corporate"` into *every* edit — an
 * individual client silently became a corporate one (and a column the form
 * never shows was rewritten on each save). The type is therefore re-declared as
 * a plain optional so an absent value stays absent.
 */
export const UpdateClientDeltaSchema = z.object({
  id: z.string().uuid("Validation: Invalid client ID"),
  changes: CreateClientSchema.omit({ clientType: true })
    .partial()
    .extend({ clientType: ClientTypeSchema.optional() }),
});

/** Only the changed fields, as accepted by `updateClientDeltaAction`. */
export type ClientDeltaChanges = z.infer<typeof UpdateClientDeltaSchema>["changes"];

/** Only changed client information is updated; ownership and deal records are never included. */
export function changedClientFields<T extends Record<string, unknown>>(before: T, after: T): Partial<T> {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => before[key] !== value)) as Partial<T>;
}
