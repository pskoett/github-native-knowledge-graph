import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip';
import cytoscape, {
  type Core,
  type ElementDefinition,
  type EventObject,
  type Layouts,
  type NodeSingular
} from 'cytoscape';
import fcose from 'cytoscape-fcose';
import {
  ChevronDown,
  Group,
  LocateFixed,
  Maximize2,
  Orbit,
  Share2,
  Tag,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import {
  FAMILY_STYLES,
  groupLegendByFamily,
  buildRelationLegend,
  concentricRank,
  cullOverlappingLabels,
  degreeMap,
  diffElementIds,
  edgeZoomOpacity,
  estimateLabelBox,
  fitViewport,
  formatGraphLabel,
  formatKindLabel,
  formatRelationLabel,
  kindStyle,
  labelBudget,
  assignClusters,
  assignNonDomainOrgRegions,
  clusterLayoutPositions,
  clusterTint,
  convexHull,
  expandHull,
  hullLabelAnchor,
  labelZoomRatio,
  fitZoom,
  neighbourCentroid,
  NON_DOMAIN_ORG_REGION_COLOR,
  nodeSize,
  orderedNeighbors,
  rankNodes,
  relationEdgeWidth,
  relationStyle,
  seedPosition,
  smoothHullPath,
  stepDragPhysics,
  zoomStyleBucket,
  type DragPhysicsLink,
  type DragPhysicsNode,
  type LabelBox,
  type LayoutMode
} from './lib/graph-visual';
import type { GraphEdge, GraphNode } from './types';

cytoscape.use(fcose);

/** Above this node count we stop animating the force settle to keep interaction responsive. */
const DENSE_GRAPH_THRESHOLD = 220;

/** Target on-screen label sizes, held constant by scaling against the zoom level. */
const LABEL_SCREEN_PX = 12;
const EDGE_LABEL_SCREEN_PX = 10;
const LABEL_MAX_SCREEN_PX = 176;
const LABEL_MARGIN_SCREEN_PX = 10;
const LABEL_PADDING_SCREEN_PX = 5;

/** Hull padding in model units, so the boundary keeps a fixed relationship to the nodes at any zoom. */
const HULL_MODEL_PADDING = 26;

type StylesheetJson = { selector: string; style: Record<string, unknown> }[];

function applyStylesheetScale(graph: Core, scale: number) {
  const nodeScale = {
    'font-size': LABEL_SCREEN_PX * scale,
    'text-max-width': `${LABEL_MAX_SCREEN_PX * scale}px`,
    'text-margin-y': LABEL_MARGIN_SCREEN_PX * scale,
    'text-background-padding': `${LABEL_PADDING_SCREEN_PX * scale}px`,
    'text-border-width': Math.max(0.75, scale)
  };
  const edgeScale = {
    'font-size': EDGE_LABEL_SCREEN_PX * scale,
    'text-background-padding': `${3.5 * scale}px`,
    'text-border-width': Math.max(0.5, 0.85 * scale)
  };
  const styleApi = graph.style() as {
    json?: () => StylesheetJson;
    fromJson?: (json: StylesheetJson) => { update: () => void };
  };
  const json = typeof styleApi.json === 'function' ? styleApi.json() : null;
  if (json && typeof styleApi.fromJson === 'function') {
    for (const rule of json) {
      if (rule.selector === 'node') Object.assign(rule.style, nodeScale);
      if (rule.selector === 'edge') Object.assign(rule.style, edgeScale);
    }
    try {
      styleApi.fromJson(json).update();
      return;
    } catch {
      // Fall through to a collection write if the stylesheet API rejects the patch.
    }
  }
  graph.nodes().style(nodeScale);
  graph.edges().style(edgeScale);
}

interface HoverState {
  node: GraphNode;
  degree: number;
  x: number;
  y: number;
  /** Which container edge the pointer is near, so the card flips instead of clipping. */
  flipX: boolean;
  flipY: boolean;
}

interface GraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selectedId: string | null;
  layoutMode?: LayoutMode;
  onLayoutModeChange?: (mode: LayoutMode) => void;
  resetNonce?: number;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onClear: () => void;
}

interface FcoseLayoutOptions extends cytoscape.BaseLayoutOptions {
  name: 'fcose';
  quality: 'draft' | 'default' | 'proof';
  randomize: boolean;
  animate: boolean;
  animationDuration: number;
  animationEasing: string;
  fit: boolean;
  padding: number;
  nodeDimensionsIncludeLabels: boolean;
  packComponents: boolean;
  nodeRepulsion: (node: NodeSingular) => number;
  idealEdgeLength: (edge: cytoscape.EdgeSingular) => number;
  edgeElasticity: (edge: cytoscape.EdgeSingular) => number;
  nestingFactor: number;
  gravity: number;
  gravityRange: number;
  numIter: number;
  tile: boolean;
  tilingPaddingVertical: number;
  tilingPaddingHorizontal: number;
  initialEnergyOnIncremental: number;
}

function forceLayoutOptions(duration: number, incremental: boolean): FcoseLayoutOptions {
  return {
    name: 'fcose',
    quality: 'default',
    randomize: false,
    animate: true,
    animationDuration: duration,
    animationEasing: 'ease-out-cubic',
    fit: false,
    padding: 64,
    nodeDimensionsIncludeLabels: false,
    packComponents: true,
    // Strong repulsion keeps glyphs from touching and leaves room for labels;
    // heavier hubs push harder so the dense core opens up.
    nodeRepulsion: (node) => {
      const size = Number(node.data('size') ?? 24);
      return 13000 + size * 340;
    },
    // Intra-cluster typed edges pull domains into recognizable islands while
    // cross-cluster and navigational wikilinks stay long and slack so hubs
    // like People Index never crush all eight domains into one mixed ball.
    idealEdgeLength: (edge) => {
      if (edge.data('navigational')) return 460;
      return edge.data('intraCluster') ? 95 : 360;
    },
    edgeElasticity: (edge) => {
      if (edge.data('navigational')) return 0.02;
      return edge.data('intraCluster') ? 0.55 : 0.07;
    },
    nestingFactor: 0.1,
    // Very light gravity preserves separated domain clusters instead of
    // pulling every cluster back into a single circle.
    gravity: 0.03,
    gravityRange: 4.5,
    numIter: incremental ? 600 : 1800,
    tile: true,
    tilingPaddingVertical: 28,
    tilingPaddingHorizontal: 28,
    initialEnergyOnIncremental: incremental ? 0.2 : 0.28
  };
}

function nodeCyData(
  node: GraphNode,
  index: number,
  degree: number,
  clustering: { byNode: Map<string, string> },
  clusterColors: Map<string, string>
) {
  const style = kindStyle(node.kind);
  const clusterId = clustering.byNode.get(node.id) ?? '';
  const clusterColor = clusterId ? clusterColors.get(clusterId) : undefined;
  return {
    id: node.id,
    label: formatGraphLabel(node.title),
    fullLabel: node.title,
    kind: node.kind,
    family: style.family,
    color: style.color,
    shape: FAMILY_STYLES[style.family].shape,
    size: nodeSize(node.kind, degree),
    labelRatio: labelZoomRatio(node.kind, degree),
    rank: index,
    cluster: clusterId,
    clusterColor: clusterColor ?? style.color,
    underlayOpacity: clusterColor ? 0.1 : 0.04,
    degree
  };
}

function edgeCyData(edge: GraphEdge, clustering: { byNode: Map<string, string> }) {
  const style = relationStyle(edge.relation);
  return {
    id: edge.id,
    source: edge.from,
    target: edge.to,
    label: formatRelationLabel(edge.relation),
    relation: edge.relation,
    color: style.color,
    width: relationEdgeWidth(edge.relation),
    navigational: style.navigational,
    zoomOpacity: edgeZoomOpacity(style.navigational, 1),
    intraCluster:
      Boolean(clustering.byNode.get(edge.from)) &&
      clustering.byNode.get(edge.from) === clustering.byNode.get(edge.to)
  };
}

function iconButton(label: string, icon: ReactNode, onClick: () => void) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="outline" size="icon" aria-label={label} onClick={onClick} />}
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function GraphCanvas({
  nodes,
  edges,
  selectedId,
  layoutMode: controlledLayoutMode,
  onLayoutModeChange,
  resetNonce = 0,
  onSelect,
  onOpen,
  onClear
}: GraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<Core | null>(null);
  const layoutRef = useRef<Layouts | null>(null);
  const layoutTimerRef = useRef<number | null>(null);
  const dragPhysicsRef = useRef<{
    rafId: number | null;
    anchorId: string;
    grabbed: boolean;
    releasedAt: number | null;
    nodes: Map<string, DragPhysicsNode>;
    links: DragPhysicsLink[];
  } | null>(null);
  /** The in-flight camera tween; replaced (never queued) by the next reframe. */
  const viewportAnimationRef = useRef<{ stop: () => void } | null>(null);
  const selectedRef = useRef(selectedId);
  const lastTapRef = useRef<{ id: string; at: number } | null>(null);
  const hoverCardRef = useRef<HTMLDivElement>(null);
  const hoverKindRef = useRef<HTMLSpanElement>(null);
  const hoverTitleRef = useRef<HTMLElement>(null);
  const hoverMetaRef = useRef<HTMLSpanElement>(null);
  const placeHoverCardRef = useRef<(state: HoverState | null) => void>(() => {});
  const hullLayerRef = useRef<SVGGElement>(null);
  const hullLabelsRef = useRef<SVGGElement>(null);
  const zoomTimerRef = useRef<number | null>(null);
  const cachedBoundsRef = useRef<{ w: number; h: number } | null>(null);
  const lastZoomBucketRef = useRef<number | null>(null);
  const lastZoomScaleRef = useRef<number | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [uncontrolledLayoutMode, setUncontrolledLayoutMode] = useState<LayoutMode>('force');
  const layoutMode = controlledLayoutMode ?? uncontrolledLayoutMode;
  const setLayoutMode = useCallback(
    (next: LayoutMode) => {
      if (controlledLayoutMode === undefined) setUncontrolledLayoutMode(next);
      onLayoutModeChange?.(next);
    },
    [controlledLayoutMode, onLayoutModeChange]
  );
  // The key is worth its space on a roomy canvas, but on a small stage it would
  // cover the map it explains, so it starts collapsed there.
  const [legendOpen, setLegendOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= 1100 && window.innerHeight >= 700;
  });
  const [highlightKind, setHighlightKind] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  /**
   * Keyboard walk state. Left/right cycle the *anchor's* relations without
   * moving the anchor, so you can survey everything a page connects to before
   * committing. Down descends into the highlighted neighbour, up retraces.
   */
  const [traversal, setTraversal] = useState<{ anchorId: string; cursor: number } | null>(null);
  const traversalStack = useRef<string[]>([]);
  /** Marks a selection as keyboard-driven so external clicks reset the walk. */
  const traversalSelectionRef = useRef<string | null>(null);
  const reducedMotionRef = useRef(
    typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const layoutModeRef = useRef(layoutMode);
  layoutModeRef.current = layoutMode;
  const onSelectRef = useRef(onSelect);
  const onOpenRef = useRef(onOpen);
  const onClearRef = useRef(onClear);
  const nodesByIdRef = useRef(new Map<string, GraphNode>());
  const degreeByIdRef = useRef(new Map<string, number>());
  const applyZoomStylesRef = useRef<(graph: Core, force?: boolean) => void>(() => {});
  const recomputeHullsRef = useRef<(graph: Core) => void>(() => {});
  const fitGraphRef = useRef<
    (graph: Core, eles?: cytoscape.Collection, padding?: number, animate?: boolean) => void
  >(() => {});
  const startPhysicsRef = useRef<
    (
      graph: Core,
      options?: {
        randomize?: boolean;
        duration?: number;
        fitOnStop?: boolean;
        incremental?: boolean;
        unlockedIds?: string[];
      }
    ) => void
  >(() => {});
  const syncGenerationRef = useRef(0);
  const lastResetNonceRef = useRef(resetNonce);
  const lastAppliedResetNonceRef = useRef(resetNonce);
  /** Forward handle so the force path can defer to the deterministic layout. */
  const runLayeredLayoutRef = useRef<((graph: Core) => void) | null>(null);

  const degreeById = useMemo(() => degreeMap(nodes, edges), [edges, nodes]);
  const rankedNodes = useMemo(() => rankNodes(nodes, degreeById), [degreeById, nodes]);
  const legendGroups = useMemo(() => groupLegendByFamily(nodes), [nodes]);
  const clustering = useMemo(() => assignClusters(nodes, edges), [edges, nodes]);
  const nonDomainRegions = useMemo(
    () => assignNonDomainOrgRegions(nodes, edges, clustering.byNode),
    [clustering.byNode, edges, nodes]
  );
  const visualRegions = useMemo(() => {
    const byNode = new Map(clustering.byNode);
    for (const [id, regionId] of nonDomainRegions.byNode) {
      if (!byNode.has(id)) byNode.set(id, regionId);
    }
    const clusters = [
      ...clustering.clusters.map((cluster) => ({ ...cluster, nonDomain: false })),
      ...nonDomainRegions.clusters.map((cluster) => ({ ...cluster, nonDomain: true }))
    ];
    return { byNode, clusters };
  }, [clustering, nonDomainRegions]);
  /** clusterId -> tint, assigned by descending cluster size so colours are stable. */
  const clusterColors = useMemo(() => {
    const map = new Map<string, string>();
    clustering.clusters.forEach((cluster, index) => map.set(cluster.id, clusterTint(index)));
    nonDomainRegions.clusters.forEach((cluster) =>
      map.set(cluster.id, NON_DOMAIN_ORG_REGION_COLOR)
    );
    return map;
  }, [clustering, nonDomainRegions]);
  /** Drawn hull areas and region labels belong in Domains view only. */
  const showClusters = layoutMode === 'domains';
  const showClustersRef = useRef(showClusters);
  showClustersRef.current = showClusters;
  const [hulls, setHulls] = useState<
    {
      id: string;
      label: string;
      color: string;
      path: string;
      cx: number;
      cy: number;
      nonDomain: boolean;
    }[]
  >([]);
  const hullsRef = useRef(hulls);
  hullsRef.current = hulls;
  const relationLegend = useMemo(() => buildRelationLegend(edges), [edges]);
  const isDense = nodes.length > DENSE_GRAPH_THRESHOLD;

  const nodesById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const titleById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node.title])),
    [nodes]
  );

  const stopDragPhysics = useCallback(() => {
    const state = dragPhysicsRef.current;
    if (state?.rafId !== null && state?.rafId !== undefined) {
      window.cancelAnimationFrame(state.rafId);
    }
    dragPhysicsRef.current = null;
  }, []);

  const stopRunningLayout = useCallback(() => {
    stopDragPhysics();
    if (layoutTimerRef.current !== null) {
      window.clearTimeout(layoutTimerRef.current);
      layoutTimerRef.current = null;
    }
    layoutRef.current?.stop();
    layoutRef.current = null;
    graphRef.current?.nodes().unlock();
    // The layoutstop handler bails once the ref is cleared, so retire the
    // running indicator here or it sticks on "Settling layout" forever.
    setIsSimulating(false);
  }, [stopDragPhysics]);

  /**
   * Re-applies label visibility, label scale and edge emphasis for the current
   * zoom.
   *
   * Cytoscape sizes label text in model units, so at a fit zoom of ~0.3 an 11px
   * font renders at ~3px and `min-zoomed-font-size` hides it entirely — which is
   * why the map used to be a field of anonymous dots. Compensating by 1/zoom
   * keeps every visible label at a constant, readable on-screen size.
   *
   * Visibility thresholds are relative to the zoom that would fit the whole
   * graph, so the same tiers hold in a narrow side panel and on a wide desktop.
   * Candidates that survive the tier and budget checks then pass a screen-space
   * collision sweep so no two labels render on top of each other. Edges fade
   * with the same ratio: quiet texture at overview, full strength once the
   * reader has zoomed into a neighbourhood.
   *
   * Camera tweens fire zoom every frame; rAF + zoom buckets keep the expensive
   * culling sweep off the hot path, and label/edge scale is one stylesheet write.
   */
  const applyZoomStylesNow = useCallback((graph: Core, force = false) => {
    if (graph.nodes().empty()) return;
    const zoom = graph.zoom();
    if (zoom <= 0) return;
    const bucket = zoomStyleBucket(zoom);
    if (!force && lastZoomBucketRef.current === bucket) return;
    lastZoomBucketRef.current = bucket;
    if (force || !cachedBoundsRef.current) {
      cachedBoundsRef.current = graph.elements().boundingBox();
    }
    const bounds = cachedBoundsRef.current;
    const viewport = { width: graph.width(), height: graph.height() };
    const base = fitZoom(bounds, viewport);
    const ratio = base > 0 ? zoom / base : 1;
    const scale = 1 / zoom;
    const budget = labelBudget(viewport, ratio);
    const typedOpacity = edgeZoomOpacity(false, ratio);
    const navigationalOpacity = edgeZoomOpacity(true, ratio);

    if (force || lastZoomScaleRef.current !== scale) {
      applyStylesheetScale(graph, scale);
      lastZoomScaleRef.current = scale;
    }

    graph.batch(() => {
      const fade = (graph.scratch('_edgeFade') ?? {}) as { typed?: number; nav?: number };
      if (fade.typed !== typedOpacity) {
        graph.edges('[!navigational]').data('zoomOpacity', typedOpacity);
      }
      if (fade.nav !== navigationalOpacity) {
        graph.edges('[?navigational]').data('zoomOpacity', navigationalOpacity);
      }
      graph.scratch('_edgeFade', { typed: typedOpacity, nav: navigationalOpacity });

      const active = graph.nodes('.active-node').first();
      if (!active.empty()) {
        graph.nodes().removeClass('labelled');
        const activeId = active.id();
        const typedNeighborIds = new Set<string>();
        active.connectedEdges('[!navigational]').forEach((edge) => {
          const other = edge.source().id() === activeId ? edge.target().id() : edge.source().id();
          typedNeighborIds.add(other);
        });
        const neighborCandidates: { id: string; priority: number; rank: number; box: LabelBox }[] = [
          {
            id: activeId,
            priority: -1,
            rank: -1,
            box: estimateLabelBox(
              active.renderedPosition(),
              (active.width() / 2) * zoom,
              String(active.data('fullLabel') ?? active.data('label') ?? ''),
              LABEL_SCREEN_PX,
              LABEL_MAX_SCREEN_PX,
              LABEL_MARGIN_SCREEN_PX
            )
          }
        ];
        graph.nodes('.context-node').forEach((node) => {
          neighborCandidates.push({
            id: node.id(),
            priority: typedNeighborIds.has(node.id()) ? 0 : 1,
            rank: Number(node.data('rank') ?? 0),
            box: estimateLabelBox(
              node.renderedPosition(),
              (node.width() / 2) * zoom,
              String(node.data('label') ?? ''),
              LABEL_SCREEN_PX,
              LABEL_MAX_SCREEN_PX,
              LABEL_MARGIN_SCREEN_PX
            )
          });
        });
        neighborCandidates.sort(
          (left, right) => left.priority - right.priority || left.rank - right.rank
        );
        const readableNeighbors = cullOverlappingLabels(neighborCandidates, 6);
        graph.nodes('.context-node').forEach((node) => {
          node.toggleClass('neighbor-label', readableNeighbors.has(node.id()));
        });
      } else if (!graph.nodes('.kind-highlight').empty()) {
        graph.nodes().removeClass('labelled');
        const spotlightCandidates: { id: string; rank: number; box: LabelBox }[] = [];
        graph.nodes('.kind-highlight').forEach((node) => {
          spotlightCandidates.push({
            id: node.id(),
            rank: Number(node.data('rank') ?? 0),
            box: estimateLabelBox(
              node.renderedPosition(),
              (node.width() / 2) * zoom,
              String(node.data('label') ?? ''),
              LABEL_SCREEN_PX,
              LABEL_MAX_SCREEN_PX,
              LABEL_MARGIN_SCREEN_PX
            )
          });
        });
        spotlightCandidates.sort((left, right) => left.rank - right.rank);
        const readableSpotlight = cullOverlappingLabels(spotlightCandidates, 6);
        graph.nodes('.kind-highlight').forEach((node) => {
          node.toggleClass('neighbor-label', readableSpotlight.has(node.id()));
        });
      } else {
        const candidates: { id: string; rank: number; box: LabelBox }[] = [];
        graph.nodes().forEach((node) => {
          const earnsTier = ratio >= Number(node.data('labelRatio') ?? 1);
          const withinBudget = Number(node.data('rank') ?? 0) < budget;
          if (!earnsTier || !withinBudget) return;
          candidates.push({
            id: node.id(),
            rank: Number(node.data('rank') ?? 0),
            box: estimateLabelBox(
              node.renderedPosition(),
              (node.width() / 2) * zoom,
              String(node.data('label') ?? ''),
              LABEL_SCREEN_PX,
              LABEL_MAX_SCREEN_PX,
              LABEL_MARGIN_SCREEN_PX
            )
          });
        });
        candidates.sort((left, right) => left.rank - right.rank);
        const readable = cullOverlappingLabels(candidates);
        graph.nodes().forEach((node) => {
          node.toggleClass('labelled', readable.has(node.id()));
        });
      }
    });
  }, []);

  const applyZoomStyles = useCallback(
    (graph: Core, force = false) => {
      if (zoomTimerRef.current !== null) {
        window.clearTimeout(zoomTimerRef.current);
        zoomTimerRef.current = null;
      }
      if (force) {
        applyZoomStylesNow(graph, true);
        return;
      }
      // Wait for wheel/pinch/tween zoom to settle before rebuilding label tiers
      // and stylesheet scale so panning and zooming stay smooth mid-gesture.
      zoomTimerRef.current = window.setTimeout(() => {
        zoomTimerRef.current = null;
        if (graphRef.current !== graph) return;
        applyZoomStylesNow(graph, false);
      }, 110);
    },
    [applyZoomStylesNow]
  );

  const applyHullViewport = useCallback((graph: Core) => {
    const pan = graph.pan();
    const zoom = graph.zoom();
    hullLayerRef.current?.setAttribute('transform', `translate(${pan.x} ${pan.y}) scale(${zoom})`);
    const labels = hullLabelsRef.current?.children;
    if (!labels) return;
    const current = hullsRef.current;
    for (let i = 0; i < current.length && i < labels.length; i += 1) {
      const hull = current[i];
      const text = labels[i] as SVGTextElement;
      text.setAttribute('x', String(hull.cx * zoom + pan.x));
      text.setAttribute('y', String(hull.cy * zoom + pan.y - 10));
    }
  }, []);

  /**
   * Recomputes cluster hulls in **model** (graph) coordinates.
   *
   * Deliberately not in screen coordinates: a screen-space hull has to be
   * rebuilt every frame, which makes it lag a frame behind the nodes during a
   * zoom, and a constant screen-space padding shrinks relative to the graph as
   * you zoom in (measured 1.42x down to 1.04x of the cluster width), so the
   * boundary appears to creep inward. Computing once in model space and letting
   * an SVG transform apply pan/zoom locks the hull rigidly to the graph.
   */
  const recomputeHulls = useCallback(
    (graph: Core) => {
      if (!showClustersRef.current) {
        setHulls([]);
        return;
      }
      const byCluster = new Map<string, { x: number; y: number }[]>();
      graph.nodes().forEach((node) => {
        const clusterId = String(node.data('cluster') ?? '');
        if (!clusterId || node.hasClass('dimmed')) return;
        const position = node.position();
        const radius = (node.width() || 20) / 2;
        const bucket = byCluster.get(clusterId) ?? [];
        // Sample the node's bounding box so the hull clears the glyph itself.
        bucket.push(
          { x: position.x - radius, y: position.y - radius },
          { x: position.x + radius, y: position.y - radius },
          { x: position.x + radius, y: position.y + radius },
          { x: position.x - radius, y: position.y + radius }
        );
        byCluster.set(clusterId, bucket);
      });

      const next: {
        id: string;
        label: string;
        color: string;
        path: string;
        cx: number;
        cy: number;
        nonDomain: boolean;
      }[] = [];
      for (const cluster of visualRegions.clusters) {
        const points = byCluster.get(cluster.id);
        if (!points || points.length < 8) continue; // fewer than 2 visible nodes
        const hull = expandHull(convexHull(points), HULL_MODEL_PADDING);
        if (hull.length < 3) continue;
        const path = smoothHullPath(hull);
        const labelAt = hullLabelAnchor(hull);
        next.push({
          id: cluster.id,
          label: cluster.label,
          color: clusterColors.get(cluster.id) ?? '#69748a',
          path,
          cx: labelAt.x,
          cy: labelAt.y,
          nonDomain: cluster.nonDomain
        });
      }
      setHulls(next);
    },
    [clusterColors, visualRegions]
  );

  /**
   * Eases the camera to the given viewport. An in-flight camera tween is
   * replaced rather than queued — queued fits are exactly the laggy,
   * catching-up feel this component is trying to avoid. Zoom events fire on
   * every frame of the tween, so labels and edge emphasis adapt mid-flight.
   */
  const animateViewport = useCallback(
    (graph: Core, view: { zoom: number; pan: { x: number; y: number } }, duration = 420) => {
      viewportAnimationRef.current?.stop();
      viewportAnimationRef.current = null;
      if (reducedMotionRef.current || duration <= 0) {
        graph.zoom(view.zoom);
        graph.pan(view.pan);
        applyZoomStyles(graph, true);
        recomputeHulls(graph);
        return;
      }
      const animation = graph.animation({
        zoom: view.zoom,
        pan: view.pan,
        duration,
        easing: 'ease-in-out-cubic'
      });
      viewportAnimationRef.current = animation;
      animation.play();
      void animation.promise('complete').then(() => {
        if (viewportAnimationRef.current === animation && graphRef.current === graph) {
          applyZoomStyles(graph, true);
        }
      });
    },
    [applyZoomStyles, recomputeHulls]
  );

  /**
   * Frame the given elements with one eased camera move, clamping the zoom so
   * a sparse result is not magnified to the maxZoom cap. Every reframe in this
   * component goes through here so neither the clamp nor the easing can be
   * bypassed by one forgotten call site.
   */
  const fitGraph = useCallback(
    (graph: Core, eles?: cytoscape.Collection, padding = 72, animate = true) => {
      const target = eles ?? graph.elements();
      if (target.empty()) return;
      const view = fitViewport(
        target.boundingBox(),
        { width: graph.width(), height: graph.height() },
        padding,
        graph.minZoom()
      );
      animateViewport(graph, view, animate ? 420 : 0);
    },
    [animateViewport]
  );

  const startPhysics = useCallback(
    (
      graph: Core,
      options: {
        randomize?: boolean;
        duration?: number;
        fitOnStop?: boolean;
        incremental?: boolean;
        unlockedIds?: string[];
      } = {}
    ) => {
      stopRunningLayout();
      // Reduced motion means no settle animation at all, so fall back to the
      // deterministic concentric layout rather than a silent force solve.
      if (reducedMotionRef.current) {
        runLayeredLayoutRef.current?.(graph);
        return;
      }
      if (options.randomize) {
        // Perturb existing positions rather than scattering, so a reheat feels
        // like the graph relaxing instead of being rebuilt.
        graph.nodes().positions((node, index) => {
          const position = node.position();
          const angle = (index + 1) * 2.399963;
          const distance = 28 + (index % 4) * 7;
          return {
            x: position.x + Math.cos(angle) * distance,
            y: position.y + Math.sin(angle) * distance
          };
        });
      }
      const incremental = Boolean(options.incremental && options.unlockedIds?.length);
      if (incremental && options.unlockedIds) {
        graph.nodes().lock();
        for (const id of options.unlockedIds) {
          const node = graph.getElementById(id);
          if (!node.empty() && node.isNode()) node.closedNeighborhood('node').unlock();
        }
      } else {
        graph.nodes().unlock();
      }
      const duration = Math.round((options.duration ?? 1800) * (isDense ? 0.55 : 1));
      const layout = graph.layout(forceLayoutOptions(duration, incremental));
      layout.on('layoutstart', () => setIsSimulating(true));
      layout.on('layoutstop', () => {
        graph.nodes().unlock();
        if (layoutRef.current !== layout) return;
        layoutRef.current = null;
        if (layoutTimerRef.current !== null) {
          window.clearTimeout(layoutTimerRef.current);
          layoutTimerRef.current = null;
        }
        setIsSimulating(false);
        cachedBoundsRef.current = null;
        if (options.fitOnStop) fitGraph(graph);
        else applyZoomStyles(graph, true);
        recomputeHullsRef.current(graph);
      });
      layoutRef.current = layout;
      layout.run();
      layoutTimerRef.current = window.setTimeout(() => layout.stop(), duration + 400);
    },
    [applyZoomStyles, fitGraph, isDense, stopRunningLayout]
  );

  /**
   * Concentric "layers" view: strategy at the core, structure around it, people
   * and artifacts on the rim. Deterministic, so it answers "where does this
   * knowledge sit?" the same way every time.
   */
  const runLayeredLayout = useCallback(
    (graph: Core) => {
      stopRunningLayout();
      setIsSimulating(true);
      const layout = graph.layout({
        name: 'concentric',
        fit: false,
        padding: 80,
        startAngle: (3 / 2) * Math.PI,
        minNodeSpacing: 24,
        avoidOverlap: true,
        equidistant: false,
        animate: !reducedMotionRef.current,
        animationDuration: reducedMotionRef.current ? 0 : 520,
        animationEasing: 'ease-in-out-cubic',
        concentric: (node: NodeSingular) =>
          concentricRank(String(node.data('kind')), Number(node.data('degree') ?? 0)),
        levelWidth: () => 12
      } as unknown as cytoscape.LayoutOptions);
      layout.on('layoutstop', () => {
        setIsSimulating(false);
        fitGraph(graph, undefined, 80);
      });
      layoutRef.current = layout;
      layout.run();
    },
    [fitGraph, stopRunningLayout]
  );
  runLayeredLayoutRef.current = runLayeredLayout;

  /**
   * Domain layout: deterministic packing into per-domain regions. The nodes
   * glide to their regions while the camera eases to the destination framing
   * in the same breath — one continuous motion instead of a teleport followed
   * by a snap fit.
   */
  const runDomainLayout = useCallback(
    (graph: Core) => {
      stopRunningLayout();
      const positions = clusterLayoutPositions(nodes, clustering, degreeById, nonDomainRegions);
      const points = [...positions.values()];
      if (points.length === 0) return;
      const xs = points.map((point) => point.x);
      const ys = points.map((point) => point.y);
      // Rough node extent so the destination framing clears the glyphs.
      const margin = 60;
      const view = fitViewport(
        {
          x1: Math.min(...xs) - margin,
          y1: Math.min(...ys) - margin,
          w: Math.max(...xs) - Math.min(...xs) + margin * 2,
          h: Math.max(...ys) - Math.min(...ys) + margin * 2
        },
        { width: graph.width(), height: graph.height() },
        90,
        graph.minZoom()
      );
      if (reducedMotionRef.current) {
        graph.batch(() => {
          graph.nodes().positions((node) => positions.get(node.id()) ?? node.position());
        });
        animateViewport(graph, view, 0);
        setIsSimulating(false);
        return;
      }
      setIsSimulating(true);
      const layout = graph.layout({
        name: 'preset',
        positions: (node: NodeSingular) => positions.get(node.id()) ?? node.position(),
        fit: false,
        animate: true,
        animationDuration: 620,
        animationEasing: 'ease-in-out-cubic'
      } as unknown as cytoscape.LayoutOptions);
      layout.on('layoutstop', () => {
        if (layoutRef.current === layout) layoutRef.current = null;
        setIsSimulating(false);
        applyZoomStyles(graph, true);
        recomputeHulls(graph);
      });
      layoutRef.current = layout;
      layout.run();
      animateViewport(graph, view, 620);
    },
    [
      animateViewport,
      applyZoomStyles,
      clustering,
      degreeById,
      nodes,
      nonDomainRegions,
      recomputeHulls,
      stopRunningLayout
    ]
  );
  const runDomainLayoutRef = useRef<((graph: Core) => void) | null>(null);
  runDomainLayoutRef.current = runDomainLayout;
  onSelectRef.current = onSelect;
  onOpenRef.current = onOpen;
  onClearRef.current = onClear;
  nodesByIdRef.current = nodesById;
  degreeByIdRef.current = degreeById;
  applyZoomStylesRef.current = applyZoomStyles;
  recomputeHullsRef.current = recomputeHulls;
  placeHoverCardRef.current = (state) => {
    const card = hoverCardRef.current;
    if (!card) return;
    if (!state) {
      card.classList.remove('is-visible');
      return;
    }
    if (hoverKindRef.current) {
      hoverKindRef.current.textContent = formatKindLabel(state.node.kind);
      hoverKindRef.current.style.color = kindStyle(state.node.kind).color;
    }
    if (hoverTitleRef.current) hoverTitleRef.current.textContent = state.node.title;
    if (hoverMetaRef.current) {
      const relations = `${state.degree} ${state.degree === 1 ? 'relation' : 'relations'}`;
      hoverMetaRef.current.textContent = state.node.owner
        ? `${relations} · ${state.node.owner}`
        : relations;
    }
    card.style.left = state.flipX ? 'auto' : `${state.x + 16}px`;
    card.style.right = state.flipX ? `calc(100% - ${state.x - 16}px)` : 'auto';
    card.style.top = state.flipY ? 'auto' : `${state.y + 16}px`;
    card.style.bottom = state.flipY ? `calc(100% - ${state.y - 16}px)` : 'auto';
    card.classList.add('is-visible');
  };
  fitGraphRef.current = fitGraph;
  startPhysicsRef.current = startPhysics;

  useEffect(() => {
    selectedRef.current = selectedId;
    // A selection made anywhere other than the keyboard walk (explorer click,
    // node tap) starts a fresh walk from that page.
    if (selectedId !== traversalSelectionRef.current) {
      traversalSelectionRef.current = null;
      traversalStack.current = [];
      setTraversal(selectedId ? { anchorId: selectedId, cursor: -1 } : null);
    }
  }, [selectedId]);

  useEffect(() => {
    if (!containerRef.current) return;

    const elements: ElementDefinition[] = [];

    const graph = cytoscape({
      container: containerRef.current,
      elements,
      minZoom: 0.05,
      maxZoom: 3,
      wheelSensitivity: 0.25,
      pixelRatio: Math.min(1.5, window.devicePixelRatio || 1),
      hideEdgesOnViewport: false,
      textureOnViewport: false,
      selectionType: 'single',
      boxSelectionEnabled: false,
      style: [
        {
          selector: 'core',
          style: {
            'active-bg-opacity': 0
          } as unknown as cytoscape.Css.Core
        },
        {
          selector: 'node',
          style: {
            'background-color': 'data(color)',
            // Cytoscape supports data mappers for shape at runtime; its types do not.
            shape: 'data(shape)' as unknown as cytoscape.Css.NodeShape,
            'border-color': '#ffffff',
            'border-width': 1.5,
            'underlay-color': 'data(clusterColor)',
            'underlay-opacity': 'data(underlayOpacity)' as unknown as number,
            'underlay-padding': 3.5,
            color: '#0f172a',
            label: '',
            'font-family': '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Arial, sans-serif',
            'font-weight': 500,
            'line-height': 1.35,
            // Label size is driven by applyZoomStyles so it stays legible at any
            // zoom; min-zoomed-font-size would otherwise hide it when zoomed out.
            'min-zoomed-font-size': 0,
            'text-background-color': '#ffffff',
            'text-background-opacity': 0.96,
            'text-background-padding': '5px',
            'text-background-shape': 'roundrectangle',
            'text-border-color': '#d4dae4',
            'text-border-opacity': 1,
            'text-border-width': 1,
            'text-max-width': '176px',
            'text-wrap': 'wrap',
            'text-overflow-wrap': 'whitespace',
            'text-valign': 'bottom',
            'text-margin-y': 10,
            'text-events': 'yes',
            height: 'data(size)',
            width: 'data(size)',
            'overlay-opacity': 0
          }
        },
        {
          selector: 'node.entering, node.leaving, edge.entering, edge.leaving',
          style: { opacity: 0 }
        },
        {
          // Progressive disclosure: only nodes that have earned a label at the
          // current zoom render one. Elevated z-index keeps label pills above
          // adjacent unlabelled nodes.
          selector: 'node.labelled',
          style: { label: 'data(label)', 'z-index': 10 }
        },
        {
          selector: 'edge',
          style: {
            'curve-style': 'straight',
            'line-color': 'data(color)',
            'target-arrow-color': 'data(color)',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 0.7,
            width: 1.2,
            // Zoom-driven (see applyZoomStyles): edges are quiet texture at
            // overview and only reach full strength once the reader zooms in.
            opacity: 'data(zoomOpacity)' as unknown as number,
            label: '',
            'font-family': '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Arial, sans-serif',
            'font-weight': 600,
            color: '#334158',
            'text-background-color': '#ffffff',
            'text-background-opacity': 0.94,
            'text-background-padding': '3.5px',
            'text-background-shape': 'roundrectangle',
            'text-border-color': '#e2e7f0',
            'text-border-opacity': 0.9,
            'text-border-width': 1,
            'text-rotation': 'autorotate'
          }
        },
        {
          // Opacity comes from the same zoom-driven data field as typed edges,
          // just on a quieter curve; skip arrowheads until highlighted to keep
          // 1,000+ background wikilinks fast on Canvas 2D.
          selector: 'edge.navigational-edge',
          style: { 'line-style': 'dotted', width: 1, 'target-arrow-shape': 'none' }
        },
        {
          // Weighted width only. Cytoscape 3.33 cannot parse space-separated
          // `data()` mappers for `line-gradient-stop-colors`, and function
          // mappers would be dropped by applyStylesheetScale's json round-trip.
          selector: 'edge.typed-edge',
          style: {
            width: 'data(width)'
          }
        },
        {
          // Dimmed elements drop their labels too; leaving them on renders a
          // haze of faint text boxes that competes with the focused neighbourhood.
          selector: '.dimmed',
          style: { opacity: 0.06, label: '' }
        },
        {
          // Kind spotlight from the legend.
          selector: 'node.kind-highlight',
          style: {
            opacity: 1,
            'border-color': '#000523',
            'border-width': 3,
            'z-index': 6
          }
        },
        {
          selector: 'node.context-node',
          style: { opacity: 0.95, 'border-color': '#91a7ff', 'border-width': 3.5 }
        },
        {
          selector: 'node.active-node',
          style: {
            opacity: 1,
            'border-color': '#000523',
            'border-width': 5,
            'underlay-color': '#244dea',
            'underlay-opacity': 0.18,
            'underlay-padding': 12,
            label: 'data(fullLabel)',
            'font-weight': 700,
            'text-background-color': '#ffffff',
            'text-background-opacity': 1,
            'text-border-color': '#000523',
            'z-index': 24
          }
        },
        {
          selector: 'node.active-node.pulse',
          style: {
            'underlay-padding': 20,
            'underlay-opacity': 0.3
          }
        },
        {
          selector: 'node.hover-node',
          style: {
            opacity: 1,
            'border-color': '#244dea',
            'border-width': 4,
            'underlay-color': '#244dea',
            'underlay-opacity': 0.12,
            'underlay-padding': 9,
            label: 'data(fullLabel)',
            'font-weight': 600,
            'text-background-opacity': 1,
            'text-border-color': '#244dea',
            'z-index': 26
          }
        },
        {
          // Neighbours of the selection keep their label so the neighbourhood
          // reads as a sentence, not as anonymous dots.
          selector: 'node.neighbor-label',
          style: { label: 'data(label)', 'z-index': 12 }
        },
        {
          selector: 'edge.hover-edge',
          style: {
            opacity: 0.72,
            width: 2,
            'z-index': 11
          }
        },
        {
          selector: 'edge.hover-edge.navigational-edge',
          style: {
            opacity: 0.36,
            width: 1.3
          }
        },
        {
          selector: 'edge.active-edge',
          style: {
            opacity: 0.95,
            width: 2.6,
            label: 'data(label)',
            'z-index': 14
          }
        },
        {
          selector: 'edge.active-edge.navigational-edge',
          style: {
            opacity: 0.55,
            width: 1.6,
            'line-style': 'dotted',
            'target-arrow-shape': 'triangle',
            label: ''
          }
        },
        {
          // Direction matters: relations pointing *into* the selection are dashed
          // so you can read who depends on this page.
          selector: 'edge.incoming-edge',
          style: { 'line-style': 'dashed' }
        }
      ],
      layout: { name: 'preset', fit: false, padding: 72, animate: false }
    });

    const clearHover = () => {
      graph.batch(() => {
        graph.elements('.hover-node, .hover-edge').removeClass('hover-node hover-edge');
      });
      containerRef.current?.classList.remove('is-hovering-node');
    };

    const setHover = (id: string) => {
      const node = graph.getElementById(id);
      if (node.empty()) return;
      graph.batch(() => {
        graph.elements('.hover-node, .hover-edge').removeClass('hover-node hover-edge');
        node.addClass('hover-node');
        node.connectedEdges().addClass('hover-edge');
      });
      containerRef.current?.classList.add('is-hovering-node');
    };

    graph.on('tap', (event: EventObject) => {
      if (event.target === graph) onClearRef.current();
    });
    graph.on('tap', 'node', (event) => {
      const id = event.target.id();
      const now = Date.now();
      const previousTap = lastTapRef.current;
      if (previousTap && previousTap.id === id && now - previousTap.at < 350) {
        onOpenRef.current(id);
        lastTapRef.current = null;
        return;
      }
      lastTapRef.current = { id, at: now };
      onSelectRef.current(id);
    });
    const startLiveDragPhysics = (anchorId: string) => {
      if (reducedMotionRef.current || layoutModeRef.current !== 'force') return;
      stopRunningLayout();
      const anchor = graph.getElementById(anchorId);
      if (anchor.empty() || !anchor.isNode()) return;

      const simNodes = new Map<string, DragPhysicsNode>();
      const anchorPos = anchor.position();
      simNodes.set(anchorId, {
        id: anchorId,
        x: anchorPos.x,
        y: anchorPos.y,
        vx: 0,
        vy: 0,
        pinned: true
      });

      // Collect 1-hop and bounded 2-hop neighbours so dragging any node—even
      // a high-degree hub—moves its local cluster smoothly at 60 FPS.
      const hop1 = anchor.neighborhood('node');
      const hop1Ids = new Set<string>();
      hop1.forEach((neighbor) => {
        const id = neighbor.id();
        if (simNodes.has(id)) return;
        hop1Ids.add(id);
        const pos = neighbor.position();
        simNodes.set(id, { id, x: pos.x, y: pos.y, vx: 0, vy: 0, pinned: false });
      });

      const MAX_SIM_NODES = 72;
      if (simNodes.size < MAX_SIM_NODES) {
        hop1.neighborhood('node').forEach((neighbor) => {
          if (simNodes.size >= MAX_SIM_NODES) return;
          const id = neighbor.id();
          if (simNodes.has(id)) return;
          const pos = neighbor.position();
          simNodes.set(id, { id, x: pos.x, y: pos.y, vx: 0, vy: 0, pinned: false });
        });
      }

      const simLinks: DragPhysicsLink[] = [];
      const seenLinks = new Set<string>();
      for (const id of simNodes.keys()) {
        const el = graph.getElementById(id);
        if (el.empty()) continue;
        el.connectedEdges().forEach((edge) => {
          const source = edge.source().id();
          const target = edge.target().id();
          if (!simNodes.has(source) || !simNodes.has(target)) return;
          const key = source < target ? `${source}::${target}` : `${target}::${source}`;
          if (seenLinks.has(key)) return;
          seenLinks.add(key);

          const a = simNodes.get(source)!;
          const b = simNodes.get(target)!;
          const initialDist = Math.hypot(b.x - a.x, b.y - a.y);
          const navigational = Boolean(edge.data('navigational'));
          const intraCluster = Boolean(edge.data('intraCluster'));
          const touchesAnchor = source === anchorId || target === anchorId;

          const minRest = navigational ? 120 : intraCluster ? 72 : 105;
          const maxRest = navigational ? 260 : intraCluster ? 160 : 230;
          const restLength = Math.min(maxRest, Math.max(minRest, initialDist));
          const baseStiffness = navigational ? 0.06 : intraCluster ? 0.2 : 0.12;
          const stiffness = touchesAnchor
            ? baseStiffness
            : hop1Ids.has(source) && hop1Ids.has(target)
              ? baseStiffness * 0.7
              : baseStiffness * 0.45;
          simLinks.push({ source, target, restLength, stiffness });
        });
      }

      if (simNodes.size <= 1 || simLinks.length === 0) return;

      const state = {
        rafId: null as number | null,
        anchorId,
        grabbed: true,
        releasedAt: null as number | null,
        nodes: simNodes,
        links: simLinks
      };
      dragPhysicsRef.current = state;

      const tick = () => {
        if (dragPhysicsRef.current !== state || graphRef.current !== graph) return;
        const anchorEl = graph.getElementById(state.anchorId);
        if (anchorEl.empty()) {
          stopDragPhysics();
          return;
        }
        const liveAnchor = state.nodes.get(state.anchorId);
        if (liveAnchor && state.grabbed) {
          const pos = anchorEl.position();
          liveAnchor.x = pos.x;
          liveAnchor.y = pos.y;
        }

        const maxDisplacement = stepDragPhysics(state.nodes, state.links);
        graph.batch(() => {
          for (const node of state.nodes.values()) {
            if (node.pinned) continue;
            const el = graph.getElementById(node.id);
            if (!el.empty()) el.position({ x: node.x, y: node.y });
          }
        });
        cachedBoundsRef.current = null;

        const coastTimedOut =
          !state.grabbed &&
          state.releasedAt !== null &&
          performance.now() - state.releasedAt > 550;
        if (!state.grabbed && (maxDisplacement < 0.18 || coastTimedOut)) {
          stopDragPhysics();
          applyZoomStylesRef.current(graph, true);
          recomputeHullsRef.current(graph);
          return;
        }

        state.rafId = window.requestAnimationFrame(tick);
      };

      state.rafId = window.requestAnimationFrame(tick);
    };

    graph.on('grab', 'node', (event) => {
      const id = event.target.id();
      setHover(id);
      startLiveDragPhysics(id);
    });
    graph.on('drag', 'node', (event) => {
      const state = dragPhysicsRef.current;
      if (!state || state.anchorId !== event.target.id()) return;
      const anchor = state.nodes.get(state.anchorId);
      if (anchor) {
        const pos = event.target.position();
        anchor.x = pos.x;
        anchor.y = pos.y;
      }
    });
    graph.on('free', 'node', (event) => {
      clearHover();
      const state = dragPhysicsRef.current;
      if (state && state.anchorId === event.target.id()) {
        const anchor = state.nodes.get(state.anchorId);
        if (anchor) {
          const pos = event.target.position();
          anchor.x = pos.x;
          anchor.y = pos.y;
        }
        state.grabbed = false;
        state.releasedAt = performance.now();
      }
    });
    graph.on('mouseover', 'node', (event) => {
      const id = event.target.id();
      const node = nodesByIdRef.current.get(id);
      if (!node) return;
      setHover(id);
      const box = graph.container()?.getBoundingClientRect();
      const { x, y } = event.renderedPosition;
      placeHoverCardRef.current({
        node,
        degree: degreeByIdRef.current.get(id) ?? 0,
        x,
        y,
        flipX: Boolean(box && x > box.width - 260),
        flipY: Boolean(box && y > box.height - 140)
      });
    });
    graph.on('mouseout', 'node', () => {
      placeHoverCardRef.current(null);
      clearHover();
    });
    graph.on('zoom', () => applyZoomStylesRef.current(graph));

    // Geometry is rebuilt only when nodes actually move.
    let hullFrame: number | null = null;
    const scheduleHulls = () => {
      if (hullFrame !== null) return;
      hullFrame = window.requestAnimationFrame(() => {
        hullFrame = null;
        if (graphRef.current === graph) recomputeHullsRef.current(graph);
      });
    };
    graph.on('position', scheduleHulls);

    graphRef.current = graph;

    // Cytoscape caches its canvas size, so a panel resize (window resize, the
    // inspector opening, an orientation change) otherwise leaves the map
    // clipped and mis-centred.
    const resizeObserver = new ResizeObserver(() => {
      window.requestAnimationFrame(() => {
        if (graphRef.current !== graph) return;
        graph.resize();
        applyZoomStylesRef.current(graph, true);
      });
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      if (hullFrame !== null) window.cancelAnimationFrame(hullFrame);
      if (zoomTimerRef.current !== null) window.clearTimeout(zoomTimerRef.current);
      zoomTimerRef.current = null;
      cachedBoundsRef.current = null;
      resizeObserver.disconnect();
      stopRunningLayout();
      viewportAnimationRef.current?.stop();
      viewportAnimationRef.current = null;
      graph.destroy();
      graphRef.current = null;
    };
  }, [stopDragPhysics, stopRunningLayout]);

  useEffect(() => {
    if (resetNonce === lastResetNonceRef.current) return;
    lastResetNonceRef.current = resetNonce;
    setHighlightKind(null);
    placeHoverCardRef.current(null);
    traversalSelectionRef.current = null;
    traversalStack.current = [];
    setTraversal(null);
    if (layoutModeRef.current !== 'force') {
      setLayoutMode('force');
    }
  }, [resetNonce, setLayoutMode]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph || graphRef.current !== graph) return;

    const isReset = resetNonce !== lastAppliedResetNonceRef.current;
    if (isReset) {
      lastAppliedResetNonceRef.current = resetNonce;
      prevLayoutModeRef.current = layoutModeRef.current;
    }

    const previousNodeIds: string[] = [];
    graph.nodes().forEach((node) => {
      previousNodeIds.push(node.id());
    });
    const previousEdgeIds: string[] = [];
    graph.edges().forEach((edge) => {
      previousEdgeIds.push(edge.id());
    });
    const nextNodeIds = rankedNodes.map((node) => node.id);
    const nextEdgeIds = edges.map((edge) => edge.id);
    const nodeDiff = diffElementIds(previousNodeIds, nextNodeIds);
    const edgeDiff = diffElementIds(previousEdgeIds, nextEdgeIds);
    const reducedMotion = reducedMotionRef.current;
    const generation = ++syncGenerationRef.current;

    const applyMembership = () => {
      if (syncGenerationRef.current !== generation || graphRef.current !== graph) {
        return;
      }

      graph.elements('.leaving').remove();

      const isLargeExpansion =
        previousNodeIds.length > 0 &&
        nodeDiff.added.length >= Math.max(8, rankedNodes.length * 0.35);
      const shouldReseedAll =
        isReset || (isLargeExpansion && layoutModeRef.current === 'force');
      const seededClusterPositions =
        previousNodeIds.length === 0 || shouldReseedAll
          ? clusterLayoutPositions(rankedNodes, clustering, degreeById, nonDomainRegions)
          : null;

      graph.batch(() => {
        rankedNodes.forEach((node, index) => {
          const degree = degreeById.get(node.id) ?? 0;
          const data = nodeCyData(node, index, degree, visualRegions, clusterColors);
          const existing = graph.getElementById(node.id);
          if (!existing.empty()) {
            existing.data(data);
            existing.removeClass('leaving');
            if (shouldReseedAll && seededClusterPositions) {
              existing.position(seededClusterPositions.get(node.id) ?? seedPosition(index));
            }
            return;
          }
          const neighborPositions: { x: number; y: number }[] = [];
          if (!seededClusterPositions) {
            for (const edge of edges) {
              const other =
                edge.from === node.id ? edge.to : edge.to === node.id ? edge.from : null;
              if (!other) continue;
              const neighbor = graph.getElementById(other);
              if (!neighbor.empty()) neighborPositions.push({ ...neighbor.position() });
            }
          }
          const addedIndex = nodeDiff.added.indexOf(node.id);
          const fallback = seededClusterPositions?.get(node.id) ?? seedPosition(index);
          const position = neighbourCentroid(
            neighborPositions,
            fallback,
            neighborPositions.length === 0 ? 0 : Math.max(0, addedIndex)
          );
          graph.add({
            group: 'nodes',
            data,
            position,
            classes: reducedMotion ? '' : 'entering'
          });
        });

        edges.forEach((edge) => {
          const data = edgeCyData(edge, visualRegions);
          const edgeClass = data.navigational ? 'navigational-edge' : 'typed-edge';
          const existing = graph.getElementById(edge.id);
          if (!existing.empty()) {
            existing.data(data);
            existing.removeClass('navigational-edge typed-edge leaving');
            existing.addClass(edgeClass);
            return;
          }
          if (graph.getElementById(edge.from).empty() || graph.getElementById(edge.to).empty()) {
            return;
          }
          graph.add({
            group: 'edges',
            data,
            classes: reducedMotion ? edgeClass : `${edgeClass} entering`
          });
        });
      });

      if (!reducedMotion) {
        window.requestAnimationFrame(() => {
          if (graphRef.current !== graph) return;
          graph.elements('.entering').removeClass('entering');
        });
      }

      graph
        .elements()
        .removeClass(
          'dimmed context-node active-node pulse active-edge hover-node hover-edge neighbor-label incoming-edge kind-highlight'
        )
        .unselect();
      const selected = selectedRef.current;
      if (selected && !isReset) {
        const selectedNode = graph.getElementById(selected);
        if (!selectedNode.empty()) {
          graph.elements().addClass('dimmed');
          selectedNode.closedNeighborhood().removeClass('dimmed');
          selectedNode.addClass('active-node');
          selectedNode.neighborhood('node').addClass('context-node');
          const connected = selectedNode.connectedEdges();
          connected.addClass('active-edge');
          connected
            .filter((edge) => edge.target().id() === selected)
            .addClass('incoming-edge');
        }
      }

      const membershipChanged =
        nodeDiff.added.length > 0 ||
        nodeDiff.removed.length > 0 ||
        edgeDiff.added.length > 0 ||
        edgeDiff.removed.length > 0;
      const isInitial = previousNodeIds.length === 0 && nodeDiff.added.length > 0;

      if (isInitial) {
        window.requestAnimationFrame(() => {
          if (graphRef.current !== graph) return;
          fitGraphRef.current(graph, undefined, 72, false);
          if (layoutModeRef.current === 'layers') runLayeredLayoutRef.current?.(graph);
          else if (layoutModeRef.current === 'domains') runDomainLayoutRef.current?.(graph);
          else startPhysicsRef.current(graph, { duration: 2400, fitOnStop: true });
        });
        return;
      }

      if (isReset) {
        cachedBoundsRef.current = null;
        fitGraphRef.current(graph, undefined, 72, false);
        if (layoutModeRef.current === 'layers') runLayeredLayoutRef.current?.(graph);
        else if (layoutModeRef.current === 'domains') runDomainLayoutRef.current?.(graph);
        else startPhysicsRef.current(graph, { duration: 1500, fitOnStop: true });
        return;
      }

      if (!membershipChanged) {
        applyZoomStylesRef.current(graph, true);
        recomputeHullsRef.current(graph);
        return;
      }

      if (layoutModeRef.current === 'layers') runLayeredLayoutRef.current?.(graph);
      else if (layoutModeRef.current === 'domains') runDomainLayoutRef.current?.(graph);
      else if (shouldReseedAll) {
        cachedBoundsRef.current = null;
        fitGraphRef.current(graph, undefined, 72, false);
        startPhysicsRef.current(graph, { duration: 1500, fitOnStop: true });
      } else {
        const unlockedIds = [...new Set([
          ...nodeDiff.added,
          ...edgeDiff.added.flatMap((id) => {
            const edge = edges.find((item) => item.id === id);
            return edge ? [edge.from, edge.to] : [];
          })
        ])];
        const changeCount =
          nodeDiff.added.length +
          nodeDiff.removed.length +
          edgeDiff.added.length +
          edgeDiff.removed.length;
        const incremental =
          unlockedIds.length > 0 &&
          changeCount < Math.max(8, rankedNodes.length * 0.35);
        startPhysicsRef.current(graph, {
          duration: incremental ? 700 : 1200,
          fitOnStop: !incremental,
          incremental,
          unlockedIds: incremental ? unlockedIds : undefined
        });
      }
    };

    const leavingIds = [...edgeDiff.removed, ...nodeDiff.removed];
    if (leavingIds.length === 0 || reducedMotion) {
      graph.batch(() => {
        for (const id of leavingIds) {
          const el = graph.getElementById(id);
          if (!el.empty()) el.remove();
        }
      });
      applyMembership();
      return;
    }

    for (const id of leavingIds) {
      const el = graph.getElementById(id);
      if (!el.empty()) el.addClass('leaving');
    }
    const timer = window.setTimeout(applyMembership, 160);
    return () => window.clearTimeout(timer);
  }, [rankedNodes, edges, clustering, nonDomainRegions, visualRegions, clusterColors, degreeById, nodesById, resetNonce]);

  const prevLayoutModeRef = useRef<LayoutMode>(layoutMode);
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    if (prevLayoutModeRef.current === layoutMode) return;
    const previousMode = prevLayoutModeRef.current;
    prevLayoutModeRef.current = layoutMode;
    if (layoutMode === 'layers') runLayeredLayoutRef.current?.(graph);
    else if (layoutMode === 'domains') runDomainLayoutRef.current?.(graph);
    else {
      // Re-seed from domain regions before organic relaxation when coming back
      // from Layers so Clusters restores readable domain islands.
      if (previousMode === 'layers') {
        const seeded = clusterLayoutPositions(rankedNodes, clustering, degreeById, nonDomainRegions);
        graph.batch(() => {
          graph.nodes().positions((node) => seeded.get(node.id()) ?? node.position());
        });
      }
      startPhysicsRef.current(graph, { duration: 1500, fitOnStop: true });
    }
    const frame = window.requestAnimationFrame(() => recomputeHullsRef.current(graph));
    return () => window.cancelAnimationFrame(frame);
  }, [clustering, degreeById, layoutMode, nonDomainRegions, rankedNodes]);

  useLayoutEffect(() => {
    const graph = graphRef.current;
    if (graph && showClusters) applyHullViewport(graph);
  }, [applyHullViewport, hulls, showClusters]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph || !showClusters) return;
    const sync = () => applyHullViewport(graph);
    graph.on('render pan zoom', sync);
    sync();
    return () => {
      graph.removeListener('render pan zoom', sync);
    };
  }, [applyHullViewport, showClusters]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    graph.batch(() => {
      graph.nodes().removeClass('kind-highlight');
      if (selectedId) return;
      if (!highlightKind) {
        graph.elements().removeClass('dimmed neighbor-label');
        return;
      }
      const matching = graph.nodes().filter((node) => node.data('kind') === highlightKind);
      if (matching.empty()) return;
      graph.elements().addClass('dimmed');
      matching.removeClass('dimmed').addClass('kind-highlight');
      matching.connectedEdges().removeClass('dimmed');
    });
    if (!selectedId) {
      applyZoomStyles(graph, true);
    }
  }, [applyZoomStyles, highlightKind, selectedId]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    if (!selectedId) {
      graph.batch(() => {
        graph
          .elements()
          .removeClass(
            'dimmed context-node active-node pulse active-edge hover-node hover-edge neighbor-label incoming-edge kind-highlight'
          )
          .unselect();
      });
      if (!layoutRef.current) {
        fitGraph(graph);
      }
      return;
    }
    stopRunningLayout();
    const selected = graph.getElementById(selectedId);
    if (selected.empty()) return;
    const neighborhood = selected.closedNeighborhood();
    graph.batch(() => {
      graph
        .elements()
        .removeClass(
          'dimmed context-node active-node pulse active-edge hover-node hover-edge neighbor-label incoming-edge kind-highlight'
        )
        .addClass('dimmed')
        .unselect();
      neighborhood.removeClass('dimmed');
      selected.select().addClass('active-node');
      selected.neighborhood('node').addClass('context-node');
      const connected = selected.connectedEdges();
      connected.addClass('active-edge');
      connected.filter((edge) => edge.target().id() === selectedId).addClass('incoming-edge');
    });
    applyZoomStyles(graph, true);
    if (!reducedMotionRef.current) {
      selected.removeClass('pulse');
      selected.addClass('pulse');
      window.setTimeout(() => {
        if (!selected.removed()) selected.removeClass('pulse');
      }, 340);
    }
    fitGraph(graph, neighborhood, 112);
  }, [applyZoomStyles, fitGraph, selectedId, stopRunningLayout]);

  const run = (action: (graph: Core) => void) => {
    const graph = graphRef.current;
    if (graph) action(graph);
  };
  const zoom = (factor: number) =>
    run((graph) => {
      const level = Math.min(graph.maxZoom(), Math.max(graph.minZoom(), graph.zoom() * factor));
      const center = { x: graph.width() / 2, y: graph.height() / 2 };
      viewportAnimationRef.current?.stop();
      viewportAnimationRef.current = null;
      if (reducedMotionRef.current) {
        graph.zoom({ level, renderedPosition: center });
        applyZoomStyles(graph, true);
        return;
      }
      // Zoom about the viewport centre — animating the bare zoom level pivots
      // around the model origin, which reads as the map drifting sideways.
      const animation = graph.animation({
        zoom: { level, renderedPosition: center } as unknown as number,
        duration: 220,
        easing: 'ease-in-out-cubic'
      });
      viewportAnimationRef.current = animation;
      animation.play();
      void animation.promise('complete').then(() => {
        if (viewportAnimationRef.current === animation && graphRef.current === graph) {
          applyZoomStyles(graph, true);
        }
      });
    });

  const anchorId = traversal?.anchorId ?? selectedId;
  const anchorNeighbors = useMemo(
    () => (anchorId ? orderedNeighbors(anchorId, edges, titleById) : []),
    [anchorId, edges, titleById]
  );

  const selectViaKeyboard = useCallback(
    (id: string) => {
      traversalSelectionRef.current = id;
      onSelect(id);
    },
    [onSelect]
  );

  /** Left/right cycle the anchor's relations, announcing type and direction. */
  const stepNeighbor = useCallback(
    (direction: 1 | -1) => {
      if (!anchorId) {
        const first = rankedNodes[0];
        if (!first) return;
        traversalStack.current = [];
        setTraversal({ anchorId: first.id, cursor: -1 });
        selectViaKeyboard(first.id);
        setAnnouncement(`${first.title}. Most connected page in view. Arrow keys walk its relations.`);
        return;
      }
      if (anchorNeighbors.length === 0) {
        setAnnouncement('This page has no relations to step through.');
        return;
      }
      const cursor = traversal?.cursor ?? -1;
      const nextIndex =
        (((cursor + direction) % anchorNeighbors.length) + anchorNeighbors.length) %
        anchorNeighbors.length;
      const next = anchorNeighbors[nextIndex];
      setTraversal({ anchorId, cursor: nextIndex });
      selectViaKeyboard(next.id);
      setAnnouncement(
        `${titleById.get(next.id) ?? next.id}. ${formatRelationLabel(next.relation)} relation, ${
          next.outgoing ? 'outgoing' : 'incoming'
        }. ${nextIndex + 1} of ${anchorNeighbors.length} from ${titleById.get(anchorId) ?? anchorId}.`
      );
    },
    [anchorId, anchorNeighbors, rankedNodes, selectViaKeyboard, titleById, traversal]
  );

  /** Down: make the highlighted neighbour the new anchor and keep exploring. */
  const descend = useCallback(() => {
    if (!selectedId) {
      stepNeighbor(1);
      return;
    }
    if (anchorId && anchorId !== selectedId) traversalStack.current.push(anchorId);
    setTraversal({ anchorId: selectedId, cursor: -1 });
    traversalSelectionRef.current = selectedId;
    const count = orderedNeighbors(selectedId, edges, titleById).length;
    setAnnouncement(
      `Exploring ${titleById.get(selectedId) ?? selectedId}. ${count} ${
        count === 1 ? 'relation' : 'relations'
      }.`
    );
  }, [anchorId, edges, selectedId, stepNeighbor, titleById]);

  /** Up: retrace to the page you descended from. */
  const ascend = useCallback(() => {
    const previous = traversalStack.current.pop();
    if (!previous) {
      setAnnouncement('Already at the start of this walk.');
      return;
    }
    setTraversal({ anchorId: previous, cursor: -1 });
    selectViaKeyboard(previous);
    setAnnouncement(`Back to ${titleById.get(previous) ?? previous}.`);
  }, [selectViaKeyboard, titleById]);

  return (
    <div className="graph-surface">
      {showClusters && hulls.length > 0 && (
        <svg className="cluster-overlay" aria-hidden="true">
          {/* Paths live in model space; a DOM transform maps them to the canvas
              without React state on every pan/zoom frame. */}
          <g ref={hullLayerRef}>
            {hulls.map((hull) => (
              <path
                key={hull.id}
                d={hull.path}
                fill={hull.color}
                stroke={hull.color}
                data-non-domain={hull.nonDomain ? 'true' : undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
          {/* Labels stay unscaled so they keep a constant on-screen size. */}
          <g ref={hullLabelsRef}>
            {hulls.map((hull) => (
              <text key={hull.id} fill={hull.color}>
                {hull.label}
              </text>
            ))}
          </g>
        </svg>
      )}
      <div
        ref={containerRef}
        className="graph-canvas"
        role="application"
        tabIndex={0}
        aria-label="Interactive knowledge graph. Left and right arrows step through the relations of the selected page, down arrow explores the highlighted page, up arrow goes back, Enter opens the source, plus and minus zoom, 0 fits the graph, R relaxes the layout."
        onKeyDown={(event) => {
          if (event.key === '+' || event.key === '=') zoom(1.2);
          if (event.key === '-') zoom(1 / 1.2);
          if (event.key === '0') run((graph) => fitGraph(graph, undefined, 64));
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            stepNeighbor(1);
          }
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            stepNeighbor(-1);
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            descend();
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            ascend();
          }
          if (event.key === 'Enter' && selectedId) {
            event.preventDefault();
            onOpen(selectedId);
          }
          if (event.key.toLowerCase() === 'r') {
            run((graph) =>
              layoutMode === 'layers'
                ? runLayeredLayout(graph)
                : layoutMode === 'domains'
                  ? runDomainLayout(graph)
                  : startPhysics(graph, { randomize: true, duration: 2200, fitOnStop: true })
            );
          }
        }}
      />

      <div className="graph-status-bar">
        <div className="motion-status" data-active={isSimulating}>
          <span aria-hidden="true" />
          {isSimulating
            ? 'Settling layout'
            : traversal && traversal.cursor >= 0 && anchorNeighbors.length > 0
              ? `Relation ${traversal.cursor + 1}/${anchorNeighbors.length} of ${
                  titleById.get(traversal.anchorId) ?? 'selection'
                }`
              : anchorId
                ? `${anchorNeighbors.length} ${anchorNeighbors.length === 1 ? 'relation' : 'relations'} · ← → to walk`
                : 'Drag nodes · hover to inspect'}
        </div>
        <div className="layout-switch" role="group" aria-label="Layout mode">
          <button
            type="button"
            data-active={layoutMode === 'force'}
            aria-pressed={layoutMode === 'force'}
            onClick={() => setLayoutMode('force')}
          >
            <Share2 aria-hidden="true" />
            Clusters
          </button>
          <button
            type="button"
            data-active={layoutMode === 'layers'}
            aria-pressed={layoutMode === 'layers'}
            onClick={() => setLayoutMode('layers')}
          >
            <Orbit aria-hidden="true" />
            Layers
          </button>
          <button
            type="button"
            data-active={layoutMode === 'domains'}
            aria-pressed={layoutMode === 'domains'}
            title="Pack each domain into its own labelled region"
            onClick={() => setLayoutMode('domains')}
          >
            <Group aria-hidden="true" />
            Domains
          </button>
        </div>
      </div>

      <div className="graph-controls" aria-label="Graph controls">
        {iconButton('Zoom in', <ZoomIn data-icon="inline-start" />, () => zoom(1.22))}
        {iconButton('Zoom out', <ZoomOut data-icon="inline-start" />, () => zoom(1 / 1.22))}
        {iconButton('Fit graph', <Maximize2 data-icon="inline-start" />, () =>
          run((graph) => fitGraph(graph, undefined, 64))
        )}
        {iconButton(
          layoutMode === 'layers' ? 'Rebuild layers' : 'Relax force layout',
          <Orbit data-icon="inline-start" />,
          () =>
            run((graph) =>
              layoutMode === 'layers'
                ? runLayeredLayout(graph)
                : layoutMode === 'domains'
                  ? runDomainLayout(graph)
                  : startPhysics(graph, { randomize: true, duration: 2200, fitOnStop: true })
            )
        )}
        {selectedId &&
          iconButton('Center selected node', <LocateFixed data-icon="inline-start" />, () =>
            run((graph) => {
              const selected = graph.getElementById(selectedId);
              if (!selected.empty()) graph.center(selected);
            })
          )}
      </div>

      <div className="graph-legend" data-open={legendOpen}>
        <button
          type="button"
          className="graph-legend-toggle"
          aria-expanded={legendOpen}
          onClick={() => setLegendOpen((open) => !open)}
        >
          <Tag aria-hidden="true" />
          <span>Legend</span>
          <ChevronDown aria-hidden="true" className="graph-legend-chevron" />
        </button>
        {legendOpen && (
          <div className="graph-legend-body">
            <p className="graph-legend-hint">
              Shape is the family, colour is the kind. Click to spotlight.
            </p>
            {legendGroups.map((group) => (
              <div key={group.family} className="legend-group">
                <span className="legend-group-head" title={group.description}>
                  <i
                    className={`legend-node legend-family-${group.family}`}
                    aria-hidden="true"
                  />
                  {group.label}
                </span>
                <ul className="legend-chips">
                  {group.entries.map((entry) => {
                    const active = highlightKind === entry.kind;
                    return (
                      <li key={entry.kind}>
                        <button
                          type="button"
                          data-active={active}
                          aria-pressed={active}
                          onClick={() => setHighlightKind(active ? null : entry.kind)}
                        >
                          <i style={{ background: entry.color }} aria-hidden="true" />
                          <span className="legend-kind-label">
                            {formatKindLabel(entry.kind)}
                          </span>
                          <span className="legend-count">{entry.count}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            <div className="legend-group">
              <span
                className="legend-group-head"
                title="Arrows point away from the page that declares the relation. Dotted lines are navigational wiki links; dashed highlights point into the selection."
              >
                Relations
              </span>
              <ul className="legend-relations">
                {relationLegend.map((entry) => (
                  <li key={entry.relation}>
                    <i
                      className={`legend-line${entry.navigational ? ' navigational' : ''}`}
                      style={{ borderTopColor: entry.color }}
                      aria-hidden="true"
                    />
                    <span className="legend-kind-label">
                      {formatRelationLabel(entry.relation)}
                    </span>
                    <span className="legend-count">{entry.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>

      <div ref={hoverCardRef} className="graph-hover-card" aria-hidden="true">
        <span ref={hoverKindRef} className="hover-kind" />
        <strong ref={hoverTitleRef} />
        <span ref={hoverMetaRef} className="hover-meta" />
      </div>

      <p className="graph-live-region" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
