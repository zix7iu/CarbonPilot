import { describe, expect, it } from "vitest";
import { transitionAgentStatus } from "@/agent/state-machine";

describe("Agent state machine", () => {
  it("allows the documented happy-path transitions", () => {
    const statuses = [
      ["RECEIVED", "INTENT_PARSED"],
      ["INTENT_PARSED", "READY"],
      ["READY", "POLICY_RETRIEVED"],
      ["POLICY_RETRIEVED", "TOOLS_EXECUTED"],
      ["TOOLS_EXECUTED", "RECOMMENDATION_CREATED"],
      ["RECOMMENDATION_CREATED", "READY_TO_SUBMIT"],
    ] as const;
    statuses.forEach(([current, next], index) => {
      expect(transitionAgentStatus({
        current,
        next,
        sequence: index + 2,
        timestamp: "2026-08-17T00:00:00.000Z",
        note: `${current} to ${next}`,
      }).status).toBe(next);
    });
  });

  it("allows incomplete intent to request clarification", () => {
    expect(transitionAgentStatus({
      current: "INTENT_PARSED",
      next: "NEEDS_CLARIFICATION",
      sequence: 3,
      timestamp: "2026-08-17T00:00:00.000Z",
      note: "Required fields are missing.",
    }).status).toBe("NEEDS_CLARIFICATION");
  });

  it("rejects skipped and terminal-state transitions", () => {
    expect(() => transitionAgentStatus({
      current: "READY",
      next: "READY_TO_SUBMIT",
      sequence: 4,
      timestamp: "2026-08-17T00:00:00.000Z",
      note: "Skip tools.",
    })).toThrow("Invalid Agent transition");
    expect(() => transitionAgentStatus({
      current: "ESCALATED",
      next: "READY_TO_SUBMIT",
      sequence: 8,
      timestamp: "2026-08-17T00:00:00.000Z",
      note: "Resume without a new run.",
    })).toThrow("Invalid Agent transition");
  });
});
