---
on:
  schedule: weekly on friday
  workflow_dispatch:

permissions:
  contents: read
  issues: read

engine:
  id: copilot
  model: router/robust
  env:
    CONTEXT_EVAL_OUTPUT_DIR: ${{ runner.temp }}/gh-aw/safeoutputs/upload-artifacts/context-evaluation
    CONTEXT_EVAL_DECAY_FILE: ${{ runner.temp }}/gh-aw/context-evaluation-decay.json
    COPILOT_GITHUB_TOKEN: ${{ secrets.COPILOT_API_KEY }}

network:
  allowed: [defaults, node]

sandbox:
  agent:
    id: awf

runtimes:
  node:
    version: "24.22.1"

tools:
  github:
    toolsets: [repos, issues]
    read-only: true
  bash:
    - "node *"
    - "git status *"
    - "git diff *"
    - "cat *"
    - "ls *"

safe-outputs:
  threat-detection:
    continue-on-error: false
  noop:
    report-as-issue: false
  create-issue:
    max: 1
    title-prefix: "[context-eval] "
    group-by-day: true
    close-older-issues: false
    expires: false
  upload-artifact:
    max-uploads: 1
    retention-days: 30
    max-size-bytes: 2097152
    allowed-paths:
      - "context-evaluation/deterministic-metrics.json"
      - "context-evaluation/usefulness-results.json"
  steps:
    - name: Require a successful read-only evaluation
      env:
        AGENT_RESULT: ${{ needs.agent.result }}
      run: |
        if [ "$AGENT_RESULT" != success ]; then
          echo "::error::Evaluation execution or read-only guard failed; refusing report outputs."
          exit 1
        fi

timeout-minutes: 30

steps:
  - name: Verify the credential before starting the agent
    env:
      TOKEN: ${{ secrets.COPILOT_API_KEY }}
    run: node .github/scripts/context-auth-smoke.mjs
  - name: Prepare deterministic evaluation evidence
    id: eval-baseline
    env:
      CONTEXT_EVAL_OUTPUT_DIR: ${{ runner.temp }}/gh-aw/safeoutputs/upload-artifacts/context-evaluation
      CONTEXT_EVAL_DECAY_FILE: ${{ runner.temp }}/gh-aw/context-evaluation-decay.json
    run: |
      npm ci
      mkdir -p "$CONTEXT_EVAL_OUTPUT_DIR"
      today="$(date -u +%F)"
      echo "today=$today" >> "$GITHUB_OUTPUT"
      node dist/src/cli.js context:eval --today="$today" --json > "$CONTEXT_EVAL_OUTPUT_DIR/deterministic-metrics.json"
      node dist/src/cli.js context:decay --today="$today" --json > "$CONTEXT_EVAL_DECAY_FILE"

post-steps:
  - name: Verify immutable corpus and metrics
    env:
      CONTEXT_EVAL_OUTPUT_DIR: ${{ runner.temp }}/gh-aw/safeoutputs/upload-artifacts/context-evaluation
      EVAL_TODAY: ${{ steps.eval-baseline.outputs.today }}
      BASE_SHA: ${{ github.sha }}
    run: |
      if [ "$(git rev-parse HEAD)" != "$BASE_SHA" ] || [ -n "$(git status --porcelain --untracked-files=all)" ]; then
        echo "::error::Evaluation must not modify tracked files or add repository files."
        git status --short
        exit 1
      fi
      npm run build
      node dist/src/cli.js context:eval --today="$EVAL_TODAY" --json > "$RUNNER_TEMP/context-evaluation-verified.json"
      cmp "$CONTEXT_EVAL_OUTPUT_DIR/deterministic-metrics.json" "$RUNNER_TEMP/context-evaluation-verified.json"
      node --input-type=module <<'NODE'
      import { readFileSync } from 'node:fs';
      import { validateUsefulnessResults } from './dist/src/context-eval.js';
      const directory = process.env.CONTEXT_EVAL_OUTPUT_DIR;
      const metrics = JSON.parse(readFileSync(directory + '/deterministic-metrics.json', 'utf8'));
      const answers = JSON.parse(readFileSync(directory + '/usefulness-results.json', 'utf8'));
      validateUsefulnessResults(answers, metrics, process.cwd());
      NODE
---

# Weekly context health and usefulness evaluation

Evaluate this repository's shared context and its actual retrieval behavior
without modifying any files. Follow `AGENTS.md`,
`.github/skills/gh-aw-operations/SKILL.md`, and `docs/context-evaluation.md`.
Read `.evals/EVAL_INDEX.md` and `.evals/context-frame.json`. Do not alter cases
or expectations.

## Evidence and boundaries

The prepared `deterministic-metrics.json` under `CONTEXT_EVAL_OUTPUT_DIR` is
the machine evaluation for this run's checkout and UTC date. Read it before any
judgment. Use only the repository's indexed wiki pages and CLI (`node dist/src/cli.js show ...` / `query ...`), not model memory. Do not edit any tracked files; write `usefulness-results.json` only under `CONTEXT_EVAL_OUTPUT_DIR`.

This evaluation runs with no external MCPs and does not establish live external
truth. State unavailable-source and runtime coverage explicitly.

## Evaluate practical usefulness

For every case in `.evals/context-frame.json`:

1. Record the machine retrieval result and missing expected IDs unchanged.
2. Read the actually retrieved relevant pages (plus at most 5 directly linked
   pages) and produce a concise answer (at most 200 words) with exact wiki page
   and section citations. If the corpus does not support an answer, say so.
3. Judge each exact rubric criterion as `met`, `not-met`, or `inconclusive`
   with concrete evidence.
4. Write `usefulness-results.json` under `CONTEXT_EVAL_OUTPUT_DIR` with:
   `schemaVersion: 1`, `evaluatedOn`, `commitSha`, `suiteVersion`,
   `suiteDigest`, `model: "router/robust"`, `reasoning: "router"`, and `cases`.
   Every `met` verdict must include at least one corpus citation matching an
   existing page key and Markdown heading (or `"frontmatter"` / `"opening"`).

Label usefulness results as **model-assessed, advisory, not independently graded**.

## Weekly report

Check at most the 5 latest issues matching `gh-aw-workflow-id: weekly-context-evaluation`
for a comparable baseline (same schema, suite digest, model, and reasoning).

Create one consolidated report issue via `create-issue` titled with the UTC
date, keeping the top-level summary concise (no emdashes):
1. **`## Summary`** (structural health, retrieval pass/MRR, advisory usefulness, trend/baseline)
2. **`## Priorities for human triage`** (at most 5 concrete items naming exact `wiki/...` paths)
3. **`## Scorecard & trend`** (compact Markdown table)
4. **`## Case results`** (summary table + collapsible `<details>` per-case breakdown)
5. **`## Scope & boundaries`** (collapsible `<details>` metadata & explicit exclusions)

Upload `context-evaluation` via `upload_artifact` (relative staging path, containing only `deterministic-metrics.json` and `usefulness-results.json`).
