import { z } from "zod";
import { moneyField } from "@/lib/money-validation";

export const CreateUnderwritingRequestSchema = z.object({
  clientId: z.string().uuid("Validation: Invalid client ID"),
  insuranceClass: z.enum([
    "motor",
    "health",
    "life",
    "fire",
    "marine",
    "engineering",
    "liability",
    "guarantee",
    "misc",
    "other",
  ]),
  product: z.string().trim().min(1, "Validation: Product name required"),
  estimatedPremium: moneyField("Estimated Premium"),
  agentId: z.string().uuid("Validation: Invalid agent ID").optional(),
});

export type CreateUnderwritingRequestInput = z.input<typeof CreateUnderwritingRequestSchema>;
