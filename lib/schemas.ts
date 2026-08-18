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
});

export const parsedIntentSchema = z.object({
  origin: z.string().nullable(),
  destination: z.string().nullable(),
  departureDate: z.string().nullable(),
  arriveBy: z.string().nullable(),
  purpose: tripPurposeSchema.nullable(),
  budget: z.number().nonnegative().nullable(),
  travelers: z.number().int().min(1).max(20).nullable(),
  note: z.string().max(180),
});

export const approvalSummarySchema = z.object({
  summary: z.string().max(520),
});

export const copilotRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("parseIntent"), input: z.string().min(1).max(800) }),
  z.object({
    action: z.literal("approvalSummary"),
    input: z.string().min(1).max(800),
  }),
]);
