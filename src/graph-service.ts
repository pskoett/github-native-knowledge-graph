import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import {
  buildGraphProjection,
  findGraphPath,
  getGraphNode,
  getGraphSubgraph,
  getOrphanGraphNodes,
  getStaleGraphNodes,
  getWikiPage,
  indexContext,
  listGraphNodes,
  type GraphNodeFilters,
  type GraphProjection
} from './context-engine.js';

function gitValue(rootDir: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: rootDir,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim() || null;
  } catch {
    return null;
  }
}

function revision(rootDir: string): GraphProjection['revision'] {
  return {
    commitSha: process.env.GIT_SHA?.trim() || gitValue(rootDir, ['rev-parse', 'HEAD']) || 'unknown',
    committedAt:
      process.env.GIT_COMMIT_TIME?.trim() ||
      gitValue(rootDir, ['show', '-s', '--format=%cI', 'HEAD'])
  };
}

export class GraphService {
  readonly rootDir: string;
  readonly graph: GraphProjection;
  private readonly indexedContext;

  constructor(rootDir = process.cwd()) {
    this.rootDir = resolve(rootDir);
    this.indexedContext = indexContext(this.rootDir);
    this.graph = buildGraphProjection(this.indexedContext, revision(this.rootDir));
  }

  listNodes(filters: GraphNodeFilters = {}) {
    return listGraphNodes(this.graph, filters);
  }

  getNode(identifier: string) {
    return getGraphNode(this.graph, identifier);
  }

  getSubgraph(
    identifier: string,
    options: {
      depth?: number;
      direction?: 'in' | 'out' | 'both';
      relation?: string;
      limit?: number;
    } = {},
  ) {
    return getGraphSubgraph(this.graph, identifier, options);
  }

  findPath(
    from: string,
    to: string,
    options: { maxDepth?: number; direction?: 'out' | 'both'; relation?: string } = {},
  ) {
    return findGraphPath(this.graph, from, to, options);
  }

  getPage(identifier: string) {
    return getWikiPage(this.rootDir, this.indexedContext, identifier);
  }

  getStaleNodes(limit?: number) {
    return getStaleGraphNodes(this.graph, { limit });
  }

  getOrphanNodes(limit?: number) {
    return getOrphanGraphNodes(this.graph, limit);
  }
}
