import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  githubSourceUrl,
  lensNodeIds,
  suggestCorrectionUrl
} from '../web/src/lib/graph-lenses.js';
import type { GraphEdge, GraphNode } from '../web/src/types.js';

const sampleNodes: GraphNode[] = [
  {
    id: 'domain_platform',
    kind: 'domain',
    title: 'Platform',
    pageKey: 'domains/platform/index',
    aliases: [],
    scope: 'domain',
    status: 'active',
    confidence: null,
    owner: 'Sam Chen',
    reviewBy: '2027-02-13',
    updatedAt: '2026-11-15',
    summary: 'Platform domain',
    sources: []
  },
  {
    id: 'okr_dev-portal',
    kind: 'okr',
    title: 'Developer Portal OKRs',
    pageKey: 'products/developer-portal/okr',
    aliases: [],
    scope: 'product',
    status: 'active',
    confidence: null,
    owner: 'Sam Chen',
    reviewBy: '2026-12-15',
    updatedAt: '2026-11-15',
    summary: 'OKRs',
    sources: []
  },
  {
    id: 'assumption_stale',
    kind: 'assumption',
    title: 'Stale Assumption',
    pageKey: 'assumptions/stale',
    aliases: [],
    scope: 'assumption',
    status: 'testing',
    confidence: 'medium',
    owner: 'Alex Rivera',
    reviewBy: '2026-09-01',
    updatedAt: '2026-07-01',
    summary: 'Overdue assumption',
    sources: []
  }
];

const sampleEdges: GraphEdge[] = [
  {
    id: 'e1',
    from: 'okr_dev-portal',
    to: 'domain_platform',
    relation: 'domain',
    source: { pageKey: 'products/developer-portal/okr', path: 'wiki/products/developer-portal/okr.md', field: 'domains' }
  }
];

test('generic lenses filter okrs, org, and stale nodes without company-specific IDs', () => {
  const okrIds = lensNodeIds('okrs', sampleNodes, sampleEdges, '2026-12-05');
  assert.ok(okrIds?.has('okr_dev-portal'));
  assert.ok(okrIds?.has('domain_platform'));

  const staleIds = lensNodeIds('stale', sampleNodes, sampleEdges, '2026-12-05');
  assert.deepEqual([...(staleIds ?? [])], ['assumption_stale']);
});

test('githubSourceUrl and suggestCorrectionUrl build URLs dynamically from repository slug', () => {
  assert.equal(githubSourceUrl('teams/checkout-team/index', ''), null);
  assert.equal(
    githubSourceUrl('teams/checkout-team/index', 'acme/knowledge-graph'),
    'https://github.com/acme/knowledge-graph/blob/main/wiki/teams/checkout-team/index.md'
  );
  const issueUrl = suggestCorrectionUrl(sampleNodes[2], 'acme/knowledge-graph');
  assert.ok(issueUrl?.startsWith('https://github.com/acme/knowledge-graph/issues/new?'));
});
