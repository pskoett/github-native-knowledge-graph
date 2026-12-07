import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeStaticPageId, exportStaticGraphData } from '../src/static-export.js';

test('exportStaticGraphData writes graph.json, site.json, per-page JSONs, and .nojekyll', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'kg-static-export-'));
  try {
    const result = exportStaticGraphData({ rootDir: process.cwd(), outDir });
    assert.ok(result.nodeCount >= 20);
    assert.equal(result.pageCount, result.nodeCount);
    assert.equal(existsSync(join(outDir, '.nojekyll')), true);
    assert.equal(existsSync(join(outDir, 'data/graph.json')), true);
    assert.equal(existsSync(join(outDir, 'data/site.json')), true);

    const site = JSON.parse(readFileSync(join(outDir, 'data/site.json'), 'utf8')) as {
      eyebrow: string;
      title: string;
    };
    assert.equal(site.eyebrow, 'Shared Context');
    assert.equal(site.title, 'Example Org Knowledge Graph');

    const pageFile = join(outDir, 'data/pages', `${encodeStaticPageId('team_checkout-team')}.json`);
    assert.equal(existsSync(pageFile), true);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
