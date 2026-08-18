import { describe, expect, it } from "vitest";
import { EMPLOYEES, calculateBudget, calculateEmissionKg, deterministicParseIntent, findRoute, generateOptions, normalizeBudgetToUsd } from "@/lib/trip-engine";

describe("trip engine", () => {
  it("calculates emissions deterministically from route distance and mode factor", () => {
    const route = findRoute("London", "Paris");
    expect(route).toBeDefined();
    expect(calculateEmissionKg(route!, "train", 1)).toBe(4.8);
    expect(calculateEmissionKg(route!, "economy", 1)).toBe(45.3);
  });

  it("recommends feasible rail first for London to Paris", () => {
    const options = generateOptions(
      {
        origin: "London",
        destination: "Paris",
        departureDate: "2026-09-20",
        arriveBy: "10:00",
        purpose: "Customer meeting",
        budget: 600,
        travelers: 1,
      },
      EMPLOYEES[0],
      new Date("2026-08-17T00:00:00Z"),
    );
    expect(options[0].mode).toBe("train");
    expect(options[0].policyStatus).toBe("Compliant");
  });

  it("adds virtual meeting for internal travel", () => {
    const options = generateOptions(
      {
        origin: "Berlin",
        destination: "Madrid",
        departureDate: "2026-09-20",
        arriveBy: "12:00",
        purpose: "Internal",
        budget: 900,
        travelers: 2,
      },
      EMPLOYEES[0],
      new Date("2026-08-17T00:00:00Z"),
    );
    expect(options[0].mode).toBe("virtual");
  });

  it("includes additional emissions in the carbon budget", () => {
    const budget = calculateBudget(EMPLOYEES[0], 500);
    expect(budget.remainingKg).toBe(1220);
  });

  it("extracts supported route details and an explicit date without an API key", () => {
    expect(
      deterministicParseIntent(
        "London to Paris on 2026-09-18 for a client meeting, arrive before 10am, budget $450 for 1 traveler.",
        new Date("2026-08-18T00:00:00Z"),
      ),
    ).toMatchObject({
      origin: "London",
      destination: "Paris",
      departureDate: "2026-09-18",
      arriveBy: "10:00",
      purpose: "Customer meeting",
      budget: 450,
      travelers: 1,
    });
  });

  it("resolves a relative date in deterministic fallback mode", () => {
    expect(
      deterministicParseIntent("Tokyo to Osaka next Friday", new Date(2026, 7, 18, 12)),
    ).toMatchObject({ departureDate: "2026-08-21" });
  });

  it("normalizes an obvious city typo and abbreviated month in fallback mode", () => {
    expect(
      deterministicParseIntent("Travel from London to Pairs on Aug 29th", new Date(2026, 7, 18, 12)),
    ).toMatchObject({
      origin: "London",
      destination: "Paris",
      departureDate: "2026-08-29",
      arriveBy: null,
      purpose: null,
      budget: null,
      travelers: null,
    });
  });

  it("keeps missing fields blank while extracting a partial intent", () => {
    expect(deterministicParseIntent("Travel from Tokyo next week", new Date(2026, 7, 18, 12))).toMatchObject({
      origin: "Tokyo",
      destination: null,
      departureDate: "2026-08-25",
      purpose: null,
    });
  });

  it("converts a CNY total budget using a deterministic demo FX rate", () => {
    expect(normalizeBudgetToUsd({ amount: 3000, currency: "CNY", scope: "total", travelers: 2 })).toEqual({
      budget: 420,
      explanation: "CNY 3,000 × 0.14 demo FX = USD 420 total (demo-2026-08).",
    });
    expect(deterministicParseIntent("New York to Boston, 3000 RMB budget for 2 people")).toMatchObject({
      budget: 420,
      travelers: 2,
    });
  });

  it("calculates a per-traveler budget as a deterministic total", () => {
    expect(deterministicParseIntent("New York to Boston, $300 dollars for 1, total 2 people")).toMatchObject({
      origin: "New York",
      destination: "Boston",
      budget: 600,
      travelers: 2,
    });
  });

  it("normalizes supported airport aliases without AI", () => {
    expect(deterministicParseIntent("From NYC to BOS tomorrow for a client meeting")).toMatchObject({
      origin: "New York",
      destination: "Boston",
      purpose: "Customer meeting",
    });
  });

  it.each([
    ["London", "Paris", "Customer meeting", 450, 1, 3],
    ["Berlin", "Madrid", "Enablement", 900, 2, 2],
    ["New York", "Singapore", "Customer meeting", 6500, 1, 2],
    ["Sydney", "Frankfurt", "Partner visit", 7000, 1, 2],
  ] as const)("generates a complete option set for %s to %s", (origin, destination, purpose, budget, travelers, expected) => {
    const options = generateOptions(
      { origin, destination, purpose, budget, travelers, arriveBy: "12:00", departureDate: "2026-09-20" },
      EMPLOYEES[0],
      new Date("2026-08-17T00:00:00Z"),
    );
    expect(options).toHaveLength(expected);
    expect(options.every((option) => option.policyChecks.length > 0)).toBe(true);
  });
});
