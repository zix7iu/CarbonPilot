import { z } from "zod";
import { calculateEmissions } from "@/domain/emissions/calculate-emissions";
import { rankingCandidateSchema } from "@/domain/ranking/rank-travel-options";
import { findRoute, generateOptions } from "@/lib/trip-engine";
import type { Employee, TripIntent } from "@/lib/types";

export const budgetSnapshotSchema = z.object({
  remainingFinancialBudget: z.number().finite().nonnegative().nullable(),
  remainingCarbonBudgetKg: z.number().finite().nonnegative().nullable(),
  budgetAsOf: z.iso.date().nullable(), dataStatus: z.enum(["current", "missing", "stale"]),
});
export const travelOptionResultSchema = z.object({
  options: z.array(rankingCandidateSchema), origin: z.string().min(1), destination: z.string().min(1),
  regionType: z.enum(["domestic", "regional", "intercontinental"]),
  distanceKm: z.number().finite().nonnegative(), railDoorToDoorMinutes: z.number().finite().nonnegative().nullable(),
  flightDurationMinutes: z.number().finite().nonnegative().nullable(), sourceStatus: z.enum(["curated", "modeled", "fixture"]),
  hasLowerCarbonAlternative: z.boolean(),
  preferredMode: z.enum(["train", "flight", "virtual", "car"]).nullable(),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).nullable(),
});
export const emissionsRequestSchema = z.object({
  optionId: z.string().min(1), distanceKm: z.number().finite().nonnegative(),
  mode: z.enum(["train", "economy", "business", "virtual"]), travelers: z.number().int().min(1).max(20),
  suppliedEmissionsKg: z.number().finite().nonnegative().optional(),
});
export const emissionsResultSchema = z.object({ optionId: z.string().min(1), emissionsKg: z.number().finite().nonnegative(), sourceStatus: z.enum(["calculated", "fixture"]), factorVersion: z.string().min(1) });

export interface ToolProvider {
  readonly kind: "product" | "evaluation_fixture";
  travelOptionProvider(intent: TripIntent, employee: Employee, now: Date): Promise<z.output<typeof travelOptionResultSchema>>;
  budgetProvider(intent: TripIntent, employee: Employee, now: Date): Promise<z.output<typeof budgetSnapshotSchema>>;
  emissionsCalculator(input: z.input<typeof emissionsRequestSchema>): Promise<z.output<typeof emissionsResultSchema>>;
  clock(): Date;
}

export function createDefaultToolProvider(now?: Date): ToolProvider {
  return {
    kind: "product",
    async travelOptionProvider(intent, employee, runNow) {
      const route = findRoute(intent.origin, intent.destination);
      if (!route) throw new Error("No supported deterministic route was found.");
      const options = generateOptions(intent, employee, runNow);
      return travelOptionResultSchema.parse({
        options, origin: route.origin, destination: route.destination, regionType: route.regionType, distanceKm: route.distanceKm,
        railDoorToDoorMinutes: route.options.find((item) => item.mode === "train")?.durationMin ?? null,
        flightDurationMinutes: route.flightDurationMin, sourceStatus: route.estimateType === "modeled" ? "modeled" : "curated",
        hasLowerCarbonAlternative: options.some((item) => item.emissionKg < (options[0]?.emissionKg ?? Infinity)),
        preferredMode: intent.preferredMode ?? null, cabinClass: intent.cabinClass ?? null,
      });
    },
    async budgetProvider(intent, employee, runNow) {
      return budgetSnapshotSchema.parse({
        remainingFinancialBudget: intent.budget,
        remainingCarbonBudgetKg: Math.max(0, employee.annualBudgetKg - employee.usedKg - employee.committedKg),
        budgetAsOf: runNow.toISOString().slice(0, 10), dataStatus: "current",
      });
    },
    async emissionsCalculator(raw) {
      const input = emissionsRequestSchema.parse(raw);
      const result = calculateEmissions({ distanceKm: input.distanceKm, mode: input.mode, travelers: input.travelers });
      return emissionsResultSchema.parse({ optionId: input.optionId, emissionsKg: result.emissionsKg, sourceStatus: "calculated", factorVersion: result.factorVersion });
    },
    clock: () => now ? new Date(now) : new Date(),
  };
}
