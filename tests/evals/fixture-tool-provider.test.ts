import { describe, expect, it } from "vitest";
import fixturesJson from "@/data/evals/carbonpilot-agent-fixtures.json";
import { createFixtureToolProvider } from "@/evals/fixture-tool-provider";
import { agentEvalFixturesSchema } from "@/evals/fixtures";
import { EMPLOYEES } from "@/lib/trip-engine";

describe("evaluation fixture provider", () => {
  it("returns fixed route, budget, emissions and clock data without an expected answer", async () => {
    const provider = createFixtureToolProvider({
      fixtures: agentEvalFixturesSchema.parse(fixturesJson),
      context: { requestDate: "2026-08-22", routeFixtureId: "eval-budget-low-carbon", budgetFixtureId: "eval-budget-cp029-carbon-alternative", optionCost: 1800, optionEmissionsKg: 120, railDoorToDoorMinutes: 320, flightDurationMinutes: 185, preferredMode: "flight", cabinClass: "economy" },
    });
    const intent = { origin: "Berlin", destination: "Madrid", departureDate: "2026-11-15", arriveBy: "18:00", purpose: "Customer meeting" as const, budget: 25000, travelers: 1, preferredMode: "flight" as const, cabinClass: "economy" as const };
    const route = await provider.travelOptionProvider(intent, EMPLOYEES[0], provider.clock());
    const budget = await provider.budgetProvider(intent, EMPLOYEES[0], provider.clock());
    const emissions = await provider.emissionsCalculator({ optionId: route.options[0].id, distanceKm: route.distanceKm, mode: route.options[0].mode, travelers: 1 });
    expect(route).toMatchObject({ origin: "Berlin", destination: "Madrid", railDoorToDoorMinutes: 320, flightDurationMinutes: 185, preferredMode: "flight", cabinClass: "economy", options: [{ cost: 1800 }] });
    expect(budget).toMatchObject({ remainingFinancialBudget: 3000, remainingCarbonBudgetKg: 80, dataStatus: "current" });
    expect(emissions).toMatchObject({ emissionsKg: 120, sourceStatus: "fixture" });
    expect(provider.clock().toISOString().slice(0, 10)).toBe("2026-08-22");
  });
});
