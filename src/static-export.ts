import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GraphService } from './graph-service.js';

export function encodeStaticPageId(id: string): string {
  return Buffer.from(id, 'utf8').toString('hex');
}

export interface SiteConfig {
  eyebrow: string;
  title: string;
  description: string;
  repository: string;
}

const DEFAULT_SITE_CONFIG: SiteConfig = {
  eyebrow: 'Shared Context',
  title: 'Knowledge Graph',
  description: 'Interactive organizational knowledge graph generated from versioned Markdown shared context.',
  repository: ''
};

export function loadSiteConfig(rootDir: string): SiteConfig {
  const configPath = join(rootDir, 'context-maintenance.config.json');
  let configured: Partial<SiteConfig> = {};
  if (existsSync(configPath)) {
    try {
      const parsed = JSON.parse(readFileSync(configPath, 'utf8')) as { site?: Partial<SiteConfig> };
      configured = parsed.site ?? {};
    } catch {
      configured = {};
    }
  }
  const repository =
    process.env.VITE_GITHUB_REPOSITORY?.trim() ||
    process.env.GITHUB_REPOSITORY?.trim() ||
    configured.repository?.trim() ||
    '';

  return {
    eyebrow: configured.eyebrow?.trim() || DEFAULT_SITE_CONFIG.eyebrow,
    title: configured.title?.trim() || DEFAULT_SITE_CONFIG.title,
    description: configured.description?.trim() || DEFAULT_SITE_CONFIG.description,
    repository
  };
}

export interface StaticExportResult {
  rootDir: string;
  outDir: string;
  nodeCount: number;
  edgeCount: number;
  typedRelationCount: number;
  wikilinkCount: number;
  pageCount: number;
}

export function exportStaticGraphData(options: {
  rootDir?: string;
  outDir: string;
}): StaticExportResult {
  const rootDir = resolve(options.rootDir ?? process.cwd());
  const outDir = resolve(options.outDir);
  const service = new GraphService(rootDir);
  const siteConfig = loadSiteConfig(rootDir);

  const dataDir = join(outDir, 'data');
  const pagesDir = join(dataDir, 'pages');

  rmSync(dataDir, { recursive: true, force: true });
  mkdirSync(pagesDir, { recursive: true });

  writeFileSync(join(dataDir, 'graph.json'), JSON.stringify(service.graph), 'utf8');
  writeFileSync(join(dataDir, 'site.json'), JSON.stringify(siteConfig, null, 2), 'utf8');

  let pageCount = 0;
  for (const node of service.graph.nodes) {
    const page = service.getPage(node.id);
    if (!page) continue;
    const payload = {
      revision: service.graph.revision,
      ...page
    };
    writeFileSync(
      join(pagesDir, `${encodeStaticPageId(node.id)}.json`),
      JSON.stringify(payload),
      'utf8',
    );
    pageCount += 1;
  }

  writeFileSync(join(outDir, '.nojekyll'), '', 'utf8');

  return {
    rootDir,
    outDir,
    nodeCount: service.graph.counts.nodes,
    edgeCount: service.graph.counts.edges,
    typedRelationCount: service.graph.counts.typedRelations,
    wikilinkCount: service.graph.counts.wikilinks,
    pageCount
  };
}

function parseCliArgs(argv: string[]): { rootDir: string; outDir: string } {
  let rootDir = process.cwd();
  let outDir = resolve(process.cwd(), 'web/dist');

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) {
      outDir = argv[i + 1];
      i += 1;
    } else if (arg === '--root' && argv[i + 1]) {
      rootDir = argv[i + 1];
      i += 1;
    }
  }

  return { rootDir, outDir };
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  return Boolean(entry) && resolve(entry) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  const { rootDir, outDir } = parseCliArgs(process.argv.slice(2));
  const result = exportStaticGraphData({ rootDir, outDir });
  console.log(
    `Exported static graph (${result.nodeCount} nodes, ${result.edgeCount} edges (${result.typedRelationCount} typed relations, ${result.wikilinkCount} wiki links), ${result.pageCount} pages) to ${result.outDir}`,
  );
}
