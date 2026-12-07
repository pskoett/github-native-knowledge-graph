---
id: assumption_self-serve-onboarding
kind: assumption
title: Self-Serve Onboarding Assumption
scope: assumption
status: testing
confidence: medium
owner: Alex Rivera
context_class: volatile
reviewed_on: 2026-07-01
review_evidence: raw/initiatives/unified-onboarding-2026-11-15.md
review_by: 2026-09-01
updated: 2026-07-01
sources:
  - raw/initiatives/unified-onboarding-2026-11-15.md
domains:
  - domain_customer-experience
products:
  - product_northstar-web
experiments:
  - experiment_guided-workspace-setup
---

# Self-Serve Onboarding Assumption

Teams with fewer than 50 seats will complete workspace setup without sales assistance when SSO and sample templates are pre-configured.

## Why This Page Is Intentionally Overdue

This example page carries an older `review_by: 2026-09-01` and `reviewed_on: 2026-07-01` so the **Needs review** lens in GitHub Pages and `npm run context:decay` immediately demonstrate evidence-age detection out of the box.

## Validation Plan

Tested through [[experiments/guided-workspace-setup|Guided Workspace Setup Experiment]] as part of [[initiatives/unified-onboarding-2026|Unified Onboarding 2026]].
