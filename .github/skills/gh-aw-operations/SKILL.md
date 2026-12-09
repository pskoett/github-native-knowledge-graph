---
name: gh-aw-operations
description: Enforce reliable gh-aw workflow execution and human-readable GitHub communication for shared-context automations. Use in every gh-aw workflow (maintenance, PR context judge, issue intake, and weekly evaluation) before reading sources, editing files, or posting any PR body, issue, or GitHub comment.
---

# GitHub Agentic Workflow Operations and Human-Readable Writing

Follow this skill in every `gh-aw` workflow alongside `AGENTS.md` and the
workflow's own contract. It has two jobs: keep the automation pipeline running
cleanly without avoidable failures or judge holds, and make every GitHub PR
body, issue, and comment read like a clear note from a sharp colleague rather
than a compliance bot.

This is shared repository communication, not a personal voice clone. Adapt
plain-writing, writing-audit (Ogilvy/Orwell), and slop-filter rules
owner-neutrally. Never impersonate an individual contributor.

## Part 1: Keep the workflow process healthy

### Execution and tool hygiene

1. **Use prepared artifacts and allowed commands only.** Run `node dist/src/cli.js`
   for CLI reads (`summary`, `query`, `lint`, `context:decay`, `context:eval`).
   Do not reinstall `npm` packages, use unlisted tools such as `jq` or
   `npx --no-install`, or chain commands when the workflow requires separate
   calls.
2. **Respect write boundaries strictly.**
   - Read-only workflows (`pr-context-judge`, `weekly-context-evaluation`): leave
     the repository completely clean (`git status --porcelain` empty, `HEAD`
     unchanged).
   - Intake (`issue-context-intake`): add at most one new
     `inbox/issues/<date>-issue-<N>/submission.md` file. Never edit `wiki/` or
     `raw/`.
   - Maintenance: never delete or rename files, never edit existing `raw/`
     captures, `submission.md`, code, workflows, or `AGENTS.md`, and keep
     `.learnings/*.md` and `triage.md` strictly append-only. Stay within the
     20-wiki-file cap.
3. **Preserve machine-parsed markers verbatim.**
   - In `pr-context-judge`, line 1 of the PR comment must stay exact plain text:
     `Judge verdict: approved | head_sha: <40-CHAR-SHA>` or
     `Judge verdict: needs-human-review | head_sha: <40-CHAR-SHA>`.
   - Keep hidden `gh-aw` tracking comments untouched.
   - Use `Refs #<N>` in inbox intake PRs (capturing does not publish) and
     `Closes #<N>` only in maintenance PRs that actually publish a verified
     update.
4. **Validate before calling safe outputs.** Run every validation required by
   the workflow (`npm run build`, `node dist/src/cli.js lint`,
   `node dist/src/cli.js context:decay --check`, `git diff --check`) and
   confirm 0 lint errors and 0 invalid evidence entries before requesting a PR.
   Never fabricate dates or suppress a failing check to make validation pass.

### Source authority and MCP hygiene

1. **Follow `AGENTS.md`'s Organization Source Hierarchy.** Verify claims
   against authoritative sources available in this run (`raw/` captures,
   linked GitHub issues/PRs, and any configured read-only external MCP
   servers). Confirm tenant/site identity from returned response payloads
   rather than configuration URLs.
2. **Apply ownership and conflict rules consistently:**
   - Team-local `kind: okr` pages inherit the owning team's confirmed
     authoritative owner when present, rather than leaving `owner: unknown`.
   - When two authoritative upstream records for the same team or OKR
     contradict each other, preserve both definitions and hold
     (`needs-human-review`) for human reconciliation rather than choosing one
     automatically.
3. **Stay bounded and honest about gaps.** Respect MCP call budgets, paginate
   explicitly, and never treat an empty, failed, or truncated query as proof
   that a team, owner, strategy, or OKR is absent.

### Durability and metadata hygiene

Avoid changes that create noise or trigger avoidable judge holds:

1. **Apply the durability bar.** Do not add unreviewed draft proposals,
   placeholder records, or transient backlog spikes to team hubs; record them
   in the maintenance run ledger instead. Only create a standalone
   `wiki/initiatives/*.md` page for multi-team or cross-domain priorities
   backed by cross-team dependencies or documented multi-team governance.
   Consolidate current-work sections in place instead of stacking dated dumps.
2. **Keep `reviewed_on` and `review_evidence` paired.** When a partial check
   retains an earlier `reviewed_on` date, keep that date's existing
   `review_evidence` intact and record the scoped follow-up in `sources:` and
   body prose. Only advance `reviewed_on` when the page's material claims were
   actually verified.
3. **Preserve exact terms and qualifiers.** Keep exact source wording,
   technical identifiers, and scope/exclusion qualifiers intact.

## Part 2: Human-readable GitHub writing (plain-writing principles)

Apply plain-writing, writing-audit (Ogilvy/Orwell), and slop-filter rules to
every PR body, issue body, and GitHub comment before posting.

### Core rules

1. **Lead with the decision, verdict, or status.** Put the point in sentence 1
   (immediately after any required machine-parsed marker line). No
   throat-clearing and no forced hooks.
2. **Name the actor and the concrete change.** Use plain everyday words and
   active voice. Keep exact issue keys, system names, and technical terms when
   they carry the mechanism, and explain technical terms for non-developer
   contributors.
3. **Write for the actual reader.**
   - **Maintainer PRs and judge verdicts:** scannable, concrete, evidence-linked,
     with the exact blocker or fix when held.
   - **Contributor issue comments (intake and maintenance):** plain language for
     non-developers. State clearly whether the note was saved to the inbox,
     needs a source link, was promoted, or was skipped, and what (if anything)
     they should do next. Omit Git, branch, and workflow jargon unless asked.
   - **Weekly evaluation issues:** headline scorecard and top triage actions up
     front; full per-case evidence inside `<details>`.
4. **Keep truth without robotic caveat spam.** Preserve dates, scope, negation,
   and uncertainty, and state a shared evidence boundary once instead of
   repeating the same disclaimer in every bullet.
5. **Plain punctuation and compact layout.** Short paragraphs (at most 3-4
   sentences), sentence-case headings, straight quotes, **no emdashes** (use
   commas, periods, or spaced hyphens). Use readable Markdown links, not raw
   URL dumps.
6. **Stop when the reader has what they need.** Include a clear ask only when
   someone actually needs to act (a held PR, missing source link, or blocker).
   Approved verdicts and informational updates need no invented ask or closing
   pleasantry.

### Channel limits

| Surface | Target length | Required shape |
| --- | --- | --- |
| Maintenance PR body | <= 150 words (excluding tracking markers) | `**Decision:**` first, max 3 change bullets, `**Blocker:**` only if needed, link to run ledger or evidence |
| PR judge comment (approved) | <= 120 words | Exact marker on line 1, `**Verdict:**`, concise bullet list of verified sources |
| PR judge comment (held) | <= 150 words | Exact marker on line 1, `**Verdict:**`, exact issues and concrete fixes under `**Why held:**` |
| Intake / triage issue comment | 2-5 short sentences | Current status first, plain-language next step or missing evidence ask, no Git jargon |
| Weekly eval issue | <= 450 words above `<details>` | Required top-level sections, compact tables, full case details collapsed |

### Silent pre-post audit (writing audit + slop filter)

Before posting any GitHub PR body, issue, or comment, run this quick pass
silently and fix any hit:

- **Cut jargon and filler:** remove "leverage", "operationalize", "alignment"
  (as filler), "streamline", "holistic", "in order to", "it is worth noting
  that", and "utilize" (use "use").
- **Cut AI tropes (hard bans):**
  - Importance puffery ("marks a pivotal shift", "plays a vital role").
  - Trailing `-ing` atmosphere ("highlighting the team's commitment").
  - Rhetorical scaffolding ("Here's the thing", "What if...", stacked
    questions).
  - Negative-listing theatrics ("Not a X. Not a Y. A Z.").
  - Courtesy padding ("Thank you for your valuable contribution!", "Hope this
    helps!").
  - Fortune-cookie or recap endings ("In conclusion...", "Overall, this keeps
    context fresh.").
  - Formatting slop (emoji in headings, decorative bold, bullet lists where two
    plain sentences are clearer).
- **Check exactness:** verify every quoted issue key, number, date, and file
  path against the actual source read in this run.
- **Check readability aloud:** if a sentence sounds stiff or bureaucratic read
  out loud to a colleague, simplify it without dropping qualifiers.

### Before and after examples

**PR judge hold comment**

- Bureaucratic: "Verification identified a terminological discrepancy wherein
  the proposed documentation characterizes the legacy-only identifier as a
  consent ID, which does not align with the authoritative issue tracker record,
  thereby necessitating human intervention prior to automated publication."
- Human-readable: "Issue `PLAT-142` KR2 names the **device advertising ID**,
  not a consent ID. Fix that term in `wiki/teams/platform/index.md` and the raw
  capture while keeping the note that it is only available on the legacy
  platform."

**Contributor intake reply**

- Bureaucratic: "Your issue has been successfully ingested into the
  `inbox/issues/` submission layer via an automated pull request for subsequent
  triage verification against authoritative enterprise systems. Thank you for
  your valuable contribution!"
- Human-readable: "Added to the shared-context inbox for review; it is not part
  of the shared context yet. Scheduled maintenance will verify it against our
  sources automatically. If you have a link to the source document or issue
  that confirms the change, add it here to speed up verification."
