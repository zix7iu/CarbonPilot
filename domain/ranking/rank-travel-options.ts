import { z } from "zod";
import { policyConclusionSchema } from "@/domain/policy/evaluate-policy";
import { travelModeSchema } from "@/domain/emissions/calculate-emissions";

export const RANKING_VERSION = "demo-ranking-1.0";

const policyStatusSchema = z.enum(["Compliant", "Review", "Exception"]);
const flightSegmentSchema = z.object({
  flightNumber: z.string().min(1),
  carrier: z.string().min(1),
  departureAirport: z.string().min(1),
  arrivalAirport: z.string().min(1),
  departureTime: z.string().min(1),
  arrivalTime: z.string().min(1),
  aircraft: z.string().min(1),
});
const flightServiceSchema = z.object({
  label: z.string().min(1),
  segments: flightSegmentSchema.array().min(1),
  bookingUrl: z.string().url(),
  referenceUrl: z.string().url(),
});

export const rankingCandidateSchema = z.object({
  id: z.string().min(1),
  mode: travelModeSchema,
  label: z.string().min(1),
  cost: z.number().finite().nonnegative(),
  durationMin: z.number().finite().nonnegative(),
  emissionKg: z.number().finite().nonnegative(),
  policyStatus: policyStatusSchema,
  policyChecks: policyConclusionSchema.array(),
  score: z.number().finite(),
  reason: z.string(),
  tradeoff: z.string(),
  source: z.enum(["Curated demo estimate", "Modeled demo estimate"]),
  flightService: flightServiceSchema.optional(),
});

export const rankTravelOptionsInputSchema = z.object({
  options: rankingCandidateSchema.array(),
  limit: z.number().int().min(1).max(10).default(3),
});

export const rankTravelOptionsOutputSchema = z.object({
  options: rankingCandidateSchema.array(),
  rankingVersion: z.string().min(1),
});

const STATUS_RANK: Record<z.output<typeof policyStatusSchema>, number> = {
  Compliant: 0,
  Review: 1,
  Exception: 2,
};

function normalizeLower(value: number, min: number, max: number) {
  if (max === min) return 1;
  return 1 - (value - min) / (max - min);
}

function modeComfort(mode: z.output<typeof travelModeSchema>) {
  return mode === "business" ? 1 : mode === "train" ? 0.8 : mode === "economy" ? 0.55 : 0.45;
}

export function rankTravelOptions(
  rawInput: z.input<typeof rankTravelOptionsInputSchema>,
): z.output<typeof rankTravelOptionsOutputSchema> {
  const input = rankTravelOptionsInputSchema.parse(rawInput);
  if (input.options.length === 0) {
    return rankTravelOptionsOutputSchema.parse({ options: [], rankingVersion: RANKING_VERSION });
  }

  const costs = input.options.map((option) => option.cost);
  const emissions = input.options.map((option) => option.emissionKg);
  const durations = input.options.map((option) => option.durationMin);
  const scored = input.options.map((option) => {
    const compliance = option.policyStatus === "Compliant" ? 1 : option.policyStatus === "Review" ? 0.45 : 0;
    const score =
      35 * compliance +
      25 * normalizeLower(option.emissionKg, Math.min(...emissions), Math.max(...emissions)) +
      20 * normalizeLower(option.cost, Math.min(...costs), Math.max(...costs)) +
      15 * normalizeLower(option.durationMin, Math.min(...durations), Math.max(...durations)) +
      5 * modeComfort(option.mode);
    return { ...option, score: Number(score.toFixed(1)) };
  });

  const options = scored
    .sort((left, right) => {
      const statusDelta = STATUS_RANK[left.policyStatus] - STATUS_RANK[right.policyStatus];
      return statusDelta || right.score - left.score || left.emissionKg - right.emissionKg;
    })
    .slice(0, input.limit);

  return rankTravelOptionsOutputSchema.parse({ options, rankingVersion: RANKING_VERSION });
}
