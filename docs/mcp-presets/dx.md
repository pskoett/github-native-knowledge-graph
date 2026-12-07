# DX MCP Preset (`getdx.com`)

Use this example to query team scorecards, entities, and initiatives from DX as dated measurement evidence.

## Required Secret

- `COPILOT_MCP_DX_API_TOKEN`: Read-only DX API bearer token.

## `gh aw` Workflow Snippet

Add `ai.getdx.com` to `network.allowed` and paste the following under `mcp-servers:` in `.github/workflows/weekly-context-maintenance.md` and `.github/workflows/pr-context-judge.md`, then run `gh aw compile`:

```yaml
network:
  allowed:
    - defaults
    - node
    - ai.getdx.com

mcp-servers:
  dx:
    type: http
    url: https://ai.getdx.com/mcp
    headers:
      Authorization: "Bearer ${{ secrets.COPILOT_MCP_DX_API_TOKEN }}"
    allowed:
      - listEntities
      - getEntityDetails
      - listScorecards
      - getScorecardInfo
      - listInitiatives
      - getInitiativeDetails
      - listTeams
      - getTeamDetails
      - queryData
```

## Prompt Guidance to Add

- Treat DX as **partial measurement evidence only**; never use DX team lists to redefine official organizational ownership.
- Always preserve snapshot dates and coverage caveats when summarizing metrics in `wiki/`.
