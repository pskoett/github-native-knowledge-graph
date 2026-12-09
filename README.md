# GitHub-Native Knowledge Graph

Give your colleagues and AI agents one trusted place to understand your organization: strategy, domains, products, teams, owners, OKRs, initiatives, assumptions, and decisions.

Most companies scatter organizational context across slide decks, wikis, issue trackers, chat threads, and people's heads. Colleagues spend time hunting for who owns what, and AI agents either guess or need the same background pasted into every session. Internal wikis also fall out of date as soon as manual upkeep slows down.

GitHub-Native Knowledge Graph solves both problems with nothing to host. Everything runs natively on GitHub with no servers, no databases, and no custom MCP server to deploy or maintain:

- **One navigable map for people:** Versioned Markdown files with YAML frontmatter and `[[wikilinks]]` under `wiki/` build into an interactive graph explorer on GitHub Pages, with a "Suggest update" button on every page.
- **Fast, low-token grounding for AI agents (built-in MCP):** A read-only GitHub Copilot Space holds only the hub `index.md` files (under 5% of the context window). Because the GitHub Copilot app and GitHub MCP server already include Space and repository tools natively (`get_copilot_space`, `get_file_contents`, `search_code`), there is no custom MCP server to host. Distribute the [`shared-context` skill](.github/skills/shared-context/SKILL.md) via a GitHub org Copilot plugin (preferably installed by default) so agents across every repository find the Space and fetch only the exact `wiki/` pages they need.
- **Automated upkeep instead of stale pages:** Scheduled GitHub Agentic Workflows (`gh aw`) read your live systems through read-only MCP servers, save provenance captures under `raw/`, and open small PRs into `wiki/`. A separate `pr-context-judge` workflow checks every factual change against the cited sources, approves clean PRs for squash-merge, and holds conflicts or missing evidence for a human.
- **Moldable to your organization:** The starter areas and node kinds (`domains`, `strategy`, `products`, `teams`, `OKRs`, `initiatives`, `assumptions`, `decisions`) are examples, not a fixed schema. Rename `domains` to `departments`, `tribes`, or `business units`, drop areas you do not use, or add your own kinds (such as `service`, `customer`, `regulation`, or `adr`).
- **Works with your existing stack:** The MCP presets under [`docs/mcp-presets/`](docs/mcp-presets/README.md) (Atlassian, Slack, DX) are examples. Add or swap in whichever read-only MCP servers connect to your organization's tools, such as Linear, Notion, Backstage, ServiceNow, SharePoint, Google Workspace, or an internal catalog.

Try the interactive **Example Org** starter right away in the [live GitHub Pages demo](https://pskoett.github.io/github-native-knowledge-graph/). The repository includes all 28 Example Org pages so the graph explorer, CLI, decay scanner, evals, and Copilot Space work on day one.

![Interactive Example Org knowledge graph on GitHub Pages](docs/images/graph-explorer-preview.png)

![How the index-only Copilot Space and shared-context skill work together](docs/images/space-retrieval-architecture.svg)

## How automated maintenance works

Internal wikis go stale when every edit depends on manual upkeep. In this template, four workflows handle routine maintenance and review in sequence:

1. **Detect changes and stage suggestions:** `weekly-context-maintenance` checks your connected read-only MCP servers for new or changed teams, owners, OKRs, strategies, initiatives, and overdue pages. `issue-context-intake` stages suggestions filed through GitHub Issues in `inbox/issues/`.
2. **Open small, bounded PRs:** Maintenance changes at most 20 `wiki/` files per run, writes new captures under `raw/` without editing old ones, and skips early backlog drafts.
3. **Check claims before merging:** `pr-context-judge` verifies each factual edit against the cited sources and `AGENTS.md`. Clean PRs receive `judge:approved` and squash-merge once `validate` and `evidence-review` pass. Contradictions and unverified claims receive `needs-human-review`.
4. **Keep GitHub output readable:** All four `gh aw` workflows load [`.github/skills/gh-aw-operations/SKILL.md`](.github/skills/gh-aw-operations/SKILL.md) for process guardrails and plain GitHub comments.

## Quickstart (3 tiers)

### Tier 1: GitHub only (no secrets, about 10 minutes)

1. Click **Use this template** to create your repository.
2. **Enable GitHub Pages:** Open **Settings -> Pages**, set **Source** to **GitHub Actions**, and run `Deploy knowledge graph to GitHub Pages`.
3. **If you are stopping at Tier 1 for now:** Open the **Actions** tab and disable the four `gh aw` workflows (`Issue context intake`, `PR context judge`, `Weekly context maintenance`, `Weekly context evaluation`) so scheduled runs do not fail without `COPILOT_API_KEY`.
4. **Set up the Copilot Space and distribute the `shared-context` skill:** Create an org-owned Copilot Space with only the hub `index.md` files attached (under 5% token overhead), paste [`docs/space/instructions.md`](docs/space/instructions.md), and publish [`.github/skills/shared-context/SKILL.md`](.github/skills/shared-context/SKILL.md) in a GitHub org Copilot plugin (preferably installed by default so every colleague's agent finds shared context automatically across all repos). See [`docs/space-distribution.md`](docs/space-distribution.md) for screenshots, plugin layout, and reasoning.
5. **Customize branding, context kinds, and starter data:**
   - Update `site.title` and `site.eyebrow` in [`context-maintenance.config.json`](context-maintenance.config.json).
   - Reshape the starter folders and `kind` values to match how your organization is structured (for example, changing `domains` to `departments` or adding custom kinds; see [`docs/wiki-maintenance.md`](docs/wiki-maintenance.md#customizing-context-kinds-and-areas)).
   - Update the **Organization Source Hierarchy** in [`AGENTS.md`](AGENTS.md) to name your systems of record.
   - Replace the Example Org starter pages with blank templates (then update [`.evals/context-frame.json`](.evals/context-frame.json) to match your new page IDs before running `npm run context:eval`):
     ```bash
     npm install
     npm run init -- --reset
     ```

### Tier 2: Automated maintenance with `gh aw`

Add `COPILOT_API_KEY` to turn on the agentic workflows:

1. Protect `main` with a ruleset requiring `validate` and `evidence-review`. Then enable **Allow auto-merge**, **Allow squash merging**, **Automatically delete head branches**, and **Allow GitHub Actions to create and approve pull requests** (exact order in [`docs/setup.md`](docs/setup.md)).
2. Create a fine-grained PAT with **Copilot Requests (Read-only)** and save it as `COPILOT_API_KEY` under **Settings -> Secrets and variables -> Actions -> Secrets**.
3. Run **Actions -> Copilot authentication smoke test** to confirm the token works.
4. Four compiled `gh aw` workflows are ready to run:
   - **Issue context intake** (`.github/workflows/issue-context-intake.md`): stages GitHub Issue suggestions (including **Suggest update** submissions) in `inbox/issues/`.
   - **Weekly context maintenance** (`.github/workflows/weekly-context-maintenance.md`): triages `inbox/issues/`, checks connected sources, and revalidates overdue pages.
   - **PR context judge** (`.github/workflows/pr-context-judge.md`): read-only verification judge (`judge:approved` or `needs-human-review`).
   - **Weekly context evaluation** (`.github/workflows/weekly-context-evaluation.md`): opens a weekly health, retrieval, and usefulness scorecard issue.

### Tier 3: Connect your organization's MCP servers

Without external connectors, the workflows only check files and issues inside GitHub. Connecting read-only MCP servers to your systems of record lets `weekly-context-maintenance` and `pr-context-judge` pull updates and verify claims automatically.

The connectors under [`docs/mcp-presets/`](docs/mcp-presets/README.md) (Atlassian, Slack, DX) are **examples, not requirements**. Pick the ones that match your stack or add any other read-only HTTP MCP server your organization uses (Linear, Notion, Backstage, ServiceNow, SharePoint, Google Workspace, architecture catalogs, and similar tools):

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
.agents/                        Optional local agent workspace setup script
templates/bootstrap/            Minimal blank starter used by `npm run init -- --reset`
LICENSE                         MIT license
```

## Local CLI commands

Requires Node.js 24+ (see `.nvmrc`).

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
