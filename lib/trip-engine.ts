import employeesData from "@/data/employees.json";
import fxRatesData from "@/data/fx-rates.json";
import routesData from "@/data/routes.json";
import citiesData from "@/data/cities.json";
import type {
  City,
  DemoRoute,
  Employee,
  PolicyCheck,
  PolicyStatus,
  TravelMode,
  TravelOption,
  TripIntent,
} from "@/lib/types";

export const EMPLOYEES = employeesData as Employee[];
export const ROUTES = routesData as DemoRoute[];
export const CITIES = citiesData as City[];

export type SupportedCurrency = keyof typeof fxRatesData.ratesToUsd;
export type BudgetScope = "total" | "per_traveler";

export const DEMO_FX = fxRatesData as {
  baseCurrency: "USD";
  version: string;
  label: string;
  ratesToUsd: Record<SupportedCurrency, number>;
};

const EMISSION_FACTORS_KG_PER_PKM: Record<Exclude<TravelMode, "virtual">, number> = {
  train: 0.014,
  economy: 0.132,
  business: 0.132 * 2.9,
};

const MODE_LABELS: Record<TravelMode, string> = {
  train: "Train",
  economy: "Economy flight",
  business: "Business flight",
  virtual: "Virtual meeting",
};

const STATUS_RANK: Record<PolicyStatus, number> = {
  Compliant: 0,
  Review: 1,
  Exception: 2,
};

export function findCuratedRoute(origin: string, destination: string) {
  return ROUTES.find(
    (route) =>
      route.origin.toLowerCase() === origin.toLowerCase() &&
      route.destination.toLowerCase() === destination.toLowerCase(),
  );
}

function toRadians(value: number) {
  return value * (Math.PI / 180);
}

function greatCircleDistanceKm(origin: City, destination: City) {
  const earthRadiusKm = 6_371;
  const latitudeDelta = toRadians(destination.latitude - origin.latitude);
  const longitudeDelta = toRadians(destination.longitude - origin.longitude);
  const startLatitude = toRadians(origin.latitude);
  const endLatitude = toRadians(destination.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(startLatitude) * Math.cos(endLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return Math.round(earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine)));
}

function roundToFive(value: number) {
  return Math.round(value / 5) * 5;
}

const MODELED_RAIL_CORRIDORS = new Set([
  "london|paris", "paris|london", "new york|boston", "boston|new york",
  "tokyo|osaka", "osaka|tokyo", "amsterdam|brussels", "brussels|amsterdam",
]);

function createModeledRoute(originName: string, destinationName: string): DemoRoute | undefined {
  const origin = CITIES.find((city) => city.name.toLowerCase() === originName.toLowerCase());
  const destination = CITIES.find((city) => city.name.toLowerCase() === destinationName.toLowerCase());
  if (!origin || !destination || origin.id === destination.id) return undefined;

  const distanceKm = greatCircleDistanceKm(origin, destination);
  const regionType = origin.countryCode === destination.countryCode
    ? "domestic"
    : origin.region === destination.region
      ? "regional"
      : "intercontinental";
  const flightDurationMin = Math.max(60, Math.round((distanceKm / 800) * 60 + 30));
  const airportTimeMin = regionType === "domestic" ? 150 : regionType === "regional" ? 180 : 240;
  const economyPrice = roundToFive(
    regionType === "domestic"
      ? 80 + distanceKm * 0.18
      : regionType === "regional"
        ? 110 + distanceKm * 0.12
        : 450 + distanceKm * 0.075,
  );
  const options: DemoRoute["options"] = [
    { mode: "economy", basePrice: economyPrice, durationMin: flightDurationMin + airportTimeMin },
    {
      mode: "business",
      basePrice: roundToFive(economyPrice * (regionType === "intercontinental" ? 3.6 : 2.8)),
      durationMin: flightDurationMin + airportTimeMin - 15,
    },
  ];
  if (MODELED_RAIL_CORRIDORS.has(`${origin.name.toLowerCase()}|${destination.name.toLowerCase()}`)) {
    options.unshift({
      mode: "train",
      basePrice: roundToFive(45 + distanceKm * 0.28),
      durationMin: Math.max(90, Math.round((distanceKm / 150) * 60 + 45)),
    });
  }

  return {
    id: `modeled-${origin.id}-${destination.id}`,
    origin: origin.name,
    destination: destination.name,
    originCountry: origin.country,
    destinationCountry: destination.country,
    currency: "USD",
    distanceKm,
    regionType,
    flightDurationMin,
    estimateType: "modeled",
    options,
  };
}

export function findRoute(origin: string, destination: string) {
  return findCuratedRoute(origin, destination) ?? createModeledRoute(origin, destination);
}

export function calculateEmissionKg(
  route: DemoRoute,
  mode: TravelMode,
  travelers: number,
) {
  if (mode === "virtual") return Number((0.2 * travelers).toFixed(1));
  return Number(
    (route.distanceKm * EMISSION_FACTORS_KG_PER_PKM[mode] * travelers).toFixed(1),
  );
}

export function calculateBudget(employee: Employee, additionalKg = 0) {
  const usedAndCommitted = employee.usedKg + employee.committedKg;
  return {
    annualKg: employee.annualBudgetKg,
    usedKg: employee.usedKg,
    committedKg: employee.committedKg,
    remainingKg: employee.annualBudgetKg - usedAndCommitted - additionalKg,
    utilization: Math.min(
      100,
      ((usedAndCommitted + additionalKg) / employee.annualBudgetKg) * 100,
    ),
  };
}

function daysUntil(date: string, now = new Date()) {
  const departure = new Date(`${date}T12:00:00`);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.ceil((departure.getTime() - start.getTime()) / 86_400_000);
}

function maxStatus(checks: PolicyCheck[]): PolicyStatus {
  return checks.reduce<PolicyStatus>(
    (worst, check) =>
      STATUS_RANK[check.status] > STATUS_RANK[worst] ? check.status : worst,
    "Compliant",
  );
}

export function evaluatePolicies(
  route: DemoRoute,
  intent: TripIntent,
  mode: TravelMode,
  emissionKg: number,
  employee: Employee,
  now = new Date(),
): PolicyCheck[] {
  const checks: PolicyCheck[] = [];
  const requiredDays =
    route.regionType === "intercontinental" ? 21 : route.regionType === "regional" ? 14 : 7;
  const noticeDays = daysUntil(intent.departureDate, now);
  checks.push({
    ruleId: "advance-booking",
    label: "Advance booking",
    status: noticeDays >= requiredDays ? "Compliant" : "Review",
    detail:
      noticeDays >= requiredDays
        ? `${noticeDays} days' notice meets the ${requiredDays}-day requirement.`
        : `${Math.max(0, noticeDays)} days' notice is below the ${requiredDays}-day requirement.`,
  });

  if (mode === "business") {
    checks.push({
      ruleId: "cabin-class",
      label: "Cabin class",
      status: route.flightDurationMin < 720 ? "Exception" : "Compliant",
      detail:
        route.flightDurationMin < 720
          ? "Business cabin is an exception for flights under 12 hours."
          : "Flight duration is at least 12 hours, so business cabin is permitted.",
    });
  }

  const feasibleRail = route.options.find(
    (option) =>
      option.mode === "train" &&
      option.durationMin <= 270 &&
      (!option.earliestArrival || option.earliestArrival <= intent.arriveBy),
  );
  if ((mode === "economy" || mode === "business") && feasibleRail) {
    checks.push({
      ruleId: "rail-first",
      label: "Rail first",
      status: "Review",
      detail: "A rail option under 4.5 hours meets the requested arrival time.",
    });
  }

  if (intent.purpose === "Internal" || intent.purpose === "Enablement") {
    checks.push({
      ruleId: "internal-travel",
      label: "Internal travel",
      status: mode === "virtual" ? "Compliant" : "Review",
      detail:
        mode === "virtual"
          ? "Virtual meeting satisfies the internal travel preference."
          : "Internal and Enablement travel should consider a virtual meeting first.",
    });
  }

  if (route.estimateType === "modeled" && mode !== "virtual") {
    checks.push({
      ruleId: "schedule-verification",
      label: "Schedule verification",
      status: "Review",
      detail: "This modeled route has no live schedule connection; verify availability and timings before booking.",
    });
  }

  const budget = calculateBudget(employee, emissionKg);
  checks.push({
    ruleId: "carbon-budget",
    label: "Carbon budget",
    status: budget.remainingKg >= 0 ? "Compliant" : "Review",
    detail:
      budget.remainingKg >= 0
        ? `${Math.round(budget.remainingKg).toLocaleString()} kg CO₂e remains after this trip.`
        : `This trip exceeds the annual budget by ${Math.abs(Math.round(budget.remainingKg)).toLocaleString()} kg CO₂e.`,
  });
  return checks;
}

function normalizeLower(value: number, min: number, max: number) {
  if (max === min) return 1;
  return 1 - (value - min) / (max - min);
}

function modeComfort(mode: TravelMode) {
  return mode === "business" ? 1 : mode === "train" ? 0.8 : mode === "economy" ? 0.55 : 0.45;
}

export function generateOptions(
  intent: TripIntent,
  employee: Employee,
  now = new Date(),
): TravelOption[] {
  const route = findRoute(intent.origin, intent.destination);
  if (!route) return [];

  const estimates = [...route.options];
  if (intent.purpose === "Internal" || intent.purpose === "Enablement") {
    estimates.unshift({ mode: "virtual", basePrice: 0, durationMin: 45, earliestArrival: "00:00" });
  }

  let feasible = estimates.filter(
    (estimate) =>
      (!estimate.earliestArrival || estimate.earliestArrival <= intent.arriveBy) &&
      (intent.budget <= 0 || estimate.basePrice * intent.travelers <= intent.budget * 1.2),
  );
  if (feasible.length < 2) {
    feasible = estimates.filter((estimate) => !estimate.earliestArrival || estimate.earliestArrival <= intent.arriveBy);
  }

  const rough = feasible.map((estimate) => {
    const cost = estimate.basePrice * intent.travelers;
    const emissionKg = calculateEmissionKg(route, estimate.mode, intent.travelers);
    const policyChecks = evaluatePolicies(route, intent, estimate.mode, emissionKg, employee, now);
    return {
      id: `${route.id}-${estimate.mode}`,
      mode: estimate.mode,
      label: MODE_LABELS[estimate.mode],
      cost,
      durationMin: estimate.durationMin,
      emissionKg,
      policyStatus: maxStatus(policyChecks),
      policyChecks,
      score: 0,
      reason: "",
      tradeoff: "",
      source: route.estimateType === "modeled" ? "Modeled demo estimate" as const : "Curated demo estimate" as const,
      flightService:
        (estimate.mode === "economy" || estimate.mode === "business") && route.estimateType !== "modeled"
          ? route.exampleFlight
          : undefined,
    };
  });

  const costs = rough.map((item) => item.cost);
  const emissions = rough.map((item) => item.emissionKg);
  const durations = rough.map((item) => item.durationMin);
  const scored = rough.map((item) => {
    const compliance = item.policyStatus === "Compliant" ? 1 : item.policyStatus === "Review" ? 0.45 : 0;
    const score =
      35 * compliance +
      25 * normalizeLower(item.emissionKg, Math.min(...emissions), Math.max(...emissions)) +
      20 * normalizeLower(item.cost, Math.min(...costs), Math.max(...costs)) +
      15 * normalizeLower(item.durationMin, Math.min(...durations), Math.max(...durations)) +
      5 * modeComfort(item.mode);
    return { ...item, score: Number(score.toFixed(1)) };
  });

  return scored
    .sort((a, b) => {
      const statusDelta = STATUS_RANK[a.policyStatus] - STATUS_RANK[b.policyStatus];
      return statusDelta || b.score - a.score || a.emissionKg - b.emissionKg;
    })
    .slice(0, 3)
    .map((item, index, options) => {
      const fastest = Math.min(...options.map((option) => option.durationMin));
      const cheapest = Math.min(...options.map((option) => option.cost));
      const lowest = Math.min(...options.map((option) => option.emissionKg));
      const reason =
        item.emissionKg === lowest
          ? `Lowest-carbon feasible option; ${Math.round(Math.max(...options.map((option) => option.emissionKg)) - item.emissionKg)} kg CO₂e below the highest option.`
          : item.cost === cheapest
            ? "Lowest-cost feasible option with policy trade-offs shown below."
            : "Balances policy fit, emissions, cost and door-to-door time.";
      const tradeoff =
        item.durationMin > fastest
          ? `${item.durationMin - fastest} min slower than the fastest option.`
          : item.cost > cheapest
            ? `$${item.cost - cheapest} more than the lowest-cost option.`
            : index === 0
              ? "No material cost or time penalty versus the alternatives."
              : "Higher emissions than the lowest-carbon option.";
      return { ...item, reason, tradeoff };
    });
}

function formatLocalDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function editDistance(left: string, right: string) {
  const rows = Array.from({ length: left.length + 1 }, (_, index) => [index]);
  rows[0] = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      rows[row][column] = Math.min(
        rows[row - 1][column] + 1,
        rows[row][column - 1] + 1,
        rows[row - 1][column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
  }
  return rows[left.length][right.length];
}

export function canonicalizeSupportedCity(value: string | null) {
  if (!value) return null;
  const aliasKey = value.toLowerCase().replace(/[^a-z]/g, "");
  const aliases: Record<string, string> = {
    lhr: "London", london: "London",
    cdg: "Paris", paris: "Paris",
    ber: "Berlin", berlin: "Berlin",
    mad: "Madrid", madrid: "Madrid",
    nyc: "New York", jfk: "New York", ewr: "New York", newyork: "New York",
    bos: "Boston", boston: "Boston",
    sin: "Singapore", singapore: "Singapore",
    hnd: "Tokyo", nrt: "Tokyo", tokyo: "Tokyo",
    kix: "Osaka", itm: "Osaka", osaka: "Osaka",
    syd: "Sydney", sydney: "Sydney",
    fra: "Frankfurt", frankfurt: "Frankfurt",
    pek: "Beijing", pkx: "Beijing", beijing: "Beijing",
    ams: "Amsterdam", amsterdam: "Amsterdam",
    bru: "Brussels", brussels: "Brussels",
    sfo: "San Francisco", sanfrancisco: "San Francisco",
    lax: "Los Angeles", losangeles: "Los Angeles",
  };
  const alias = aliases[aliasKey];
  if (alias && CITIES.some((city) => city.name === alias)) return alias;
  const cities = CITIES.map((city) => city.name);
  const normalized = value.toLowerCase().replace(/[^a-z\s]/g, "").replace(/\s+/g, " ").trim();
  const ranked = cities
    .map((city) => ({ city, distance: editDistance(normalized, city.toLowerCase()) }))
    .sort((a, b) => a.distance - b.distance);
  const best = ranked[0];
  if (!best || (ranked[1]?.distance === best.distance && best.distance > 0)) return null;
  return best.distance <= Math.max(1, Math.ceil(best.city.length * 0.3)) ? best.city : null;
}

export interface ExtractedBudget {
  amount: number | null;
  currency: SupportedCurrency | null;
  scope: BudgetScope | null;
  travelers: number | null;
}

export function normalizeBudgetToUsd(extracted: ExtractedBudget) {
  if (extracted.amount === null) return { budget: null, explanation: null };
  const currency = extracted.currency ?? "USD";
  const scope = extracted.scope ?? "total";
  if (scope === "per_traveler" && extracted.travelers === null) {
    return {
      budget: null,
      explanation: `${currency} ${extracted.amount.toLocaleString()} per traveler recognized; add the number of travelers to calculate the total budget.`,
    };
  }
  const travelers = scope === "per_traveler" ? extracted.travelers ?? 1 : 1;
  const rate = DEMO_FX.ratesToUsd[currency];
  const budget = Math.round(extracted.amount * travelers * rate);
  const parts = [`${currency} ${extracted.amount.toLocaleString()}`];
  if (scope === "per_traveler") parts.push(`per traveler × ${travelers}`);
  if (currency !== "USD") parts.push(`× ${rate} demo FX`);
  return {
    budget,
    explanation: `${parts.join(" ")} = USD ${budget.toLocaleString()} total (${DEMO_FX.version}).`,
  };
}

function parseBudgetMention(input: string): Omit<ExtractedBudget, "travelers"> {
  const normalized = input.toLowerCase().replaceAll(",", "");
  const currencyPatterns: Array<[SupportedCurrency, RegExp[]]> = [
    ["CNY", [/(?:rmb|cny|yuan|人民币|元)\s*([\d.]+)\s*(k|thousand|万)?/i, /([\d.]+)\s*(k|thousand|万)?\s*(?:rmb|cny|yuan|人民币|元)/i]],
    ["EUR", [/(?:€|eur|euros?)\s*([\d.]+)\s*(k|thousand)?/i, /([\d.]+)\s*(k|thousand)?\s*(?:eur|euros?)/i]],
    ["GBP", [/(?:£|gbp|pounds?)\s*([\d.]+)\s*(k|thousand)?/i, /([\d.]+)\s*(k|thousand)?\s*(?:gbp|pounds?)/i]],
    ["JPY", [/(?:¥|jpy|yen)\s*([\d.]+)\s*(k|thousand|万)?/i, /([\d.]+)\s*(k|thousand|万)?\s*(?:jpy|yen)/i]],
    ["AUD", [/(?:aud|a\$)\s*([\d.]+)\s*(k|thousand)?/i, /([\d.]+)\s*(k|thousand)?\s*(?:aud)/i]],
    ["SGD", [/(?:sgd|s\$)\s*([\d.]+)\s*(k|thousand)?/i, /([\d.]+)\s*(k|thousand)?\s*(?:sgd)/i]],
    ["CAD", [/(?:cad|c\$)\s*([\d.]+)\s*(k|thousand)?/i, /([\d.]+)\s*(k|thousand)?\s*(?:cad)/i]],
    ["USD", [/(?:usd|us\$|\$)\s*([\d.]+)\s*(k|thousand)?/i, /([\d.]+)\s*(k|thousand)?\s*(?:usd|dollars?)/i]],
  ];
  let amount: number | null = null;
  let currency: SupportedCurrency | null = null;
  for (const [candidateCurrency, patterns] of currencyPatterns) {
    const match = patterns.map((pattern) => normalized.match(pattern)).find(Boolean);
    if (!match) continue;
    const multiplier = match[2]?.toLowerCase() === "万" ? 10_000 : match[2] ? 1_000 : 1;
    amount = Number(match[1]) * multiplier;
    currency = candidateCurrency;
    break;
  }
  if (amount === null) {
    const budgetOnly = normalized.match(/budget(?:\s+(?:of|is|around|about|up to))?\s*([\d.]+)\s*(k|thousand)?/i);
    if (budgetOnly) {
      amount = Number(budgetOnly[1]) * (budgetOnly[2] ? 1_000 : 1);
      currency = "USD";
    }
  }
  const perTraveler = /(?:per\s*(?:person|travell?er)|each|每人|人均)/i.test(normalized)
    || /(?:for\s+(?:one|1)\b).*(?:total|altogether|共)\s*\d+\s*(?:people|persons?|travell?ers?|人)/i.test(normalized);
  return { amount, currency, scope: perTraveler ? "per_traveler" : amount === null ? null : "total" };
}

function parseDepartureDate(input: string, now: Date) {
  const iso = input.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) {
    const candidate = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (
      candidate.getFullYear() === Number(iso[1]) &&
      candidate.getMonth() === Number(iso[2]) - 1 &&
      candidate.getDate() === Number(iso[3])
    ) return formatLocalDate(candidate);
  }

  const normalized = input.toLowerCase();
  const relative = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (/\btomorrow\b/.test(normalized)) {
    relative.setDate(relative.getDate() + 1);
    return formatLocalDate(relative);
  }
  if (/\bnext week\b/.test(normalized)) {
    relative.setDate(relative.getDate() + 7);
    return formatLocalDate(relative);
  }

  const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const weekday = normalized.match(/\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (weekday) {
    const target = weekdays.indexOf(weekday[1]);
    const delta = (target - relative.getDay() + 7) % 7 || 7;
    relative.setDate(relative.getDate() + delta);
    return formatLocalDate(relative);
  }

  const monthAliases = [
    ["jan", "january"], ["feb", "february"], ["mar", "march"], ["apr", "april"],
    ["may", "may"], ["jun", "june"], ["jul", "july"], ["aug", "august"],
    ["sep", "september"], ["oct", "october"], ["nov", "november"], ["dec", "december"],
  ] as const;
  const monthNames = monthAliases.flat().join("|");
  const monthFirst = input.match(new RegExp(`\\b(${monthNames})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?\\b`, "i"));
  const dayFirst = input.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})\\.?(?:\\s+(20\\d{2}))?\\b`, "i"));
  const match = monthFirst ?? dayFirst;
  if (match) {
    const monthName = (monthFirst ? match[1] : match[2]).toLowerCase();
    const day = Number(monthFirst ? match[2] : match[1]);
    let year = Number(match[3] ?? now.getFullYear());
    const month = monthAliases.findIndex((aliases) => aliases.includes(monthName as never));
    let candidate = new Date(year, month, day);
    if (!match[3] && candidate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      year += 1;
      candidate = new Date(year, month, day);
    }
    if (candidate.getMonth() === month && candidate.getDate() === day) return formatLocalDate(candidate);
  }
  return null;
}

export function deterministicParseIntent(input: string, now = new Date()) {
  const normalized = input.toLowerCase();
  const exactRoute = ROUTES.find(
    (item) =>
      normalized.includes(item.origin.toLowerCase()) &&
      normalized.includes(item.destination.toLowerCase()),
  );
  const routePhrase = input.match(/\bfrom\s+([a-z .'-]+?)\s+to\s+([a-z .'-]+?)(?=\s+(?:on|for|by|before|with|next|tomorrow)\b|[,.;]|$)/i);
  const originPhrase = routePhrase?.[1] ?? input.match(/\bfrom\s+([a-z .'-]+?)(?=\s+(?:to|on|for|by|before|with|next|tomorrow)\b|[,.;]|$)/i)?.[1] ?? null;
  const destinationPhrase = routePhrase?.[2] ?? input.match(/\bto\s+([a-z .'-]+?)(?=\s+(?:on|for|by|before|with|next|tomorrow)\b|[,.;]|$)/i)?.[1] ?? null;
  const mentionedCities = CITIES
    .map((city) => ({ city: city.name, index: normalized.indexOf(city.name.toLowerCase()) }))
    .filter((match) => match.index >= 0)
    .sort((left, right) => left.index - right.index);
  const origin = exactRoute?.origin ?? canonicalizeSupportedCity(originPhrase) ?? mentionedCities[0]?.city ?? null;
  const destination = exactRoute?.destination ?? canonicalizeSupportedCity(destinationPhrase) ?? mentionedCities.find((match) => match.city !== origin)?.city ?? null;
  const route = origin && destination ? findRoute(origin, destination) : undefined;
  const time = input.match(/(?:by|before)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
  const travelers = input.match(/(\d+)\s*(?:travellers?|travelers?|people|persons?|employees|人)/i);
  const travelerCount = travelers ? Number(travelers[1]) : null;
  const extractedBudget = parseBudgetMention(input);
  const normalizedBudget = normalizeBudgetToUsd({ ...extractedBudget, travelers: travelerCount });
  const purpose = normalized.includes("internal")
    ? "Internal" as const
    : normalized.includes("enablement") || normalized.includes("training")
      ? "Enablement" as const
      : normalized.includes("conference")
        ? "Conference" as const
        : normalized.includes("partner")
          ? "Partner visit" as const
          : /\b(customer|client|meeting)\b/.test(normalized)
            ? "Customer meeting" as const
            : null;
  return {
    origin,
    destination,
    departureDate: parseDepartureDate(input, now),
    arriveBy: time?.[1] ? to24Hour(time[1]) : null,
    purpose,
    budget: normalizedBudget.budget,
    travelers: travelerCount,
    note: normalizedBudget.explanation ?? (route
      ? "Structured with deterministic fallback. Obvious city spelling errors are normalized to a supported demo route."
      : "Partial details were extracted; unsupported or missing fields remain blank."),
  };
}

function to24Hour(raw: string) {
  const value = raw.trim().toLowerCase();
  const match = value.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (!match) return "10:00";
  let hours = Number(match[1]);
  const minutes = match[2] ?? "00";
  if (match[3] === "pm" && hours < 12) hours += 12;
  if (match[3] === "am" && hours === 12) hours = 0;
  return `${String(hours).padStart(2, "0")}:${minutes}`;
}

export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return hours ? `${hours}h ${mins ? `${mins}m` : ""}`.trim() : `${mins}m`;
}
