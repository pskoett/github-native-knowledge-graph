# Wiki Maintenance Guide

## Page Anatomy

Every durable object in `wiki/` lives in its own Markdown file with YAML frontmatter:

```yaml
---
id: team_checkout-team
kind: team
title: Checkout Team
scope: team
status: active
owner: Alex Rivera
context_class: standard
reviewed_on: 2026-11-15
review_evidence: raw/teams/team-product-catalog-2026-11-15.md
review_by: 2027-02-13
updated: 2026-11-15
sources:
  - raw/teams/team-product-catalog-2026-11-15.md
domains:
  - domain_customer-experience
products:
  - product_northstar-web
---
```

## Identity & Graph Edges

- **`id` and `kind`** are the canonical identity and node type. Directory paths organize pages for human readers, but graph identity comes from frontmatter `id`.
- **Typed frontmatter relations** (`domains`, `products`, `teams`, `initiatives`, `okrs`, `roadmaps`, `assumptions`, `experiments`, `decisions`, `supports_goal`, `depends_on`, `related_to`, `evidence`) generate solid structural edges in the graph.
- **`[[wikilinks]]`** in Markdown bodies generate navigational edges (toggleable with **Clean view** in the web explorer).

## Indexing & Hygiene Checklist

1. Keep one page per durable object; edit existing pages instead of creating duplicates.
2. Add dated source captures under `raw/` and cite them in `sources:`.
3. Update relevant hub pages (`wiki/domains/index.md`, `wiki/products/index.md`, `wiki/teams/index.md`, `wiki/people/index.md`) when adding new objects.
4. Append a dated entry to `wiki/log.md` for meaningful knowledge updates.
5. Run `npm run lint` and `npm run context:decay -- --check` before opening a PR.
