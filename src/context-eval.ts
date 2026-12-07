import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { lintContext } from './context-engine.js';
import { scanWiki, type DecayState } from './context-decay.js';
import { GraphService } from './graph-service.js';

const suiteSchema = z.object({
  version: z.string().trim().min(1).max(40),
  cases: z.array(z.object({
    id: z.string().regex(/^[a-z0-9-]+$/).max(80),
    question: z.string().trim().min(1).max(1200),
    query: z.object({
      kind: z.string().trim().min(1).max(60).optional(),
      text: z.string().trim().min(1).max(200),
      limit: z.number().int().min(1).max(20)
    }).strict(),
    expectedIds: z.array(z.string().trim().min(1).max(160)).min(1).max(5),
    rubric: z.array(z.string().trim().min(1).max(1200)).min(1).max(8)
  }).strict()).min(1).max(12)
}).strict();

export type EvaluationSuite = z.infer<typeof suiteSchema>;

export function parseEvaluationSuite(input: unknown): EvaluationSuite {
  const suite = suiteSchema.parse(input);
  if (new Set(suite.cases.map(item => item.id)).size !== suite.cases.length) {
    throw new Error('Evaluation case IDs must be unique.');
  }
  for (const item of suite.cases) {
    if (new Set(item.expectedIds).size !== item.expectedIds.length) {
      throw new Error(`Expected IDs must be unique in evaluation case ${item.id}.`);
    }
  }
  return suite;
}

function fraction(count: number, total: number): number | null {
  return total === 0 ? null : Number((count / total).toFixed(4));
}

function normalizeSectionHeading(raw: string): string {
  return raw
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^#/, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function headingSlug(normalized: string): string {
  return normalized
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

function extractValidSections(markdown: string): Set<string> {
  const valid = new Set<string>(['frontmatter', 'opening']);
  let inFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (!match) continue;
    const normalized = normalizeSectionHeading(match[1]);
    if (!normalized) continue;
    valid.add(normalized);
    const slug = headingSlug(normalized);
    if (slug) valid.add(slug);
  }
  return valid;
}

export function evaluateContext(root: string, suiteInput: unknown, today?: string) {
  const suite = parseEvaluationSuite(suiteInput);
  const decay = scanWiki(root, today);
  const service = new GraphService(root);
  const lint = lintContext(root);
  const reviewStates = new Map(decay.pages.map(page => [page.path, page.state]));
  const knowledge = service.graph.nodes.filter(node =>
    !['index', 'log', 'domain_hub', 'product_hub', 'team_hub', 'people_hub', 'policy_hub'].includes(node.kind)
  );
  const connected = new Set(service.graph.edges.flatMap(edge => [edge.from, edge.to]));
  const orphanNodes = service.graph.nodes.filter(node => !connected.has(node.id));
  const index = service.getNode(service.graph.entrypoints.index);
  const log = service.getNode(service.graph.entrypoints.log);
  const reachable = new Set(index ? [index.id] : []);
  const outgoing = new Map<string, string[]>();
  for (const edge of service.graph.edges) {
    const targets = outgoing.get(edge.from) ?? [];
    targets.push(edge.to);
    outgoing.set(edge.from, targets);
  }
  const queue = [...reachable];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    for (const target of outgoing.get(queue[cursor]) ?? []) {
      if (!reachable.has(target)) {
        reachable.add(target);
        queue.push(target);
      }
    }
  }

  const cases = suite.cases.map(item => {
    const nodes = service.listNodes(item.query);
    const actualIds = new Set(nodes.map(node => node.id));
    const expectedRetrieved = item.expectedIds.filter(id => actualIds.has(id));
    const missingExpectedIds = item.expectedIds.filter(id => !actualIds.has(id));
    const retrieved = nodes.map(node => {
      const page = service.getPage(node.id);
      if (!page) throw new Error(`Indexed evaluation node could not be read: ${node.id}`);
      return {
        id: node.id,
        pageKey: node.pageKey,
        kind: node.kind,
        title: node.title,
        sources: node.sources,
        updatedAt: node.updatedAt,
        evidenceState: reviewStates.get(page.path) ?? 'untracked',
        readable: page.markdown.trim().length > 0,
        bytes: Buffer.byteLength(page.markdown, 'utf8')
      };
    });
    const expectedPages = retrieved.filter(node => item.expectedIds.includes(node.id));
    const readable = expectedPages.every(node => node.readable);
    const expectedIdSet = new Set(item.expectedIds);
    const firstExpectedIndex = retrieved.findIndex(node => expectedIdSet.has(node.id));
    const firstExpectedRank = firstExpectedIndex === -1 ? null : firstExpectedIndex + 1;
    const reciprocalRank = firstExpectedRank === null ? 0 : Number((1 / firstExpectedRank).toFixed(4));
    const top1Hit = firstExpectedRank === 1;
    return {
      ...item,
      result: missingExpectedIds.length === 0 && readable ? 'pass' as const : 'fail' as const,
      expectedRetrieved,
      missingExpectedIds,
      recall: expectedRetrieved.length / item.expectedIds.length,
      precisionAtK: fraction(expectedRetrieved.length, retrieved.length),
      firstExpectedRank,
      reciprocalRank,
      top1Hit,
      sourceBackedExpected: expectedPages.filter(node => node.sources.length > 0).length,
      retrieved
    };
  });
  const passed = cases.filter(item => item.result === 'pass').length;
  const top1Passed = cases.filter(item => item.top1Hit).length;
  const mrr = cases.length === 0
    ? null
    : Number((cases.reduce((sum, item) => sum + item.reciprocalRank, 0) / cases.length).toFixed(4));
  const withSources = knowledge.filter(node => node.sources.length > 0).length;
  const unknownOwnerNodes = knowledge.filter(node => !node.owner?.trim() || node.owner.trim().toLowerCase() === 'unknown');
  const unknownOwnersByKind = Object.fromEntries(
    Object.entries(
      unknownOwnerNodes.reduce<Record<string, number>>((counts, node) => {
        counts[node.kind] = (counts[node.kind] ?? 0) + 1;
        return counts;
      }, {})
    ).sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
  );
  const unreachableNodes = service.graph.nodes.filter(node => !reachable.has(node.id));
  const knowledgeReviewStates = knowledge.reduce<Record<DecayState, number>>((counts, node) => {
    counts[reviewStates.get(`wiki/${node.pageKey}.md`) ?? 'untracked'] += 1;
    return counts;
  }, { fresh: 0, review_due: 0, untracked: 0, invalid: 0, exempt: 0 });
  const knowledgeByKindMap = new Map<string, Record<DecayState | 'total', number>>();
  for (const node of knowledge) {
    const state = reviewStates.get(`wiki/${node.pageKey}.md`) ?? 'untracked';
    const entry = knowledgeByKindMap.get(node.kind) ?? {
      total: 0,
      fresh: 0,
      review_due: 0,
      untracked: 0,
      invalid: 0,
      exempt: 0
    };
    entry.total += 1;
    entry[state] += 1;
    knowledgeByKindMap.set(node.kind, entry);
  }
  const knowledgeByKind = Object.fromEntries(
    [...knowledgeByKindMap.entries()].sort((left, right) =>
      right[1].untracked - left[1].untracked ||
      right[1].review_due - left[1].review_due ||
      left[0].localeCompare(right[0])
    )
  );

  return {
    schemaVersion: 1 as const,
    suiteVersion: suite.version,
    suiteDigest: createHash('sha256').update(JSON.stringify(suite)).digest('hex'),
    evaluatedOn: decay.today,
    revision: service.graph.revision,
    health: {
      result: service.graph.nodes.length > 0 && index && log && lint.ok && decay.counts.invalid === 0 ? 'pass' : 'fail',
      nodes: service.graph.nodes.length,
      edges: service.graph.edges.length,
      lint: {
        errorCount: lint.errors.length,
        warningCount: lint.warnings.length,
        errors: lint.errors.slice(0, 20),
        warnings: lint.warnings.slice(0, 20)
      },
      evidence: {
        allPages: decay.counts,
        knowledgePages: knowledgeReviewStates,
        knowledgeByKind,
        attentionSamples: decay.pages.filter(page => !['fresh', 'exempt'].includes(page.state)).slice(0, 20)
      },
      provenance: {
        knowledgePages: knowledge.length,
        withSources,
        sourceReferenceCoverage: fraction(withSources, knowledge.length),
        unknownOwners: unknownOwnerNodes.length,
        unknownOwnersByKind,
        unknownOwnerSamples: unknownOwnerNodes
          .slice(0, 20).map(node => ({ id: node.id, pageKey: node.pageKey }))
      },
      navigation: {
        indexPresent: Boolean(index),
        logPresent: Boolean(log),
        reachableFromIndex: service.graph.nodes.filter(node => reachable.has(node.id)).length,
        unreachableCount: unreachableNodes.length,
        unreachableSamples: unreachableNodes.slice(0, 20)
          .map(node => ({ id: node.id, pageKey: node.pageKey })),
        orphanCount: orphanNodes.length,
        orphanSamples: orphanNodes.slice(0, 20).map(node => ({ id: node.id, pageKey: node.pageKey }))
      }
    },
    retrieval: {
      total: cases.length,
      passed,
      failed: cases.length - passed,
      passRate: fraction(passed, cases.length),
      top1Passed,
      top1Rate: fraction(top1Passed, cases.length),
      mrr,
      cases
    },
    limitations: [
      'Health pass means structural validity only; it does not prove source truth or useful answers.',
      'Sources are declared references, not verified live access or factual accuracy.',
      'Retrieval exercises the shared in-process graph service, not a deployed website or MCP connection.',
      'Curated search queries measure controlled retrieval, not autonomous natural-language query planning.',
      'Answer-quality judgment is performed separately by the weekly agent and is advisory, not independently graded.',
      'No no-context baseline or broad task-population accuracy is measured by this suite.',
      'The revision identifies HEAD; this report reads current wiki files, which may include local uncommitted changes.',
      'Due or untracked evidence is a review finding, not proof that a historical claim is false.'
    ]
  };
}

export type ContextEvaluationReport = ReturnType<typeof evaluateContext>;

const usefulnessSchema = z.object({
  schemaVersion: z.literal(1),
  evaluatedOn: z.string(),
  commitSha: z.string(),
  suiteVersion: z.string(),
  suiteDigest: z.string(),
  model: z.literal('router/robust'),
  reasoning: z.literal('router'),
  cases: z.array(z.object({
    id: z.string(),
    retrievalResult: z.enum(['pass', 'fail']),
    answer: z.string().trim().min(1).max(6000).refine(answer => answer.split(/\s+/u).length <= 200, 'Answers must be at most 200 words.'),
    citations: z.array(z.object({
      pageKey: z.string().trim().min(1).max(300),
      section: z.string().trim().min(1).max(200)
    }).strict()).max(8),
    criteria: z.array(z.object({
      criterion: z.string(),
      verdict: z.enum(['met', 'not-met', 'inconclusive']),
      evidence: z.string().trim().min(1).max(2000)
    }).strict()).min(1).max(8),
    limitations: z.array(z.string().trim().min(1).max(1000)).max(5)
  }).strict()).min(1).max(12)
}).strict();

export function validateUsefulnessResults(input: unknown, report: ContextEvaluationReport, root: string) {
  const results = usefulnessSchema.parse(input);
  if (results.evaluatedOn !== report.evaluatedOn || results.commitSha !== report.revision.commitSha ||
      results.suiteVersion !== report.suiteVersion || results.suiteDigest !== report.suiteDigest) {
    throw new Error('Usefulness results must identify the exact evaluated date, revision, and suite.');
  }
  if (results.cases.length !== report.retrieval.total ||
      new Set(results.cases.map(item => item.id)).size !== results.cases.length) {
    throw new Error('Usefulness results must include every evaluation case exactly once.');
  }
  const service = new GraphService(root);
  const sectionCache = new Map<string, Set<string>>();
  for (const item of results.cases) {
    const expected = report.retrieval.cases.find(candidate => candidate.id === item.id);
    if (!expected || item.retrievalResult !== expected.result) {
      throw new Error(`Usefulness results cannot alter the retrieval result for ${item.id}.`);
    }
    if (item.criteria.length !== expected.rubric.length ||
        item.criteria.some((criterion, index) => criterion.criterion !== expected.rubric[index])) {
      throw new Error(`Usefulness results must judge the exact rubric for ${item.id}.`);
    }
    if (item.criteria.some(criterion => criterion.verdict === 'met') && item.citations.length === 0) {
      throw new Error(`Met criteria require at least one corpus citation for ${item.id}.`);
    }
    for (const citation of item.citations) {
      const node = service.getNode(citation.pageKey);
      if (!node) {
        throw new Error(`Unknown wiki citation in ${item.id}: ${citation.pageKey}`);
      }
      let validSections = sectionCache.get(node.id);
      if (!validSections) {
        const page = service.getPage(node.id);
        validSections = extractValidSections(page?.markdown ?? '');
        sectionCache.set(node.id, validSections);
      }
      const normalized = normalizeSectionHeading(citation.section);
      const slug = headingSlug(normalized);
      if (!validSections.has(normalized) && (!slug || !validSections.has(slug))) {
        throw new Error(`Unknown cited section in ${item.id}: ${citation.pageKey}#${citation.section}`);
      }
    }
  }
  return results;
}

export function runContextEvaluation(root: string, today?: string): ContextEvaluationReport {
  const suite = JSON.parse(readFileSync(join(root, '.evals/context-frame.json'), 'utf8'));
  return evaluateContext(root, suite, today);
}

export function evaluationLines(report: ContextEvaluationReport): string[] {
  const untrackedTop = Object.entries(report.health.evidence.knowledgeByKind)
    .filter(([, counts]) => counts.untracked > 0)
    .slice(0, 4)
    .map(([kind, counts]) => `${kind}=${counts.untracked}`)
    .join(', ');
  return [
    `Context evaluation: ${report.evaluatedOn} | revision=${report.revision.commitSha}`,
    `Suite: ${report.suiteVersion} | digest=${report.suiteDigest}`,
    `Structural health: ${report.health.result} | errors=${report.health.lint.errorCount} | warnings=${report.health.lint.warningCount}`,
    `Evidence: ${Object.entries(report.health.evidence.knowledgePages).map(([state, count]) => `${state}=${count}`).join(', ')}${untrackedTop ? ` | top untracked: ${untrackedTop}` : ''}`,
    `Provenance: ${report.health.provenance.withSources}/${report.health.provenance.knowledgePages} knowledge pages declare sources | unknown owners=${report.health.provenance.unknownOwners}`,
    `Retrieval: ${report.retrieval.passed}/${report.retrieval.total} passed | top-1=${report.retrieval.top1Passed}/${report.retrieval.total} | MRR=${report.retrieval.mrr ?? 'n/a'}`,
    ...report.retrieval.cases.map(item => `- ${item.id}: ${item.result} | rank=${item.firstExpectedRank ?? 'miss'}${item.missingExpectedIds.length ? ` | missing=${item.missingExpectedIds.join(', ')}` : ''}`),
    ...report.limitations.map(item => `Limit: ${item}`)
  ];
}
