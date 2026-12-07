# Context Health and Usefulness Evaluation

The evaluation suite in `.evals/context-frame.json` checks two things:

1. **Deterministic health & retrieval (`npm run context:eval`):**
   - Zero lint errors (`broken_wikilink`, `duplicate_id`, `missing_source`)
   - Zero invalid context-decay metadata
   - Compact graph retrieval accuracy (`top-1`, `MRR`, expected IDs returned)
   - Coverage breakdowns (declared sources, unknown owners, untracked evidence by kind)
2. **Weekly advisory usefulness evaluation (`weekly-context-evaluation.md`):**
   - Runs every Friday via `gh aw`, reads the retrieved pages, drafts cited answers, grades each rubric criterion (`met`, `not-met`, `inconclusive`), and opens a scorecard GitHub Issue with trend deltas.

## Customizing for Your Organization

After resetting the Example Org example data (`npm run init -- --reset`), replace the 5 example cases in `.evals/context-frame.json` with 5 to 10 high-value real questions colleagues actually ask about your organization. Keep expected IDs grounded in real `wiki/` pages and treat cases as stable benchmarks.
