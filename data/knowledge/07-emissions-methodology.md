---
document_id: CP-KB-007
title: Business Travel Emissions Methodology
version: 1.0-demo
effective_date: 2026-01-01
owner: Sustainability Analytics
audience: Product Users, Analysts, Reviewers
classification: synthetic-demo
tags: [emissions, methodology, co2e, factors, distance, auditability]
---

# Business Travel Emissions Methodology

## Purpose and boundary

This document describes the calculation logic used by the CarbonPilot portfolio demo. The estimates support relative option comparison only. They are not audited greenhouse-gas inventory results and must not be used for formal Scope 3 reporting, regulatory disclosure, or supplier settlement.

## Calculation hierarchy

The demo should use the most specific available method in this order:

1. route distance and mode-specific factor;
2. route distance estimated from structured origin and destination data;
3. configured demo route average;
4. no calculation, with a request for clarification or human review.

Spend-based estimates may be shown only as an explicitly labeled fallback if the application implements a separate, versioned spend method. They must not be silently mixed with distance-based results.

## Rule EM-01: Core calculation

For a distance-based passenger journey:

`estimated kgCO2e = distance km × mode factor × passenger count × trip multiplier`

The trip multiplier is `2` for a round trip and `1` for a one-way trip unless the itinerary contains explicit segments.

## Rule EM-02: Mode and cabin

The factor key should distinguish at least:

- rail;
- flight economy;
- flight business;
- shared car or taxi;
- virtual meeting.

Cabin treatment must come from the configured factor table. The language model must never invent a cabin multiplier.

## Rule EM-03: Air itinerary treatment

When segment data is available, emissions should be calculated per segment and summed. Direct and connecting flights should not be treated as identical if their total distances differ.

Any radiative-forcing or non-CO2 treatment must be stored as an explicit methodology setting with a version and source note. The UI should indicate whether it is included.

## Rule EM-04: Rail and ground transport

Rail emissions should use passenger-kilometer factors. Ground access legs may be calculated separately when the demo contains distance and mode information. Missing access-leg data should be disclosed rather than guessed.

## Rule EM-05: Virtual meetings

A virtual-meeting value may be included for directional comparison. It should be labeled as an illustrative estimate and should not imply that digital activity has zero emissions.

## Factor provenance

Each calculation record should contain:

- factor ID;
- factor value and unit;
- transport mode and cabin;
- factor source label;
- publication or reference year, when available;
- application methodology version;
- calculation timestamp;
- whether distance or another input was estimated.

The public demo should use synthetic factors or clearly licensed public factors. Before any real deployment, the factor set must be replaced or validated against an authoritative, versioned source.

## Uncertainty and missing data

CarbonPilot should not return a precise final estimate when origin, destination, mode, or passenger count is missing. If a demo route average is used, the result should include an `estimated` flag and a limitation message.

## Strategy-impact reporting

Potential savings from rail substitution, cabin changes, virtual meetings, and advance booking may overlap. CarbonPilot must not add overlapping scenario impacts and present the sum as a realized reduction. Scenario results should be described as directional estimates.
