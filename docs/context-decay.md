# Context Decay and Evidence Review

Shared context ages at different rates. Rather than pretending every page expires on the same clock, this repository tracks explicit evidence freshness per page.

## Context Classes

Configured in `context-maintenance.config.json`:

| Class | Default Interval | Typical Pages |
| --- | --- | --- |
| `volatile` | 30 days | Active OKRs, roadmaps, running experiments, high-risk assumptions, live initiatives |
| `standard` | 90 days | Domains, teams, products, people, domain strategies |
| `stable` | 365 days | Company strategy, operating models, policies, accepted architectural decisions |

## Frontmatter Fields

- `context_class`: `volatile`, `standard`, or `stable`
- `owner`: Accountable owner (use `unknown` if genuinely unconfirmed; never invent an owner)
- `reviewed_on`: `YYYY-MM-DD` date the claims were last verified against an authoritative source
- `review_evidence`: Path to the `raw/` capture or authoritative reference confirming the check
- `review_by`: Target next review date (`YYYY-MM-DD`)

## Rules

1. Run `npm run context:decay` to inspect `fresh`, `due`, `untracked`, and `invalid` counts.
2. Run `npm run context:decay -- --check` in CI to reject malformed dates or unsafe paths (overdue pages are reported as audit findings, not build failures).
3. Never bump `reviewed_on` or `review_by` merely because a file was formatted, re-indexed, or touched in CI.
4. On a partial check that retains an earlier `reviewed_on` date, keep the existing `review_evidence` paired with that date intact and record the newly verified subset in `sources:` and the page body instead of overwriting `review_evidence`.
5. Age alone never authorizes deleting a page. Verify against the upstream system of record, then retain, revise, or explicitly retire with provenance.
