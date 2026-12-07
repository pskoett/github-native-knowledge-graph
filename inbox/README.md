# Shared Context Inbox

`inbox/issues/` is the staging area for suggested updates submitted through GitHub Issues (including the **Suggest update** button in the GitHub Pages graph explorer).

## How It Works

1. A colleague opens a GitHub Issue describing a change or correction (with a source link if available).
2. The `issue-context-intake` GitHub Agentic Workflow evaluates relevance and captures valid suggestions as `inbox/issues/<YYYY-MM-DD>-issue-<number>/submission.md`.
3. Capturing a submission in `inbox/issues/` does **not** edit `wiki/` or `raw/`.
4. Scheduled maintenance or a human maintainer verifies the claim against authoritative sources, updates `raw/` and `wiki/`, records `triage.json` / `triage.md`, and merges via PR.
