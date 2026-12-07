---
name: llm-wiki
description: Maintain shared organizational context with source-backed wiki updates, provenance, health checks, and reviewable maintenance PRs.
---

# LLM Wiki Maintenance

Follow `AGENTS.md` and `docs/wiki-maintenance.md`.

## Core Workflow

1. Read `wiki/index.md` and recent entries in `wiki/log.md` before editing.
2. Check for existing pages before creating a new one; keep one page per durable object with a stable frontmatter `id`.
3. Capture new factual evidence under `raw/` as append-only dated files and reference them in `sources:`.
4. Update typed frontmatter relations (`domains`, `products`, `teams`, `initiatives`, `assumptions`, `experiments`, `decisions`, `supports_goal`, `related_to`) and `[[wikilinks]]`.
5. Update navigation hubs when adding new domains, products, teams, or people, and append a dated entry to `wiki/log.md`.
6. Run `npm run lint` and `npm run context:decay -- --check` before finishing.
