import { z } from "zod";

export const tripPurposeSchema = z.enum([
  "Customer meeting",
  "Conference",
  "Partner visit",
  "Internal",
  "Enablement",
]);

export const tripIntentSchema = z.object({
  origin: z.string().min(1),
  destination: z.string().min(1),
  departureDate: z.string(),
  arriveBy: z.string(),
  purpose: tripPurposeSchema,
  budget: z.number().nonnegative(),
  travelers: z.number().int().min(1).max(20),
  preferredMode: z.enum(["train", "flight", "virtual", "car"]).nullable().default(null),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).nullable().default(null),
});

export const currencyCodeSchema = z.enum(["USD", "CNY", "EUR", "GBP", "JPY", "AUD", "SGD", "CAD"]);
export const budgetScopeSchema = z.enum(["total", "per_traveler"]);

export const parsedIntentSchema = z.object({
  origin: z.string().nullable(),
  destination: z.string().nullable(),
  departureDate: z.string().nullable(),
  arriveBy: z.string().nullable(),
  purpose: tripPurposeSchema.nullable(),
  budgetAmount: z.number().nonnegative().nullable(),
  budgetCurrency: currencyCodeSchema.nullable(),
  budgetScope: budgetScopeSchema.nullable(),
  travelers: z.number().int().min(1).max(20).nullable(),
  preferredMode: z.enum(["train", "flight", "virtual", "car"]).nullable(),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).nullable(),
  clarification: z.string().max(180).nullable(),
});

export const approvalSummarySchema = z.object({
  summary: z.string().max(520),
});

export const recommendationExplanationSchema = z.object({
  explanation: z.string().max(520),
});

export const copilotRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("parseIntent"), input: z.string().min(1).max(800) }),
  z.object({
    action: z.literal("approvalSummary"),
    input: z.string().min(1).max(800),
  }),
  z.object({
    action: z.literal("recommendationExplanation"),
    input: z.string().min(1).max(800),
  }),
]);
