# GitHub-Native Knowledge Graph

A GitHub-native template for shared organizational context that runs with zero external servers or databases, and stays up to date automatically once you connect `gh aw` and your own read-only MCP servers.

- **Self-maintaining with `gh aw` + MCP:** Scheduled GitHub Agentic Workflows (`gh aw`) read your live systems of record through read-only MCP connectors, capture provenance under `raw/`, open narrow PRs into `wiki/`, and pass them through an independent `pr-context-judge` workflow. Verified updates merge automatically; contradictions and missing evidence pause for a human.
- **Store and graph:** Versioned Markdown with typed YAML frontmatter and `[[wikilinks]]` under `wiki/`, backed by append-only source captures under `raw/`.
- **Visual explorer:** Interactive graph site built and published to GitHub Pages (`deploy-pages.yml`), with a **Suggest update** button on every page.
- **Low-token Q&A:** Read-only GitHub Copilot Space (index-only hub files, under 5% of the context window) paired with the [`shared-context` skill](.github/skills/shared-context/SKILL.md) so agents find the Space automatically and fetch only the exact `wiki/` pages they need.
- **Bring your own MCP connectors:** The presets in [`docs/mcp-presets/`](docs/mcp-presets/README.md) (Atlassian, Slack, DX) are examples. Swap in or add the read-only MCP servers that match your organization's real systems of record (for example Linear, Notion, Backstage, ServiceNow, SharePoint, Google Workspace, or an internal architecture catalog).

Ships with a fictional **Example Org** graph so the GitHub Pages UI ([live demo](https://pskoett.github.io/github-native-knowledge-graph/)), CLI, decay scanner, evals, and Copilot Space work on day one.

## How automated maintenance works

Most knowledge bases rot because nobody has time to keep pages current by hand. Here, the repository maintains itself in a closed loop:

1. **Detect drift and intake suggestions:** `weekly-context-maintenance` checks your connected read-only MCP sources for new or changed teams, owners, OKRs, strategies, initiatives, and overdue pages, and triages suggestions filed via GitHub Issues (`issue-context-intake`).
2. **Propose narrow, source-backed PRs:** Changes stay bounded (at most 20 `wiki/` files per run, append-only `raw/` captures, zero code or workflow edits) and skip transient backlog churn.
3. **Verify independently before merging:** `pr-context-judge` re-checks every factual change against the cited sources and `AGENTS.md`. Clean, verified PRs get `judge:approved` and squash-merge automatically once CI checks (`validate`, `evidence-review`) pass. Conflicts or unverified claims get `needs-human-review`.
4. **Stay readable:** All four `gh aw` workflows load [`.github/skills/gh-aw-operations/SKILL.md`](.github/skills/gh-aw-operations/SKILL.md) for process guardrails and plain, human-readable PR summaries and comments.

## Quickstart (3 tiers)

### Tier 1: GitHub-only (zero secrets, ~10 minutes)

1. Click **Use this template** to create your repository.
2. **Enable GitHub Pages:** Open **Settings -> Pages**, set **Source** to **GitHub Actions**, and run `Deploy knowledge graph to GitHub Pages`.
3. **Set up the Copilot Space and `shared-context` skill:** Create an org-owned Copilot Space attached only to the hub `index.md` files (under 5% token budget), paste [`docs/space/instructions.md`](docs/space/instructions.md), and customize [`.github/skills/shared-context/SKILL.md`](.github/skills/shared-context/SKILL.md) so agents know where to find shared context. See [`docs/space-distribution.md`](docs/space-distribution.md) for screenshots, architecture, and reasoning.
4. **Customize branding and reset example data (when ready):**
   - Update `site.title` and `site.eyebrow` in [`context-maintenance.config.json`](context-maintenance.config.json).
   - Update the **Organization Source Hierarchy** in [`AGENTS.md`](AGENTS.md) to name your real systems of record.
   - Replace the Example Org starter pages with blank templates:
     ```bash
     npm install
     npm run init -- --reset
     ```

### Tier 2: Automated maintenance with `gh aw`

Add `COPILOT_API_KEY` to turn on the autonomous workflows:

1. Protect `main` with a ruleset requiring `validate` and `evidence-review`, then enable **Allow auto-merge**, **Allow squash merging**, **Automatically delete head branches**, and **Allow GitHub Actions to create and approve pull requests** (exact order in [`docs/setup.md`](docs/setup.md)).
2. Create a fine-grained PAT with **Copilot Requests (Read-only)** and save it as `COPILOT_API_KEY` under **Settings -> Secrets and variables -> Actions -> Secrets**.
3. Run **Actions -> Copilot authentication smoke test** to confirm the token works.
4. Four compiled `gh aw` workflows now run for you:
   - **Issue context intake** (`.github/workflows/issue-context-intake.md`): stages relevant GitHub Issues (including **Suggest update** submissions) in `inbox/issues/`.
   - **Weekly context maintenance** (`.github/workflows/weekly-context-maintenance.md`): triages `inbox/issues/`, checks connected sources, and revalidates overdue pages.
   - **PR context judge** (`.github/workflows/pr-context-judge.md`): read-only verification judge (`judge:approved` vs. `needs-human-review`).
   - **Weekly context evaluation** (`.github/workflows/weekly-context-evaluation.md`): opens a weekly health, retrieval, and usefulness scorecard issue.

### Tier 3: Connect your organization's MCP servers

Out of the box the template runs GitHub-native with no external servers. Connecting read-only MCP servers to your own systems of record is what lets `weekly-context-maintenance` and `pr-context-judge` keep the graph updated and verified automatically.

The connectors under [`docs/mcp-presets/`](docs/mcp-presets/README.md) (Atlassian, Slack, DX) are **examples, not requirements**. Pick the presets that fit your stack or wire in any other read-only HTTP MCP server your organization uses (Linear, Notion, Backstage, ServiceNow, SharePoint, Google Workspace, architecture catalogs, and so on):

1. Add your read-only `mcp-servers:` blocks and `network.allowed` hosts to `.github/workflows/weekly-context-maintenance.md` and `.github/workflows/pr-context-judge.md`.
2. Add the matching read-only API tokens under **Settings -> Secrets and variables -> Actions -> Secrets**.
3. Update **Organization Source Hierarchy** in [`AGENTS.md`](AGENTS.md) so the agents know which system is authoritative for teams, ownership, strategy, OKRs, and metrics.
4. Recompile the workflows with `gh aw compile`.

Full walkthrough: [`docs/setup.md`](docs/setup.md).

## Repository layout

```text
wiki/                           Curated knowledge graph (Markdown + frontmatter + [[wikilinks]])
raw/                            Append-first source captures and provenance
inbox/issues/                   Staging area for GitHub Issue context suggestions
.evals/                         Retrieval and usefulness evaluation suite
.learnings/                     Append-only operational maintenance logs
src/                            Graph engine, CLI, decay scanner, eval runner, static Pages exporter
web/                            Neutral React + Cytoscape graph explorer for GitHub Pages
docs/                           Setup guide, Copilot Space docs, MCP examples, maintenance guides
.github/workflows/              GitHub Actions + compiled gh aw agentic workflows
.github/skills/                 Reusable skills (shared-context, gh-aw-operations, llm-wiki, decay, healing)
templates/bootstrap/            Minimal blank starter used by `npm run init -- --reset`
```

## Local CLI commands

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
- [`docs/space-distribution.md`](docs/space-distribution.md) - Index-only Copilot Space setup, visuals, and `shared-context` skill guide
- [`docs/mcp-presets/README.md`](docs/mcp-presets/README.md) - Example MCP connector configs (swap in the systems relevant to your org)
- [`docs/wiki-maintenance.md`](docs/wiki-maintenance.md) - Page anatomy, frontmatter relations, and indexing rules
- [`docs/context-decay.md`](docs/context-decay.md) - Evidence freshness classes and review workflow
- [`docs/context-evaluation.md`](docs/context-evaluation.md) - Running and customizing the eval suite
- [`docs/cli.md`](docs/cli.md) - CLI reference
