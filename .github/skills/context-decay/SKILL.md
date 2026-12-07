---
name: context-decay
description: Revalidate shared wiki evidence, due or untracked claims, and ownership changes before relying on time-sensitive shared context.
---

# Context Decay Review

Follow `docs/context-decay.md` and `AGENTS.md`.

## Core Workflow

1. Run `npm run context:decay` to inspect overdue (`due`), `untracked`, and `invalid` pages.
2. Classify why a claim may have drifted: reality change, superseding decision, dependency change, or relevance change.
3. Verify affected claims against the authoritative system of record listed in `AGENTS.md`.
4. Update `reviewed_on`, `review_evidence`, and `review_by` only for claims actually checked. Never bulk-refresh review dates or invent missing owners.
5. Leave unconfirmed claims unresolved and record missing sources explicitly. Age alone never authorizes deleting a page.
