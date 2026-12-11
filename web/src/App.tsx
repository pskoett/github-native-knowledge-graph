import { MarkdownPageView } from '@/components/MarkdownPageView';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@/components/ui/empty';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@/components/ui/input-group';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  countOverdueNodes,
  formatGraphHeaderSummary,
  getReviewFreshness,
  githubSourceUrl,
  isNavigationHubKind,
  lensNodeIds,
  normalizeRepoBaseUrl,
  suggestCorrectionUrl,
  type LensId
} from '@/lib/graph-lenses';
import { assignClusters, type LayoutMode } from '@/lib/graph-visual';
import {
  buildExplorerTree,
  EMPTY_HISTORY,
  groupNodeRelations,
  jumpNavigationHistory,
  pushNavigationHistory,
  stepNavigationHistory,
  type NavigationHistoryState
} from '@/lib/navigation';
import { buildUrlSearch, readUrlState } from '@/lib/url-state';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  ExternalLink,
  EyeOff,
  FileText,
  Flag,
  Focus,
  GitCommitHorizontal,
  Link2,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SITE_CONFIG, getGraph, getPage, getSiteConfig } from './api';
import type { GraphEdge, GraphNode } from './types';

const loadGraphCanvas = () =>
  import('./GraphCanvas').then((module) => ({ default: module.GraphCanvas }));
const GraphCanvas = lazy(loadGraphCanvas);
void loadGraphCanvas();

interface Filters {
  search: string;
  domain: string;
  kind: string;
  scope: string;
  status: string;
  owner: string;
  relation: string;
}

const EMPTY_FILTERS: Filters = {
  search: '',
  domain: '',
  kind: '',
  scope: '',
  status: '',
  owner: '',
  relation: ''
};

function formatLabel(value: string): string {
  const labels: Record<string, string> = {
    product_context: 'Catalog product / service',
    okr: 'Team OKR',
    initiative: 'Strategic initiative',
    roadmap: 'Team roadmap'
  };
  return labels[value] ?? value.replace(/_/g, ' ');
}

function GraphCanvasFallback() {
  return (
    <div className="graph-canvas-skeleton" role="status" aria-label="Loading context map">
      <Skeleton className="size-full rounded-none" />
    </div>
  );
}

function FilterSelect({
  id,
  label,
  value,
  values,
  options,
  allLabel,
  onChange
}: {
  id: string;
  label: string;
  value: string;
  values?: string[];
  options?: { label: string; value: string }[];
  allLabel?: string;
  onChange: (value: string) => void;
}) {
  const items = [
    { label: allLabel ?? `All ${label.toLowerCase()}`, value: null },
    ...(options ?? (values ?? []).map((entry) => ({ label: formatLabel(entry), value: entry })))
  ];

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        value={value || null}
        onValueChange={(nextValue) => onChange(nextValue ?? '')}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value ?? 'all'} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

function nodeMatches(node: GraphNode, filters: Filters): boolean {
  const search = filters.search.trim().toLowerCase();
  const haystack = [
    node.id,
    node.title,
    node.pageKey,
    node.summary,
    node.owner,
    node.status,
    node.kind,
    node.scope
  ].filter(Boolean).join('\n').toLowerCase();
  return (
    (!search || haystack.includes(search)) &&
    (!filters.kind || node.kind === filters.kind) &&
    (!filters.scope || node.scope === filters.scope) &&
    (!filters.status || node.status === filters.status) &&
    (!filters.owner || node.owner === filters.owner)
  );
}

function DetailPanel({
  node,
  nodes,
  edges,
  domainNode,
  repository,
  focusDepth,
  onSelect,
  onOpenPage,
  onToggleFocus,
  onClose
}: {
  node: GraphNode;
  nodes: GraphNode[];
  edges: GraphEdge[];
  domainNode: GraphNode | null;
  repository: string;
  focusDepth: 0 | 1 | 2;
  onSelect: (id: string) => void;
  onOpenPage: () => void;
  onToggleFocus: () => void;
  onClose: () => void;
}) {
  const nodesById = useMemo(
    () => new Map(nodes.map((candidate) => [candidate.id, candidate])),
    [nodes]
  );
  const grouped = useMemo(
    () => groupNodeRelations(node.id, edges, nodesById),
    [edges, node.id, nodesById]
  );
  const [wikilinksOpen, setWikilinksOpen] = useState(false);

  useEffect(() => {
    setWikilinksOpen(grouped.structural.length === 0 && grouped.wikilinks.length > 0);
  }, [grouped.structural.length, grouped.wikilinks.length, node.id]);

  const freshness = getReviewFreshness(node.reviewBy);
  const totalRelations = grouped.structural.length + grouped.wikilinks.length;

  return (
    <aside className="inspector-panel" aria-label={`Details for ${node.title}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="secondary">{formatLabel(node.kind)}</Badge>
            {node.status && <Badge variant="outline">{formatLabel(node.status)}</Badge>}
            {freshness === 'overdue' && (
              <Badge variant="outline" className="freshness-badge-overdue">
                <AlertTriangle className="size-3" aria-hidden="true" />
                Due for review
              </Badge>
            )}
            {freshness === 'due_soon' && (
              <Badge variant="outline" className="freshness-badge-soon">
                Review soon
              </Badge>
            )}
          </div>
          <h2 className="text-balance text-[1.55rem] leading-[1.1] font-semibold tracking-[-0.025em]">
            {node.title}
          </h2>
          <p className="truncate font-mono text-xs text-muted-foreground" title={node.id}>{node.id}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close details">
          <X data-icon="inline-start" />
        </Button>
      </div>

      <p className="text-sm leading-6 text-foreground/85">
        {node.summary || 'No summary has been added to this shared-context page.'}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button onClick={onOpenPage}>
          <BookOpen data-icon="inline-start" />
          Read page
        </Button>
        <Button variant={focusDepth > 0 ? 'secondary' : 'outline'} onClick={onToggleFocus}>
          <Focus data-icon="inline-start" />
          {focusDepth > 0 ? 'Show full map' : 'Focus links'}
        </Button>
        {suggestCorrectionUrl(node, repository) && (
          <a
            href={suggestCorrectionUrl(node, repository)!}
            target="_blank"
            rel="noopener noreferrer"
            className="inspector-action-link"
            title="Open a pre-filled GitHub issue to suggest a correction or update"
          >
            <Flag aria-hidden="true" />
            Suggest update
          </a>
        )}
      </div>

      <Separator />

      <dl className="metadata-grid">
        {domainNode && domainNode.id !== node.id && (
          <div>
            <dt>Domain</dt>
            <dd>
              <button
                type="button"
                className="metadata-link"
                onClick={() => onSelect(domainNode.id)}
              >
                {domainNode.title}
              </button>
            </dd>
          </div>
        )}
        <div><dt>Scope</dt><dd>{formatLabel(node.scope)}</dd></div>
        <div><dt>Owner</dt><dd>{node.owner ?? 'Not set'}</dd></div>
        <div>
          <dt>Review by</dt>
          <dd className={freshness === 'overdue' ? 'text-amber-700 font-semibold' : undefined}>
            {node.reviewBy ?? 'Not set'}
          </dd>
        </div>
        <div><dt>Updated</dt><dd>{node.updatedAt ?? 'Not set'}</dd></div>
      </dl>

      <Separator />

      <section className="flex min-h-0 flex-1 flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Relations</h3>
          <Badge variant="outline">{totalRelations}</Badge>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col">
            {grouped.structural.map((relation) => (
              <Button
                key={`${relation.id}-${relation.relation}-${relation.outgoing}`}
                variant="ghost"
                className="relation-row h-auto w-full justify-start"
                onClick={() => onSelect(relation.id)}
                title={`Source: ${relation.path}`}
              >
                <span className={`kind-dot kind-${relation.kind}`} aria-hidden="true" />
                <span className="min-w-0 flex-1 text-left">
                  <strong className="block truncate">{relation.title}</strong>
                  <small className="flex items-center gap-1 truncate text-muted-foreground">
                    {relation.outgoing
                      ? <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
                      : <ArrowDownLeft className="size-3 shrink-0" aria-hidden="true" />}
                    <span>{formatLabel(relation.relation)} · {relation.outgoing ? 'outgoing' : 'incoming'}</span>
                  </small>
                </span>
              </Button>
            ))}

            {grouped.wikilinks.length > 0 && (
              <div className="relation-wikilinks-group">
                <button
                  type="button"
                  className="explorer-group-toggle"
                  aria-expanded={wikilinksOpen}
                  onClick={() => setWikilinksOpen((open) => !open)}
                >
                  {wikilinksOpen ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                  <span>Wiki links</span>
                  <span className="explorer-group-count">{grouped.wikilinks.length}</span>
                </button>
                {wikilinksOpen && (
                  <div className="flex flex-col">
                    {grouped.wikilinks.map((relation) => (
                      <Button
                        key={`wiki-${relation.id}`}
                        variant="ghost"
                        className="relation-row h-auto w-full justify-start"
                        onClick={() => onSelect(relation.id)}
                        title={`Source: ${relation.path}`}
                      >
                        <span className={`kind-dot kind-${relation.kind}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1 text-left">
                          <strong className="block truncate">{relation.title}</strong>
                          <small className="block truncate text-muted-foreground">
                            {formatLabel(relation.kind)} · wiki link
                          </small>
                        </span>
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {totalRelations === 0 && (
              <Empty className="min-h-40">
                <EmptyHeader>
                  <EmptyTitle>No resolved relations</EmptyTitle>
                  <EmptyDescription>This page is currently isolated in the shared-context graph.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </div>
        </ScrollArea>
      </section>
    </aside>
  );
}

function LoadingState() {
  return (
    <main className="grid min-h-screen grid-rows-[4rem_1fr] bg-background">
      <div className="flex items-center gap-3 border-b px-5">
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="h-5 w-64" />
      </div>
      <div className="grid grid-cols-[18rem_1fr]">
        <div className="flex flex-col gap-4 border-r p-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
        <div className="p-8"><Skeleton className="size-full min-h-[40rem]" /></div>
      </div>
    </main>
  );
}

export function App() {
  const initialUrl = useMemo(
    () => (typeof window !== 'undefined' ? readUrlState(window.location.search) : {}),
    []
  );
  const [filters, setFilters] = useState<Filters>(() => ({
    search: initialUrl.search ?? '',
    domain: initialUrl.domain ?? '',
    kind: initialUrl.kind ?? '',
    scope: initialUrl.scope ?? '',
    status: initialUrl.status ?? '',
    owner: initialUrl.owner ?? '',
    relation: initialUrl.relation ?? ''
  }));
  const [searchInput, setSearchInput] = useState(() => initialUrl.search ?? '');
  const [selectedId, setSelectedId] = useState<string | null>(() => initialUrl.selectedId ?? null);
  const [history, setHistory] = useState<NavigationHistoryState>(() =>
    initialUrl.selectedId
      ? pushNavigationHistory(EMPTY_HISTORY, initialUrl.selectedId)
      : EMPTY_HISTORY
  );
  const [pageId, setPageId] = useState<string | null>(() => initialUrl.pageId ?? null);
  const [pageViewMode, setPageViewMode] = useState<'rendered' | 'raw'>('rendered');
  const [focusDepth, setFocusDepth] = useState<0 | 1 | 2>(() => initialUrl.focusDepth ?? 0);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() => initialUrl.layoutMode ?? 'force');
  const [lens, setLens] = useState<LensId>(() => initialUrl.lens ?? 'all');
  const [cleanGraph, setCleanGraph] = useState<boolean>(() => initialUrl.cleanGraph ?? true);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(() =>
    Boolean(
      initialUrl.kind ||
        initialUrl.scope ||
        initialUrl.status ||
        initialUrl.owner ||
        initialUrl.relation
    )
  );
  const [openDomains, setOpenDomains] = useState<Set<string>>(
    () => new Set(initialUrl.domain ? [initialUrl.domain] : [])
  );
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    domains: true,
    strategy_org: true,
    initiatives: false,
    products: false,
    okrs: false,
    people: false,
    references: false
  });
  const [copiedLink, setCopiedLink] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const graphQuery = useQuery({
    queryKey: ['graph'],
    queryFn: ({ signal }) => getGraph(signal),
    staleTime: 30_000
  });
  const siteQuery = useQuery({
    queryKey: ['site'],
    queryFn: ({ signal }) => getSiteConfig(signal),
    staleTime: 300_000
  });
  const siteConfig = siteQuery.data ?? DEFAULT_SITE_CONFIG;
  useEffect(() => {
    document.title = siteConfig.title;
  }, [siteConfig.title]);
  const pageQuery = useQuery({
    queryKey: ['page', pageId],
    queryFn: ({ signal }) => getPage(pageId!, signal),
    enabled: Boolean(pageId)
  });

  const allNodesById = useMemo(
    () => new Map((graphQuery.data?.nodes ?? []).map((node) => [node.id, node])),
    [graphQuery.data]
  );

  const clustering = useMemo(
    () =>
      graphQuery.data
        ? assignClusters(graphQuery.data.nodes, graphQuery.data.edges)
        : { byNode: new Map<string, string>(), clusters: [] },
    [graphQuery.data]
  );

  const domainOptions = useMemo(() => {
    if (!graphQuery.data) return [];
    return graphQuery.data.nodes
      .filter((node) => node.kind === 'domain')
      .map((node) => ({ value: node.id, label: node.title }))
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [graphQuery.data]);

  const onSelect = useCallback(
    (id: string) => {
      const target = allNodesById.get(id);
      if (target && isNavigationHubKind(target.kind)) {
        setCleanGraph(false);
      }
      setSelectedId(id);
      setHistory((current) => pushNavigationHistory(current, id));
    },
    [allNodesById]
  );
  const onOpen = useCallback((id: string) => {
    setPageViewMode('rendered');
    setPageId(id);
  }, []);
  const onNavigateFromPage = useCallback(
    (id: string) => {
      onSelect(id);
      setPageId(id);
    },
    [onSelect]
  );
  const onClearSelection = useCallback(() => {
    setSelectedId(null);
    setFocusDepth(0);
  }, []);
  const onStepHistory = useCallback((delta: -1 | 1) => {
    setHistory((current) => {
      const stepped = stepNavigationHistory(current, delta);
      if (stepped.nodeId) setSelectedId(stepped.nodeId);
      return stepped.state;
    });
  }, []);
  const onJumpHistory = useCallback((targetIndex: number) => {
    setHistory((current) => {
      const jumped = jumpNavigationHistory(current, targetIndex);
      if (jumped.nodeId) setSelectedId(jumped.nodeId);
      return jumped.state;
    });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => {
        if (current.search === searchInput) return current;
        return { ...current, search: searchInput };
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!selectedId) return;
    const clusterId = clustering.byNode.get(selectedId);
    if (clusterId) {
      setOpenSections((current) => (current.domains ? current : { ...current, domains: true }));
      setOpenDomains((current) => {
        if (current.has(clusterId)) return current;
        const next = new Set(current);
        next.add(clusterId);
        return next;
      });
      return;
    }
    const node = allNodesById.get(selectedId);
    if (!node) return;
    const sectionKey =
      node.kind === 'initiative'
        ? 'initiatives'
        : node.kind === 'product_context' || node.kind === 'product'
          ? 'products'
          : node.kind === 'okr' || node.kind === 'roadmap'
            ? 'okrs'
            : node.kind === 'person'
              ? 'people'
              : node.kind === 'organization_strategy' ||
                  node.kind === 'domain_strategy' ||
                  node.kind === 'policy' ||
                  node.kind === 'decision' ||
                  node.kind === 'assumption' ||
                  node.kind === 'experiment' ||
                  node.id.startsWith('organization_directorate_') ||
                  node.id.startsWith('organization_function_')
                ? 'strategy_org'
                : 'references';
    setOpenSections((current) =>
      current[sectionKey] ? current : { ...current, [sectionKey]: true }
    );
  }, [allNodesById, clustering, selectedId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nextSearch = buildUrlSearch({
      ...filters,
      selectedId,
      pageId,
      focusDepth,
      layoutMode,
      lens,
      cleanGraph
    });
    const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [cleanGraph, filters, focusDepth, layoutMode, lens, pageId, selectedId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const targetTag = (document.activeElement as HTMLElement | null)?.tagName;
      const inInput = targetTag === 'INPUT' || targetTag === 'TEXTAREA';
      if (event.key === '/' && !inInput) {
        event.preventDefault();
        setExplorerOpen(true);
        window.requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (!inInput && ((event.altKey && event.key === 'ArrowLeft') || event.key === '[')) {
        event.preventDefault();
        onStepHistory(-1);
      }
      if (!inInput && ((event.altKey && event.key === 'ArrowRight') || event.key === ']')) {
        event.preventDefault();
        onStepHistory(1);
      }
      if (event.key === 'Escape') {
        if (pageId) setPageId(null);
        else onClearSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClearSelection, onStepHistory, pageId]);

  const overdueCount = useMemo(
    () => (graphQuery.data ? countOverdueNodes(graphQuery.data.nodes) : 0),
    [graphQuery.data]
  );

  const focusRootId = focusDepth > 0 ? selectedId : null;
  const visible = useMemo(() => {
    if (!graphQuery.data) return { nodes: [], edges: [] };
    const activeLensIds = lensNodeIds(lens, graphQuery.data.nodes, graphQuery.data.edges);
    const baseEdges = cleanGraph
      ? graphQuery.data.edges.filter((edge) => edge.relation !== 'wikilink')
      : graphQuery.data.edges;
    const relationEdges = filters.relation
      ? baseEdges.filter((edge) => edge.relation === filters.relation)
      : baseEdges;
    const relationNodeIds = filters.relation
      ? new Set(relationEdges.flatMap((edge) => [edge.from, edge.to]))
      : null;
    const nodes = graphQuery.data.nodes.filter(
      (node) =>
        (!cleanGraph || !isNavigationHubKind(node.kind)) &&
        (!activeLensIds || activeLensIds.has(node.id)) &&
        (!filters.domain || clustering.byNode.get(node.id) === filters.domain) &&
        nodeMatches(node, filters) &&
        (!relationNodeIds || relationNodeIds.has(node.id)),
    );
    let focusedNodes = nodes;
    if (focusRootId) {
      const visibleIds = new Set(nodes.map((node) => node.id));
      const focusedIds = new Set([focusRootId]);
      let frontier = new Set([focusRootId]);
      for (let depth = 0; depth < focusDepth; depth += 1) {
        const next = new Set<string>();
        for (const edge of relationEdges) {
          if (frontier.has(edge.from)) next.add(edge.to);
          if (frontier.has(edge.to)) next.add(edge.from);
        }
        next.forEach((id) => focusedIds.add(id));
        frontier = next;
      }
      focusedNodes = nodes.filter((node) => focusedIds.has(node.id) && visibleIds.has(node.id));
    }
    const nodeIds = new Set(focusedNodes.map((node) => node.id));
    const edges = relationEdges.filter(
      (edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to),
    );
    return { nodes: focusedNodes, edges };
  }, [cleanGraph, clustering, filters, focusDepth, focusRootId, graphQuery.data, lens]);

  const sortedResults = useMemo(
    () => [...visible.nodes].sort((left, right) => left.title.localeCompare(right.title)),
    [visible.nodes]
  );
  const explorerTree = useMemo(
    () => buildExplorerTree(visible.nodes, clustering),
    [clustering, visible.nodes]
  );

  if (graphQuery.isPending) return <LoadingState />;
  if (graphQuery.error || !graphQuery.data) {
    return (
      <main className="grid min-h-screen place-items-center bg-background p-6">
        <Empty className="max-w-md border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Network /></EmptyMedia>
            <EmptyTitle>Could not load product context</EmptyTitle>
            <EmptyDescription>The graph service did not return the shared-context projection.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => void graphQuery.refetch()}>
              <RefreshCw data-icon="inline-start" />
              Retry
            </Button>
          </EmptyContent>
        </Empty>
      </main>
    );
  }

  const graph = graphQuery.data;
  const selected = graph.nodes.find((node) => node.id === selectedId) ?? null;
  const selectedDomainId = selected ? clustering.byNode.get(selected.id) ?? null : null;
  const selectedDomainNode = selectedDomainId ? allNodesById.get(selectedDomainId) ?? null : null;
  const activePageNode = graph.nodes.find((node) => node.id === pageId) ?? null;
  const advancedFilterCount = [
    filters.kind,
    filters.scope,
    filters.status,
    filters.owner,
    filters.relation
  ].filter(Boolean).length;
  const activeFilterCount =
    Object.values(filters).filter(Boolean).length +
    (lens !== 'all' ? 1 : 0) +
    (!cleanGraph ? 1 : 0);
  const useFlatList = Boolean(filters.search.trim() || filters.kind || filters.owner);
  const canGoBack = history.index > 0;
  const canGoForward = history.index >= 0 && history.index < history.entries.length - 1;
  const trailStart = Math.max(0, history.entries.length - 5);
  const trailEntries = history.entries.slice(trailStart).map((id, offset) => ({
    id,
    historyIndex: trailStart + offset,
    title: allNodesById.get(id)?.title ?? id
  }));

  const setFilter = (key: keyof Filters, value: string) => {
    onClearSelection();
    setFilters((current) => ({ ...current, [key]: value }));
    if (key === 'domain' && value) {
      setOpenSections((current) => ({ ...current, domains: true }));
      setOpenDomains((current) => {
        if (current.has(value)) return current;
        const next = new Set(current);
        next.add(value);
        return next;
      });
    }
  };
  const selectLens = (nextLens: LensId) => {
    onClearSelection();
    setLens(nextLens);
    if (nextLens === 'org') setLayoutMode('domains');
    if (nextLens === 'initiatives') {
      setOpenSections((current) => ({ ...current, initiatives: true }));
    } else if (nextLens === 'okrs') {
      setOpenSections((current) => ({ ...current, domains: true, okrs: true }));
    }
  };
  const resetExplorer = () => {
    setSearchInput('');
    setFilters(EMPTY_FILTERS);
    setLens('all');
    setCleanGraph(true);
    setLayoutMode('force');
    setFocusDepth(0);
    setSelectedId(null);
    setHistory(EMPTY_HISTORY);
    setOpenDomains(new Set());
    setResetNonce((count) => count + 1);
  };
  const copyShareLink = () => {
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(window.location.href).then(() => {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    });
  };
  const renderExplorerRow = (node: GraphNode, nested = false) => {
    const isOverdue = getReviewFreshness(node.reviewBy) === 'overdue';
    return (
      <Button
        key={node.id}
        variant={selectedId === node.id ? 'secondary' : 'ghost'}
        className={`result-row h-auto w-full justify-start${nested ? ' result-row-nested' : ''}`}
        onClick={() => onSelect(node.id)}
        onDoubleClick={() => onOpen(node.id)}
        aria-current={selectedId === node.id ? 'true' : undefined}
      >
        <span className={`kind-dot kind-${node.kind}`} aria-hidden="true" />
        <span className="min-w-0 flex-1 text-left">
          <strong className="block truncate">{node.title}</strong>
          <small className="block truncate text-muted-foreground">{formatLabel(node.kind)}</small>
        </span>
        {isOverdue && (
          <span
            className="overdue-dot"
            title={`Review due: ${node.reviewBy}`}
            aria-label="Due for review"
          />
        )}
      </Button>
    );
  };

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="flex min-w-0 items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" className="size-8 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-[0.7rem] font-semibold tracking-[0.13em] text-muted-foreground uppercase">
              {siteConfig.eyebrow}
            </p>
            <h1 className="truncate text-lg leading-tight font-semibold tracking-[-0.015em]">
              {siteConfig.title}
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="hidden sm:inline-flex">
            <span className="brand-status-dot" aria-hidden="true" />
            Shared context live
          </Badge>
          <div className="revision">
            <GitCommitHorizontal />
            <span>Revision</span>
            <code title={graph.revision.commitSha}>{graph.revision.commitSha.slice(0, 8)}</code>
          </div>
        </div>
      </header>

      <section
        className="workspace"
        data-explorer-open={explorerOpen}
        data-inspector-open={Boolean(selected)}
      >
        {explorerOpen && (
          <aside className="explorer-panel">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="section-kicker">Explorer</p>
                <h2 className="text-lg leading-tight font-semibold tracking-[-0.02em]">
                  Navigate shared context
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                {activeFilterCount > 0 && (
                  <Badge variant="secondary">{activeFilterCount} active</Badge>
                )}
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setExplorerOpen(false)}
                  aria-label="Hide explorer"
                  title="Hide explorer sidebar"
                >
                  <PanelLeftClose />
                </Button>
              </div>
            </div>

            <Field>
              <FieldLabel htmlFor="context-search" className="sr-only">Search pages</FieldLabel>
              <InputGroup className="search-input">
                <InputGroupAddon><Search /></InputGroupAddon>
                <InputGroupInput
                  ref={searchRef}
                  id="context-search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search pages, teams…"
                  autoComplete="off"
                />
                {searchInput && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton onClick={() => setSearchInput('')} aria-label="Clear search">
                      <X />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
                <InputGroupAddon align="inline-end"><kbd>/</kbd></InputGroupAddon>
              </InputGroup>
            </Field>

            <div className="explorer-filter-bar">
              <div className="min-w-0 flex-1">
                <FilterSelect
                  id="domain-filter"
                  label="Domain"
                  value={filters.domain}
                  options={domainOptions}
                  allLabel="All domains"
                  onChange={(value) => setFilter('domain', value)}
                />
              </div>
              <Button
                variant={filtersOpen || advancedFilterCount > 0 ? 'secondary' : 'outline'}
                size="sm"
                className="self-end"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen((open) => !open)}
              >
                <SlidersHorizontal data-icon="inline-start" />
                Filters
                {advancedFilterCount > 0 && (
                  <span className="lens-count">{advancedFilterCount}</span>
                )}
              </Button>
            </div>

            {filtersOpen && (
              <FieldGroup className="filter-grid">
                <FilterSelect id="kind-filter" label="Kind" value={filters.kind} values={graph.facets.kinds} onChange={(value) => setFilter('kind', value)} />
                <FilterSelect id="status-filter" label="Status" value={filters.status} values={graph.facets.statuses} onChange={(value) => setFilter('status', value)} />
                <FilterSelect id="owner-filter" label="Owner" value={filters.owner} values={graph.facets.owners} onChange={(value) => setFilter('owner', value)} />
                <FilterSelect id="relation-filter" label="Relation" value={filters.relation} values={graph.facets.relations} onChange={(value) => setFilter('relation', value)} />
                <div className="col-span-2">
                  <FilterSelect id="scope-filter" label="Scope" value={filters.scope} values={graph.facets.scopes} onChange={(value) => setFilter('scope', value)} />
                </div>
              </FieldGroup>
            )}

            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                {sortedResults.length} of {graph.counts.nodes} pages
              </span>
              <Button
                variant="ghost"
                size="xs"
                onClick={resetExplorer}
                disabled={!activeFilterCount && !selectedId}
              >
                <RotateCcw data-icon="inline-start" />
                Reset
              </Button>
            </div>

            <Separator />

            <ScrollArea className="min-h-0 flex-1">
              <nav className="flex flex-col gap-1 pr-2" aria-label="Context pages">
                {sortedResults.length === 0 ? (
                  <Empty className="min-h-64">
                    <EmptyHeader>
                      <EmptyMedia variant="icon"><Search /></EmptyMedia>
                      <EmptyTitle>No pages match</EmptyTitle>
                      <EmptyDescription>Reset filters or use a broader search term.</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button variant="outline" onClick={resetExplorer}>Clear filters</Button>
                    </EmptyContent>
                  </Empty>
                ) : useFlatList ? (
                  sortedResults.map((node) => renderExplorerRow(node))
                ) : (
                  <div className="explorer-tree">
                    {explorerTree.domains.length > 0 && (
                      <div className="explorer-section">
                        <button
                          type="button"
                          className="explorer-group-toggle"
                          aria-expanded={openSections.domains}
                          onClick={() =>
                            setOpenSections((current) => ({ ...current, domains: !current.domains }))
                          }
                        >
                          {openSections.domains
                            ? <ChevronDown aria-hidden="true" />
                            : <ChevronRight aria-hidden="true" />}
                          <span>Domains &amp; teams</span>
                          <span className="explorer-group-count">{explorerTree.domains.length}</span>
                        </button>
                        {openSections.domains && (
                          <div className="flex flex-col gap-0.5">
                            {explorerTree.domains.map((group) => {
                              const isDomainOpen = Boolean(
                                openDomains.has(group.domainId) ||
                                  filters.domain === group.domainId ||
                                  (explorerTree.domains.length === 1 && group.items.length > 0)
                              );
                              const isSelected = selectedId === group.domainId;
                              return (
                                <div key={group.domainId} className="explorer-domain-node">
                                  <div className="explorer-domain-row" data-selected={isSelected}>
                                    <button
                                      type="button"
                                      className="explorer-domain-chevron"
                                      aria-expanded={isDomainOpen}
                                      aria-label={`${isDomainOpen ? 'Collapse' : 'Expand'} ${group.label}`}
                                      disabled={group.items.length === 0}
                                      onClick={() =>
                                        setOpenDomains((current) => {
                                          const next = new Set(current);
                                          if (isDomainOpen) next.delete(group.domainId);
                                          else next.add(group.domainId);
                                          return next;
                                        })
                                      }
                                    >
                                      {group.items.length > 0 ? (
                                        isDomainOpen ? (
                                          <ChevronDown aria-hidden="true" />
                                        ) : (
                                          <ChevronRight aria-hidden="true" />
                                        )
                                      ) : (
                                        <span className="size-3.5" aria-hidden="true" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      className="explorer-domain-select"
                                      aria-current={isSelected ? 'true' : undefined}
                                      onClick={() => {
                                        if (group.domainNode) onSelect(group.domainNode.id);
                                        setOpenDomains((current) => {
                                          if (current.has(group.domainId)) return current;
                                          const next = new Set(current);
                                          next.add(group.domainId);
                                          return next;
                                        });
                                      }}
                                      onDoubleClick={() => {
                                        if (group.domainNode) onOpen(group.domainNode.id);
                                      }}
                                    >
                                      <span className="kind-dot kind-domain" aria-hidden="true" />
                                      <span className="min-w-0 flex-1 truncate">{group.label}</span>
                                      {group.items.length > 0 && (
                                        <span className="explorer-group-count">
                                          {group.items.length}
                                        </span>
                                      )}
                                    </button>
                                  </div>
                                  {isDomainOpen && group.items.length > 0 && (
                                    <div className="explorer-domain-children">
                                      {group.items.map((child) => renderExplorerRow(child, true))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {explorerTree.sections.map((section) => {
                      const isOpen =
                        openSections[section.id] ??
                        (section.defaultOpen || sortedResults.length <= 24);
                      return (
                        <div key={section.id} className="explorer-section">
                          <button
                            type="button"
                            className="explorer-group-toggle"
                            aria-expanded={isOpen}
                            onClick={() =>
                              setOpenSections((current) => ({
                                ...current,
                                [section.id]: !isOpen
                              }))
                            }
                          >
                            {isOpen
                              ? <ChevronDown aria-hidden="true" />
                              : <ChevronRight aria-hidden="true" />}
                            <span>{section.label}</span>
                            <span className="explorer-group-count">{section.items.length}</span>
                          </button>
                          {isOpen && (
                            <div className="flex flex-col gap-0.5">
                              {section.items.map((node) => renderExplorerRow(node))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </nav>
            </ScrollArea>
          </aside>
        )}

        <section className="graph-panel" aria-label="Context map">
          <div className="graph-toolbar">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                {!explorerOpen && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setExplorerOpen(true)}
                    aria-label="Show explorer"
                  >
                    <PanelLeftOpen data-icon="inline-start" />
                    Explorer
                  </Button>
                )}
                <div className="min-w-0">
                  <p className="section-kicker">Context map</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {formatGraphHeaderSummary(visible.nodes.length, visible.edges)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedId && (
                  <ToggleGroup
                    value={[String(focusDepth)]}
                    onValueChange={(values) => {
                      const next = Number(values[0]);
                      if (next === 0 || next === 1 || next === 2) setFocusDepth(next);
                    }}
                    variant="outline"
                    size="sm"
                    spacing={0}
                    aria-label="Neighborhood depth"
                  >
                    <ToggleGroupItem value="0">Map</ToggleGroupItem>
                    <ToggleGroupItem value="1">1 hop</ToggleGroupItem>
                    <ToggleGroupItem value="2">2 hops</ToggleGroupItem>
                  </ToggleGroup>
                )}
                <Button
                  variant={cleanGraph ? 'default' : 'outline'}
                  size="sm"
                  aria-pressed={cleanGraph}
                  onClick={() => setCleanGraph((value) => !value)}
                  title="Hide dotted wikilinks and navigation index hubs"
                >
                  <EyeOff data-icon="inline-start" />
                  Clean view
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyShareLink}
                  title="Copy a direct link to this exact view"
                >
                  {copiedLink ? <Check data-icon="inline-start" /> : <Link2 data-icon="inline-start" />}
                  {copiedLink ? 'Copied' : 'Copy link'}
                </Button>
                <Button variant="outline" size="sm" onClick={resetExplorer}>
                  <RotateCcw data-icon="inline-start" />
                  Reset view
                </Button>
              </div>
            </div>
            <div className="lens-bar" role="group" aria-label="Quick lenses">
              {(
                [
                  { id: 'all', label: 'All context' },
                  { id: 'okrs', label: 'OKRs & roadmaps' },
                  { id: 'initiatives', label: 'Initiatives & bets' },
                  { id: 'org', label: 'Org & strategy' },
                  { id: 'stale', label: 'Needs review', count: overdueCount }
                ] as { id: LensId; label: string; count?: number }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="lens-pill"
                  data-active={lens === item.id}
                  data-tone={item.id === 'stale' ? 'warn' : undefined}
                  aria-pressed={lens === item.id}
                  onClick={() => selectLens(item.id)}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined && item.count > 0 && (
                    <span className="lens-count">{item.count}</span>
                  )}
                </button>
              ))}
            </div>
            {trailEntries.length > 0 && (
              <nav className="nav-trail" aria-label="Navigation history">
                <div className="nav-trail-buttons">
                  <button
                    type="button"
                    className="nav-trail-step"
                    onClick={() => onStepHistory(-1)}
                    disabled={!canGoBack}
                    aria-label="Previous node"
                    title="Back ([ or Alt+Left)"
                  >
                    <ChevronLeft aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="nav-trail-step"
                    onClick={() => onStepHistory(1)}
                    disabled={!canGoForward}
                    aria-label="Next node"
                    title="Forward (] or Alt+Right)"
                  >
                    <ChevronRight aria-hidden="true" />
                  </button>
                </div>
                <ol className="nav-trail-crumbs">
                  {trailEntries.map((entry, idx) => {
                    const isCurrent =
                      entry.historyIndex === history.index && entry.id === selectedId;
                    return (
                      <li key={`${entry.historyIndex}-${entry.id}`}>
                        {idx > 0 && <ChevronRight className="nav-trail-sep" aria-hidden="true" />}
                        <button
                          type="button"
                          className="nav-trail-crumb"
                          data-current={isCurrent}
                          aria-current={isCurrent ? 'page' : undefined}
                          onClick={() => onJumpHistory(entry.historyIndex)}
                          title={entry.title}
                        >
                          {entry.title}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            )}
          </div>
          <div className="graph-stage">
            {visible.nodes.length > 0 ? (
              <Suspense fallback={<GraphCanvasFallback />}>
                <GraphCanvas
                  nodes={visible.nodes}
                  edges={visible.edges}
                  selectedId={selectedId}
                  layoutMode={layoutMode}
                  onLayoutModeChange={setLayoutMode}
                  resetNonce={resetNonce}
                  onSelect={onSelect}
                  onOpen={onOpen}
                  onClear={onClearSelection}
                />
              </Suspense>
            ) : (
              <Empty className="h-full">
                <EmptyHeader>
                  <EmptyMedia variant="icon"><Network /></EmptyMedia>
                  <EmptyTitle>The filtered graph is empty</EmptyTitle>
                  <EmptyDescription>Clear one or more filters to restore the context map.</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button variant="outline" onClick={resetExplorer}>Reset graph</Button>
                </EmptyContent>
              </Empty>
            )}
          </div>
        </section>

        {selected && (
          <DetailPanel
            node={selected}
            nodes={graph.nodes}
            edges={graph.edges}
            domainNode={selectedDomainNode}
            repository={siteConfig.repository}
            focusDepth={focusDepth}
            onSelect={onSelect}
            onOpenPage={() => setPageId(selected.id)}
            onToggleFocus={() => setFocusDepth((depth) => (depth > 0 ? 0 : 1))}
            onClose={onClearSelection}
          />
        )}
      </section>

      <footer className="app-footer">
        <span>Markdown under <code>wiki/</code> remains the only source of truth.</span>
        {normalizeRepoBaseUrl(siteConfig.repository) ? (
          <a href={normalizeRepoBaseUrl(siteConfig.repository)!} target="_blank" rel="noreferrer">
            GitHub repository <ExternalLink />
          </a>
        ) : null}
      </footer>

      <Dialog open={Boolean(pageId)} onOpenChange={(open) => !open && setPageId(null)}>
        <DialogContent className="source-dialog sm:max-w-[min(72rem,calc(100vw-3rem))]">
          <DialogHeader className="p-5 pr-14">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <DialogTitle>{activePageNode?.title ?? pageQuery.data?.path ?? 'Shared-context page'}</DialogTitle>
                <DialogDescription className="truncate font-mono text-xs">
                  {pageQuery.data?.path ?? 'Read-only shared context from the deployed wiki revision.'}
                </DialogDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ToggleGroup
                  value={[pageViewMode]}
                  onValueChange={(values) => {
                    const next = values[0];
                    if (next === 'rendered' || next === 'raw') setPageViewMode(next);
                  }}
                  variant="outline"
                  size="sm"
                  spacing={0}
                  aria-label="Page display mode"
                >
                  <ToggleGroupItem value="rendered">
                    <FileText className="size-3.5" aria-hidden="true" />
                    Formatted
                  </ToggleGroupItem>
                  <ToggleGroupItem value="raw">
                    <Code2 className="size-3.5" aria-hidden="true" />
                    Raw
                  </ToggleGroupItem>
                </ToggleGroup>
                {activePageNode && githubSourceUrl(activePageNode.pageKey, siteConfig.repository) && (
                  <>
                    <a
                      href={githubSourceUrl(activePageNode.pageKey, siteConfig.repository)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inspector-action-link"
                    >
                      GitHub
                      <ExternalLink aria-hidden="true" />
                    </a>
                    {suggestCorrectionUrl(activePageNode, siteConfig.repository) && (
                      <a
                        href={suggestCorrectionUrl(activePageNode, siteConfig.repository)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inspector-action-link"
                      >
                        <Flag aria-hidden="true" />
                        Suggest update
                      </a>
                    )}
                  </>
                )}
              </div>
            </div>
          </DialogHeader>
          <div className="min-h-0 overflow-hidden border-t">
            {pageQuery.isPending && (
              <div className="flex flex-col gap-3 p-6">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
              </div>
            )}
            {pageQuery.error && (
              <Empty className="h-full">
                <EmptyHeader>
                  <EmptyTitle>Could not load this page</EmptyTitle>
                  <EmptyDescription>The shared-context Markdown source is unavailable.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
            {pageQuery.data && pageViewMode === 'rendered' && (
              <div className="source-rendered-scroll">
                <MarkdownPageView
                  markdown={pageQuery.data.markdown}
                  path={pageQuery.data.path}
                  nodes={graph.nodes}
                  onNavigateNode={onNavigateFromPage}
                />
              </div>
            )}
            {pageQuery.data && pageViewMode === 'raw' && (
              <pre className="source-markdown">{pageQuery.data.markdown}</pre>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
