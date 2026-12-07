---
id: decision_adopt-github-native-context
kind: decision
title: Adopt GitHub-Native Shared Context
scope: decision
status: accepted
owner: Sam Chen
context_class: stable
reviewed_on: 2026-11-15
review_evidence: raw/decisions/adopt-github-native-context-2026-11-15.md
review_by: 2027-11-15
updated: 2026-11-15
sources:
  - raw/decisions/adopt-github-native-context-2026-11-15.md
domains:
  - domain_platform
related_to:
  - policy_source-authority
  - organization_operating-model
---

# Adopt GitHub-Native Shared Context

## Context

Organizational strategy, team ownership, and decision context were scattered across chat threads and slide decks, making them invisible to AI agents and hard for new teammates to verify.

## Decision

Maintain durable shared context as versioned Markdown and wiki links in GitHub (`wiki/` backed by `raw/`), visualize it on GitHub Pages, expose it to colleagues through a read-only GitHub Copilot Space, and automate intake and evidence checks with GitHub Agentic Workflows (`gh aw`).

## Consequences

- Zero dedicated servers or external databases required.
- Every factual change goes through pull requests, deterministic linting, and source-backed review.
- Governed by [[policies/source-authority|Source Authority Policy]].
