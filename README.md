# GitHub-Native Knowledge Graph

A GitHub-native template for shared organizational context, using **zero external servers or databases**:

- **Store & graph:** Versioned Markdown with typed YAML frontmatter and `[[wikilinks]]` under `wiki/`, backed by append-only source captures under `raw/`.
- **Visual explorer:** Interactive graph website automatically built and published to **GitHub Pages** (`deploy-pages.yml`).
- **Conversational Q&A:** Read-only **GitHub Copilot Space** (index-only hub files, `<5%` context budget) paired with the **[`shared-context` skill](.github/skills/shared-context/SKILL.md)** so colleagues and agents automatically find the Space and fetch exact `wiki/` pages on demand without cloning the repo.
- **Automated intake & maintenance:** **GitHub Agentic Workflows (`gh aw`)** for GitHub Issue intake, PR source judging, scheduled maintenance, and weekly health/usefulness evaluations.
- **Optional external MCP connectors:** Copy-paste presets (`docs/mcp-presets/`) for Atlassian (Jira/Confluence), Slack, and DX so Copilot and `gh aw` can verify claims against your live systems of record.

Ships with a complete fictional **Example Org** graph so the GitHub Pages UI ([live demo](https://pskoett.github.io/github-native-knowledge-graph/)), CLI, decay scanner, evals, and Copilot Space work immediately on day one.

## Quickstart (3 Tiers)

### Tier 1: GitHub-only (Zero secrets, ~10 minutes)

1. Click **Use this template** to create your repository.
2. **Enable GitHub Pages:** Open **Settings -> Pages** and set **Source** to **GitHub Actions**. Push to `main` (or trigger `Deploy knowledge graph to GitHub Pages`) to publish your interactive graph UI.
3. **Create a GitHub Copilot Space & distribute the `shared-context` skill:** Create an org-owned Copilot Space attached only to the hub `index.md` files (keeping token overhead under 5%), paste [`docs/space/instructions.md`](docs/space/instructions.md), and customize [`.github/skills/shared-context/SKILL.md`](.github/skills/shared-context/SKILL.md) so agents know where to look for shared context. See [`docs/space-distribution.md`](docs/space-distribution.md) for screenshots, architecture, and reasoning.
4. **Customize branding & reset example data (when ready):**
   - Update `site.title` and `site.eyebrow` in [`context-maintenance.config.json`](context-maintenance.config.json).
   - Update the **Organization Source Hierarchy** in [`AGENTS.md`](AGENTS.md).
   - Replace the Example Org starter pages with blank templates:
     ```bash
     npm install
     npm run init -- --reset
     ```

### Tier 2: GitHub-native agents (`gh aw`)

Add one repository secret to activate the autonomous workflows:

1. Create a fine-grained PAT with **Copilot Requests** permission and save it as `COPILOT_API_KEY` in **Settings -> Secrets and variables -> Actions**.
2. Run **Actions -> Copilot authentication smoke test** to verify `COPILOT_API_KEY`.
3. Enable **Allow GitHub Actions to create and approve pull requests** in **Settings -> Actions -> General** and **Allow auto-merge** in **Settings -> General**.
4. You now have four compiled `gh aw` workflows ready to run (all loading [`.github/skills/gh-aw-operations/SKILL.md`](.github/skills/gh-aw-operations/SKILL.md) for process guardrails and human-readable GitHub comments):
   - **Issue context intake** (`.github/workflows/issue-context-intake.md`): captures relevant GitHub issues (including those filed from the GitHub Pages **Suggest update** button) into `inbox/issues/`.
   - **PR context judge** (`.github/workflows/pr-context-judge.md`): read-only verification judge for content-only `wiki/` PRs (`judge:approved` vs. `needs-human-review`).
   - **Weekly context maintenance** (`.github/workflows/weekly-context-maintenance.md`): triages `inbox/issues/` and audits overdue evidence.
   - **Weekly context evaluation** (`.github/workflows/weekly-context-evaluation.md`): opens a weekly health, retrieval, and usefulness scorecard issue.

### Tier 3: Connect external MCPs (Optional)

When you want agents to verify claims against your live systems of record (Jira, Confluence, Slack, DX, etc.):

1. Follow [`docs/mcp-presets/README.md`](docs/mcp-presets/README.md) to copy the relevant connector snippet into your `gh aw` workflows and Copilot cloud agent MCP settings (`docs/copilot-mcp.example.json`).
2. Add the corresponding secrets and recompile workflows with `gh aw compile`.

Full walkthrough: [`docs/setup.md`](docs/setup.md).

## Repository Layout

```text
wiki/                           Curated knowledge graph (Markdown + frontmatter + [[wikilinks]])
raw/                            Append-first source captures and provenance
inbox/issues/                   Staging area for GitHub Issue context suggestions
.evals/                         Retrieval and usefulness evaluation suite
.learnings/                     Append-only operational maintenance logs
src/                            Graph engine, CLI, decay scanner, eval runner, static Pages exporter
web/                            Neutral React + Cytoscape graph explorer for GitHub Pages
docs/                           Setup guide, Copilot Space docs, MCP presets, maintenance guides
.github/workflows/              GitHub Actions + compiled gh aw agentic workflows
.github/skills/                 Reusable maintenance skills for Copilot and local agents
templates/bootstrap/            Minimal blank starter used by `npm run init -- --reset`
```

## Local CLI Commands

```bash
npm install
npm install --prefix web

npm run summary                 # Overview of nodes, hubs, assumptions, stale pages
npm run query -- --kind=team    # Query pages by kind, domain, product, team, owner, text
npm run lint                    # Check duplicate IDs, broken wikilinks, missing raw sources
npm run context:decay           # Report fresh, due, and untracked evidence
npm run context:eval            # Run deterministic health + retrieval evals
npm test                        # Run unit tests
npm run preview:pages           # Build and preview the GitHub Pages graph locally
```

## Documentation

- [`docs/setup.md`](docs/setup.md) - End-to-end setup checklist (Pages, Copilot Space, `gh aw`, branch protection, MCPs)
- [`docs/space-distribution.md`](docs/space-distribution.md) - Setting up a read-only GitHub Copilot Space
- [`docs/mcp-presets/README.md`](docs/mcp-presets/README.md) - Example MCP connector configs (Atlassian, Slack, DX)
- [`docs/wiki-maintenance.md`](docs/wiki-maintenance.md) - Page anatomy, frontmatter relations, and indexing rules
- [`docs/context-decay.md`](docs/context-decay.md) - Evidence freshness classes and review workflow
- [`docs/context-evaluation.md`](docs/context-evaluation.md) - Running and customizing the eval suite
- [`docs/cli.md`](docs/cli.md) - CLI reference
