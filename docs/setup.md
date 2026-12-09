# Setup Guide

Follow the three tiers below in order. You can stop after Tier 1 for a zero-secret GitHub-native graph, add Tier 2 for automated GitHub Agentic Workflows (`gh aw`), and add Tier 3 when you want agents to cross-check live external systems via MCP.

---

## Tier 1: GitHub Pages + Copilot Space (Zero Secrets)

### 1. Create your repository from this template

Click **Use this template** on GitHub and clone your new repository.

### 2. Enable GitHub Pages

1. Go to **Settings -> Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push a commit to `main` or manually run **Actions -> Deploy knowledge graph to GitHub Pages**.
4. Open your published URL. The **GitHub** and **Suggest update** buttons automatically link to your repository via `GITHUB_REPOSITORY` during the GitHub Actions build.

### 3. Customize branding and theme

- Edit `site.eyebrow`, `site.title`, and `site.description` in [`context-maintenance.config.json`](../context-maintenance.config.json).
- Replace `web/public/logo.svg` with your organization's SVG icon if desired.
- Adjust colors or fonts by editing the `:root` CSS variables in `web/src/theme.css`.

### 4. Set up your GitHub Copilot Space

Follow [`docs/space-distribution.md`](space-distribution.md) to create an org-owned Copilot Space attached to the `wiki/` folder and paste [`docs/space/instructions.md`](space/instructions.md) into the Space's instructions field.

### 5. Replace the Example Org example data

When you are ready to replace the Example Org starter graph with your own organization:

```bash
npm install
npm run init -- --reset
```

Then:
1. Update the **Organization Source Hierarchy** in [`AGENTS.md`](../AGENTS.md).
2. Fill in your domains, teams, products, strategy, and raw provenance under `wiki/` and `raw/`.
3. Update `.evals/context-frame.json` and `docs/space/core-pages.json` to reference your new page IDs.
4. Run `npm run lint && npm run context:decay -- --check && npm run context:eval -- --check`.

---

## Tier 2: GitHub Agentic Workflows (`gh aw`)

### 1. Repository settings

1. **Settings -> General -> Pull Requests:** Enable **Allow squash merging**, **Allow auto-merge**, and **Automatically delete head branches**.
2. **Settings -> Actions -> General -> Workflow permissions:** Select **Read and write permissions** and check **Allow GitHub Actions to create and approve pull requests**.
3. **Settings -> Rules -> Rulesets (recommended):** Protect `main` and require the `validate` check (from `context-check.yml`) and `evidence-review` check (from `context-decay.yml`).

### 2. Add `COPILOT_API_KEY` (and optional `GH_AW_CI_TRIGGER_TOKEN`)

1. Create a fine-grained Personal Access Token (PAT) with **Account permissions -> Copilot Requests (Read-only)** (or use your organization's approved Copilot token).
2. Add it as a repository secret named `COPILOT_API_KEY` under **Settings -> Secrets and variables -> Actions**.
3. *(Optional, recommended if you enforce required PR checks on `main`)* Add a fine-grained PAT with **Contents: Read and write** on this repository as `GH_AW_CI_TRIGGER_TOKEN`. `refresh-maintenance-prs.yml` uses it only for pushing refreshed maintenance branches so GitHub triggers native `pull_request` checks (`validate`, `evidence-review`, and `pr-context-judge`) cleanly without hitting `GITHUB_TOKEN` push restrictions. If omitted, it falls back to `GH_TOKEN` + `workflow_dispatch`.
4. Run **Actions -> Copilot authentication smoke test** (`context-auth-smoke.yml`) to verify `COPILOT_API_KEY`.

### 3. Workflows included out of the box

| Workflow | Trigger | Purpose |
| --- | --- | --- |
| `issue-context-intake.md` | Issue opened / edited | Captures valid context suggestions into `inbox/issues/` via an inbox-only PR. |
| `pr-context-judge.md` | Content-only PR touching `wiki/` or `raw/` | Read-only verification judge; applies `judge:approved` or `needs-human-review`. |
| `weekly-context-maintenance.md` | Daily schedule + manual dispatch | Triages `inbox/issues/` and audits overdue `wiki/` pages. |
| `weekly-context-evaluation.md` | Weekly (Fridays) + manual dispatch | Runs deterministic health/retrieval checks + advisory usefulness grading and opens a scorecard issue. |
| `refresh-maintenance-prs.yml` | Push to `main` + workflow completion | Auto-refreshes additive `wiki/log.md` conflicts and merges judge-approved content-only PRs. |

All four `gh aw` workflows load `.github/skills/gh-aw-operations/SKILL.md` for
execution guardrails and plain, human-readable GitHub PR bodies, judge
verdicts, and contributor comments.

Whenever you edit any `.github/workflows/*.md` file, recompile its lockfile with the GitHub Agentic Workflows CLI:

```bash
gh extension install github/gh-aw   # one-time install
gh aw compile
```

Commit both the `.md` source and the regenerated `.lock.yml` file.

---

## Tier 3: Connect External MCP Servers (Optional)

Out of the box, all workflows run strictly GitHub-native (using only GitHub MCP and repository files). To let agents cross-check live organizational systems:

1. Review the modular examples under [`docs/mcp-presets/`](mcp-presets/README.md) (`atlassian.md`, `slack.md`, `dx.md`).
2. Add the desired `network.allowed` hosts and `mcp-servers:` blocks to `.github/workflows/weekly-context-maintenance.md` and `.github/workflows/pr-context-judge.md`.
3. Add the matching API secrets under **Settings -> Secrets and variables -> Actions**.
4. Recompile with `gh aw compile`.
5. Optionally paste the same server definitions into your repository's Copilot Coding Agent MCP configuration using [`docs/copilot-mcp.example.json`](copilot-mcp.example.json) as a template.
