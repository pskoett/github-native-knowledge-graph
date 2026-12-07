import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { runContextEvaluation } from '../src/context-eval.js';

test('example Northstar eval suite passes structural health and all retrieval cases', () => {
  const report = runContextEvaluation(process.cwd(), '2026-12-05');
  assert.equal(report.health.result, 'pass', `Health issues: ${JSON.stringify(report.health)}`);
  assert.equal(
    report.retrieval.failed,
    0,
    `Failed cases: ${JSON.stringify(report.retrieval.cases.filter((item) => item.result !== 'pass'))}`
  );
  assert.equal(report.retrieval.passed, 5);
  assert.equal(report.retrieval.top1Passed, 5);
});
