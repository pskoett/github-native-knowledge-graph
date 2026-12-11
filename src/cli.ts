#!/usr/bin/env node

import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  findNode,
  indexContext,
  initContext,
  lintContext,
  queryNodes,
  type ContextNode,
  type IndexedContext,
  type LintReport,
  type QueryFilters
} from './context-engine.js';
import { decayLines, scanWiki } from './context-decay.js';
import { evaluationLines, runContextEvaluation } from './context-eval.js';

interface ParsedArgs {
  flags: Set<string>;
  options: Record<string, string>;
  positionals: string[];
}

function printHelp(): void {
  console.log(`github-native-knowledge-graph

Usage:
  knowledge-graph init [root] [--reset]
  knowledge-graph index [root]
  knowledge-graph summary [root] [--json]
  knowledge-graph list [root] [--kind=kind] [--scope=scope] [--json]
  knowledge-graph query [root] [--kind=kind] [--scope=scope] [--owner=name] [--status=status] [--domain=id-or-page] [--product=id-or-page] [--team=id-or-page] [--text=term] [--stale] [--limit=n] [--json]
  knowledge-graph show <id> [root] [--json]
  knowledge-graph lint [root] [--json]
  knowledge-graph context:decay [root] [--today=YYYY-MM-DD] [--json] [--check]
  knowledge-graph context:eval [root] [--today=YYYY-MM-DD] [--json] [--check]
`);
}

function parseArgs(argv: string[]): ParsedArgs {
  const args = [...argv];
  const flags = new Set<string>();
  const options: Record<string, string> = {};
  const positionals: string[] = [];

  for (const entry of args) {
    if (!entry.startsWith('--')) {
      positionals.push(entry);
      continue;
    }

    const separatorIndex = entry.indexOf('=');
    if (separatorIndex === -1) {
      flags.add(entry);
      continue;
    }

    const key = entry.slice(2, separatorIndex).trim();
    const value = entry.slice(separatorIndex + 1).trim();
    options[key] = value;
  }

  return { flags, options, positionals };
}

function formatSummary(indexed: IndexedContext): string {
  const lines: string[] = [];
  lines.push(`Root: ${indexed.rootDir}`);
  lines.push(`Wiki dir: ${indexed.wikiDir}`);
  lines.push(`Raw dir: ${indexed.rawDir}`);
  lines.push(`Entry pages: ${indexed.indexPage}, ${indexed.logPage}`);
  lines.push(
    `Navigation hubs: ${indexed.summary.navigation.domainHub}, ${indexed.summary.navigation.productHub}, ${indexed.summary.navigation.teamHub}, ${indexed.summary.navigation.peopleHub}`,
  );
  lines.push(`Nodes: ${indexed.summary.counts.nodes}`);
  lines.push(
    `Edges: ${indexed.summary.edges.total} (${indexed.summary.edges.typedRelations} typed relations, ${indexed.summary.edges.wikilinks} wiki links)`,
  );
  lines.push(`Kinds: ${Object.entries(indexed.summary.counts)
    .filter(([key]) => !['files', 'nodes'].includes(key))
    .map(([key, value]) => `${key}=${value}`)
    .join(', ')}`);
  lines.push(`Scopes: ${Object.entries(indexed.summary.scopes)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ')}`);

  if (indexed.summary.orgStrategies.length) {
    lines.push('Organization strategy:');
    for (const node of indexed.summary.orgStrategies) {
      lines.push(`- ${node.id}: ${node.title}`);
    }
  }

  if (indexed.summary.domainStrategies.length) {
    lines.push('Domain strategies:');
    for (const node of indexed.summary.domainStrategies) {
      lines.push(`- ${node.id}: ${node.title}`);
    }
  }

  if (indexed.summary.productContexts.length) {
    lines.push('Products:');
    for (const node of indexed.summary.productContexts) {
      lines.push(`- ${node.id}: ${node.title}`);
    }
  }

  if (indexed.summary.teams.length) {
    lines.push('Teams:');
    for (const node of indexed.summary.teams) {
      lines.push(`- ${node.id}: ${node.title}`);
    }
  }

  if (indexed.summary.policies.length) {
    lines.push('Policies:');
    for (const node of indexed.summary.policies) {
      lines.push(`- ${node.id}: ${node.title}`);
    }
  }

  if (indexed.summary.unresolvedAssumptions.length) {
    lines.push('Unresolved assumptions:');
    for (const assumption of indexed.summary.unresolvedAssumptions) {
      lines.push(
        `- ${assumption.id}: ${assumption.title} | status=${assumption.status ?? 'unknown'} | confidence=${assumption.confidence ?? 'unknown'}`,
      );
    }
  }

  if (indexed.summary.staleNodes.length) {
    lines.push('Needs review:');
    for (const node of indexed.summary.staleNodes) {
      lines.push(`- ${node.id}: review_by=${node.reviewBy}`);
    }
  }

  return lines.join('\n');
}

function formatNodeList(nodes: ContextNode[]): string {
  if (!nodes.length) return 'No matching pages.';
  return nodes
    .map((node) => {
      const parts = [
        `${node.id} (${node.kind})`,
        node.title,
        node.status ? `status=${node.status}` : null,
        node.owner ? `owner=${node.owner}` : null,
        node.path
      ].filter(Boolean);
      return `- ${parts.join(' | ')}`;
    })
    .join('\n');
}

function formatNodeDetails(node: ContextNode): string {
  const lines = [
    `ID: ${node.id}`,
    `Kind: ${node.kind}`,
    `Title: ${node.title}`,
    `Scope: ${node.scope}`,
    `Path: ${node.path}`
  ];
  if (node.owner) lines.push(`Owner: ${node.owner}`);
  if (node.status) lines.push(`Status: ${node.status}`);
  if (node.confidence) lines.push(`Confidence: ${node.confidence}`);
  if (node.reviewBy) lines.push(`Review by: ${node.reviewBy}`);
  if (node.sources.length) lines.push(`Sources: ${node.sources.join(', ')}`);
  if (node.edges.length) {
    lines.push('Edges:');
    for (const edge of node.edges) {
      lines.push(`- ${edge.relation} -> ${edge.to} (${edge.sourceField})`);
    }
  }
  if (node.summary) {
    lines.push('');
    lines.push(node.summary);
  }
  return lines.join('\n');
}

function formatLintReport(report: LintReport): string {
  const lines = [
    `Checked ${report.checkedNodes} wiki pages under ${report.wikiDir}.`,
    `Errors: ${report.errors.length}`,
    `Warnings: ${report.warnings.length}`
  ];
  if (report.errors.length) {
    lines.push('Errors:');
    for (const issue of report.errors) {
      lines.push(`- [${issue.code}] ${issue.message}`);
    }
  }
  if (report.warnings.length) {
    lines.push('Warnings:');
    for (const issue of report.warnings) {
      lines.push(`- [${issue.code}] ${issue.message}`);
    }
  }
  return lines.join('\n');
}

function main(): void {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  const { flags, options, positionals } = parseArgs(rest);
  const asJson = flags.has('--json');

  if (command === 'init') {
    const target = resolve(positionals[0] ?? process.cwd());
    if (flags.has('--reset')) {
      rmSync(join(target, 'wiki'), { recursive: true, force: true });
      rmSync(join(target, 'raw'), { recursive: true, force: true });
    }
    const initialized = initContext(target);
    console.log(`Initialized blank knowledge graph starter in ${initialized}`);
    return;
  }

  if (command === 'index' || command === 'summary') {
    const root = positionals[0] ?? process.cwd();
    const indexed = indexContext(root);
    console.log(asJson ? JSON.stringify(indexed.summary, null, 2) : formatSummary(indexed));
    return;
  }

  if (command === 'list' || command === 'query') {
    const root = positionals[0] ?? process.cwd();
    const indexed = indexContext(root);
    const filters: QueryFilters = {
      kind: options.kind,
      scope: options.scope,
      owner: options.owner,
      status: options.status,
      domain: options.domain,
      product: options.product,
      team: options.team,
      text: options.text,
      stale: flags.has('--stale'),
      limit: options.limit ? Number(options.limit) : undefined
    };
    const matches = queryNodes(indexed, filters);
    console.log(asJson ? JSON.stringify(matches, null, 2) : formatNodeList(matches));
    return;
  }

  if (command === 'show') {
    const identifier = positionals[0];
    if (!identifier) {
      console.error('Usage: knowledge-graph show <id> [root] [--json]');
      process.exitCode = 1;
      return;
    }
    const root = positionals[1] ?? process.cwd();
    const indexed = indexContext(root);
    const node = findNode(indexed, identifier);
    if (!node) {
      console.error(`Page not found: ${identifier}`);
      process.exitCode = 1;
      return;
    }
    console.log(asJson ? JSON.stringify(node, null, 2) : formatNodeDetails(node));
    return;
  }

  if (command === 'lint') {
    const root = positionals[0] ?? process.cwd();
    const report = lintContext(root);
    console.log(asJson ? JSON.stringify(report, null, 2) : formatLintReport(report));
    if (!report.ok) process.exitCode = 1;
    return;
  }

  if (command === 'context:decay') {
    const root = positionals[0] ?? process.cwd();
    const report = scanWiki(root, options.today);
    console.log(asJson ? JSON.stringify(report, null, 2) : decayLines(report).join('\n'));
    if (flags.has('--check') && report.counts.invalid > 0) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'context:eval') {
    const root = positionals[0] ?? process.cwd();
    const report = runContextEvaluation(root, options.today);
    console.log(asJson ? JSON.stringify(report, null, 2) : evaluationLines(report).join('\n'));
    if (flags.has('--check') && (report.health.result !== 'pass' || report.retrieval.failed > 0)) {
      process.exitCode = 1;
    }
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

main();
