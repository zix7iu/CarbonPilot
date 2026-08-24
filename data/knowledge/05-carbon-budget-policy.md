---
document_id: CP-KB-005
title: Travel Cost and Carbon Budget Policy
version: 1.0-demo
effective_date: 2026-01-01
owner: Finance and Sustainability Analytics
audience: Employees, Budget Owners, Managers
classification: synthetic-demo
tags: [budget, carbon-budget, cost, emissions, department]
---

# Travel Cost and Carbon Budget Policy

## Objective

CarbonPilot evaluates financial and carbon budgets as two separate controls. The system should make the trade-off visible without allowing one budget to cancel out the other.

## Budget levels

The demo may store budgets at one or more of the following levels:

- department;
- project;
- traveler;
- trip request.

When multiple budgets apply, the most specific configured budget should be evaluated together with any mandatory department-level control.

## Rule CB-01: Financial budget

If the estimated trip cost is less than or equal to the remaining applicable financial budget, the cost check is compliant.

If the estimated trip cost exceeds the remaining financial budget, the trip status is `exception_required`. The request must identify the amount above budget and the required approver.

## Rule CB-02: Carbon budget

If the estimated trip emissions are less than or equal to the remaining applicable carbon budget, the carbon check is compliant.

If estimated emissions exceed the remaining carbon budget, the trip status is `review_required`. CarbonPilot should display at least one lower-emission alternative when a feasible alternative exists.

## Rule CB-03: Independent controls

A favorable result on one budget does not offset failure on the other:

- low cost does not make a carbon-budget exceedance compliant;
- low emissions do not make a financial-budget exceedance compliant;
- remaining annual budget does not override a mandatory trip-level cap unless a rule explicitly permits it.

## Rule CB-04: Missing or stale budget data

If the applicable budget cannot be retrieved, CarbonPilot must return `needs_review`. It must not assume that sufficient budget is available.

Budget records should include an `as_of` timestamp. A stale-data threshold should be configured in code rather than inferred by the model.

## Recommendation behavior

When an option exceeds a budget, CarbonPilot should show:

- estimated cost and kgCO2e;
- remaining financial and carbon budgets;
- the amount or percentage above the applicable threshold;
- lower-cost or lower-carbon alternatives;
- the resulting approval route.

## Examples

### Example A: Cost exceeds budget

An option costs USD 1,200 and the remaining trip budget is USD 900. The result is `exception_required`, even if it is the lowest-emission option.

### Example B: Carbon exceeds budget

An option emits an estimated 80 kgCO2e and the remaining trip carbon budget is 60 kgCO2e. The result is `review_required`, and a lower-emission alternative should be displayed.

### Example C: Both budgets pass

Passing both checks does not automatically make the whole trip compliant. Cabin, booking, rail-first, and other applicable rules must also pass.
