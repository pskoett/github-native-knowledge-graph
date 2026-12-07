import type { LayoutMode } from './graph-visual.js';
import type { LensId } from './graph-lenses.js';

export interface UrlExplorerState {
  search: string;
  domain: string;
  kind: string;
  scope: string;
  status: string;
  owner: string;
  relation: string;
  selectedId: string | null;
  pageId: string | null;
  focusDepth: 0 | 1 | 2;
  layoutMode: LayoutMode;
  lens: LensId;
  cleanGraph: boolean;
}

const VALID_LAYOUTS = new Set<LayoutMode>(['force', 'layers', 'domains']);
const VALID_LENSES = new Set<LensId>(['all', 'okrs', 'initiatives', 'org', 'stale']);

export function readUrlState(search: string): Partial<UrlExplorerState> {
  const params = new URLSearchParams(search);
  const next: Partial<UrlExplorerState> = {};

  const q = params.get('q');
  if (q) next.search = q;
  const domain = params.get('domain');
  if (domain) next.domain = domain;
  const kind = params.get('kind');
  if (kind) next.kind = kind;
  const scope = params.get('scope');
  if (scope) next.scope = scope;
  const status = params.get('status');
  if (status) next.status = status;
  const owner = params.get('owner');
  if (owner) next.owner = owner;
  const relation = params.get('relation');
  if (relation) next.relation = relation;

  const node = params.get('node');
  if (node) next.selectedId = node;
  const page = params.get('page');
  if (page) next.pageId = page;

  const depth = Number(params.get('depth'));
  if (depth === 1 || depth === 2) next.focusDepth = depth;

  const layout = params.get('layout') as LayoutMode | null;
  if (layout && VALID_LAYOUTS.has(layout)) next.layoutMode = layout;

  const lens = params.get('lens') as LensId | null;
  if (lens && VALID_LENSES.has(lens)) next.lens = lens;

  const clean = params.get('clean');
  if (clean === '1') next.cleanGraph = true;
  else if (clean === '0') next.cleanGraph = false;

  return next;
}

export function buildUrlSearch(state: UrlExplorerState): string {
  const params = new URLSearchParams();

  if (state.lens !== 'all') params.set('lens', state.lens);
  if (state.layoutMode !== 'force') params.set('layout', state.layoutMode);
  if (!state.cleanGraph) params.set('clean', '0');
  if (state.search.trim()) params.set('q', state.search.trim());
  if (state.domain) params.set('domain', state.domain);
  if (state.kind) params.set('kind', state.kind);
  if (state.scope) params.set('scope', state.scope);
  if (state.status) params.set('status', state.status);
  if (state.owner) params.set('owner', state.owner);
  if (state.relation) params.set('relation', state.relation);
  if (state.selectedId) params.set('node', state.selectedId);
  if (state.selectedId && state.focusDepth > 0) params.set('depth', String(state.focusDepth));
  if (state.pageId) params.set('page', state.pageId);

  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}
