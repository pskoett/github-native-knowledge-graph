# Distribution via a GitHub Copilot Space

A **GitHub Copilot Space** is the primary conversational consumption layer for this knowledge graph. It lets colleagues ask questions about organizational strategy, domains, products, teams, initiatives, and decisions directly in Copilot without cloning the repository or running any external server.

A Space is a **read-only projection** of `wiki/`. All updates still flow through GitHub Issues (`inbox/issues/`) and reviewed pull requests into `main`.

## Attach Strategy: `wiki/` Folder Only

Attach the **`wiki/` folder** of your repository as a repository source (it automatically tracks `main`). If your GitHub UI only offers whole-repository attach rather than folder selection, attach the repository and rely on `docs/space/instructions.md`, which scopes answers to `wiki/` only.

Do **not** pin `AGENTS.md`, `.github/skills/`, or `wiki/log.md` as individual fallback files: maintainer/tooling rules add noise and `wiki/log.md` grows rapidly as a changelog, consuming disproportionate Space context budget.

## One-Time Setup

1. Confirm your repository is pushed to GitHub and decide whether it is private or internal/public.
2. Create an **organization-owned** Copilot Space (under **github.com -> Copilot -> Spaces**).
3. Ensure every intended consumer has at least **Read** access to this repository. Repo-backed Space sources are only visible to viewers who independently have repository read permission.
4. Click **Add sources -> GitHub repository** and attach the **`wiki/` folder** on `main`.
5. Copy everything below the horizontal rule in [`docs/space/instructions.md`](space/instructions.md) and paste it into the Space's **Instructions** field.
6. Set general consumers as **Viewer** and repository maintainers as **Editor**.

Consumers need a Copilot plan with Spaces enabled by organization policy.

## IDE & Desktop App Caveat (Test Before Rollout)

On **github.com web chat**, an attached `wiki/` folder source is indexed and searched normally.

In **IDE agent mode** and some **desktop/MCP Space clients**, repository-folder sources may be omitted when reading a Space via MCP (leaving only Space instructions, individual GitHub file links, free-text notes, and issues/PRs).

**Test this right after setup:** open the Space in your team's preferred client and ask a question answerable only from `wiki/` (for example, *"Which team owns Customer Web?"*).

- If it answers accurately with citations -> you are done.
- If folder context is missing -> add the high-value entry pages listed in [`docs/space/core-pages.json`](space/core-pages.json) as individual GitHub file sources in the Space so a reliable baseline always loads across every client.

## Keeping the Space Fresh

Because the `wiki/` folder source tracks `main`, no sync job is required. Every merged pull request into `wiki/` automatically updates both the GitHub Pages graph explorer and the Copilot Space.
