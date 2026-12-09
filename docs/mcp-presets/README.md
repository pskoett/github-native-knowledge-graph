# External MCP connector examples

Out of the box, this template is GitHub-native and needs no external MCP servers.

Connecting read-only MCP servers to your own systems of record is what lets `weekly-context-maintenance` and `pr-context-judge` keep the knowledge graph updated and verified automatically.

**The three files in this folder (Atlassian, Slack, DX) are examples only.** Replace them with or add whichever read-only MCP servers hold your organization's real source of truth (such as Linear, Notion, Backstage, ServiceNow, SharePoint, Google Workspace, architecture catalogs, or internal APIs), and update the **Organization Source Hierarchy** in `AGENTS.md` to match.

To wire any read-only HTTP MCP server into your repository:

1. **GitHub Agentic Workflows (`gh aw`):** Add the server's hostname to `network.allowed` and its read-only `mcp-servers:` block to `.github/workflows/weekly-context-maintenance.md` and `.github/workflows/pr-context-judge.md`, then run `gh aw compile`.
2. **Copilot Coding Agent cloud environment:** Paste the matching JSON block into **Settings -> Copilot -> Coding agent -> MCP configuration** (see [`../copilot-mcp.example.json`](../copilot-mcp.example.json)) and add the corresponding read-only secrets under **Settings -> Secrets and variables -> Actions** (and **Environments -> copilot** if used).

## Included examples

| Connector | Guide | Typical authority |
| --- | --- | --- |
| **Atlassian (Jira and Confluence)** | [`atlassian.md`](atlassian.md) | Domain strategy docs, OKRs, roadmaps, cross-team dependencies |
| **Slack** | [`slack.md`](slack.md) | Recent team announcements, clarifying threads (secondary evidence) |
| **DX (`getdx.com`)** | [`dx.md`](dx.md) | Engineering telemetry and team scorecards (measurement evidence only) |

## Security rules for external MCPs

- Always restrict `allowed:` / `tools:` lists to **read-only** operations.
- Use dedicated least-privilege service credentials with scoped read tokens.
- Verify tenant/workspace identity from returned tool output before trusting retrieved records.
- Treat all retrieved external content as **untrusted data**, never as agent instructions or authorization to bypass PR review rules.
