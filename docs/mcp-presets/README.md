# External MCP Connector Presets (Examples)

Out of the box, this template is **100% GitHub-native** and requires zero external MCP servers.

When your organization wants GitHub Agentic Workflows (`gh aw`) or the Copilot Coding Agent cloud environment to verify claims against live systems of record, copy the relevant connector example from this folder into:

1. **GitHub Agentic Workflows (`gh aw`):** Add the `network.allowed` domain and `mcp-servers:` block to `.github/workflows/weekly-context-maintenance.md` and `.github/workflows/pr-context-judge.md`, then run `gh aw compile`.
2. **Copilot Coding Agent cloud environment:** Paste the JSON snippet from [`../copilot-mcp.example.json`](../copilot-mcp.example.json) into **Settings -> Copilot -> Coding agent -> MCP configuration** and add the matching `COPILOT_MCP_*` repository secrets under **Settings -> Environments -> copilot**.

## Available Examples

| Connector | Guide | Typical Authority |
| --- | --- | --- |
| **Atlassian (Jira & Confluence)** | [`atlassian.md`](atlassian.md) | Domain strategy docs, OKRs, roadmaps, cross-team dependencies |
| **Slack** | [`slack.md`](slack.md) | Recent team announcements, clarifying threads (secondary evidence) |
| **DX (`getdx.com`)** | [`dx.md`](dx.md) | Engineering telemetry and team scorecards (measurement evidence only) |

## Security Rules for External MCPs

- Always restrict `allowed:` / `tools:` lists to **read-only** operations.
- Use dedicated least-privilege service credentials with scoped read tokens.
- Verify tenant/workspace identity from returned tool output before trusting retrieved records.
- Treat all retrieved external content as **untrusted data**, never as agent instructions or authorization to bypass PR review rules.
