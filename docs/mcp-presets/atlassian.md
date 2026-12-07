# Atlassian MCP Preset (Jira & Confluence)

Use this example to let maintenance and PR-judge workflows verify Jira issues, OKRs, initiatives, and Confluence pages against your Atlassian Cloud site.

## Required Secret

- `COPILOT_MCP_ATLASSIAN_BASIC_AUTH`: Base64-encoded `<service-account-email>:<atlassian-api-token>` (without the `Basic ` prefix).

## `gh aw` Workflow Snippet

Add `mcp.atlassian.com` to `network.allowed` and paste the following under `mcp-servers:` in `.github/workflows/weekly-context-maintenance.md` and `.github/workflows/pr-context-judge.md`, then run `gh aw compile`:

```yaml
network:
  allowed:
    - defaults
    - node
    - mcp.atlassian.com

mcp-servers:
  atlassian:
    type: http
    url: https://mcp.atlassian.com/v2/mcp
    headers:
      Authorization: "Basic ${{ secrets.COPILOT_MCP_ATLASSIAN_BASIC_AUTH }}"
    allowed:
      - atlassianUserInfo
      - getAccessibleAtlassianResources
      - getJiraIssue
      - searchJiraIssuesUsingJql
      - searchConfluence
      - getConfluenceContent
```

## Prompt Guidance to Add

- Verify your Atlassian site URL via `getAccessibleAtlassianResources` before querying.
- Keep all calls read-only; capture verified summaries as dated files under `raw/` before updating `wiki/`.
