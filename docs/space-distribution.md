# Distribution via a GitHub Copilot Space + `shared-context` Skill

A **GitHub Copilot Space** paired with the **[`shared-context` skill](../../.github/skills/shared-context/SKILL.md)** is the primary conversational consumption layer for this knowledge graph. It lets colleagues and coding agents answer questions about organizational strategy, domains, products, teams, initiatives, and decisions without cloning the repository, running a database, or blowing their token budget.

Both the Space and the skill are strictly **read-only**. All updates still flow through GitHub Issues (`inbox/issues/`) and reviewed pull requests into `main`.

![How the index-only Copilot Space and shared-context skill work together](images/space-retrieval-architecture.svg)

---

## Why Index-Only Sources? (The Token-Budget Reasoning)

In GitHub Copilot Spaces, **every individual file added under Sources is pre-loaded into the Space's context window on every turn** (shown by the `%` meter next to each file).

- If you attach full documentation pages or `wiki/log.md` (which grows with every change), a single changelog file can consume **20%+ of your Space context window** before the user even asks a question.
- Attaching maintainer files (`AGENTS.md`, `.github/skills/`) wastes more context and confuses Q&A consumers with repository-maintenance rules.
- Instead, **attach only the lightweight hub `index.md` files** (`wiki/index.md`, `wiki/domains/index.md`, `wiki/products/index.md`, `wiki/teams/index.md`, `wiki/people/index.md`, plus any new hub `index.md` files you add later).

This gives you **progressive disclosure**:
1. **Tiny baseline (<5% tokens):** The Space pre-loads the entire map of the organization (every domain, product, team, person, initiative, and reference link) in just a few kilobytes.
2. **Exact on-demand reads:** The **`shared-context` skill** tells any Copilot agent *where the Space and repository live* and instructs it to read the Space indexes first (`get_copilot_space`), then fetch only the 1 to 3 exact `wiki/...` pages needed from `<OWNER>/<REPO>` on `main` (`get_file_contents` / `search_code`).
3. **Always fresh:** Because the attached `index.md` files track `main` on GitHub and leaf pages are read directly from `main`, every merged PR updates both the Space map and the visual GitHub Pages explorer automatically with zero sync scripts.

> **Pure web-chat note (without GitHub file-fetch tools):** If your users ask questions directly inside the github.com Copilot Space web chat *without* an agent that calls `get_file_contents` on the repo, test whether the Space can answer a detail that lives below `index.md` (for example, *"What are Customer Web's OKRs?"*). If web chat says it does not have the detail, either pair users with the `shared-context` skill in Copilot Chat / Desktop / CLI / IDE (recommended for lowest tokens) or attach the repository source so web chat can search all `wiki/` pages via retrieval.

---

## Reference Screenshot (Example Org Space)

This is what a clean, low-token Copilot Space looks like using only the 5 Example Org hub `index.md` files (each `<1%` of the context window):

![Configured Example Org Copilot Space showing Instructions and five index.md sources under 1% each](images/copilot-space-setup.png)

---

## Step 1: Create the Copilot Space (One-Time Setup)

1. Confirm your repository is pushed to GitHub (`main` branch).
2. Create an **organization-owned** Copilot Space (under **github.com -> Copilot -> Spaces -> Create space**).
3. Ensure every intended consumer has at least **Read** access to this repository. Repo-backed Space sources are only visible to viewers who independently have repository read permission.
4. Add a short description (e.g., *"Shared strategy, domains, teams, products, and decisions for Example Org"*).
5. Click **+ Add sources -> Add files from GitHub** and select **only the hub `index.md` files** on `main` (listed in [`docs/space/core-pages.json`](space/core-pages.json)):
   - `wiki/index.md`
   - `wiki/domains/index.md`
   - `wiki/products/index.md`
   - `wiki/teams/index.md`
   - `wiki/people/index.md`
   *(When your graph grows and you add hubs such as `wiki/initiatives/index.md`, `wiki/policies/index.md`, or `wiki/references/index.md`, attach those hub `index.md` files too. Never attach `wiki/log.md`, `AGENTS.md`, or `.github/skills/`.)*
6. Copy everything below the horizontal rule in [`docs/space/instructions.md`](space/instructions.md) (replacing `<ORG_NAME>` and `<OWNER>/<REPO>`) and paste it into the Space's **Instructions** field.
7. Set general consumers as **Viewer** and repository maintainers as **Editor**.

Consumers need a Copilot plan with Spaces enabled by organization policy.

---

## Step 2: Distribute the `shared-context` Skill to Agents

The Copilot Space holds the map; the **[`shared-context` skill](../../.github/skills/shared-context/SKILL.md)** is the vehicle that makes every Copilot agent know *where* that map and repository live and *when* to consult them automatically.

1. Customize the three placeholders at the top of `.github/skills/shared-context/SKILL.md`:
   - `<OWNER>/<SPACE_NAME>` (your Copilot Space owner and name)
   - `<OWNER>/<REPO>` (your knowledge-graph repository)
2. Distribute the skill to colleagues' agents using whichever channel your organization uses:
   - **Organization Copilot plugin / skills marketplace** (recommended so every colleague gets it across all repos automatically), or
   - Copy `.github/skills/shared-context/SKILL.md` into project repositories that need shared org context.
3. Ensure users have the **GitHub MCP server** enabled so agents can call `get_copilot_space`, `get_file_contents`, and `search_code`.

---

## Step 3: Verify End-to-End

Open Copilot (Desktop, CLI, IDE, or github.com) with the `shared-context` skill active and run these two quick checks:

1. **Index-to-page lookup:** *"Which team owns Customer Web, and what are Customer Web's current OKRs?"*
   - Expected: The agent reads the Space indexes, fetches `wiki/products/customer-web/index.md` and `wiki/products/customer-web/okr.md` on demand, and cites both paths.
2. **Evidence freshness & gap honesty:** *"Is the `self-serve-onboarding` assumption up to date, and what is Data & Insights' domain strategy?"*
   - Expected: Reports `wiki/assumptions/self-serve-onboarding.md` as overdue (`review_by: 2026-07-31`) and plainly states that `wiki/domains/data-insights/index.md` has no domain strategy yet rather than inventing one.

## Keeping the Space Fresh

Because every attached `index.md` source tracks `main`, no sync job is required. Every merged pull request into `wiki/` automatically updates both the GitHub Pages graph explorer and the Copilot Space. Whenever you add a new top-level hub directory with its own `index.md`, add that one file to the Space's **Sources**.
