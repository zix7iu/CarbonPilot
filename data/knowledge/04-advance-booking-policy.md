---
document_id: CP-KB-004
title: Advance Booking Policy
version: 1.0-demo
effective_date: 2026-01-01
owner: Finance and Global Travel Operations
audience: All Employees
classification: synthetic-demo
tags: [advance-booking, lead-time, domestic, international, intercontinental]
---

# Advance Booking Policy

## Objective

Advance booking improves fare availability, supports lower-emission option selection, and reduces avoidable exception handling. Lead time is calculated from the request date to the first departure date.

## Trip classifications

### Domestic

Origin and destination are in the same country.

### Regional international

Origin and destination are in different countries but in the same configured travel region.

### Intercontinental

Origin and destination are in different configured continents.

Country and region classification must come from structured location data. The language model must not infer a final classification from city names when the location tool is uncertain.

## Rule AB-01: Minimum lead times

- Domestic travel: at least 7 calendar days before departure.
- Regional international travel: at least 14 calendar days before departure.
- Intercontinental travel: at least 21 calendar days before departure.

Meeting the minimum lead time does not guarantee approval. Other policy and budget rules still apply.

## Rule AB-02: Short-lead requests

A request below the applicable threshold is not automatically rejected. It is marked `review_required` and must include a short reason.

Short-lead reasons may include:

- client request received after the normal booking window;
- urgent operational incident;
- speaker, conference, or regulatory schedule change;
- traveler substitution;
- other documented business-critical need.

The reviewer should be a manager for domestic or regional travel. Intercontinental short-lead travel should also be visible to the designated VP-level or travel-operations reviewer.

## Rule AB-03: Date changes

If the departure date changes after approval, the system should recalculate lead time. A previously compliant request may become `review_required`.

## Examples

### Domestic request eight days in advance

The advance-booking rule is compliant.

### Regional international request ten days in advance

The request is below the 14-day threshold and requires manager review.

### Intercontinental request fourteen days in advance

The request is below the 21-day threshold and requires elevated review.

## Data quality and uncertainty

If the request date, departure date, origin country, or destination country is missing, CarbonPilot must return `needs_clarification`. It must not silently assign a trip classification or lead time.
