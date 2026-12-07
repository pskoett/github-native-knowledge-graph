import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { scanWiki } from '../src/context-decay.js';

test('context decay scan detects zero invalid pages and flags the intentionally overdue example assumption', () => {
  const report = scanWiki(process.cwd(), '2026-12-05');
  assert.equal(
    report.counts.invalid,
    0,
    `Invalid pages: ${JSON.stringify(report.pages.filter((page) => page.state === 'invalid'))}`
  );
  assert.equal(report.counts.untracked, 0);
  assert.ok(report.counts.review_due >= 1);
  const overdue = report.pages.find((page) => page.path === 'wiki/assumptions/self-serve-onboarding.md');
  assert.ok(overdue);
  assert.equal(overdue!.state, 'review_due');
});
