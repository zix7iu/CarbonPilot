---
document_id: CP-KB-008
title: Corporate Travel Policy FAQ
version: 1.0-demo
effective_date: 2026-01-01
owner: Global Travel Operations
audience: All Employees
classification: synthetic-demo
tags: [faq, policy-questions, rail, cabin, budget, approval]
---

# Corporate Travel Policy FAQ

## Does CarbonPilot book or pay for travel?

No. The current demo compares synthetic travel options, checks policy and budget rules, explains recommendations, and prepares an approval record. It is not connected to real ticketing, payment, employee, or expense systems.

## Why is rail recommended instead of flying?

Rail is the default recommendation when a bookable rail option has a door-to-door time of 4.5 hours or less and meets the required arrival time. The system should still show cost, time, and emissions for comparison. See `CP-KB-002`, Rule RF-01.

## Can I choose a flight when rail is available?

Yes, but if rail satisfies the rail-first conditions, the flight normally requires manager review and a documented reason. See `CP-KB-002`, Rule RF-02.

## How early should I book?

The demo thresholds are 7 calendar days for domestic travel, 14 days for regional international travel, and 21 days for intercontinental travel. Shorter lead times require review rather than automatic rejection. See `CP-KB-004`, Rules AB-01 and AB-02.

## When is business class allowed?

Economy is the default for flights under 12 hours. Business class below 12 hours requires an exception. For flights of 12 hours or more, business class may be compliant if financial and carbon budgets also pass. See `CP-KB-003`.

## Does a long connection make business class eligible?

No. Cabin eligibility is based on the longest scheduled flight segment, not total connection time. If segment-level information is unavailable, the request requires review.

## What happens if my trip exceeds the financial budget?

The trip is marked `exception_required` and routed to the budget owner and manager. Low emissions do not override a financial-budget exception. See `CP-KB-005`, Rules CB-01 and CB-03.

## What happens if my trip exceeds the carbon budget?

The trip is marked `review_required`. CarbonPilot should display a feasible lower-emission alternative when one exists. See `CP-KB-005`, Rule CB-02.

## Can cost savings offset a carbon-budget exceedance?

No. Financial and carbon budgets are independent controls. Passing one does not cancel failure on the other.

## Should an internal meeting be virtual?

For internal travel, CarbonPilot should present a virtual or consolidated-meeting option, especially for trips of two days or fewer. The employee and approver make the final decision.

## Can the Agent approve an exception?

No. It may identify triggered rules, collect justification, summarize trade-offs, and recommend an approval route. Only a human approver may approve or reject the request.

## What if the policy does not answer my question?

CarbonPilot should state that the knowledge base does not cover the question and return `knowledge_not_found` or `needs_review`. It must not invent a policy.

## Are the emissions figures suitable for official reporting?

No. They are directional demo estimates for comparing options. See `CP-KB-007` for the calculation boundary and limitations.

## Is this Celonis policy or an official Celonis product?

No. CarbonPilot is a portfolio demo developed from a sponsored academic-project context. The fictional policy does not represent Celonis or any other real employer.
