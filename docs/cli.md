# CLI Reference

Run commands locally with `npm run <script>` or `npx tsx ./src/cli.ts <command>`.

| Command | Description |
| --- | --- |
| `npm run init -- --reset` | Replace `wiki/` and `raw/` with blank starter placeholders from `templates/bootstrap/`. |
| `npm run summary` | Print counts, hubs, strategies, products, teams, policies, unresolved assumptions, and stale pages. |
| `npm run query -- --kind=team` | Filter pages by `--kind`, `--scope`, `--owner`, `--status`, `--domain`, `--product`, `--team`, `--text`, `--stale`, `--limit`, `--json`. |
| `npx tsx ./src/cli.ts show <id>` | Show full metadata, sources, and outgoing edges for one node ID or page key. |
| `npm run lint` | Validate unique IDs, existing `raw/` sources, and valid `[[wikilinks]]` and frontmatter references. |
| `npm run context:decay` | Audit evidence freshness (`--today=YYYY-MM-DD`, `--json`, `--check`). |
| `npm run context:eval` | Run structural health and retrieval evals against `.evals/context-frame.json` (`--json`, `--check`). |
| `npm run build:pages` | Build the static React explorer and export `web/dist/data/` for GitHub Pages. |
| `npm run preview:pages` | Build and preview the GitHub Pages site locally. |
