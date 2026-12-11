import type { GraphEdge, GraphNode } from '../types.js';

export type LensId = 'all' | 'okrs' | 'initiatives' | 'org' | 'stale';

export type ReviewFreshness = 'overdue' | 'due_soon' | 'fresh' | 'untracked';

const NAVIGATION_KINDS = new Set([
  'index',
  'log',
  'domain_hub',
  'team_hub',
  'product_hub',
  'people_hub',
  'policy_hub'
]);

export function isNavigationHubKind(kind: string): boolean {
  return NAVIGATION_KINDS.has(kind);
}

export function todayIsoDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Classifies `reviewBy` against `todayIso` (`YYYY-MM-DD`). Invalid or missing
 * dates remain `untracked` rather than being mislabeled stale.
 */
export function getReviewFreshness(
  reviewBy: string | null | undefined,
  todayIso = todayIsoDate()
): ReviewFreshness {
  if (!reviewBy || !/^\d{4}-\d{2}-\d{2}$/.test(reviewBy)) return 'untracked';
  if (reviewBy < todayIso) return 'overdue';
  const reviewMs = Date.parse(`${reviewBy}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(reviewMs) || !Number.isFinite(todayMs)) return 'untracked';
  const days = (reviewMs - todayMs) / (1000 * 60 * 60 * 24);
  return days <= 14 ? 'due_soon' : 'fresh';
}

export function countOverdueNodes(nodes: GraphNode[], todayIso = todayIsoDate()): number {
  let count = 0;
  for (const node of nodes) {
    if (getReviewFreshness(node.reviewBy, todayIso) === 'overdue') count += 1;
  }
  return count;
}

export interface VisibleEdgeCounts {
  total: number;
  typedRelations: number;
  wikilinks: number;
}

export function countVisibleEdges(
  edges: ReadonlyArray<Pick<GraphEdge, 'relation'>>
): VisibleEdgeCounts {
  let typedRelations = 0;
  let wikilinks = 0;
  for (const edge of edges) {
    if (edge.relation === 'wikilink') {
      wikilinks += 1;
    } else {
      typedRelations += 1;
    }
  }
  return {
    total: edges.length,
    typedRelations,
    wikilinks
  };
}

export function formatGraphHeaderSummary(
  nodeCount: number,
  edges: ReadonlyArray<Pick<GraphEdge, 'relation'>>
): string {
  const { typedRelations, wikilinks } = countVisibleEdges(edges);
  const parts = [
    `${nodeCount} ${nodeCount === 1 ? 'node' : 'nodes'}`,
    `${typedRelations} ${typedRelations === 1 ? 'typed relation' : 'typed relations'}`
  ];
  if (wikilinks > 0) {
    parts.push(`${wikilinks} ${wikilinks === 1 ? 'wiki link' : 'wiki links'}`);
  }
  return parts.join(' · ');
}

function expandOneHop(
  seedIds: Set<string>,
  edges: GraphEdge[],
  predicate?: (edge: GraphEdge) => boolean
): Set<string> {
  const expanded = new Set(seedIds);
  for (const edge of edges) {
    if (predicate && !predicate(edge)) continue;
    if (seedIds.has(edge.from)) expanded.add(edge.to);
    if (seedIds.has(edge.to)) expanded.add(edge.from);
  }
  return expanded;
}

/**
 * Computes the set of node ids admitted by a high-level reader lens.
 * Returns `null` for `all` (no lens restriction).
 */
export function lensNodeIds(
  lens: LensId,
  nodes: GraphNode[],
  edges: GraphEdge[],
  todayIso = todayIsoDate()
): Set<string> | null {
  if (lens === 'all') return null;

  if (lens === 'stale') {
    return new Set(
      nodes
        .filter((node) => getReviewFreshness(node.reviewBy, todayIso) === 'overdue')
        .map((node) => node.id)
    );
  }

  if (lens === 'okrs') {
    const okrSeeds = new Set(
      nodes
        .filter((node) => node.kind === 'okr' || node.kind === 'roadmap')
        .map((node) => node.id)
    );
    const withDirectLinks = expandOneHop(
      okrSeeds,
      edges,
      (edge) => edge.relation !== 'wikilink'
    );
    return expandOneHop(withDirectLinks, edges, (edge) => edge.relation === 'domain');
  }

  if (lens === 'initiatives') {
    const initiativeSeeds = new Set(
      nodes
        .filter((node) => node.kind === 'initiative' || node.kind === 'assumption' || node.kind === 'experiment')
        .map((node) => node.id)
    );
    return expandOneHop(
      initiativeSeeds,
      edges,
      (edge) => edge.relation !== 'wikilink'
    );
  }

  // `org`: domains, strategies, policies, and directly linked people.
  const orgSeeds = new Set(
    nodes
      .filter(
        (node) =>
          node.kind === 'domain' ||
          node.kind === 'organization_strategy' ||
          node.kind === 'domain_strategy' ||
          node.kind === 'policy'
      )
      .map((node) => node.id)
  );
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const result = new Set(orgSeeds);
  for (const edge of edges) {
    if (edge.relation === 'wikilink') continue;
    const otherId = orgSeeds.has(edge.from)
      ? edge.to
      : orgSeeds.has(edge.to)
        ? edge.from
        : null;
    if (!otherId) continue;
    const other = nodeById.get(otherId);
    if (other && other.kind === 'person') result.add(other.id);
  }
  return result;
}

export function normalizeRepoBaseUrl(repository?: string | null): string | null {
  const value = repository?.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value.replace(/\/+$/, '');
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value)) {
    return `https://github.com/${value}`;
  }
  return null;
}

export function githubSourceUrl(pageKey: string, repository?: string | null): string | null {
  const repoUrl = normalizeRepoBaseUrl(repository);
  if (!repoUrl) return null;
  const normalized = pageKey.replace(/^wiki\//, '').replace(/\.md$/, '');
  return `${repoUrl}/blob/main/wiki/${normalized}.md`;
}

export function suggestCorrectionUrl(
  node: {
    id: string;
    title: string;
    pageKey: string;
    owner: string | null;
    reviewBy: string | null;
  },
  repository?: string | null
): string | null {
  const repoUrl = normalizeRepoBaseUrl(repository);
  if (!repoUrl) return null;
  const title = `Context update: ${node.title}`;
  const body = [
    `Page: \`wiki/${node.pageKey}.md\` (\`${node.id}\`)`,
    `Current owner: ${node.owner ?? 'Not set'}`,
    `Current review_by: ${node.reviewBy ?? 'Not set'}`,
    '',
    '## Suggested correction or update',
    '',
    '_Describe what changed and include a source link (for example Jira, Confluence, Slack, or a document URL) if available._'
  ].join('\n');
  const params = new URLSearchParams({ title, body });
  return `${repoUrl}/issues/new?${params.toString()}`;
}
