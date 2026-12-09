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
  - product_customer-web
---
```

## Identity & Graph Edges

- **`id` and `kind`** are the canonical identity and node type. Directory paths organize pages for human readers, but graph identity comes from frontmatter `id`.
- **Typed frontmatter relations** (`domains`, `products`, `teams`, `initiatives`, `okrs`, `roadmaps`, `assumptions`, `experiments`, `decisions`, `supports_goal`, `depends_on`, `related_to`, `evidence`) generate solid structural edges in the graph.
- **`[[wikilinks]]`** in Markdown bodies generate navigational edges (toggleable with **Clean view** in the web explorer).

## Customizing context kinds and areas

The starter folders and node kinds (`domains`, `strategy`, `products`, `teams`, `people`, `initiatives`, `okrs`, `assumptions`, `experiments`, `decisions`, `policies`) are examples from a product-technology setup. You can mold the model to fit how your organization works:

- **Rename areas to match your vocabulary:** For example, replace `domains` with `departments`, `tribes`, `business-units`, or `capabilities`, or replace `okrs` with `goals` or `quarterly-priorities`.
- **Drop what you do not use:** If you do not track `assumptions` or `experiments`, remove those folders and hubs.
- **Add new kinds:** Add folders and `kind` values for things your teams care about, such as `service`, `customer`, `regulation`, `vendor`, `program`, or `adr`.

To change or add a kind cleanly:

1. Create or rename the folder and hub `index.md` under `wiki/` (and update `templates/bootstrap/` if you want `npm run init -- --reset` to scaffold the same layout).
2. Add any new `NodeKind` or `RelationType` values in `src/context-engine.ts` so TypeScript checks and typed frontmatter relations recognize them.
3. *(Optional)* Give new kinds a custom shape, color, and weight in `KIND_STYLES` in `web/src/lib/graph-visual.ts` (unlisted kinds automatically use `FALLBACK_KIND_STYLE`).
4. Update `AGENTS.md`, `docs/space/core-pages.json` (plus your Copilot Space sources), and `.evals/context-frame.json` to match your new hub paths and kinds, then run `npm run lint && npm test && npm run build:pages`.

## Indexing and hygiene checklist

1. Keep one page per durable object; edit existing pages instead of creating duplicates.
2. Add dated source captures under `raw/` and cite them in `sources:`.
3. Update relevant hub pages (`wiki/domains/index.md`, `wiki/products/index.md`, `wiki/teams/index.md`, `wiki/people/index.md`) when adding new objects.
4. Append a dated entry to `wiki/log.md` for meaningful knowledge updates.
5. Run `npm run lint` and `npm run context:decay -- --check` before opening a PR.
