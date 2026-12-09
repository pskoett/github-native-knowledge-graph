# GitHub Copilot Space and `shared-context` skill

A GitHub Copilot Space paired with the [`shared-context` skill](../.github/skills/shared-context/SKILL.md) lets colleagues and coding agents ask questions about strategy, domains, products, teams, initiatives, and decisions with nothing to host. The GitHub Copilot app and GitHub MCP server already include the Space and repository MCP tools natively (`get_copilot_space`, `list_copilot_spaces`, `get_file_contents`, `search_code`), so you do not need to deploy a database, backend, or custom MCP server.

Both the Space and the skill are read-only. Updates still go through GitHub Issues (`inbox/issues/`) and reviewed pull requests into `main`.

![How the index-only Copilot Space and shared-context skill work together](images/space-retrieval-architecture.svg)

## Why attach only hub `index.md` files

In GitHub Copilot Spaces, every file listed under **Sources** loads into the Space context window on every turn (shown by the `%` meter next to each file).

- Attaching full pages or `wiki/log.md` wastes context fast. A growing changelog alone can take 20% or more of the Space window before anyone asks a question.
- Attaching maintainer files (`AGENTS.md`, `.github/skills/`) adds tooling rules that Q&A users do not need.
- Attaching only the hub `index.md` files (`wiki/index.md`, `wiki/domains/index.md`, `wiki/products/index.md`, `wiki/teams/index.md`, `wiki/people/index.md`) gives the agent the full map of the organization in under 5% of the window.

The two pieces then work in order:

1. The Space loads the lightweight hub indexes so the agent sees every domain, product, team, person, initiative, and reference link.
2. The `shared-context` skill tells the agent where the Space and repository live, so it reads the Space indexes first (`get_copilot_space`) and fetches only the 1 to 3 exact `wiki/...` pages needed from `<OWNER>/<REPO>` on `main` (`get_file_contents` or `search_code`).
3. Because each `index.md` tracks `main` and leaf pages are read directly from `main`, every merged PR updates the Space map and GitHub Pages site automatically.

> **Using github.com web chat without an agent?** Test a question whose answer lives below `index.md` (for example, *"What are Customer Web's OKRs?"*). If web chat says it lacks that detail, either use Copilot with the `shared-context` skill (Desktop, CLI, IDE, or agent mode) to keep tokens low, or attach the repository source so web chat can search all of `wiki/`.

## Example Org Space setup

Here is the Example Org Copilot Space with only the five hub `index.md` files attached, each using under 1% of the context window:

![Configured Example Org Copilot Space showing instructions and five index.md sources under 1% each](images/copilot-space-setup.png)

## Step 1: Create the Copilot Space

1. Push your repository to GitHub (`main` branch).
2. Create an organization-owned Copilot Space under **github.com -> Copilot -> Spaces -> Create space**.
3. Give every intended viewer at least **Read** access to this repository. GitHub hides repository-backed Space sources from users who do not have repo read access.
4. Add a short description (for example, *"Shared strategy, domains, teams, products, and decisions for Example Org"*).
5. Click **+ Add sources -> Add files from GitHub** and attach only the hub `index.md` files on `main` (listed in [`docs/space/core-pages.json`](space/core-pages.json)):
   - `wiki/index.md`
   - `wiki/domains/index.md`
   - `wiki/products/index.md`
   - `wiki/teams/index.md`
   - `wiki/people/index.md`
   When you add new top-level hubs later (such as `wiki/initiatives/index.md`, `wiki/policies/index.md`, or `wiki/references/index.md`), add those `index.md` files too. Skip `wiki/log.md`, `AGENTS.md`, and `.github/skills/`.
6. Copy everything below the horizontal rule in [`docs/space/instructions.md`](space/instructions.md), replace `<ORG_NAME>` and `<OWNER>/<REPO>`, and paste it into **Instructions**.
7. Set general consumers as **Viewer** and maintainers as **Editor**.

Viewers need a Copilot plan with Spaces enabled by organization policy.

## Step 2: Distribute the `shared-context` skill via an org plugin

The Space holds the map, and the [`shared-context` skill](../.github/skills/shared-context/SKILL.md) tells Copilot agents where that map and repository live and when to check them.

Package the skill in a GitHub organization Copilot plugin and enable it as a **default-installed plugin** across your organization whenever possible. When the plugin is installed by default, colleagues do not have to remember to add it or copy files into every repository. Every Copilot session automatically knows how to find your shared context.

### Recommended: GitHub organization Copilot plugin (installed by default)

1. Fill in `<OWNER>/<SPACE_NAME>` and `<OWNER>/<REPO>` at the top of `.github/skills/shared-context/SKILL.md`.
2. Add the customized skill to your organization's Copilot plugin marketplace repository (for example `<ORG>/agent-plugins`):

```text
.github/plugin/marketplace.json
plugins/org-context/
  plugin.json
  skills/
    shared-context/
      SKILL.md
```

3. Register the plugin in `.github/plugin/marketplace.json`:

```json
{
  "name": "org-agent-plugins",
  "owner": { "name": "Example Org" },
  "metadata": {
    "description": "Organization Copilot agent plugins.",
    "version": "0.1.0"
  },
  "plugins": [
    {
      "name": "org-context",
      "description": "Shared organizational context lookup via Copilot Space and GitHub MCP.",
      "source": "./plugins/org-context"
    }
  ]
}
```

4. Declare the skills directory in `plugins/org-context/plugin.json`:

```json
{
  "name": "org-context",
  "description": "Shared organizational context lookup via Copilot Space and GitHub MCP.",
  "version": "0.1.0",
  "author": { "name": "Example Org" },
  "skills": "skills/"
}
```

5. **Install by default across your organization:** Configure your organization or enterprise Copilot plugin settings (or workstation bootstrap script) so `org-context@org-agent-plugins` is enabled by default for all members. Users can also install or update it manually with Copilot CLI:

```bash
copilot plugin marketplace add <ORG>/agent-plugins
copilot plugin install org-context@org-agent-plugins
```

6. Make sure users have the GitHub MCP server enabled so agents can call `get_copilot_space`, `get_file_contents`, and `search_code`.

### Alternative: repository-level install

If you do not run an organization plugin marketplace yet, copy the customized `.github/skills/shared-context/SKILL.md` into each repository where agents need shared organizational context.

## Step 3: Verify the setup

Open Copilot with the `shared-context` skill active and run two checks:

1. **Index-to-page lookup:** *"Which team owns Customer Web, and what are Customer Web's current OKRs?"*
   The agent should read the Space indexes, fetch `wiki/products/customer-web/index.md` and `wiki/products/customer-web/okr.md` on demand, and cite both files.
2. **Freshness and gaps:** *"Is the `self-serve-onboarding` assumption up to date, and what is Data & Insights' domain strategy?"*
   The agent should flag `wiki/assumptions/self-serve-onboarding.md` as overdue (`review_by: 2026-07-31`) and state plainly that `wiki/domains/data-insights/index.md` has no domain strategy yet.

## Keeping it current

Attached `index.md` files track `main`, so no sync job is needed. Merged PRs update the Space map and GitHub Pages automatically. When you add a new hub `index.md` to `wiki/`, add that one file to the Space's **Sources**.
