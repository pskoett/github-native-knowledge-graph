---
name: self-healing
description: Diagnose and recover active shared-context maintenance failures in commands, validation, source retrieval, or MCP calls within authorized boundaries.
---

# Self-Healing Maintenance

1. Identify the exact failing command, validation check, or read-only tool call.
2. Diagnose root cause without expanding permissions, weakening guards, or altering unrelated files.
3. Apply the smallest safe fix within authorized scope, rerun the exact failed command, and verify it passes.
4. Append a dated, honest entry (verified, pending, or abandoned) to `.learnings/HEALS.md`.
