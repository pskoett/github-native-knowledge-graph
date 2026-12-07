import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { indexContext } from './context-engine.js';
import { parseFrontmatter } from './frontmatter.js';

const DAY_MS = 86_400_000;
const FIELDS = ['context_class', 'owner', 'reviewed_on', 'review_after', 'review_evidence'];
const DEFAULT_REVIEW_DAYS = { volatile: 30, standard: 90, stable: 365 };
const DEFAULT_EXEMPT_PATHS = ['wiki/index.md', 'wiki/log.md'];

export type ContextClass = keyof typeof DEFAULT_REVIEW_DAYS;
export type DecayState = 'fresh' | 'review_due' | 'untracked' | 'invalid' | 'exempt';

export interface DecayPolicy {
  reviewDays: Record<ContextClass, number>;
  exemptPaths: string[];
}

export interface DecayPage {
  path: string;
  owner: string;
  state: DecayState;
  reason: string;
  contextClass?: ContextClass;
  reviewedOn?: string;
  reviewAfter?: string;
  reviewEvidence?: string;
  ageDays?: number;
  reviewDays?: number;
  freshnessScore?: number;
}

export interface DecayReport {
  today: string;
  policy: DecayPolicy;
  counts: Record<DecayState, number>;
  attention: number;
  pages: DecayPage[];
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${field} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function dateValue(value: unknown, field: string): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${field} must be YYYY-MM-DD.`);
  }
  const time = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new Error(`${field} is not a valid calendar date.`);
  }
  return time;
}

export function decayPolicy(config: unknown = {}): DecayPolicy {
  const configuration = record(config, 'Maintenance configuration');
  const settings = record(Object.hasOwn(configuration, 'contextDecay') ? configuration.contextDecay : {}, 'contextDecay');
  const overrides = settings.reviewDays === undefined ? {} : record(settings.reviewDays, 'contextDecay.reviewDays');
  const reviewDays = { ...DEFAULT_REVIEW_DAYS };
  for (const [key, days] of Object.entries(overrides)) {
    if (!Object.hasOwn(reviewDays, key) || typeof days !== 'number' || !Number.isSafeInteger(days) || days <= 0) {
      throw new Error(`Invalid contextDecay.reviewDays.${key}: use a positive integer for a known class.`);
    }
    reviewDays[key as ContextClass] = days;
  }
  const exemptPaths = settings.exemptPaths === undefined ? DEFAULT_EXEMPT_PATHS : settings.exemptPaths;
  if (!Array.isArray(exemptPaths) || exemptPaths.some((path: unknown) =>
    typeof path !== 'string' || !/^wiki\/.+\.md$/.test(path) ||
    path.split('/').some((part) => ['..', '.', ''].includes(part)) || path.includes('\\')
  )) {
    throw new Error('contextDecay.exemptPaths must contain exact wiki-relative Markdown paths.');
  }
  return { reviewDays, exemptPaths: [...exemptPaths] };
}

export function assessPage(
  text: string,
  path: string,
  policy = decayPolicy(),
  today = new Date().toISOString().slice(0, 10)
): DecayPage {
  const now = dateValue(today, 'today');
  const identity = { path, owner: 'unknown' };
  if (policy.exemptPaths.includes(path)) {
    return { ...identity, state: 'exempt', reason: 'Navigation or append-only history.' };
  }
  try {
    const { attributes: meta } = parseFrontmatter(text, FIELDS);
    if (typeof meta.owner === 'string') {
      if (!meta.owner.trim()) throw new Error('owner must be non-empty; use unknown when ownership is not established.');
      identity.owner = meta.owner.trim();
    }
    const contextClass = meta.context_class ?? 'standard';
    if (typeof contextClass !== 'string' || !Object.hasOwn(policy.reviewDays, contextClass)) {
      throw new Error(`Unknown context_class: ${String(contextClass)}.`);
    }
    const classification = contextClass as ContextClass;
    if (Object.hasOwn(meta, 'review_after')) dateValue(meta.review_after, 'review_after');
    if (!meta.reviewed_on) {
      return { ...identity, state: 'untracked', contextClass: classification, reason: 'No reviewed_on evidence date; file modification time is not verification.' };
    }
    const reviewed = dateValue(meta.reviewed_on, 'reviewed_on');
    if (reviewed > now) throw new Error('reviewed_on is in the future.');
    const due = meta.review_after
      ? dateValue(meta.review_after, 'review_after')
      : reviewed + policy.reviewDays[classification] * DAY_MS;
    if (!Number.isFinite(due) || !Number.isFinite(new Date(due).getTime())) throw new Error('Review deadline is outside the supported calendar range.');
    if (due <= reviewed) throw new Error('review_after must be later than reviewed_on.');
    if (typeof meta.review_evidence !== 'string' || !meta.review_evidence.trim()) {
      return { ...identity, state: 'untracked', contextClass: classification, reason: 'No review_evidence reference; a date alone does not demonstrate review.' };
    }
    const ageDays = Math.floor((now - reviewed) / DAY_MS);
    const reviewDays = (due - reviewed) / DAY_MS;
    return {
      ...identity,
      state: now >= due ? 'review_due' : 'fresh',
      contextClass: classification,
      reviewedOn: String(meta.reviewed_on),
      reviewAfter: new Date(due).toISOString().slice(0, 10),
      reviewEvidence: meta.review_evidence,
      ageDays,
      reviewDays,
      freshnessScore: Math.round(100 * 2 ** (-ageDays / reviewDays)),
      reason: now >= due ? 'Evidence review is due; age alone does not mean false.' : 'Within the evidence-review interval.'
    };
  } catch (error) {
    return { ...identity, state: 'invalid', reason: error instanceof Error ? error.message : String(error) };
  }
}

export function scanWiki(root = process.cwd(), today = new Date().toISOString().slice(0, 10)): DecayReport {
  root = resolve(root);
  dateValue(today, 'today');
  const wiki = join(root, 'wiki');
  if (!existsSync(wiki) || lstatSync(wiki).isSymbolicLink() || !lstatSync(wiki).isDirectory()) {
    throw new Error('Expected a regular wiki directory in the selected repository.');
  }
  const configPath = join(root, 'context-maintenance.config.json');
  if (existsSync(configPath) && lstatSync(configPath).isSymbolicLink()) {
    throw new Error('Refusing a symbolic-link maintenance configuration.');
  }
  const policy = decayPolicy(existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {});
  const pages: DecayPage[] = [];
  function checkLinks(directory: string): void {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        pages.push({
          path: relative(root, file).replaceAll('\\', '/'),
          owner: 'unknown',
          state: 'invalid',
          reason: 'Symbolic links are not scanned; keep context inside the selected wiki.'
        });
      } else if (entry.isDirectory()) {
        checkLinks(file);
      }
    }
  }
  checkLinks(wiki);
  for (const node of indexContext(root).nodes) {
    pages.push(assessPage(readFileSync(join(root, node.path), 'utf8'), node.path, policy, today));
  }
  pages.sort((a, b) => a.path.localeCompare(b.path));
  const counts: Record<DecayState, number> = { fresh: 0, review_due: 0, untracked: 0, invalid: 0, exempt: 0 };
  for (const page of pages) counts[page.state]++;
  return { today, policy, counts, attention: counts.review_due + counts.untracked + counts.invalid, pages };
}

export function decayLines(report: DecayReport): string[] {
  return [
    `Evidence freshness (${report.today}): ${report.counts.fresh} fresh, ${report.counts.review_due} review due, ${report.counts.untracked} untracked, ${report.counts.invalid} invalid, ${report.counts.exempt} exempt.`,
    'Freshness scores measure evidence age, not truth or authority. No pages are changed or deleted.',
    ...report.pages.filter((page) => !['fresh', 'exempt'].includes(page.state)).map((page) =>
      `- \`${page.path}\`: **${page.state}**${page.reviewAfter ? ` (due ${page.reviewAfter}, freshness ${page.freshnessScore}/100)` : ''}, owner: ${page.owner} - ${page.reason}`
    )
  ];
}
