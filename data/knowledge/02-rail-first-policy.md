---
document_id: CP-KB-002
title: Rail-First Travel Policy
version: 1.0-demo
effective_date: 2026-01-01
owner: Global Travel Operations
audience: Employees, Managers, Travel Operations
classification: synthetic-demo
tags: [rail, air-travel, modal-shift, low-carbon, travel-time]
---

# Rail-First Travel Policy

## Objective

The rail-first policy reduces avoidable short-haul flights while preserving business feasibility. CarbonPilot must compare door-to-door travel time rather than scheduled vehicle time alone.

## Rule RF-01: When rail is the default recommendation

Rail is the default recommended mode when all of the following are true:

1. a bookable rail option exists in the demo dataset;
2. estimated door-to-door rail time is 4.5 hours or less;
3. the option meets the required arrival time;
4. the option does not conflict with a documented accessibility or safety constraint.

When these conditions are met, an air option may still be displayed for comparison, but it should not be ranked first unless the traveler provides a valid constraint.

## Door-to-door time

Door-to-door time should include:

- transfer time from the origin to the station or airport;
- recommended check-in or security buffer;
- scheduled journey time;
- expected transfer or connection time;
- transfer time from the arrival station or airport to the destination.

The language model must not estimate this value. It must use the route and travel-time tool output.

## Rule RF-02: Choosing air over a viable rail option

If rail meets Rule RF-01 and the traveler selects air, the trip status is `review_required`. The request should include one of the following reasons:

- business-critical arrival constraint;
- no practical rail inventory at the required time;
- accessibility, medical, or safety requirement;
- multi-city itinerary that makes rail impractical;
- other documented operational reason.

A preference for loyalty points, lounge access, or a specific carrier is not sufficient on its own.

## Rule RF-03: Rail is not automatically preferred

Rail is not automatically preferred when:

- door-to-door rail time exceeds 4.5 hours;
- the rail schedule misses a required arrival time;
- the route requires an unreasonable overnight connection;
- no rail option exists in the available dataset;
- a documented traveler constraint makes rail unsuitable.

In these cases, CarbonPilot should compare the available options without claiming that rail is required.

## Recommendation display

The recommendation should show:

- door-to-door time;
- estimated cost;
- estimated kgCO2e;
- percentage emissions difference from the air baseline;
- policy status;
- the policy section and version used.

## Examples

### Example A: Rail preferred

A rail option has a door-to-door time of 4 hours and arrives before the required meeting time. A flight takes 3.5 hours door to door. Rail should be recommended because it satisfies the 4.5-hour threshold and the arrival constraint.

### Example B: Air may be reasonable

The available rail option takes 5 hours and 20 minutes door to door. CarbonPilot may recommend an economy flight if other rules are satisfied.

### Example C: Human review

Rail takes 4 hours and meets the arrival time, but the traveler chooses air for a same-day business emergency. CarbonPilot should record the justification and route the request for manager review rather than rejecting it automatically.
