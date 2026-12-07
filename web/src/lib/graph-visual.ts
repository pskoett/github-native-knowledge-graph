/**
 * Visual encoding model for the context graph.
 *
 * Pure and DOM-free so it can be unit tested outside the browser. Every kind and
 * relation present in the canon projection must resolve to a deliberate shape,
 * colour and weight here — falling back to an undifferentiated grey blob hides
 * where knowledge actually lives.
 */

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export type NodeFamily =
  | 'strategy'
  | 'structure'
  | 'people'
  | 'reasoning'
  | 'artifact'
  | 'navigation';

export interface FamilyStyle {
  /** Cytoscape node shape. Shape carries the family so colour is never the only channel. */
  shape: string;
  label: string;
  description: string;
}

/**
 * Shape encodes the family, hue encodes the kind. Keeping shape count low (six)
 * makes the legend learnable in a single glance.
 */
export const FAMILY_STYLES: Record<NodeFamily, FamilyStyle> = {
  strategy: {
    shape: 'round-diamond',
    label: 'Strategy',
    description: 'Direction the organisation has committed to'
  },
  structure: {
    shape: 'round-hexagon',
    label: 'Structure',
    description: 'Domains, teams and product portfolios'
  },
  people: {
    shape: 'ellipse',
    label: 'People',
    description: 'Named owners and product managers'
  },
  reasoning: {
    shape: 'round-pentagon',
    label: 'Reasoning',
    description: 'Assumptions, decisions and experiments'
  },
  artifact: {
    shape: 'round-rectangle',
    label: 'Artifacts',
    description: 'Initiatives, OKRs, roadmaps, policies and references'
  },
  navigation: {
    shape: 'round-tag',
    label: 'Navigation',
    description: 'Hubs and indexes that route the wiki'
  }
};

export interface KindStyle {
  family: NodeFamily;
  color: string;
  /**
   * Structural weight, 0-10. Drives node size, concentric layout rings and how
   * eagerly a label is revealed. Higher means "more load-bearing in the canon".
   */
  weight: number;
}

const KIND_STYLES: Record<string, KindStyle> = {
  organization_strategy: { family: 'strategy', color: '#0b2fb0', weight: 10 },
  domain_strategy: { family: 'strategy', color: '#0092d0', weight: 9 },

  domain: { family: 'structure', color: '#244dea', weight: 8 },
  product_context: { family: 'structure', color: '#0f7a34', weight: 7 },
  product: { family: 'structure', color: '#0f7a34', weight: 7 },
  team: { family: 'structure', color: '#4b7bff', weight: 6 },

  person: { family: 'people', color: '#7a4fe0', weight: 4 },

  decision: { family: 'reasoning', color: '#a8001c', weight: 5 },
  assumption: { family: 'reasoning', color: '#c79000', weight: 5 },
  experiment: { family: 'reasoning', color: '#e85b68', weight: 4 },

  okr: { family: 'artifact', color: '#b06a00', weight: 5 },
  initiative: { family: 'artifact', color: '#007e87', weight: 7 },
  roadmap: { family: 'artifact', color: '#d18f1a', weight: 5 },
  policy: { family: 'artifact', color: '#526078', weight: 4 },
  reference: { family: 'artifact', color: '#7b8798', weight: 2 },

  index: { family: 'navigation', color: '#000523', weight: 3 },
  log: { family: 'navigation', color: '#3d4a60', weight: 1 },
  domain_hub: { family: 'navigation', color: '#8892a3', weight: 3 },
  team_hub: { family: 'navigation', color: '#8892a3', weight: 3 },
  product_hub: { family: 'navigation', color: '#8892a3', weight: 3 },
  people_hub: { family: 'navigation', color: '#8892a3', weight: 3 },
  policy_hub: { family: 'navigation', color: '#8892a3', weight: 3 }
};

const FALLBACK_KIND_STYLE: KindStyle = {
  family: 'artifact',
  color: '#7b8798',
  weight: 3
};

export function kindStyle(kind: string): KindStyle {
  return KIND_STYLES[kind] ?? FALLBACK_KIND_STYLE;
}

export function kindColor(kind: string): string {
  return kindStyle(kind).color;
}

/** Every kind the visual model knows about, used to assert data/UI coverage. */
export function knownKinds(): string[] {
  return Object.keys(KIND_STYLES);
}

export interface RelationStyle {
  color: string;
  /** Navigational wikilinks are deliberately quieter than typed canon relations. */
  navigational: boolean;
  label: string;
  /** 1–4. Drives typed edge width so structural relations read heavier than asides. */
  weight: number;
}

const RELATION_STYLES: Record<string, RelationStyle> = {
  domain: { color: '#244dea', navigational: false, label: 'Domain', weight: 4 },
  team: { color: '#4b7bff', navigational: false, label: 'Team', weight: 3 },
  product: { color: '#0f7a34', navigational: false, label: 'Product', weight: 3 },
  okr: { color: '#b06a00', navigational: false, label: 'OKR', weight: 3 },
  initiative: { color: '#007e87', navigational: false, label: 'Initiative', weight: 3 },
  roadmap: { color: '#d18f1a', navigational: false, label: 'Roadmap', weight: 2.5 },
  assumption: { color: '#c79000', navigational: false, label: 'Assumption', weight: 2.5 },
  decision: { color: '#a8001c', navigational: false, label: 'Decision', weight: 3 },
  experiment: { color: '#e85b68', navigational: false, label: 'Experiment', weight: 2 },
  related_to: { color: '#69748a', navigational: false, label: 'Related to', weight: 1.5 },
  wikilink: { color: '#b7bdc9', navigational: true, label: 'Wiki link', weight: 1 }
};

const FALLBACK_RELATION_STYLE: RelationStyle = {
  color: '#69748a',
  navigational: false,
  label: 'Relation',
  weight: 2
};

export function relationStyle(relation: string): RelationStyle {
  return RELATION_STYLES[relation] ?? FALLBACK_RELATION_STYLE;
}

/** Stroke width in model units. Wikilinks stay hairline; typed relations scale with weight. */
export function relationEdgeWidth(relation: string): number {
  const style = relationStyle(relation);
  if (style.navigational) return 1;
  return Math.round((1.05 + style.weight * 0.28) * 10) / 10;
}

function parseHex(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((channel) => channel + channel)
          .join('')
      : raw;
  return [
    Number.parseInt(full.slice(0, 2), 16) || 0,
    Number.parseInt(full.slice(2, 4), 16) || 0,
    Number.parseInt(full.slice(4, 6), 16) || 0
  ];
}

/** Mix two #rrggbb colours. Used to fade typed edges toward their target. */
export function mixHex(hex: string, toward: string, amount: number): string {
  const from = parseHex(hex);
  const to = parseHex(toward);
  const t = Math.min(1, Math.max(0, amount));
  const channel = (index: number) =>
    Math.round(from[index] + (to[index] - from[index]) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/**
 * Node diameter. Structural weight dominates so hubs read as hubs even before
 * the force layout settles, with degree as a secondary amplifier.
 */
export function nodeSize(kind: string, degree: number): number {
  const { weight } = kindStyle(kind);
  const base = 12 + weight * 2.0;
  const degreeBoost = Math.min(13, Math.sqrt(Math.max(0, degree)) * 2.6);
  return Math.round((base + degreeBoost) * 10) / 10;
}

/**
 * How far you must zoom in, *relative to the fit-to-screen zoom*, before a node
 * earns a permanent label. 0 means "always labelled".
 *
 * Relative rather than absolute because the fit zoom depends on panel size and
 * how far the layout spreads — an absolute threshold would hide every mid-tier
 * label in a narrow panel and flood a wide one.
 *
 * Progressive disclosure: load-bearing nodes are always labelled, mid-weight
 * nodes appear as you zoom, and the long tail only at close range. This keeps a
 * dense map readable instead of a wall of overlapping text.
 */
export function labelZoomRatio(kind: string, degree: number): number {
  const { weight } = kindStyle(kind);
  const score = weight + Math.min(6, degree * 0.45);
  // Tiers are generous because the collision sweep in GraphCanvas already
  // guarantees labels never overlap; the tier only decides who is *eligible*.
  // Well-connected structure is labelled at fit zoom, the long tail waits.
  if (score >= 7) return 0;
  if (score >= 5) return 0.9;
  if (score >= 3.2) return 1.3;
  if (score >= 2) return 1.8;
  return 2.6;
}

export function shouldShowLabel(kind: string, degree: number, zoomRatio: number): boolean {
  return zoomRatio >= labelZoomRatio(kind, degree);
}

/**
 * How many labels the canvas can show before they collide into an unreadable
 * white blob.
 *
 * Scales with the visible area (a bigger canvas can hold more) and with zoom
 * (zooming in pushes nodes off-screen, so the on-screen labels thin out by
 * themselves). Combined with `labelZoomRatio` this caps clutter on a
 * several-hundred-node graph while still naming the load-bearing pages.
 */
export function labelBudget(
  viewport: { width: number; height: number },
  zoomRatio: number
): number {
  const area = Math.max(1, viewport.width) * Math.max(1, viewport.height);
  const base = area / 26000;
  const scaled = base * Math.max(1, zoomRatio);
  return Math.max(8, Math.min(140, Math.round(scaled)));
}

/**
 * Cluster assignment: which domain a page belongs to.
 *
 * Domains are the organisation's real clustering, so grouping by them is what
 * makes the map answer "which part of the organization is this?" at a glance. Membership is
 * derived from the canon rather than invented:
 *   1. a domain page is its own cluster,
 *   2. anything with a `domain` relation joins that domain,
 *   3. anything attached by `team`/`product`/`application` to a page already in
 *      a domain inherits it, so a team's applications sit with their team.
 * Pages with no domain path (people, references, org strategy, hubs) stay
 * unclustered rather than being forced into a bucket they do not belong to.
 */
export interface ClusterAssignment {
  /** clusterId (the domain node id) per node id. */
  byNode: Map<string, string>;
  /** Display label per clusterId, in stable order. */
  clusters: { id: string; label: string; size: number }[];
}

const CLUSTER_INHERIT_RELATIONS = new Set(['team', 'product', 'application', 'okr', 'roadmap']);

export function assignClusters(
  nodes: { id: string; kind: string; title: string }[],
  edges: { from: string; to: string; relation: string }[]
): ClusterAssignment {
  const byNode = new Map<string, string>();
  const labels = new Map<string, string>();
  const present = new Set(nodes.map((node) => node.id));
  const initiatives = new Set(nodes.filter((node) => node.kind === 'initiative').map((node) => node.id));

  for (const node of nodes) {
    if (node.kind === 'domain') {
      byNode.set(node.id, node.id);
      labels.set(node.id, node.title);
    }
  }

  // Direct domain membership.
  for (const edge of edges) {
    if (edge.relation !== 'domain') continue;
    if (initiatives.has(edge.from) || initiatives.has(edge.to)) continue;
    if (labels.has(edge.to) && present.has(edge.from) && !byNode.has(edge.from)) {
      byNode.set(edge.from, edge.to);
    } else if (labels.has(edge.from) && present.has(edge.to) && !byNode.has(edge.to)) {
      byNode.set(edge.to, edge.from);
    }
  }

  // Inherit through team/product/application chains until stable, so an
  // application reaches its domain via the team that owns it.
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const edge of edges) {
      if (!CLUSTER_INHERIT_RELATIONS.has(edge.relation)) continue;
      if (initiatives.has(edge.from) || initiatives.has(edge.to)) continue;
      const fromCluster = byNode.get(edge.from);
      const toCluster = byNode.get(edge.to);
      if (fromCluster && !toCluster && present.has(edge.to)) {
        byNode.set(edge.to, fromCluster);
        changed = true;
      } else if (toCluster && !fromCluster && present.has(edge.from)) {
        byNode.set(edge.from, toCluster);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const sizes = new Map<string, number>();
  for (const clusterId of byNode.values()) {
    sizes.set(clusterId, (sizes.get(clusterId) ?? 0) + 1);
  }

  const clusters = [...sizes.entries()]
    .map(([id, size]) => ({ id, label: labels.get(id) ?? id, size }))
    .sort((left, right) => right.size - left.size || left.label.localeCompare(right.label));

  return { byNode, clusters };
}

export const NON_DOMAIN_ORG_REGION_ID = 'non_domain_product_org';
export const NON_DOMAIN_ORG_REGION_COLOR = '#334158';

/**
 * Non-domain visual region for Produkt directorate, Product Management, and
 * cross-domain Technology functions plus their directly linked unclustered
 * leads. Kept strictly separate from `assignClusters` so LeanIX domain
 * membership and counts are never blurred.
 */
export function assignNonDomainOrgRegions(
  nodes: { id: string; kind: string; title: string }[],
  edges: { from: string; to: string; relation: string }[],
  domainByNode: Map<string, string>
): ClusterAssignment {
  const byNode = new Map<string, string>();
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const orgSeeds = new Set<string>();

  for (const node of nodes) {
    if (domainByNode.has(node.id)) continue;
    if (
      node.id.startsWith('organization_directorate_') ||
      node.id.startsWith('organization_function_')
    ) {
      orgSeeds.add(node.id);
      byNode.set(node.id, NON_DOMAIN_ORG_REGION_ID);
    }
  }

  // Pull in unclustered people who directly lead or belong to these org
  // functions, without stealing anyone already assigned to a LeanIX domain.
  for (const edge of edges) {
    if (edge.relation !== 'related_to') continue;
    const fromIsOrg = orgSeeds.has(edge.from);
    const toIsOrg = orgSeeds.has(edge.to);
    if (fromIsOrg && !toIsOrg) {
      const target = nodeById.get(edge.to);
      if (target && target.kind === 'person' && !domainByNode.has(target.id)) {
        byNode.set(target.id, NON_DOMAIN_ORG_REGION_ID);
      }
    } else if (toIsOrg && !fromIsOrg) {
      const source = nodeById.get(edge.from);
      if (source && source.kind === 'person' && !domainByNode.has(source.id)) {
        byNode.set(source.id, NON_DOMAIN_ORG_REGION_ID);
      }
    }
  }

  const clusters =
    byNode.size > 0
      ? [
          {
            id: NON_DOMAIN_ORG_REGION_ID,
            label: 'Product & Cross-Domain Org (non-domain)',
            size: byNode.size
          }
        ]
      : [];

  return { byNode, clusters };
}

/**
 * Deterministic positions for the domain-cluster layout.
 *
 * A force layout will not separate domains on its own: shared pages such as the
 * operating model pull every domain toward the centre, so the hulls overlap into
 * mush. Instead each cluster is given its own region on a ring, sized by its
 * membership, and its pages are packed inside that region. An optional
 * non-domain org region sits in the centre so cross-domain product/org
 * functions read as a distinct, non-domain layer. Remaining unclustered pages
 * sit on an outer ring so they read as "not owned by a domain" rather than
 * being forced into one.
 *
 * Deterministic, so the same canon always produces the same map.
 */
export function clusterLayoutPositions(
  nodes: { id: string; kind: string; title: string }[],
  clustering: ClusterAssignment,
  degreeById: Map<string, number>,
  nonDomainRegions?: ClusterAssignment
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const members = new Map<string, typeof nodes>();
  const centerMembers: typeof nodes = [];
  const unclustered: typeof nodes = [];

  for (const node of nodes) {
    const clusterId = clustering.byNode.get(node.id);
    if (clusterId) {
      const bucket = members.get(clusterId) ?? [];
      bucket.push(node);
      members.set(clusterId, bucket);
      continue;
    }
    if (nonDomainRegions?.byNode.has(node.id)) {
      centerMembers.push(node);
      continue;
    }
    unclustered.push(node);
  }

  const active = clustering.clusters.filter((cluster) => (members.get(cluster.id)?.length ?? 0) > 0);
  if (active.length === 0 && centerMembers.length === 0) {
    nodes.forEach((node, index) => positions.set(node.id, seedPosition(index)));
    return positions;
  }

  // Cluster radius grows with sqrt(size) so area tracks membership.
  const NODE_PITCH = 56;
  const radii = active.map((cluster) => {
    const size = members.get(cluster.id)?.length ?? 1;
    return Math.max(105, Math.sqrt(size) * NODE_PITCH * 0.65);
  });
  const centerRadius =
    centerMembers.length > 0
      ? Math.max(95, Math.sqrt(centerMembers.length) * NODE_PITCH * 0.62)
      : 0;

  // Ring circumference must fit every cluster diameter plus a gap between them,
  // and leave clear space around the central non-domain org region when present.
  const GAP = 180;
  const totalSpan = radii.reduce((sum, radius) => sum + radius * 2 + GAP, 0);
  const maxDomainRadius = radii.length > 0 ? Math.max(...radii) : 0;
  const minCenterClearance = centerRadius > 0 ? maxDomainRadius + centerRadius + GAP : 0;
  const ringRadius = Math.max((totalSpan / (2 * Math.PI)) * 1.18, minCenterClearance, 300);

  if (centerMembers.length > 0) {
    const orderedCenter = [...centerMembers].sort((left, right) => {
      const leftScore = kindStyle(left.kind).weight * 2 + (degreeById.get(left.id) ?? 0);
      const rightScore = kindStyle(right.kind).weight * 2 + (degreeById.get(right.id) ?? 0);
      return rightScore - leftScore || left.title.localeCompare(right.title);
    });
    orderedCenter.forEach((node, index) => {
      if (index === 0) {
        positions.set(node.id, { x: 0, y: 0 });
        return;
      }
      const packAngle = index * GOLDEN_ANGLE;
      const packRadius = Math.sqrt(index / Math.max(1, orderedCenter.length)) * centerRadius;
      positions.set(node.id, {
        x: Math.cos(packAngle) * packRadius,
        y: Math.sin(packAngle) * packRadius
      });
    });
  }

  let angleCursor = -Math.PI / 2;
  active.forEach((cluster, clusterIndex) => {
    const radius = radii[clusterIndex];
    const span = (radius * 2 + GAP) / ringRadius;
    const angle = angleCursor + span / 2;
    angleCursor += span;

    const centerX = Math.cos(angle) * ringRadius;
    const centerY = Math.sin(angle) * ringRadius;

    // Most connected pages sit nearest their cluster centre.
    const ordered = [...(members.get(cluster.id) ?? [])].sort((left, right) => {
      const leftScore = kindStyle(left.kind).weight * 2 + (degreeById.get(left.id) ?? 0);
      const rightScore = kindStyle(right.kind).weight * 2 + (degreeById.get(right.id) ?? 0);
      return rightScore - leftScore || left.title.localeCompare(right.title);
    });

    ordered.forEach((node, index) => {
      if (index === 0) {
        positions.set(node.id, { x: centerX, y: centerY });
        return;
      }
      const packAngle = index * GOLDEN_ANGLE;
      const packRadius = Math.sqrt(index / Math.max(1, ordered.length)) * radius;
      positions.set(node.id, {
        x: centerX + Math.cos(packAngle) * packRadius,
        y: centerY + Math.sin(packAngle) * packRadius
      });
    });
  });

  // Cross-cutting pages ring the outside of every domain.
  const outerRadius =
    active.length > 0 ? ringRadius + maxDomainRadius + 120 : centerRadius + 160;
  unclustered.forEach((node, index) => {
    const angle = (index / Math.max(1, unclustered.length)) * Math.PI * 2 - Math.PI / 2;
    const wobble = (index % 3) * 34;
    positions.set(node.id, {
      x: Math.cos(angle) * (outerRadius + wobble),
      y: Math.sin(angle) * (outerRadius + wobble)
    });
  });

  return positions;
}

/**
 * Cluster tints. Deliberately low-saturation: these wash behind the nodes, so
 * they must never compete with the kind colours carried by the nodes themselves.
 */
const CLUSTER_TINTS = [
  '#2f5fd0',
  '#0e8f6f',
  '#b4622a',
  '#7a4fe0',
  '#0e7fa8',
  '#a03b6a',
  '#5d7a1f',
  '#8a6d1c',
  '#3f6b8c',
  '#8a3b3b'
];

export function clusterTint(index: number): string {
  return CLUSTER_TINTS[((index % CLUSTER_TINTS.length) + CLUSTER_TINTS.length) % CLUSTER_TINTS.length];
}

/**
 * Convex hull (Andrew's monotone chain) used to draw a soft boundary around a
 * cluster. Returns points in order; fewer than 3 input points are returned as-is
 * so the caller can fall back to a circle.
 */
export function convexHull(points: { x: number; y: number }[]): { x: number; y: number }[] {
  if (points.length < 3) return [...points];
  const sorted = [...points].sort((left, right) => left.x - right.x || left.y - right.y);
  const cross = (
    o: { x: number; y: number },
    a: { x: number; y: number },
    b: { x: number; y: number }
  ) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: { x: number; y: number }[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) {
      lower.pop();
    }
    lower.push(point);
  }
  const upper: { x: number; y: number }[] = [];
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const point = sorted[index];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) {
      upper.pop();
    }
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Pushes hull points outward from their centroid so the boundary clears the nodes. */
export function expandHull(
  points: { x: number; y: number }[],
  padding: number
): { x: number; y: number }[] {
  if (points.length === 0) return [];
  const centroid = points.reduce(
    (accumulator, point) => ({ x: accumulator.x + point.x, y: accumulator.y + point.y }),
    { x: 0, y: 0 }
  );
  centroid.x /= points.length;
  centroid.y /= points.length;
  return points.map((point) => {
    const dx = point.x - centroid.x;
    const dy = point.y - centroid.y;
    const distance = Math.hypot(dx, dy) || 1;
    return {
      x: point.x + (dx / distance) * padding,
      y: point.y + (dy / distance) * padding
    };
  });
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Closed Catmull-Rom hull as a cubic SVG path. The polygon stays the same
 * vertices; the curve just rounds the corners so domain outlines read as
 * regions rather than faceted crystals.
 */
export function smoothHullPath(points: Point[]): string {
  if (points.length === 0) return '';
  const fmt = (point: Point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  if (points.length === 1) return `M${fmt(points[0])} Z`;
  if (points.length === 2) return `M${fmt(points[0])} L${fmt(points[1])} Z`;
  const count = points.length;
  const at = (index: number) => points[(index + count) % count];
  let path = `M${fmt(points[0])}`;
  for (let index = 0; index < count; index += 1) {
    const p0 = at(index - 1);
    const p1 = at(index);
    const p2 = at(index + 1);
    const p3 = at(index + 2);
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    path += ` C${fmt(c1)} ${fmt(c2)} ${fmt(p2)}`;
  }
  return `${path} Z`;
}

/**
 * Label sits on the topmost hull vertex so it clears the nodes inside the
 * region. Ties break left, matching SVG text-anchor middle at that x.
 */
export function hullLabelAnchor(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  let top = points[0];
  for (const point of points) {
    if (point.y < top.y - 0.01 || (Math.abs(point.y - top.y) <= 0.01 && point.x < top.x)) {
      top = point;
    }
  }
  return { x: top.x, y: top.y };
}

/**
 * The zoom a fit is allowed to reach.
 *
 * Cytoscape's fit zooms until the content fills the viewport, so a filtered
 * result of one or two pages is blown up to the `maxZoom` cap — nodes become
 * absurd slabs and their labels get cut to "Org St…" despite an otherwise
 * empty canvas. Sparse results should sit at a comfortable reading scale and
 * leave the surrounding space empty, which is itself the honest signal that the
 * filter matched very little.
 */
export const MAX_FIT_ZOOM = 1.1;

export function clampFitZoom(zoom: number, max = MAX_FIT_ZOOM): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return max;
  return Math.min(zoom, max);
}

/**
 * Coarse camera zoom bucket so label culling and scale writes skip frames
 * that have not moved enough to change what is readable.
 */
export function zoomStyleBucket(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return 0;
  return Math.round(zoom * 20);
}

/**
 * The zoom level at which the whole graph fits the viewport. Used as the
 * baseline for relative label thresholds.
 */
export function fitZoom(
  bounds: { w: number; h: number },
  viewport: { width: number; height: number },
  padding = 72
): number {
  const usableWidth = Math.max(1, viewport.width - padding * 2);
  const usableHeight = Math.max(1, viewport.height - padding * 2);
  const width = Math.max(1, bounds.w);
  const height = Math.max(1, bounds.h);
  return Math.min(usableWidth / width, usableHeight / height);
}

export type LayoutMode = 'force' | 'layers' | 'domains';

/**
 * Concentric ring for the "layers" layout: strategy at the core, then structure,
 * then the reasoning/artifact/people rim. Higher return value sits closer to the
 * centre, matching cytoscape's concentric layout convention.
 */
export function concentricRank(kind: string, degree: number): number {
  const { weight } = kindStyle(kind);
  return weight * 10 + Math.min(9, degree);
}

export interface LegendEntry {
  kind: string;
  family: NodeFamily;
  color: string;
  shape: string;
  count: number;
}

/**
 * Legend entries for the currently visible nodes only, so the key never
 * advertises kinds that have been filtered out of the map.
 */
export function buildKindLegend(nodes: { kind: string }[]): LegendEntry[] {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    counts.set(node.kind, (counts.get(node.kind) ?? 0) + 1);
  }
  const familyOrder: NodeFamily[] = [
    'strategy',
    'structure',
    'people',
    'reasoning',
    'artifact',
    'navigation'
  ];
  return [...counts.entries()]
    .map(([kind, count]) => {
      const style = kindStyle(kind);
      return {
        kind,
        family: style.family,
        color: style.color,
        shape: FAMILY_STYLES[style.family].shape,
        count
      };
    })
    .sort((left, right) => {
      const familyDelta =
        familyOrder.indexOf(left.family) - familyOrder.indexOf(right.family);
      if (familyDelta !== 0) return familyDelta;
      const weightDelta = kindStyle(right.kind).weight - kindStyle(left.kind).weight;
      if (weightDelta !== 0) return weightDelta;
      return left.kind.localeCompare(right.kind);
    });
}

export interface LegendGroup {
  family: NodeFamily;
  label: string;
  description: string;
  shape: string;
  entries: LegendEntry[];
}

/**
 * Groups the legend by family so the key teaches "shape = family, colour =
 * kind" in six compact rows instead of a twenty-row list that would cover the
 * map it is meant to explain.
 */
export function groupLegendByFamily(nodes: { kind: string }[]): LegendGroup[] {
  const entries = buildKindLegend(nodes);
  const groups = new Map<NodeFamily, LegendEntry[]>();
  for (const entry of entries) {
    const bucket = groups.get(entry.family);
    if (bucket) bucket.push(entry);
    else groups.set(entry.family, [entry]);
  }
  return [...groups.entries()].map(([family, familyEntries]) => ({
    family,
    label: FAMILY_STYLES[family].label,
    description: FAMILY_STYLES[family].description,
    shape: FAMILY_STYLES[family].shape,
    entries: familyEntries
  }));
}

export function buildRelationLegend(
  edges: { relation: string }[]
): { relation: string; color: string; navigational: boolean; count: number }[] {  const counts = new Map<string, number>();
  for (const edge of edges) {
    counts.set(edge.relation, (counts.get(edge.relation) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([relation, count]) => ({ relation, count, ...relationStyle(relation) }))
    .sort((left, right) => {
      if (left.navigational !== right.navigational) return left.navigational ? 1 : -1;
      return right.count - left.count || left.relation.localeCompare(right.relation);
    })
    .map(({ relation, color, navigational, count }) => ({
      relation,
      color,
      navigational,
      count
    }));
}

/**
 * Reader-facing names for kinds whose raw id is ambiguous out of context. Kept
 * in sync with the explorer list so the legend, hover card and sidebar all name
 * a page the same way.
 */
const KIND_LABELS: Record<string, string> = {
  product_context: 'Catalog product / service',
  okr: 'Team OKR',
  initiative: 'Strategic initiative',
  roadmap: 'Team roadmap'
};

export function formatKindLabel(value: string): string {
  return KIND_LABELS[value] ?? value.replace(/_/g, ' ');
}

/**
 * Relations share several names with kinds (`domain`, `team`, `product`), so
 * they get their own label lookup to stop a kind name leaking onto an edge.
 */
export function formatRelationLabel(relation: string): string {
  return relationStyle(relation).label;
}

/**
 * Deterministic phyllotaxis seed positions. Weightier nodes are seeded nearer
 * the centre so the force layout converges into a readable hierarchy instead of
 * an arbitrary blob.
 */
export function seedPosition(index: number): { x: number; y: number } {
  if (index === 0) return { x: 0, y: 0 };
  const radius = 90 + Math.sqrt(index) * 82;
  const angle = index * GOLDEN_ANGLE;
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius
  };
}

/**
 * Membership diff for incremental Cytoscape updates. Surviving ids keep their
 * positions; callers add/remove the rest inside `graph.batch()`.
 */
export function diffElementIds(
  previous: Iterable<string>,
  next: Iterable<string>
): { added: string[]; removed: string[]; kept: string[] } {
  const prevSet = previous instanceof Set ? previous : new Set(previous);
  const nextSet = next instanceof Set ? next : new Set(next);
  const added: string[] = [];
  const kept: string[] = [];
  for (const id of nextSet) {
    if (prevSet.has(id)) kept.push(id);
    else added.push(id);
  }
  const removed: string[] = [];
  for (const id of prevSet) {
    if (!nextSet.has(id)) removed.push(id);
  }
  return { added, removed, kept };
}

/**
 * Seed a newly visible node near the centroid of neighbours that already have
 * positions. Falls back to `fallback` (typically `seedPosition`) when none of
 * the neighbours are on the canvas yet. `salt` jitters stacked arrivals so they
 * do not occupy the exact same point.
 */
export function neighbourCentroid(
  neighborPositions: { x: number; y: number }[],
  fallback: { x: number; y: number },
  salt = 0
): { x: number; y: number } {
  if (neighborPositions.length === 0) return fallback;
  let x = 0;
  let y = 0;
  for (const point of neighborPositions) {
    x += point.x;
    y += point.y;
  }
  x /= neighborPositions.length;
  y /= neighborPositions.length;
  if (salt === 0) return { x, y };
  const angle = salt * GOLDEN_ANGLE;
  const distance = 18 + (salt % 3) * 8;
  return {
    x: x + Math.cos(angle) * distance,
    y: y + Math.sin(angle) * distance
  };
}

/**
 * Orders nodes so the most connected and most structurally important pages are
 * seeded first (nearest the centre) and win label priority.
 */
export function rankNodes<T extends { id: string; kind: string; title: string }>(
  nodes: T[],
  degreeById: Map<string, number>
): T[] {
  return [...nodes].sort((left, right) => {
    const leftDegree = degreeById.get(left.id) ?? 0;
    const rightDegree = degreeById.get(right.id) ?? 0;
    const leftScore = kindStyle(left.kind).weight * 2 + leftDegree;
    const rightScore = kindStyle(right.kind).weight * 2 + rightDegree;
    if (rightScore !== leftScore) return rightScore - leftScore;
    return left.title.localeCompare(right.title);
  });
}

export function degreeMap(
  nodes: { id: string }[],
  edges: { from: string; to: string }[]
): Map<string, number> {
  const degrees = new Map<string, number>();
  for (const node of nodes) degrees.set(node.id, 0);
  for (const edge of edges) {
    if (degrees.has(edge.from)) degrees.set(edge.from, (degrees.get(edge.from) ?? 0) + 1);
    if (degrees.has(edge.to)) degrees.set(edge.to, (degrees.get(edge.to) ?? 0) + 1);
  }
  return degrees;
}

/**
 * Neighbours of a node ordered for keyboard traversal: typed canon relations
 * before navigational wikilinks, then by title so the order is stable.
 */
export function orderedNeighbors(
  nodeId: string,
  edges: { from: string; to: string; relation: string }[],
  titleById: Map<string, string>
): { id: string; relation: string; outgoing: boolean }[] {
  const seen = new Set<string>();
  const neighbors: { id: string; relation: string; outgoing: boolean }[] = [];
  for (const edge of edges) {
    if (edge.from !== nodeId && edge.to !== nodeId) continue;
    const outgoing = edge.from === nodeId;
    const id = outgoing ? edge.to : edge.from;
    if (id === nodeId || seen.has(id)) continue;
    seen.add(id);
    neighbors.push({ id, relation: edge.relation, outgoing });
  }
  return neighbors.sort((left, right) => {
    const leftNav = relationStyle(left.relation).navigational ? 1 : 0;
    const rightNav = relationStyle(right.relation).navigational ? 1 : 0;
    if (leftNav !== rightNav) return leftNav - rightNav;
    return (titleById.get(left.id) ?? left.id).localeCompare(titleById.get(right.id) ?? right.id);
  });
}

/**
 * Edge opacity as a function of the zoom ratio (current zoom / fit zoom).
 *
 * At overview the hundreds of edges are texture, not information — at a flat
 * opacity they wash the whole map in grey-blue and bury the nodes they connect.
 * Fading them down at fit zoom and back up as the reader commits to a
 * neighbourhood is what turns the overview into a map (focus + context).
 * Navigational wikilinks stay quieter than typed relations at every zoom and
 * all but vanish at overview.
 *
 * Quantised to 0.02 steps so a zoom tween produces a handful of style updates
 * instead of one per animation frame.
 */
export function edgeZoomOpacity(navigational: boolean, zoomRatio: number): number {
  const t = Math.min(1, Math.max(0, (zoomRatio - 1.05) / 0.85));
  const value = navigational ? 0.025 + t * 0.195 : 0.09 + t * 0.36;
  return Math.round(value * 50) / 50;
}

/** Screen-space rectangle of a rendered label, used for collision culling. */
export interface LabelBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Compact display label for the graph canvas. Keeps short and medium titles
 * intact and trims very long titles at a word boundary so multi-line chips
 * stay scannable (the full title always appears in the hover card and details
 * panel).
 */
export function formatGraphLabel(title: string, maxChars = 36): string {
  const clean = title.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxChars * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[\s\-–:,;]+$/, '')}…`;
}

/**
 * Estimated screen rectangle of a node's label chip.
 *
 * Cytoscape offers no label metrics before it paints, so this approximates the
 * chip from the title length and the known font: labels sit centred below the
 * node, wrap at `maxWidthPx`, and long titles are treated as up to three lines.
 * The estimate only has to be good enough for overlap tests — a few pixels of
 * slack are absorbed by the culling margin.
 */
export function estimateLabelBox(
  center: { x: number; y: number },
  nodeRadiusPx: number,
  title: string,
  fontPx: number,
  maxWidthPx: number,
  marginPx: number
): LabelBox {
  const rawWidth = Math.max(fontPx, title.length * fontPx * 0.6) + 12;
  const width = Math.min(maxWidthPx, rawWidth);
  const lines = Math.min(3, Math.max(1, Math.ceil(rawWidth / Math.max(1, maxWidthPx))));
  const height = lines * fontPx * 1.38 + 10;
  const top = center.y + nodeRadiusPx + marginPx;
  return {
    x1: center.x - width / 2,
    y1: top,
    x2: center.x + width / 2,
    y2: top + height
  };
}

/**
 * Greedy label de-collision: walks the candidates in the given order (callers
 * pass rank order, most load-bearing first) and keeps a label only if its box
 * does not intersect one already kept. The zoom tiers and label budget decide
 * *how many* labels may speak; this decides that no two of them speak on top
 * of each other — which is what used to turn the dense core into a white blob.
 */
export function cullOverlappingLabels<T extends { id: string; box: LabelBox }>(
  candidates: T[],
  marginPx = 8
): Set<string> {
  const kept: LabelBox[] = [];
  const readable = new Set<string>();
  for (const candidate of candidates) {
    const box = candidate.box;
    const collides = kept.some(
      (other) =>
        box.x1 - marginPx < other.x2 &&
        box.x2 + marginPx > other.x1 &&
        box.y1 - marginPx < other.y2 &&
        box.y2 + marginPx > other.y1
    );
    if (collides) continue;
    kept.push(box);
    readable.add(candidate.id);
  }
  return readable;
}

/**
 * The camera target that frames `bounds` in `viewport`: the same maths as a
 * cytoscape fit, but returned as a value instead of applied instantly, so the
 * caller can *animate* the camera there. Applies the sparse-result zoom clamp
 * (see `clampFitZoom`) — this is what lets every reframe in the app be a single
 * eased motion rather than a jump.
 */
export function fitViewport(
  bounds: { x1: number; y1: number; w: number; h: number },
  viewport: { width: number; height: number },
  padding = 72,
  minZoom = 0.05
): { zoom: number; pan: { x: number; y: number } } {
  const zoom = Math.max(minZoom, clampFitZoom(fitZoom(bounds, viewport, padding)));
  const centerX = bounds.x1 + bounds.w / 2;
  const centerY = bounds.y1 + bounds.h / 2;
  return {
    zoom,
    pan: {
      x: viewport.width / 2 - zoom * centerX,
      y: viewport.height / 2 - zoom * centerY
    }
  };
}

export interface DragPhysicsNode {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  pinned: boolean;
}

export interface DragPhysicsLink {
  source: string;
  target: string;
  restLength: number;
  stiffness: number;
}

/**
 * Advances one frame of live local spring-and-repulsion physics for a dragged
 * node's neighbourhood. Pinned nodes (such as the node under the pointer) drive
 * the springs without being pulled back. Returns the largest node displacement
 * so callers can stop coasting once motion settles.
 */
export function stepDragPhysics(
  nodes: Map<string, DragPhysicsNode>,
  links: DragPhysicsLink[],
  options: {
    damping?: number;
    repulsionDistance?: number;
    repulsionStrength?: number;
    maxStep?: number;
  } = {}
): number {
  const damping = options.damping ?? 0.72;
  const repulsionDistance = options.repulsionDistance ?? 68;
  const repulsionStrength = options.repulsionStrength ?? 0.22;
  const maxStep = options.maxStep ?? 28;

  const fx = new Map<string, number>();
  const fy = new Map<string, number>();
  for (const id of nodes.keys()) {
    fx.set(id, 0);
    fy.set(id, 0);
  }

  for (const link of links) {
    const a = nodes.get(link.source);
    const b = nodes.get(link.target);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const force = (dist - link.restLength) * link.stiffness;
    const pushX = (dx / dist) * force;
    const pushY = (dy / dist) * force;
    if (!a.pinned) {
      fx.set(a.id, (fx.get(a.id) ?? 0) + pushX);
      fy.set(a.id, (fy.get(a.id) ?? 0) + pushY);
    }
    if (!b.pinned) {
      fx.set(b.id, (fx.get(b.id) ?? 0) - pushX);
      fy.set(b.id, (fy.get(b.id) ?? 0) - pushY);
    }
  }

  const list = [...nodes.values()];
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j += 1) {
      const b = list[j];
      if (a.pinned && b.pinned) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      if (dist >= repulsionDistance) continue;
      const push = (repulsionDistance - dist) * repulsionStrength;
      const rx = (dx / dist) * push;
      const ry = (dy / dist) * push;
      if (!a.pinned) {
        fx.set(a.id, (fx.get(a.id) ?? 0) - rx);
        fy.set(a.id, (fy.get(a.id) ?? 0) - ry);
      }
      if (!b.pinned) {
        fx.set(b.id, (fx.get(b.id) ?? 0) + rx);
        fy.set(b.id, (fy.get(b.id) ?? 0) + ry);
      }
    }
  }

  let maxDisplacement = 0;
  for (const node of list) {
    if (node.pinned) {
      node.vx = 0;
      node.vy = 0;
      continue;
    }
    node.vx = (node.vx + (fx.get(node.id) ?? 0)) * damping;
    node.vy = (node.vy + (fy.get(node.id) ?? 0)) * damping;
    const speed = Math.hypot(node.vx, node.vy);
    if (speed > maxStep) {
      const scale = maxStep / speed;
      node.vx *= scale;
      node.vy *= scale;
    }
    node.x += node.vx;
    node.y += node.vy;
    const moved = Math.hypot(node.vx, node.vy);
    if (moved > maxDisplacement) maxDisplacement = moved;
  }

  return maxDisplacement;
}
