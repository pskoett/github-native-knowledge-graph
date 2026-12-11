import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { firstHeading, firstParagraph, parseFrontmatter, type FrontmatterAttributes } from './frontmatter.js';

export const WIKI_DIR_NAME = 'wiki';
export const RAW_DIR_NAME = 'raw';
export const INBOX_DIR_NAME = 'inbox';

export type RelationType =
  | 'assumption'
  | 'decision'
  | 'experiment'
  | 'product'
  | 'roadmap'
  | 'okr'
  | 'initiative'
  | 'domain'
  | 'supports_goal'
  | 'depends_on'
  | 'related_to'
  | 'evidence'
  | 'team'
  | 'wikilink';

type PageScope =
  | 'navigation'
  | 'organization'
  | 'domain'
  | 'product'
  | 'individual'
  | 'policy'
  | 'team'
  | 'assumption'
  | 'experiment'
  | 'decision'
  | 'reference'
  | 'unknown';

export type NodeKind =
  | 'index'
  | 'log'
  | 'domain_hub'
  | 'product_hub'
  | 'team_hub'
  | 'people_hub'
  | 'policy_hub'
  | 'organization_strategy'
  | 'domain_strategy'
  | 'product_context'
  | 'roadmap'
  | 'okr'
  | 'initiative'
  | 'team_context'
  | 'memory'
  | 'team'
  | 'pm_profile'
  | 'policy'
  | 'assumption'
  | 'experiment'
  | 'decision'
  | 'product'
  | 'domain'
  | 'person'
  | 'reference'
  | 'note';

interface SummaryNode {
  id: string;
  title: string;
  pageKey: string;
  path: string;
  status: string | null;
  owner: string | null;
}

interface AssumptionSummary {
  id: string;
  title: string;
  pageKey: string;
  scope: string;
  status: string | null;
  confidence: string | null;
  owner: string | null;
  reviewBy: string | null;
  path: string;
}

interface StaleNode {
  id: string;
  title: string;
  kind: string;
  reviewBy: string | null;
  path: string;
}

interface NavigationSummary {
  indexPage: string;
  logPage: string;
  domainHub: string;
  productHub: string;
  teamHub: string;
  peopleHub: string;
}

export interface ContextEdge {
  from: string;
  to: string;
  relation: RelationType;
  sourceField: string;
}

export interface ContextNode {
  id: string;
  kind: NodeKind;
  title: string;
  pageKey: string;
  aliases: string[];
  scope: string;
  status: string | null;
  confidence: string | null;
  owner: string | null;
  reviewBy: string | null;
  summary: string;
  path: string;
  sources: string[];
  wikiLinks: string[];
  attributes: FrontmatterAttributes;
  body: string;
  edges: ContextEdge[];
  updatedAt: string | null;
}

export interface GraphNode {
  id: string;
  kind: NodeKind;
  title: string;
  pageKey: string;
  aliases: string[];
  scope: string;
  status: string | null;
  confidence: string | null;
  owner: string | null;
  reviewBy: string | null;
  updatedAt: string | null;
  summary: string;
  sources: string[];
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  relation: RelationType;
  source: {
    pageKey: string;
    path: string;
    field: string;
  };
}

export interface EdgeCounts {
  total: number;
  typedRelations: number;
  wikilinks: number;
}

export interface GraphProjection {
  schemaVersion: 4;
  revision: {
    commitSha: string;
    committedAt: string | null;
  };
  entrypoints: {
    index: string;
    log: string;
  };
  counts: {
    nodes: number;
    edges: number;
    typedRelations: number;
    wikilinks: number;
  };
  facets: {
    kinds: string[];
    scopes: string[];
    statuses: string[];
    owners: string[];
    relations: string[];
  };
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphNodeFilters {
  kind?: string;
  scope?: string;
  owner?: string;
  status?: string;
  relation?: string;
  text?: string;
  stale?: boolean;
  orphan?: boolean;
  limit?: number;
}

export interface GraphSubgraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: boolean;
}

export interface GraphPath {
  found: boolean;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface WikiPage {
  node: GraphNode;
  path: string;
  markdown: string;
}

interface NodeLookup {
  byId: Map<string, ContextNode>;
  byPageKey: Map<string, ContextNode>;
  byAlias: Map<string, ContextNode>;
}

export interface IndexedContext {
  schemaVersion: 3;
  rootDir: string;
  wikiDir: string;
  rawDir: string;
  indexPage: string;
  logPage: string;
  summary: {
    counts: Record<string, number>;
    edges: EdgeCounts;
    scopes: Record<string, number>;
    navigation: NavigationSummary;
    domainHubs: SummaryNode[];
    productHubs: SummaryNode[];
    teamHubs: SummaryNode[];
    peopleHubs: SummaryNode[];
    policyHubs: SummaryNode[];
    orgStrategies: SummaryNode[];
    domainStrategies: SummaryNode[];
    productContexts: SummaryNode[];
    teams: SummaryNode[];
    policies: SummaryNode[];
    unresolvedAssumptions: AssumptionSummary[];
    staleNodes: StaleNode[];
  };
  nodes: ContextNode[];
  edges: ContextEdge[];
}

export interface LintIssue {
  code: string;
  message: string;
  path: string;
}

export interface LintReport {
  ok: boolean;
  rootDir: string;
  wikiDir: string;
  rawDir: string;
  checkedNodes: number;
  errors: LintIssue[];
  warnings: LintIssue[];
}

export interface QueryFilters {
  kind?: string;
  scope?: string;
  owner?: string;
  status?: string;
  domain?: string;
  product?: string;
  team?: string;
  text?: string;
  limit?: string | number | null;
  stale?: boolean;
}

interface InitConflictError extends Error {
  code: 'INIT_CONFLICT';
  conflicts: string[];
}

const RELATION_FIELDS = {
  assumptions: 'assumption',
  decisions: 'decision',
  experiments: 'experiment',
  products: 'product',
  roadmaps: 'roadmap',
  okrs: 'okr',
  initiatives: 'initiative',
  domains: 'domain',
  supports_goals: 'supports_goal',
  depends_on: 'depends_on',
  related_to: 'related_to',
  evidence: 'evidence',
  teams: 'team'
} as const satisfies Record<string, Exclude<RelationType, 'wikilink'>>;

const PAGE_REFERENCE_FIELDS = new Set([
  'assumptions',
  'decisions',
  'experiments',
  'products',
  'roadmaps',
  'okrs',
  'initiatives',
  'domains',
  'teams',
  'depends_on',
  'related_to'
]);

const KIND_SCOPE: Record<NodeKind, PageScope> = {
  index: 'navigation',
  log: 'navigation',
  domain_hub: 'navigation',
  product_hub: 'navigation',
  team_hub: 'navigation',
  people_hub: 'navigation',
  policy_hub: 'navigation',
  organization_strategy: 'organization',
  domain_strategy: 'domain',
  product_context: 'product',
  roadmap: 'team',
  okr: 'team',
  initiative: 'organization',
  team_context: 'product',
  memory: 'product',
  team: 'team',
  pm_profile: 'individual',
  policy: 'policy',
  assumption: 'assumption',
  experiment: 'experiment',
  decision: 'decision',
  product: 'product',
  domain: 'domain',
  person: 'individual',
  reference: 'reference',
  note: 'unknown'
};

const LINT_REQUIRED_SOURCE_KINDS = new Set<NodeKind>([
  'organization_strategy',
  'domain_strategy',
  'product_context',
  'roadmap',
  'okr',
  'initiative',
  'team_context',
  'memory',
  'pm_profile',
  'assumption',
  'experiment',
  'decision'
]);

const LINT_REQUIRED_OWNER_KINDS = new Set(LINT_REQUIRED_SOURCE_KINDS);
const LINT_REQUIRED_REVIEW_KINDS = new Set(LINT_REQUIRED_SOURCE_KINDS);

function toArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => String(entry).trim())
      .filter(Boolean);
  }
  return [];
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function normalizeWikiTarget(value: unknown): string | null {
  const normalized = String(value ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^wiki\//, '')
    .replace(/^\.?\//, '')
    .replace(/\.md$/i, '');
  return normalized || null;
}

function pageKeyFromRelativePath(relativePath: string): string {
  return relativePath.replace(/\\/g, '/').replace(/\.md$/i, '');
}

function inferKind(relativePath: string): NodeKind {
  const parts = relativePath.split(sep).filter(Boolean);
  if (parts.length === 1 && parts[0] === 'index.md') return 'index';
  if (parts.length === 1 && parts[0] === 'log.md') return 'log';
  if (parts.length === 2 && parts[0] === 'domains' && parts[1] === 'index.md') return 'domain_hub';
  if (parts.length === 2 && parts[0] === 'products' && parts[1] === 'index.md') return 'product_hub';
  if (parts.length === 2 && parts[0] === 'teams' && parts[1] === 'index.md') return 'team_hub';
  if (parts.length === 2 && parts[0] === 'people' && parts[1] === 'index.md') return 'people_hub';
  if (parts.length === 2 && parts[0] === 'policies' && parts[1] === 'index.md') return 'policy_hub';
  if (parts[0] === 'organization') return 'organization_strategy';
  if (parts[0] === 'domains' && parts.at(-1) === 'strategy.md') return 'domain_strategy';
  if (parts[0] === 'products' && parts.at(-1) === 'index.md') return 'product_context';
  if (parts[0] === 'products' && parts.at(-1) === 'roadmap.md') return 'roadmap';
  if (parts[0] === 'products' && parts.at(-1) === 'okr.md') return 'okr';
  if (parts[0] === 'products' && parts.at(-1) === 'team.md') return 'team_context';
  if (parts[0] === 'products' && parts.at(-1) === 'memory.md') return 'memory';
  if (parts[0] === 'teams' && parts.at(-1) === 'index.md') return 'team';
  if (parts[0] === 'people' && parts.at(-1) === 'index.md') return 'pm_profile';
  if (parts[0] === 'policies') return 'policy';
  if (parts[0] === 'assumptions') return 'assumption';
  if (parts[0] === 'experiments') return 'experiment';
  if (parts[0] === 'decisions') return 'decision';
  if (parts[0] === 'references') return 'reference';
  return 'note';
}

function inferId(attributes: FrontmatterAttributes, relativePath: string): string {
  if (typeof attributes.id === 'string' && attributes.id.trim()) {
    return attributes.id.trim();
  }

  const parts = relativePath.split(sep).filter(Boolean);
  if (parts.length === 1 && parts[0] === 'index.md') return 'wiki_index';
  if (parts.length === 1 && parts[0] === 'log.md') return 'wiki_log';
  if (parts.length === 2 && parts[0] === 'domains' && parts[1] === 'index.md') return 'domains_index';
  if (parts.length === 2 && parts[0] === 'products' && parts[1] === 'index.md') return 'products_index';
  if (parts.length === 2 && parts[0] === 'teams' && parts[1] === 'index.md') return 'teams_index';
  if (parts.length === 2 && parts[0] === 'people' && parts[1] === 'index.md') return 'people_index';
  if (parts.length === 2 && parts[0] === 'policies' && parts[1] === 'index.md') return 'policies_index';
  if (parts[0] === 'organization') return 'org_strategy';
  if (parts[0] === 'domains') return `domain_${parts[1]}_strategy`;
  if (parts[0] === 'products' && parts.at(-1) === 'index.md') return `product_${parts[1]}`;
  if (parts[0] === 'products') return `${parts.at(-1)?.replace(/\.md$/i, '')}_${parts[1]}`;
  if (parts[0] === 'teams' && parts.at(-1) === 'index.md') return `team_${parts[1]}`;
  if (parts[0] === 'people') return `pm_${parts[1]}`;
  if (parts[0] === 'policies') return `policy_${basename(relativePath, '.md')}`;
  if (parts[0] === 'references') return `ref_${basename(relativePath, '.md')}`;
  return basename(relativePath, '.md').replace(/[^a-zA-Z0-9_-]+/g, '-');
}

function walkMarkdownFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];

  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkMarkdownFiles(fullPath));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function walkFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];

  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(fullPath));
      continue;
    }
    if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function summarizeCounts(nodes: ContextNode[]): Record<string, number> {
  const counts: Record<string, number> = { files: nodes.length, nodes: nodes.length };
  for (const node of nodes) {
    counts[node.kind] = (counts[node.kind] ?? 0) + 1;
  }
  return counts;
}

function summarizeScopes(nodes: ContextNode[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const node of nodes) {
    counts[node.scope] = (counts[node.scope] ?? 0) + 1;
  }
  return counts;
}

export function countEdgesByType(edges: ReadonlyArray<{ relation: RelationType }>): EdgeCounts {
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

function isStale(node: ContextNode, now = new Date()): boolean {
  if (!node.reviewBy) return false;
  const reviewDate = new Date(node.reviewBy);
  if (Number.isNaN(reviewDate.getTime())) return false;
  return reviewDate.getTime() < now.getTime();
}

function extractWikiLinks(markdown: string): string[] {
  const links: string[] = [];
  const pattern = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
  let match = pattern.exec(markdown);
  while (match) {
    const target = normalizeWikiTarget(match[1]);
    if (target) links.push(target);
    match = pattern.exec(markdown);
  }
  return unique(links);
}

function normalizeSources(rootDir: string, values: unknown): string[] {
  return unique(
    toArray(values).map((entry) => {
      const source = String(entry)
        .trim()
        .replace(/\\/g, '/')
        .replace(/^\.\//, '');
      if (/^[a-z][a-z\d+.-]*:/i.test(source)) return source;
      return relative(rootDir, resolve(rootDir, source)).replace(/\\/g, '/');
    }),
  );
}

function normalizeAliases(pageKey: string, attributes: FrontmatterAttributes): string[] {
  const aliases = toArray(attributes.aliases)
    .map((entry) => normalizeWikiTarget(entry))
    .filter((entry): entry is string => Boolean(entry));
  if (pageKey.endsWith('/index')) {
    aliases.push(pageKey.slice(0, -'/index'.length));
  }
  return unique(aliases).sort();
}

function normalizeNode(rootDir: string, wikiDir: string, filePath: string): ContextNode {
  const markdown = readFileSync(filePath, 'utf-8');
  const { attributes, body } = parseFrontmatter(markdown);
  const relativePath = relative(wikiDir, filePath);
  const pageKey = pageKeyFromRelativePath(relativePath);
  const kind = (String(attributes.kind ?? inferKind(relativePath)).trim() || 'note') as NodeKind;
  const id = inferId(attributes, relativePath);
  const title = String(attributes.title ?? firstHeading(body, filePath)).trim();
  const scope = String(attributes.scope ?? KIND_SCOPE[kind] ?? 'unknown').trim();
  const status = typeof attributes.status === 'string' ? attributes.status.trim() : null;
  const confidence = typeof attributes.confidence === 'string' ? attributes.confidence.trim() : null;
  const owner = typeof attributes.owner === 'string' ? attributes.owner.trim() : null;
  const reviewBy = typeof attributes.review_by === 'string' ? attributes.review_by.trim() : null;
  const summary = typeof attributes.summary === 'string' ? attributes.summary : firstParagraph(body);
  const aliases = normalizeAliases(pageKey, attributes);
  const sources = normalizeSources(rootDir, attributes.sources);
  const wikiLinks = extractWikiLinks(body);

  return {
    id,
    kind,
    title,
    pageKey,
    aliases,
    scope,
    status,
    confidence,
    owner,
    reviewBy,
    summary: summary.trim(),
    path: relative(rootDir, filePath).replace(/\\/g, '/'),
    sources,
    wikiLinks,
    attributes,
    body,
    edges: [],
    updatedAt: typeof attributes.updated === 'string' ? attributes.updated.trim() || null : null
  };
}

function buildNodeLookup(nodes: ContextNode[]): NodeLookup {
  const byId = new Map<string, ContextNode>();
  const byPageKey = new Map<string, ContextNode>();
  const byAlias = new Map<string, ContextNode>();

  for (const node of nodes) {
    byId.set(node.id, node);
    byPageKey.set(node.pageKey, node);
    for (const alias of node.aliases) {
      byAlias.set(alias, node);
    }
  }

  return { byId, byPageKey, byAlias };
}

function resolveNodeReference(reference: unknown, lookup: NodeLookup): ContextNode | null {
  const normalized = normalizeWikiTarget(reference) ?? String(reference ?? '').trim();
  return lookup.byId.get(normalized) ?? lookup.byPageKey.get(normalized) ?? lookup.byAlias.get(normalized) ?? null;
}

function buildStructuredEdges(node: ContextNode, lookup: NodeLookup): ContextEdge[] {
  const edges: ContextEdge[] = [];
  for (const [field, relation] of Object.entries(RELATION_FIELDS)) {
    for (const target of toArray(node.attributes[field])) {
      const resolved = resolveNodeReference(target, lookup);
      edges.push({
        from: node.id,
        to: resolved?.id ?? String(target).trim(),
        relation,
        sourceField: field
      });
    }
  }
  return edges;
}

function buildWikiLinkEdges(node: ContextNode, lookup: NodeLookup): ContextEdge[] {
  const edges: ContextEdge[] = [];
  for (const target of node.wikiLinks) {
    const resolved = resolveNodeReference(target, lookup);
    edges.push({
      from: node.id,
      to: resolved?.id ?? target,
      relation: 'wikilink',
      sourceField: 'wikilinks'
    });
  }
  return edges;
}

function minimizeNode(node: ContextNode): SummaryNode {
  return {
    id: node.id,
    title: node.title,
    pageKey: node.pageKey,
    path: node.path,
    status: node.status,
    owner: node.owner
  };
}

function collectByKind(nodes: ContextNode[], kind: NodeKind): SummaryNode[] {
  return nodes.filter((node) => node.kind === kind).map(minimizeNode);
}

function buildCollections(nodes: ContextNode[]) {
  return {
    domainHubs: collectByKind(nodes, 'domain_hub'),
    productHubs: collectByKind(nodes, 'product_hub'),
    teamHubs: collectByKind(nodes, 'team_hub'),
    peopleHubs: collectByKind(nodes, 'people_hub'),
    policyHubs: collectByKind(nodes, 'policy_hub'),
    orgStrategies: collectByKind(nodes, 'organization_strategy'),
    domainStrategies: collectByKind(nodes, 'domain_strategy'),
    productContexts: collectByKind(nodes, 'product_context'),
    teams: collectByKind(nodes, 'team'),
    policies: collectByKind(nodes, 'policy')
  };
}

export function indexContext(rootDir = process.cwd()): IndexedContext {
  const absoluteRoot = resolve(rootDir);
  const wikiDir = join(absoluteRoot, WIKI_DIR_NAME);
  const rawDir = join(absoluteRoot, RAW_DIR_NAME);
  const files = walkMarkdownFiles(wikiDir);
  const nodes = files.map((filePath) => normalizeNode(absoluteRoot, wikiDir, filePath));
  const lookup = buildNodeLookup(nodes);
  const edges = nodes.flatMap((node) => {
    const built = [...buildStructuredEdges(node, lookup), ...buildWikiLinkEdges(node, lookup)];
    node.edges = built;
    return built;
  });

  const unresolvedAssumptions: AssumptionSummary[] = nodes
    .filter((node) => node.kind === 'assumption')
    .filter((node) => !['validated', 'disproved', 'retired'].includes(node.status ?? ''))
    .map((node) => ({
      id: node.id,
      title: node.title,
      pageKey: node.pageKey,
      scope: node.scope,
      status: node.status,
      confidence: node.confidence,
      owner: node.owner,
      reviewBy: node.reviewBy,
      path: node.path
    }));

  const staleNodes: StaleNode[] = nodes
    .filter((node) => isStale(node))
    .map((node) => ({
      id: node.id,
      title: node.title,
      kind: node.kind,
      reviewBy: node.reviewBy,
      path: node.path
    }));

  const collections = buildCollections(nodes);

  return {
    schemaVersion: 3,
    rootDir: absoluteRoot,
    wikiDir,
    rawDir,
    indexPage: `${WIKI_DIR_NAME}/index.md`,
    logPage: `${WIKI_DIR_NAME}/log.md`,
    summary: {
      counts: summarizeCounts(nodes),
      edges: countEdgesByType(edges),
      scopes: summarizeScopes(nodes),
      navigation: {
        indexPage: `${WIKI_DIR_NAME}/index.md`,
        logPage: `${WIKI_DIR_NAME}/log.md`,
        domainHub: `${WIKI_DIR_NAME}/domains/index.md`,
        productHub: `${WIKI_DIR_NAME}/products/index.md`,
        teamHub: `${WIKI_DIR_NAME}/teams/index.md`,
        peopleHub: `${WIKI_DIR_NAME}/people/index.md`
      },
      ...collections,
      unresolvedAssumptions,
      staleNodes
    },
    nodes,
    edges
  };
}

export function lintContext(rootDir = process.cwd()): LintReport {
  const indexed = indexContext(rootDir);
  const absoluteRoot = resolve(rootDir);
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];
  const seenIds = new Map<string, string>();
  const lookup = buildNodeLookup(indexed.nodes);

  for (const node of indexed.nodes) {
    const previous = seenIds.get(node.id);
    if (previous) {
      errors.push({
        code: 'duplicate_id',
        message: `Duplicate id \`${node.id}\` in ${node.path} and ${previous}.`,
        path: node.path
      });
    } else {
      seenIds.set(node.id, node.path);
    }

    if (LINT_REQUIRED_SOURCE_KINDS.has(node.kind) && node.sources.length === 0) {
      warnings.push({
        code: 'missing_sources',
        message: `Page \`${node.id}\` should declare at least one raw source.`,
        path: node.path
      });
    }

    if (LINT_REQUIRED_OWNER_KINDS.has(node.kind) && !node.owner) {
      warnings.push({
        code: 'missing_owner',
        message: `Page \`${node.id}\` is missing an owner.`,
        path: node.path
      });
    }

    if (LINT_REQUIRED_REVIEW_KINDS.has(node.kind) && !node.reviewBy) {
      warnings.push({
        code: 'missing_review_by',
        message: `Page \`${node.id}\` is missing review_by.`,
        path: node.path
      });
    }

    for (const source of node.sources) {
      // Group-reachable non-file sources (URLs, jira:/confluence: refs) are valid
      // per the promotion contract and cannot be checked on disk.
      if (/^[a-z][a-z0-9+.-]*:/i.test(source)) continue;
      const sourcePath = join(absoluteRoot, source);
      if (!existsSync(sourcePath)) {
        errors.push({
          code: 'missing_source',
          message: `Source \`${source}\` referenced by \`${node.id}\` does not exist.`,
          path: node.path
        });
      }
    }

    for (const link of node.wikiLinks) {
      if (!resolveNodeReference(link, lookup)) {
        errors.push({
          code: 'broken_wikilink',
          message: `Wiki link \`[[${link}]]\` in \`${node.id}\` does not resolve.`,
          path: node.path
        });
      }
    }

    for (const field of PAGE_REFERENCE_FIELDS) {
      for (const target of toArray(node.attributes[field])) {
        if (!resolveNodeReference(target, lookup)) {
          errors.push({
            code: 'broken_frontmatter_reference',
            message: `Frontmatter field \`${field}\` in \`${node.id}\` references \`${target}\`, but no page or id resolves to it.`,
            path: node.path
          });
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    rootDir: absoluteRoot,
    wikiDir: indexed.wikiDir,
    rawDir: indexed.rawDir,
    checkedNodes: indexed.nodes.length,
    errors,
    warnings
  };
}

export function findNode(indexedContext: IndexedContext, identifier: string): ContextNode | null {
  const lookup = buildNodeLookup(indexedContext.nodes);
  return resolveNodeReference(identifier, lookup);
}

function textHaystack(node: ContextNode): string {
  return [node.id, node.title, node.pageKey, node.summary, node.owner, node.status, node.path, node.body]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
}

function matchesReferenceFilter(
  node: ContextNode,
  field: string,
  expected: string,
  lookup: NodeLookup,
): boolean {
  const normalizedExpected = String(expected ?? '').trim();
  if (!normalizedExpected) return true;

  const resolvedExpected = resolveNodeReference(normalizedExpected, lookup);
  const expectedKey = resolvedExpected?.id ?? normalizeWikiTarget(normalizedExpected) ?? normalizedExpected;

  return toArray(node.attributes[field]).some((entry) => {
    const resolvedEntry = resolveNodeReference(entry, lookup);
    const entryKey = resolvedEntry?.id ?? normalizeWikiTarget(entry) ?? String(entry).trim();
    return entryKey === expectedKey;
  });
}

function sortNodes(nodes: ContextNode[]): ContextNode[] {
  return [...nodes].sort((left, right) => {
    if (left.kind !== right.kind) return left.kind.localeCompare(right.kind);
    return left.title.localeCompare(right.title);
  });
}

export function queryNodes(indexedContext: IndexedContext, filters: QueryFilters = {}): ContextNode[] {
  const lookup = buildNodeLookup(indexedContext.nodes);
  const parsedLimit = filters.limit === undefined || filters.limit === null ? null : Number(filters.limit);
  const limit =
    typeof parsedLimit === 'number' && Number.isFinite(parsedLimit)
      ? Math.max(1, parsedLimit)
      : null;

  const filtered = indexedContext.nodes.filter((node) => {
    if (filters.kind && node.kind !== String(filters.kind).trim()) return false;
    if (filters.scope && node.scope !== String(filters.scope).trim()) return false;
    if (filters.owner && node.owner !== String(filters.owner).trim()) return false;
    if (filters.status && node.status !== String(filters.status).trim()) return false;
    if (filters.stale && !isStale(node)) return false;
    if (filters.domain && !matchesReferenceFilter(node, 'domains', filters.domain, lookup)) return false;
    if (filters.product && !matchesReferenceFilter(node, 'products', filters.product, lookup)) return false;
    if (filters.team && !matchesReferenceFilter(node, 'teams', filters.team, lookup)) return false;
    if (filters.text && !textHaystack(node).includes(String(filters.text).toLowerCase())) return false;
    return true;
  });

  const ordered = sortNodes(filtered);
  return limit ? ordered.slice(0, limit) : ordered;
}

function compactNode(node: ContextNode): GraphNode {
  return {
    id: node.id,
    kind: node.kind,
    title: node.title,
    pageKey: node.pageKey,
    aliases: [...node.aliases].sort(),
    scope: node.scope,
    status: node.status,
    confidence: node.confidence,
    owner: node.owner,
    reviewBy: node.reviewBy,
    updatedAt: node.updatedAt,
    summary: node.summary,
    sources: [...node.sources].sort()
  };
}

function graphNodeSort(left: GraphNode, right: GraphNode): number {
  return left.id.localeCompare(right.id);
}

function graphEdgeSort(left: GraphEdge, right: GraphEdge): number {
  return left.id.localeCompare(right.id);
}

function edgeId(edge: ContextEdge, sourcePageKey: string): string {
  return [edge.from, edge.relation, edge.to, sourcePageKey, edge.sourceField].join('::');
}

function sortedFacet(values: Array<string | null>): string[] {
  return unique(values.filter((value): value is string => Boolean(value))).sort();
}

export function buildGraphProjection(
  indexedContext: IndexedContext,
  revision: { commitSha?: string; committedAt?: string | null } = {},
): GraphProjection {
  const nodeIds = new Set(indexedContext.nodes.map((node) => node.id));
  const nodes = indexedContext.nodes.map(compactNode).sort(graphNodeSort);
  const sourceNodes = new Map(indexedContext.nodes.map((node) => [node.id, node]));
  const seenEdges = new Set<string>();
  const edges: GraphEdge[] = [];

  for (const edge of indexedContext.edges) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) continue;
    const sourceNode = sourceNodes.get(edge.from);
    if (!sourceNode) continue;
    const id = edgeId(edge, sourceNode.pageKey);
    if (seenEdges.has(id)) continue;
    seenEdges.add(id);
    edges.push({
      id,
      from: edge.from,
      to: edge.to,
      relation: edge.relation,
      source: {
        pageKey: sourceNode.pageKey,
        path: sourceNode.path,
        field: edge.sourceField
      }
    });
  }
  edges.sort(graphEdgeSort);
  const edgeCounts = countEdgesByType(edges);

  return {
    schemaVersion: 4,
    revision: {
      commitSha: revision.commitSha?.trim() || 'unknown',
      committedAt: revision.committedAt?.trim() || null
    },
    entrypoints: {
      index: 'index',
      log: 'log'
    },
    counts: {
      nodes: nodes.length,
      edges: edgeCounts.total,
      typedRelations: edgeCounts.typedRelations,
      wikilinks: edgeCounts.wikilinks
    },
    facets: {
      kinds: sortedFacet(nodes.map((node) => node.kind)),
      scopes: sortedFacet(nodes.map((node) => node.scope)),
      statuses: sortedFacet(nodes.map((node) => node.status)),
      owners: sortedFacet(nodes.map((node) => node.owner)),
      relations: sortedFacet(edges.map((edge) => edge.relation))
    },
    nodes,
    edges
  };
}

function findGraphNode(graph: GraphProjection, identifier: string): GraphNode | null {
  const normalized = normalizeWikiTarget(identifier) ?? identifier.trim();
  return graph.nodes.find(
    (node) =>
      node.id === normalized ||
      node.pageKey === normalized ||
      node.aliases.includes(normalized),
  ) ?? null;
}

function boundedLimit(value: number | undefined, fallback = 25, maximum = 100): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(1, Math.floor(value)));
}

function graphTextHaystack(node: GraphNode): string {
  return [
    node.id,
    node.title,
    node.pageKey,
    ...node.aliases,
    node.kind,
    node.scope,
    node.status,
    node.owner,
    node.summary
  ].filter(Boolean).join('\n').toLowerCase();
}

function graphTextScore(node: GraphNode, phrase: string, tokens: string[]): number {
  const haystack = graphTextHaystack(node);
  if (!tokens.every((token) => haystack.includes(token))) return 0;

  const id = node.id.toLowerCase();
  const title = node.title.toLowerCase();
  const pageKey = node.pageKey.toLowerCase();
  const aliases = node.aliases.map((alias) => alias.toLowerCase());
  const summary = (node.summary ?? '').toLowerCase();
  const meta = [node.kind, node.scope, node.status, node.owner]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
  const slugPhrase = phrase.replace(/\s+/g, '-');

  let score = 0;
  if (id === phrase || title === phrase || pageKey === phrase || aliases.includes(phrase)) {
    score += 400;
  }

  // Score by best-matching field for the phrase so verbose summaries do not outrank title hits.
  if (title.includes(phrase) || aliases.some((alias) => alias.includes(phrase))) {
    score += 100;
  } else if (id.includes(phrase) || pageKey.includes(phrase) || id.includes(slugPhrase) || pageKey.includes(slugPhrase)) {
    score += 80;
  } else if (summary.includes(phrase)) {
    score += 40;
  } else if (meta.includes(phrase)) {
    score += 20;
  }

  for (const token of tokens) {
    if (title.includes(token) || aliases.some((alias) => alias.includes(token))) {
      score += 10;
    } else if (id.includes(token) || pageKey.includes(token)) {
      score += 8;
    } else if (summary.includes(token)) {
      score += 4;
    } else if (meta.includes(token)) {
      score += 2;
    }
  }
  return score;
}

function graphDegree(graph: GraphProjection): Map<string, number> {
  const degree = new Map(graph.nodes.map((node) => [node.id, 0]));
  for (const edge of graph.edges) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1);
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1);
  }
  return degree;
}

export function listGraphNodes(graph: GraphProjection, filters: GraphNodeFilters = {}): GraphNode[] {
  const degree = graphDegree(graph);
  const relationNodes = filters.relation
    ? new Set(
        graph.edges
          .filter((edge) => edge.relation === filters.relation)
          .flatMap((edge) => [edge.from, edge.to]),
      )
    : null;
  const text = filters.text?.trim().toLowerCase();
  const tokens = text ? unique(text.split(/\s+/).filter(Boolean)) : [];

  const filtered = graph.nodes
    .filter((node) => !filters.kind || node.kind === filters.kind)
    .filter((node) => !filters.scope || node.scope === filters.scope)
    .filter((node) => !filters.owner || node.owner === filters.owner)
    .filter((node) => !filters.status || node.status === filters.status)
    .filter((node) => !filters.stale || isStaleGraphNode(node))
    .filter((node) => !filters.orphan || degree.get(node.id) === 0)
    .filter((node) => !relationNodes || relationNodes.has(node.id));

  if (!text) {
    return filtered.slice(0, boundedLimit(filters.limit));
  }

  return filtered
    .map((node) => ({ node, score: graphTextScore(node, text, tokens) }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || graphNodeSort(left.node, right.node))
    .map((entry) => entry.node)
    .slice(0, boundedLimit(filters.limit));
}

export function getGraphNode(graph: GraphProjection, identifier: string): GraphNode | null {
  return findGraphNode(graph, identifier);
}

export function getGraphSubgraph(
  graph: GraphProjection,
  identifier: string,
  options: {
    depth?: number;
    direction?: 'in' | 'out' | 'both';
    relation?: string;
    limit?: number;
  } = {},
): GraphSubgraph | null {
  const root = findGraphNode(graph, identifier);
  if (!root) return null;

  const maxDepth = Math.min(3, Math.max(1, Math.floor(options.depth ?? 1)));
  const maxNodes = boundedLimit(options.limit, 50, 100);
  const direction = options.direction ?? 'both';
  const selectedIds = new Set([root.id]);
  let frontier = [root.id];
  let truncated = false;

  for (let depth = 0; depth < maxDepth && frontier.length > 0; depth += 1) {
    const next = new Set<string>();
    for (const id of frontier) {
      for (const edge of graph.edges) {
        if (options.relation && edge.relation !== options.relation) continue;
        const candidate =
          direction !== 'in' && edge.from === id
            ? edge.to
            : direction !== 'out' && edge.to === id
              ? edge.from
              : null;
        if (!candidate || selectedIds.has(candidate)) continue;
        if (selectedIds.size >= maxNodes) {
          truncated = true;
          continue;
        }
        selectedIds.add(candidate);
        next.add(candidate);
      }
    }
    frontier = [...next].sort();
  }

  return {
    nodes: graph.nodes.filter((node) => selectedIds.has(node.id)),
    edges: graph.edges.filter(
      (edge) => selectedIds.has(edge.from) && selectedIds.has(edge.to),
    ),
    truncated
  };
}

export function findGraphPath(
  graph: GraphProjection,
  fromIdentifier: string,
  toIdentifier: string,
  options: { maxDepth?: number; direction?: 'out' | 'both'; relation?: string } = {},
): GraphPath | null {
  const from = findGraphNode(graph, fromIdentifier);
  const to = findGraphNode(graph, toIdentifier);
  if (!from || !to) return null;
  if (from.id === to.id) return { found: true, nodes: [from], edges: [] };

  const maxDepth = Math.min(8, Math.max(1, Math.floor(options.maxDepth ?? 6)));
  const direction = options.direction ?? 'both';
  const queue: Array<{ id: string; depth: number }> = [{ id: from.id, depth: 0 }];
  const visited = new Set([from.id]);
  const previous = new Map<string, { nodeId: string; edge: GraphEdge }>();

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || current.depth >= maxDepth) continue;

    for (const edge of graph.edges) {
      if (options.relation && edge.relation !== options.relation) continue;
      const nextId =
        edge.from === current.id
          ? edge.to
          : direction === 'both' && edge.to === current.id
            ? edge.from
            : null;
      if (!nextId || visited.has(nextId)) continue;
      visited.add(nextId);
      previous.set(nextId, { nodeId: current.id, edge });
      if (nextId === to.id) {
        const nodeIds = [to.id];
        const pathEdges: GraphEdge[] = [];
        let cursor = to.id;
        while (cursor !== from.id) {
          const step = previous.get(cursor);
          if (!step) break;
          pathEdges.unshift(step.edge);
          nodeIds.unshift(step.nodeId);
          cursor = step.nodeId;
        }
        const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
        return {
          found: true,
          nodes: nodeIds.map((id) => nodeMap.get(id)).filter((node): node is GraphNode => Boolean(node)),
          edges: pathEdges
        };
      }
      queue.push({ id: nextId, depth: current.depth + 1 });
    }
  }

  return { found: false, nodes: [], edges: [] };
}

export function isStaleGraphNode(node: GraphNode, now = new Date()): boolean {
  if (!node.reviewBy) return false;
  const reviewDate = new Date(node.reviewBy);
  return !Number.isNaN(reviewDate.getTime()) && reviewDate.getTime() < now.getTime();
}

export function getStaleGraphNodes(
  graph: GraphProjection,
  options: { limit?: number; now?: Date } = {},
): GraphNode[] {
  return graph.nodes
    .filter((node) => isStaleGraphNode(node, options.now))
    .slice(0, boundedLimit(options.limit));
}

export function getOrphanGraphNodes(graph: GraphProjection, limit?: number): GraphNode[] {
  const degree = graphDegree(graph);
  return graph.nodes
    .filter((node) => degree.get(node.id) === 0)
    .slice(0, boundedLimit(limit));
}

export function getWikiPage(
  rootDir: string,
  indexedContext: IndexedContext,
  identifier: string,
  maximumBytes = 256 * 1024,
): WikiPage | null {
  const contextNode = findNode(indexedContext, identifier);
  if (!contextNode) return null;

  const wikiDir = resolve(rootDir, WIKI_DIR_NAME);
  const absolutePath = resolve(rootDir, contextNode.path);
  const wikiPrefix = `${wikiDir}${sep}`;
  if (!absolutePath.startsWith(wikiPrefix) || !contextNode.path.startsWith(`${WIKI_DIR_NAME}/`)) {
    throw new Error(`Refusing to read non-wiki path for node ${contextNode.id}.`);
  }

  const markdown = readFileSync(absolutePath, 'utf-8');
  if (Buffer.byteLength(markdown, 'utf-8') > maximumBytes) {
    throw new Error(`Wiki page ${contextNode.pageKey} exceeds the ${maximumBytes}-byte response limit.`);
  }

  return {
    node: compactNode(contextNode),
    path: contextNode.path,
    markdown
  };
}

function templateDirectory(): string {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(currentDir, '..', 'templates', 'bootstrap'),
    resolve(currentDir, '..', '..', 'templates', 'bootstrap')
  ];
  const existing = candidates.find((candidate) => existsSync(candidate));
  if (!existing) {
    throw new Error(`Bootstrap templates directory not found (checked: ${candidates.join(', ')}).`);
  }
  return existing;
}

export function initContext(rootDir = process.cwd()): string {
  const absoluteRoot = resolve(rootDir);
  const sourceRoot = templateDirectory();
  mkdirSync(absoluteRoot, { recursive: true });
  const scaffoldFiles = walkFiles(sourceRoot)
    .map((sourcePath) => relative(sourceRoot, sourcePath))
    .map((relativePath) => relativePath.replace(/\\/g, '/'));
  const conflicts = scaffoldFiles
    .filter((relativePath) => existsSync(join(absoluteRoot, relativePath)));

  if (conflicts.length > 0) {
    const error = new Error(
      `Init aborted because scaffold files already exist:\n${conflicts.map((entry) => `- ${entry}`).join('\n')}`,
    ) as InitConflictError;
    error.code = 'INIT_CONFLICT';
    error.conflicts = conflicts;
    throw error;
  }

  for (const relativePath of scaffoldFiles) {
    const destination = join(absoluteRoot, relativePath);
    mkdirSync(dirname(destination), { recursive: true });
    cpSync(join(sourceRoot, relativePath), destination, { errorOnExist: true, force: false });
  }
  return join(absoluteRoot, WIKI_DIR_NAME);
}
