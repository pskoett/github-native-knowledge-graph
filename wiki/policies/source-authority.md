---
id: policy_source-authority
kind: policy
title: Source Authority Policy
scope: policy
status: active
owner: Sam Chen
context_class: stable
reviewed_on: 2026-11-15
review_evidence: raw/policies/source-authority-2026-11-15.md
review_by: 2027-11-15
updated: 2026-11-15
sources:
  - raw/policies/source-authority-2026-11-15.md
related_to:
  - organization_operating-model
  - decision_adopt-github-native-context
---

# Source Authority Policy

This policy defines which system of record takes precedence when maintaining shared context.

## Hierarchy

1. **Team & Architecture Catalog** is authoritative for domain structure, team membership, and service ownership.
2. **Issue Tracker & Documentation** provide operational evidence for OKRs, roadmaps, and domain strategy artifacts.
3. **Developer Experience Telemetry** provides partial measurement snapshots and never redefines organizational ownership.
4. **This Knowledge Graph (`wiki/`)** is a curated, source-backed layer. Never infer missing owners or strategies; record explicit gaps and verify conflicts against the upstream system of record before updating `wiki/`.

## Related Decisions

- [[decisions/adopt-github-native-context|Adopt GitHub-Native Shared Context]]
