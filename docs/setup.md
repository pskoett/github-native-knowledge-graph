# Setup Guide

Follow the three tiers below in order. You can stop after Tier 1 for a zero-secret GitHub-native graph, add Tier 2 for automated GitHub Agentic Workflows (`gh aw`), and add Tier 3 when you want agents to cross-check live external systems via MCP.

---

## Tier 1: GitHub Pages + Copilot Space (Zero Secrets)

### 1. Create your repository from this template

Click **Use this template** on GitHub and clone your new repository.

> **Note:** GitHub copies only repository files and branches when creating from a template. Repository settings, GitHub Pages, branch rulesets, Actions permissions, and Actions secrets/variables are never copied and must be configured once in your new repository.

### 2. Enable GitHub Pages

1. Go to **Settings -> Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push a commit to `main` or manually run **Actions -> Deploy knowledge graph to GitHub Pages**.
4. Open your published URL. The **GitHub** and **Suggest update** buttons automatically link to your repository via `GITHUB_REPOSITORY` during the GitHub Actions build.

> **Private personal repos:** GitHub Pages, branch rulesets, and **Allow auto-merge** require either a **public** repository, GitHub Pro, or a GitHub Team/Enterprise organization.

> **Stopping at Tier 1 (no API keys)?** Open the **Actions** tab and disable the four `gh aw` workflows (`Issue context intake`, `PR context judge`, `Weekly context maintenance`, `Weekly context evaluation`) so their scheduled runs do not fail without `COPILOT_API_KEY`. You can re-enable them later when adopting Tier 2.

### 3. Customize branding and theme

- Edit `site.eyebrow`, `site.title`, and `site.description` in [`context-maintenance.config.json`](../context-maintenance.config.json).
- Replace `web/public/logo.svg` with your organization's SVG icon if desired.
- Adjust colors or fonts by editing the `:root` CSS variables in `web/src/theme.css`.

### 4. Set up your GitHub Copilot Space & `shared-context` skill

Follow [`docs/space-distribution.md`](space-distribution.md) to:
1. Create an org-owned Copilot Space attached **only to the hub `index.md` files** (listed in [`docs/space/core-pages.json`](space/core-pages.json)) so pre-loaded token usage stays under 5%.
2. Paste [`docs/space/instructions.md`](space/instructions.md) into the Space's **Instructions** field.
3. Customize [`.github/skills/shared-context/SKILL.md`](../.github/skills/shared-context/SKILL.md) and publish it in a GitHub organization Copilot plugin (preferably installed by default for all members) so colleagues' agents automatically know where to find the Space and fetch specific `wiki/` pages on demand via GitHub MCP. See [`docs/space-distribution.md`](space-distribution.md#step-2-distribute-the-shared-context-skill-via-an-org-plugin) for the plugin manifest layout and CLI commands.

### 5. Replace the Example Org example data

When you are ready to replace the Example Org starter graph with your own organization:

```bash
npm install
npm run init -- --reset
```

Then:
1. Reshape the starter folders and `kind` types if needed (for example, changing `domains` to `departments` or adding new kinds; see [`docs/wiki-maintenance.md`](wiki-maintenance.md#customizing-context-kinds-and-areas)).
2. Update the **Organization Source Hierarchy** in [`AGENTS.md`](../AGENTS.md).
3. Fill in your organization's pages and raw provenance under `wiki/` and `raw/`.
4. Update `.evals/context-frame.json` and `docs/space/core-pages.json` to reference your new page IDs and hub paths.
5. Run `npm run lint && npm run context:decay -- --check && npm run context:eval -- --check`.

---

## Tier 2: GitHub Agentic Workflows (`gh aw`)

### 1. Repository settings (apply in this order)

1. **Settings -> Rules -> Rulesets (do this first):** Protect `main` and require the `validate` check (from `context-check.yml`) and `evidence-review` check (from `context-decay.yml`).
   - *Why first:* GitHub keeps **Allow auto-merge** grayed out until `main` has at least one branch protection rule or ruleset with a merge requirement (and requires a public repo, GitHub Pro, or a Team/Enterprise org).
2. **Settings -> General -> Pull Requests:**
   - Enable **Allow squash merging**, **Allow auto-merge**, and **Automatically delete head branches**.
   - Keep **Pull request permissions -> Creation allowed by: Collaborators only** (blocks unsolicited PRs on public repos while still allowing collaborators and GitHub Actions to open PRs).
3. **Settings -> Actions -> General -> Workflow permissions:** Select **Read and write permissions** and check **Allow GitHub Actions to create and approve pull requests**.

### 2. Add `COPILOT_API_KEY` (and optional `GH_AW_CI_TRIGGER_TOKEN`)

Add these under **Settings -> Secrets and variables -> Actions -> Secrets** (not Variables; GitHub workflows read `secrets.*`, and empty secrets are not supported):

1. Create a fine-grained Personal Access Token (PAT) with **Account permissions -> Copilot Requests (Read-only)** (or use your organization's approved Copilot token).
2. Add it as a repository secret named `COPILOT_API_KEY`.
3. *(Optional, recommended when required PR checks are enabled on `main`)* Add a fine-grained PAT with **Contents: Read and write** on this repository as `GH_AW_CI_TRIGGER_TOKEN`. `refresh-maintenance-prs.yml` uses it only for pushing refreshed maintenance branches so GitHub triggers native `pull_request` checks (`validate`, `evidence-review`, and `pr-context-judge`) cleanly without hitting `GITHUB_TOKEN` push restrictions. If omitted, it falls back to `GH_TOKEN` + `workflow_dispatch`.
4. Run **Actions -> Copilot authentication smoke test** (`context-auth-smoke.yml`) to verify `COPILOT_API_KEY`.

> **Public repository security note:** `issue-context-intake.md` defaults to `roles: all` for internal organization repositories where any colleague may submit suggestions. If your repository is **public** and has `COPILOT_API_KEY` configured, change `roles: all` to `roles: [admin, maintainer, write]` in `.github/workflows/issue-context-intake.md` and run `gh aw compile` so external users cannot trigger your Copilot token by opening issues.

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
