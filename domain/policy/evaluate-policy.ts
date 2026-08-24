import { z } from "zod";
import policiesData from "@/data/policies.json";
import { checkCarbonBudget } from "@/domain/budget/check-carbon-budget";
import { travelModeSchema } from "@/domain/emissions/calculate-emissions";

const policyCatalogEntrySchema = z.object({
  id: z.string().min(1),
  version: z.string().min(1),
  label: z.string().min(1),
  citation: z.string().min(1),
});

const policyCatalog = policyCatalogEntrySchema.array().parse(policiesData);
const policyById = new Map(policyCatalog.map((policy) => [policy.id, policy]));

const regionTypeSchema = z.enum(["domestic", "regional", "intercontinental"]);
const policyStatusSchema = z.enum(["Compliant", "Review", "Exception"]);
const tripPurposeSchema = z.enum([
  "Customer meeting",
  "Conference",
  "Partner visit",
  "Internal",
  "Enablement",
]);

const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}, "Invalid calendar date");

const policyRouteOptionSchema = z.object({
  mode: travelModeSchema,
  durationMin: z.number().finite().nonnegative(),
  earliestArrival: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
});

export const evaluatePolicyInputSchema = z.object({
  route: z.object({
    regionType: regionTypeSchema,
    flightDurationMin: z.number().finite().nonnegative(),
    estimateType: z.enum(["curated", "modeled"]).optional(),
    options: policyRouteOptionSchema.array(),
  }),
  intent: z.object({
    departureDate: localDateSchema,
    arriveBy: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    purpose: tripPurposeSchema,
  }),
  mode: travelModeSchema,
  emissionsKg: z.number().finite().nonnegative(),
  employee: z.object({
    annualBudgetKg: z.number().finite().positive(),
    usedKg: z.number().finite().nonnegative(),
    committedKg: z.number().finite().nonnegative(),
  }),
  now: z.string().datetime({ offset: true }),
});

export const policyConclusionSchema = z.object({
  policyId: z.string().min(1),
  version: z.string().min(1),
  matchedRule: z.string().min(1),
  reason: z.string().min(1),
  ruleId: z.string().min(1),
  label: z.string().min(1),
  status: policyStatusSchema,
  detail: z.string().min(1),
});

export const evaluatePolicyOutputSchema = z.object({
  conclusions: policyConclusionSchema.array(),
  overallStatus: policyStatusSchema,
  policyCatalogVersion: z.string().min(1),
});

const STATUS_RANK: Record<z.output<typeof policyStatusSchema>, number> = {
  Compliant: 0,
  Review: 1,
  Exception: 2,
};

function policyMeta(policyId: string) {
  const policy = policyById.get(policyId);
  if (!policy) throw new Error(`Policy catalog is missing ${policyId}.`);
  return policy;
}

function conclusion(
  policyId: string,
  status: z.output<typeof policyStatusSchema>,
  matchedRule: string,
  reason: string,
): z.output<typeof policyConclusionSchema> {
  const policy = policyMeta(policyId);
  return policyConclusionSchema.parse({
    policyId,
    version: policy.version,
    matchedRule,
    reason,
    ruleId: policyId,
    label: policy.label,
    status,
    detail: reason,
  });
}

function daysUntil(departureDate: string, nowIso: string) {
  const departure = new Date(`${departureDate}T12:00:00`);
  if (Number.isNaN(departure.getTime())) throw new Error("Invalid departure date.");
  const now = new Date(nowIso);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.ceil((departure.getTime() - start.getTime()) / 86_400_000);
}

export function evaluatePolicy(
  rawInput: z.input<typeof evaluatePolicyInputSchema>,
): z.output<typeof evaluatePolicyOutputSchema> {
  const input = evaluatePolicyInputSchema.parse(rawInput);
  const conclusions: z.output<typeof policyConclusionSchema>[] = [];
  const requiredDays = input.route.regionType === "intercontinental"
    ? 21
    : input.route.regionType === "regional"
      ? 14
      : 7;
  const noticeDays = daysUntil(input.intent.departureDate, input.now);
  const noticeCompliant = noticeDays >= requiredDays;
  conclusions.push(conclusion(
    "advance-booking",
    noticeCompliant ? "Compliant" : "Review",
    `noticeDays ${noticeCompliant ? ">=" : "<"} requiredDays (${requiredDays})`,
    noticeCompliant
      ? `${noticeDays} days' notice meets the ${requiredDays}-day requirement.`
      : `${Math.max(0, noticeDays)} days' notice is below the ${requiredDays}-day requirement.`,
  ));

  if (input.mode === "business") {
    const permitted = input.route.flightDurationMin >= 720;
    conclusions.push(conclusion(
      "cabin-class",
      permitted ? "Compliant" : "Exception",
      `flightDurationMin ${permitted ? ">=" : "<"} 720 for business cabin`,
      permitted
        ? "Flight duration is at least 12 hours, so business cabin is permitted."
        : "Business cabin is an exception for flights under 12 hours.",
    ));
  }

  const feasibleRail = input.route.options.find(
    (option) => option.mode === "train" &&
      option.durationMin <= 270 &&
      (!option.earliestArrival || option.earliestArrival <= input.intent.arriveBy),
  );
  if ((input.mode === "economy" || input.mode === "business") && feasibleRail) {
    conclusions.push(conclusion(
      "rail-first",
      "Review",
      "railDurationMin <= 270 and railArrival <= requestedArrival",
      "A rail option under 4.5 hours meets the requested arrival time.",
    ));
  }

  if (input.intent.purpose === "Internal" || input.intent.purpose === "Enablement") {
    const virtualSelected = input.mode === "virtual";
    conclusions.push(conclusion(
      "internal-travel",
      virtualSelected ? "Compliant" : "Review",
      `purpose is ${input.intent.purpose}; mode is ${input.mode}`,
      virtualSelected
        ? "Virtual meeting satisfies the internal travel preference."
        : "Internal and Enablement travel should consider a virtual meeting first.",
    ));
  }

  if (input.route.estimateType === "modeled" && input.mode !== "virtual") {
    conclusions.push(conclusion(
      "schedule-verification",
      "Review",
      "estimateType is modeled and mode is not virtual",
      "This modeled route has no live schedule connection; verify availability and timings before booking.",
    ));
  }

  const budget = checkCarbonBudget({
    annualBudgetKg: input.employee.annualBudgetKg,
    usedKg: input.employee.usedKg,
    committedKg: input.employee.committedKg,
    additionalKg: input.emissionsKg,
  });
  conclusions.push(conclusion(
    "carbon-budget",
    budget.exceeded ? "Review" : "Compliant",
    `remainingKg ${budget.exceeded ? "<" : ">="} 0`,
    budget.exceeded
      ? `This trip exceeds the annual budget by ${Math.abs(Math.round(budget.remainingKg)).toLocaleString("en-US")} kg CO₂e.`
      : `${Math.round(budget.remainingKg).toLocaleString("en-US")} kg CO₂e remains after this trip.`,
  ));

  return evaluatePolicyOutputSchema.parse({
    conclusions,
    overallStatus: conclusions.reduce<z.output<typeof policyStatusSchema>>(
      (worst, item) => STATUS_RANK[item.status] > STATUS_RANK[worst] ? item.status : worst,
      "Compliant",
    ),
    policyCatalogVersion: policyCatalog.map((policy) => `${policy.id}@${policy.version}`).join("|"),
  });
}
