import type { ClusterAssignment } from './graph-visual.js';
import type { GraphEdge, GraphNode } from '../types.js';

export interface NavigationHistoryState {
  entries: string[];
  index: number;
}

export const EMPTY_HISTORY: NavigationHistoryState = {
  entries: [],
  index: -1
};

const MAX_HISTORY_ENTRIES = 24;

export function pushNavigationHistory(
  state: NavigationHistoryState,
  nodeId: string
): NavigationHistoryState {
  if (!nodeId) return state;
  if (state.index >= 0 && state.entries[state.index] === nodeId) {
    return state;
  }
  const base = state.entries.slice(0, state.index + 1);
  base.push(nodeId);
  const trimmed =
    base.length > MAX_HISTORY_ENTRIES
      ? base.slice(base.length - MAX_HISTORY_ENTRIES)
      : base;
  return {
    entries: trimmed,
    index: trimmed.length - 1
  };
}

export function stepNavigationHistory(
  state: NavigationHistoryState,
  delta: -1 | 1
): { state: NavigationHistoryState; nodeId: string | null } {
  const nextIndex = state.index + delta;
  if (nextIndex < 0 || nextIndex >= state.entries.length) {
    return { state, nodeId: null };
  }
  return {
    state: { ...state, index: nextIndex },
    nodeId: state.entries[nextIndex]
  };
}

export function jumpNavigationHistory(
  state: NavigationHistoryState,
  targetIndex: number
): { state: NavigationHistoryState; nodeId: string | null } {
  if (targetIndex < 0 || targetIndex >= state.entries.length) {
    return { state, nodeId: null };
  }
  return {
    state: { ...state, index: targetIndex },
    nodeId: state.entries[targetIndex]
  };
}

export interface GroupedRelationItem {
  id: string;
  title: string;
  kind: string;
  relation: string;
  outgoing: boolean;
  path: string;
}

export interface GroupedRelations {
  structural: GroupedRelationItem[];
  wikilinks: GroupedRelationItem[];
}

const RELATION_PRIORITY: Record<string, number> = {
  domain: 1,
  team: 2,
  product: 3,
  initiative: 4,
  okr: 5,
  roadmap: 6,
  decision: 7,
  assumption: 8,
  experiment: 9,
  related_to: 10,
  wikilink: 99
};

/**
 * Separates structural relations from navigational wikilinks for the Inspector.
 * Neighbors already linked by a structural relation are omitted from the
 * wikilink bucket so the list stays concise without losing any target.
 */
export function groupNodeRelations(
  nodeId: string,
  edges: GraphEdge[],
  nodesById: Map<string, GraphNode>
): GroupedRelations {
  const structural: GroupedRelationItem[] = [];
  const rawWikilinks: GroupedRelationItem[] = [];
  const structuralKeys = new Set<string>();
  const structuralNeighborIds = new Set<string>();
  const wikilinkNeighborIds = new Set<string>();

  for (const edge of edges) {
    if (edge.from !== nodeId && edge.to !== nodeId) continue;
    const outgoing = edge.from === nodeId;
    const neighborId = outgoing ? edge.to : edge.from;
    if (neighborId === nodeId) continue;
    const target = nodesById.get(neighborId);
    const item: GroupedRelationItem = {
      id: neighborId,
      title: target?.title ?? neighborId,
      kind: target?.kind ?? 'reference',
      relation: edge.relation,
      outgoing,
      path: edge.source.path
    };

    if (edge.relation === 'wikilink') {
      rawWikilinks.push(item);
      continue;
    }

    const dedupeKey = `${neighborId}::${edge.relation}::${outgoing ? 'out' : 'in'}`;
    if (structuralKeys.has(dedupeKey)) continue;
    structuralKeys.add(dedupeKey);
    structuralNeighborIds.add(neighborId);
    structural.push(item);
  }

  const wikilinks: GroupedRelationItem[] = [];
  for (const item of rawWikilinks) {
    if (structuralNeighborIds.has(item.id) || wikilinkNeighborIds.has(item.id)) continue;
    wikilinkNeighborIds.add(item.id);
    wikilinks.push(item);
  }

  const sortStructural = (left: GroupedRelationItem, right: GroupedRelationItem) => {
    const leftRank = RELATION_PRIORITY[left.relation] ?? 50;
    const rightRank = RELATION_PRIORITY[right.relation] ?? 50;
    if (leftRank !== rightRank) return leftRank - rightRank;
    if (left.outgoing !== right.outgoing) return left.outgoing ? -1 : 1;
    return left.title.localeCompare(right.title);
  };

  structural.sort(sortStructural);
  wikilinks.sort((left, right) => left.title.localeCompare(right.title));

  return { structural, wikilinks };
}

export interface DomainExplorerGroup {
  domainId: string;
  domainNode: GraphNode | null;
  label: string;
  items: GraphNode[];
}

export interface ExplorerSection {
  id: 'strategy_org' | 'initiatives' | 'products' | 'okrs' | 'people' | 'references';
  label: string;
  defaultOpen: boolean;
  items: GraphNode[];
}

export interface ExplorerTree {
  domains: DomainExplorerGroup[];
  sections: ExplorerSection[];
}

const DOMAIN_CHILD_ORDER: Record<string, number> = {
  domain: 0,
  domain_strategy: 1,
  team: 2,
  product_context: 3,
  product: 3,
  roadmap: 4,
  okr: 5,
  decision: 6,
  assumption: 7,
  experiment: 8,
  person: 9,
  reference: 10
};

const STRATEGY_ORG_KINDS = new Set([
  'organization_strategy',
  'domain_strategy',
  'policy',
  'decision',
  'assumption',
  'experiment'
]);

/**
 * Organizes visible shared-context pages into a scannable hierarchy without
 * dropping any matching item. Pages belonging to a LeanIX domain appear inside
 * that domain's expandable group; cross-cutting items sit in top-level groups.
 */
export function buildExplorerTree(
  nodes: GraphNode[],
  clustering: ClusterAssignment
): ExplorerTree {
  const domainBuckets = new Map<string, GraphNode[]>();
  const domainNodesById = new Map<string, GraphNode>();

  const strategyOrg: GraphNode[] = [];
  const initiatives: GraphNode[] = [];
  const products: GraphNode[] = [];
  const okrs: GraphNode[] = [];
  const people: GraphNode[] = [];
  const references: GraphNode[] = [];

  for (const node of nodes) {
    if (node.kind === 'domain') {
      domainNodesById.set(node.id, node);
    }
    const clusterId = clustering.byNode.get(node.id);
    if (clusterId) {
      const bucket = domainBuckets.get(clusterId) ?? [];
      bucket.push(node);
      domainBuckets.set(clusterId, bucket);
      continue;
    }
    if (
      STRATEGY_ORG_KINDS.has(node.kind) ||
      node.id.startsWith('organization_directorate_') ||
      node.id.startsWith('organization_function_')
    ) {
      strategyOrg.push(node);
    } else if (node.kind === 'initiative') {
      initiatives.push(node);
    } else if (node.kind === 'product_context' || node.kind === 'product') {
      products.push(node);
    } else if (node.kind === 'okr' || node.kind === 'roadmap') {
      okrs.push(node);
    } else if (node.kind === 'person') {
      people.push(node);
    } else {
      references.push(node);
    }
  }

  const labelByCluster = new Map(clustering.clusters.map((cluster) => [cluster.id, cluster.label]));

  const domains: DomainExplorerGroup[] = [...domainBuckets.entries()]
    .map(([domainId, items]) => {
      const domainNode = domainNodesById.get(domainId) ?? null;
      const children = items
        .filter((item) => item.id !== domainId)
        .sort((left, right) => {
          const leftOrder = DOMAIN_CHILD_ORDER[left.kind] ?? 20;
          const rightOrder = DOMAIN_CHILD_ORDER[right.kind] ?? 20;
          if (leftOrder !== rightOrder) return leftOrder - rightOrder;
          return left.title.localeCompare(right.title);
        });
      return {
        domainId,
        domainNode,
        label: domainNode?.title ?? labelByCluster.get(domainId) ?? domainId,
        items: children
      };
    })
    .sort((left, right) => left.label.localeCompare(right.label));

  const byTitle = (left: GraphNode, right: GraphNode) => left.title.localeCompare(right.title);
  strategyOrg.sort(byTitle);
  initiatives.sort(byTitle);
  products.sort(byTitle);
  okrs.sort(byTitle);
  people.sort(byTitle);
  references.sort(byTitle);

  const allSections: ExplorerSection[] = [
    { id: 'strategy_org', label: 'Strategy & organization', defaultOpen: true, items: strategyOrg },
    { id: 'initiatives', label: 'Strategic initiatives', defaultOpen: false, items: initiatives },
    { id: 'products', label: 'Catalog products', defaultOpen: false, items: products },
    { id: 'okrs', label: 'OKRs & roadmaps', defaultOpen: false, items: okrs },
    { id: 'people', label: 'People', defaultOpen: false, items: people },
    { id: 'references', label: 'References & cycles', defaultOpen: false, items: references }
  ];
  const sections = allSections.filter((section) => section.items.length > 0);

  return { domains, sections };
}
