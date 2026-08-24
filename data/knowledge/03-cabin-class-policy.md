---
document_id: CP-KB-003
title: Air Travel Cabin Class Policy
version: 1.0-demo
effective_date: 2026-01-01
owner: Finance and Global Travel Operations
audience: Employees, Managers, Travel Operations
classification: synthetic-demo
tags: [air-travel, economy, business-class, cabin, approval]
---

# Air Travel Cabin Class Policy

## Objective

This policy defines eligible cabin classes based on scheduled one-way flight duration. The flight-duration tool, not the language model, determines the duration category.

## Rule CC-01: Flights under 12 hours

For a scheduled one-way flight duration of less than 12 hours, economy class is the default compliant cabin.

Premium economy may be displayed as an option in the demo, but it should be treated as `review_required` unless a separate structured rule explicitly permits it.

Business or first class on a flight under 12 hours is `exception_required`.

## Rule CC-02: Flights of 12 hours or more

For a scheduled one-way flight duration of 12 hours or more:

- economy class is compliant;
- business class may be compliant if it is within the approved trip budget;
- first class remains `exception_required`.

Financial-budget and carbon-budget rules still apply independently.

## Rule CC-03: Connections and mixed cabins

For connected itineraries, eligibility is based on the longest scheduled flight segment, not the combined airport waiting time.

For mixed-cabin itineraries, each segment should be evaluated separately. If the application cannot evaluate segment-level data, the result must be `needs_review` rather than assumed compliant.

## Exception reasons

An employee may request a cabin exception for:

- documented medical or accessibility needs;
- a safety or duty-of-care requirement;
- an itinerary mandated by a client or external sponsor;
- a business-critical situation approved by the designated authority.

The Agent may collect and summarize the reason but may not validate medical evidence or grant approval.

## Carbon considerations

Cabin class affects the emissions estimate because the allocated passenger footprint may differ by cabin. The emissions calculator must use the configured, versioned factor. The Agent must not invent a cabin multiplier or present a demo factor as an audited standard.

## Examples

### Example A: Eight-hour flight in business class

The option is `exception_required` because the one-way flight is under 12 hours.

### Example B: Thirteen-hour flight in business class

The cabin may be compliant, subject to the remaining financial and carbon budgets.

### Example C: Eleven-hour flight plus a three-hour connection

The longest flight segment remains under 12 hours. Connection time does not make business class automatically eligible.

## Required citation

When cabin eligibility affects a recommendation, the response must cite this document, the relevant rule section, document ID `CP-KB-003`, and version `1.0-demo`.
