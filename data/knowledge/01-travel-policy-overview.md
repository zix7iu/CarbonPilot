---
document_id: CP-KB-001
title: Corporate Travel Policy Overview
version: 1.1-demo
effective_date: 2026-01-01
owner: Global Travel Operations
audience: All Employees
classification: synthetic-demo
tags: [travel-policy, eligibility, booking, approval, sustainability]
---

# Corporate Travel Policy Overview

## Purpose

This policy defines the decision and approval framework for business travel at the fictional company CarbonPilot Labs. It balances business necessity, traveler well-being, cost control, and greenhouse-gas reduction.

CarbonPilot is a decision-support demo. It may compare travel options, explain policy outcomes, and prepare an approval request. It does not purchase tickets, process payments, access real employee systems, or make final approval decisions.

## Policy principles

The following principles apply in order:

1. Confirm that travel is necessary for the stated business purpose.
2. Consider a virtual or consolidated meeting for internal travel.
3. Select a policy-compliant option that meets the required arrival time.
4. Prefer rail when the rail-first conditions are satisfied.
5. Compare cost, travel time, and estimated emissions.
6. Route exceptions to the required human approver.

The system must not trade one control against another. For example, a low-emission trip may still exceed the financial budget, and a low-cost trip may still require a cabin-class exception.

## Required trip information

Before producing a final recommendation, the system should collect:

- origin and destination;
- departure and return dates;
- trip type: domestic, regional international, or intercontinental;
- meeting type: internal or external;
- required arrival time, if applicable;
- traveler count;
- preferred transport mode or cabin, if any;
- department or project budget context;
- accessibility, medical, safety, or business-critical constraints.

If origin, destination, travel date, or trip type is missing, CarbonPilot must request clarification. It must not invent these fields.

## Decision statuses

### Compliant

The option meets the applicable advance-booking, transport, cabin, financial-budget, and carbon-budget rules. A compliant result may proceed to the standard approval workflow.

### Review required

The option may be reasonable but requires a manager or designated reviewer. Typical reasons include short booking lead time, carbon-budget pressure, or choosing air when a viable rail option exists.

### Exception required

The option conflicts with a material policy rule and requires documented justification and elevated approval. Examples include an ineligible cabin class or a trip that exceeds the remaining financial budget.

### Needs clarification

The information is insufficient to evaluate the trip. The Agent should ask only the minimum questions needed to continue.

## System status taxonomy

CarbonPilot records three independent status dimensions:

- Policy outcome: `compliant`, `review_required`, `exception_required`,
  `needs_clarification`, or `not_evaluated`.
- Knowledge status: `supported`, `knowledge_not_found`, or `out_of_scope`.
- Execution status: `success`, `fallback`, `tool_error`, or `timeout`.

A tool failure or knowledge gap must not be presented as a policy exception.
When the system cannot run the required deterministic checks, the policy
outcome is `not_evaluated`.

## Virtual-meeting consideration

For internal meetings, the system should present a virtual or consolidated-meeting alternative before recommending travel. This is especially important for trips of two days or fewer. The employee or approver retains the final decision.

## Auditability

Every recommendation should retain:

- the policy version;
- the rules evaluated;
- the input values used by each calculation;
- the source and version of emissions factors;
- the final decision status;
- the employee's justification and the human approval outcome.

The language model may explain these records but must not overwrite them.

## Policy limitations

This document is synthetic and is designed for product demonstration. It does not represent Celonis policy or the policy of any real employer and is not a legal, tax, reimbursement, accounting, or sustainability assurance document.
