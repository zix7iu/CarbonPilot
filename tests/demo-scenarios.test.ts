import { describe, expect, it } from "vitest";
import { EMPLOYEES, generateOptions } from "@/lib/trip-engine";
import type { TripIntent } from "@/lib/types";

const now = new Date("2026-08-17T00:00:00.000Z");

const scenarios: Array<{
  name: string;
  intent: TripIntent;
  expected: { mode: string; cost: number; emissionKg: number; status: string };
}> = [
  {
    name: "Rail-first",
    intent: { origin: "London", destination: "Paris", departureDate: "2026-09-06", arriveBy: "10:00", purpose: "Customer meeting", budget: 450, travelers: 1 },
    expected: { mode: "train", cost: 185, emissionKg: 4.8, status: "Compliant" },
  },
  {
    name: "Internal travel",
    intent: { origin: "Berlin", destination: "Madrid", departureDate: "2026-09-04", arriveBy: "12:00", purpose: "Enablement", budget: 900, travelers: 2 },
    expected: { mode: "virtual", cost: 0, emissionKg: 0.4, status: "Compliant" },
  },
  {
    name: "Long haul",
    intent: { origin: "New York", destination: "Singapore", departureDate: "2026-08-23", arriveBy: "10:00", purpose: "Customer meeting", budget: 6500, travelers: 1 },
    expected: { mode: "economy", cost: 1380, emissionKg: 2025.4, status: "Review" },
  },
  {
    name: "Budget pressure",
    intent: { origin: "Sydney", destination: "Frankfurt", departureDate: "2026-09-14", arriveBy: "11:00", purpose: "Partner visit", budget: 7000, travelers: 1 },
    expected: { mode: "economy", cost: 1610, emissionKg: 2176.2, status: "Review" },
  },
];

describe("existing demo scenario regression", () => {
  it.each(scenarios)("preserves $name recommendation", ({ intent, expected }) => {
    const recommended = generateOptions(intent, EMPLOYEES[0], now)[0];
    expect(recommended).toMatchObject({
      mode: expected.mode,
      cost: expected.cost,
      emissionKg: expected.emissionKg,
      policyStatus: expected.status,
    });
  });
});
