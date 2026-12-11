import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildGraphProjection,
  findNode,
  indexContext,
  initContext,
  lintContext,
  queryNodes
} from '../src/context-engine.js';

const REPO_ROOT = process.cwd();

test('Example Org starter wiki indexes and lints cleanly with zero errors or warnings', () => {
  const report = lintContext(REPO_ROOT);
  assert.equal(report.ok, true, `Lint errors: ${JSON.stringify(report.errors)}`);
  assert.equal(report.errors.length, 0);
  assert.equal(report.warnings.length, 0);
  assert.ok(report.checkedNodes >= 20);
});

test('queryNodes and graph projection resolve Example Org teams, domains, and relations', () => {
  const indexed = indexContext(REPO_ROOT);
  const teams = queryNodes(indexed, { kind: 'team' });
  assert.equal(teams.length, 2);

  const checkout = findNode(indexed, 'team_checkout-team');
  assert.ok(checkout);
  assert.equal(checkout!.title, 'Checkout Team');

  const graph = buildGraphProjection(indexed, { commitSha: 'abc12345' });
  assert.equal(graph.counts.nodes, indexed.nodes.length);
  assert.ok(graph.counts.edges > 0);
  assert.ok(graph.counts.typedRelations > 0);
  assert.ok(graph.counts.wikilinks > 0);
  assert.equal(graph.counts.typedRelations + graph.counts.wikilinks, graph.counts.edges);
  assert.equal(
    indexed.summary.edges.typedRelations + indexed.summary.edges.wikilinks,
    indexed.summary.edges.total
  );
  assert.ok(graph.edges.some((edge) => edge.from === 'team_checkout-team' && edge.to === 'product_customer-web'));
});

test('compiled dist CLI summary reports typed relations and wiki links separately', () => {
  const compiledCli = join(REPO_ROOT, 'dist', 'src', 'cli.js');
  assert.equal(existsSync(compiledCli), true, 'Expected dist/src/cli.js to be built before running tests');

  const indexed = indexContext(REPO_ROOT);
  const textOut = execFileSync(process.execPath, [compiledCli, 'summary', REPO_ROOT], {
    encoding: 'utf8'
  });
  assert.match(
    textOut,
    new RegExp(
      `Edges: ${indexed.summary.edges.total} \\(${indexed.summary.edges.typedRelations} typed relations, ${indexed.summary.edges.wikilinks} wiki links\\)`
    )
  );

  const jsonOut = execFileSync(process.execPath, [compiledCli, 'summary', REPO_ROOT, '--json'], {
    encoding: 'utf8'
  });
  const parsed = JSON.parse(jsonOut) as {
    edges: { total: number; typedRelations: number; wikilinks: number };
  };
  assert.deepEqual(parsed.edges, indexed.summary.edges);
});

test('initContext scaffolds a clean blank starter that passes lint', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'kg-init-test-'));
  try {
    initContext(tempRoot);
    const report = lintContext(tempRoot);
    assert.equal(report.ok, true, `Starter lint errors: ${JSON.stringify(report.errors)}`);
    assert.ok(report.checkedNodes > 0);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('compiled dist CLI init scaffolds starter pages and raw files', () => {
  const compiledCli = join(REPO_ROOT, 'dist', 'src', 'cli.js');
  assert.equal(existsSync(compiledCli), true, 'Expected dist/src/cli.js to be built before running tests');
  const tempRoot = mkdtempSync(join(tmpdir(), 'kg-dist-init-test-'));
  try {
    execFileSync(process.execPath, [compiledCli, 'init', tempRoot], { stdio: 'pipe' });
    const report = lintContext(tempRoot);
    assert.equal(report.ok, true, `Starter lint errors: ${JSON.stringify(report.errors)}`);
    assert.ok(report.checkedNodes >= 18, `Expected starter wiki pages, got ${report.checkedNodes}`);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
