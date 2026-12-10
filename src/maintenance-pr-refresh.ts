import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function logParts(text: string) {
  const dates = [...text.matchAll(/^updated: (\d{4}-\d{2}-\d{2})$/gm)];
  const separator = '# Wiki Change Log\n\n';
  const offset = text.indexOf(separator);
  if (dates.length !== 1 || offset < 0 || text.includes('\r')) throw new Error('Unsupported log format');
  const date = dates[0][1];
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error('Invalid log date');
  return {
    date,
    header: text.slice(0, offset + separator.length).replace(/^updated: .+$/m, 'updated: DATE'),
    body: text.slice(offset + separator.length)
  };
}

function logEntries(body: string): Map<string, string> {
  if (!body.startsWith('## ')) throw new Error('Unsupported log entries');
  const entries = new Map<string, string>();
  for (const block of body.split(/(?=^## )/m)) {
    const title = block.split('\n')[0];
    if (entries.has(title)) throw new Error('Duplicate log entry');
    entries.set(title, block);
  }
  return entries;
}

function entryDate(title: string): string | undefined {
  return title.match(/^## \[(\d{4}-\d{2}-\d{2})\] .+/)?.[1];
}

// New entries may appear anywhere; the complete common history must stay intact.
export function mergeMaintenanceLog(baseText: string, headText: string, mainText: string): string {
  const base = logParts(baseText);
  const head = logParts(headText);
  const main = logParts(mainText);
  if (head.header !== base.header || main.header !== base.header
    || head.date < base.date || main.date < base.date) throw new Error('Log metadata changed');
  const historical = logEntries(base.body);
  const additions = new Map<string, string>();
  for (const side of [main, head]) {
    const entries = logEntries(side.body);
    const retained = [...entries].filter(([title]) => historical.has(title));
    if (retained.map(([, block]) => block).join('') !== base.body) {
      throw new Error('Historical log entries changed');
    }
    for (const [title, block] of entries) {
      if (historical.has(title)) continue;
      const date = entryDate(title);
      if (!date || date > side.date
        || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date
        || !block.endsWith('\n\n') || /^(<<<<<<<|=======|>>>>>>>)/m.test(block)) {
        throw new Error('Invalid log entry');
      }
      const existing = additions.get(title);
      if (existing !== undefined && existing !== block) throw new Error('Competing versions of a log entry');
      additions.set(title, block);
    }
  }
  const ordered = [...historical];
  const newEntries = [...additions].sort(([a], [b]) => b.slice(4, 14).localeCompare(a.slice(4, 14)));
  for (const addition of newEntries) {
    const index = ordered.findIndex(([title]) => (entryDate(title) ?? '') < addition[0].slice(4, 14));
    ordered.splice(index < 0 ? ordered.length : index, 0, addition);
  }
  return base.header.replace('updated: DATE', `updated: ${[main.date, head.date].sort().at(-1)}`)
    + ordered.map(([, block]) => block).join('');
}

function git(root: string, args: string[], env?: NodeJS.ProcessEnv): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: root, encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024,
    ...(env ? { env } : {})
  });
}

export function resolvePushToken(env: NodeJS.ProcessEnv): { token: string | undefined; isCiTriggerToken: boolean } {
  const triggerToken = env.GH_AW_CI_TRIGGER_TOKEN?.trim();
  if (triggerToken) return { token: triggerToken, isCiTriggerToken: true };
  const fallback = env.GH_TOKEN?.trim();
  return { token: fallback || undefined, isCiTriggerToken: false };
}

export type AutomatedPullKind = 'maintenance' | 'intake';

export function validateAutomatedPatch(root: string, base: string, kind: AutomatedPullKind = 'maintenance') {
  const changes = git(root, ['diff', '--name-status', '--no-renames', '-z', base]).split('\0').filter(Boolean);
  if (changes.length > 200) throw new Error('Patch exceeds 100 files');
  let wikiCount = 0;
  let submissionCount = 0;
  for (let index = 0; index < changes.length; index += 2) {
    const [status, path] = changes.slice(index, index + 2);
    if (kind === 'intake') {
      const allowed = /^inbox\/issues\/\d{4}-\d{2}-\d{2}-issue-[1-9]\d*\/submission\.md$/.test(path);
      if (status !== 'A' || !allowed) throw new Error(`Unsafe intake path: ${path}`);
      if (!lstatSync(join(root, path)).isFile()) throw new Error('Non-regular intake output');
      submissionCount += 1;
      continue;
    }
    const wiki = /^wiki\/.+\.md$/.test(path);
    const capture = /^raw\/context-maintenance\/.+$/.test(path);
    const report = /^docs\/context-maintenance-reports\/[^/]+\.json$/.test(path);
    const triageJson = /^inbox\/issues\/[^/]+\/triage\.json$/.test(path);
    const triageMd = /^inbox\/issues\/[^/]+\/triage\.md$/.test(path);
    const learning = /^\.learnings\/(LEARNINGS|ERRORS|FEATURE_REQUESTS|HEALS)\.md$/.test(path);
    if (!['A', 'M'].includes(status) || !(wiki || capture || report || triageJson || triageMd || learning)
      || ((capture || report) && status !== 'A')) throw new Error(`Unsafe maintenance path: ${path}`);
    if (!lstatSync(join(root, path)).isFile()) throw new Error('Non-regular maintenance output');
    if (wiki) wikiCount += 1;
    if (report || triageJson) JSON.parse(readFileSync(join(root, path), 'utf8'));
    if (triageMd && status === 'M'
      && !readFileSync(join(root, path), 'utf8').startsWith(git(root, ['show', `${base}:${path}`]))) {
      throw new Error('Triage feedback history changed');
    }
    if (learning && status === 'M'
      && !readFileSync(join(root, path), 'utf8').startsWith(git(root, ['show', `${base}:${path}`]))) {
      throw new Error('Learning history changed');
    }
  }
  if (kind === 'intake' && submissionCount > 1) throw new Error('Intake patch exceeds 1 submission file');
  if (wikiCount > 20) throw new Error('Patch exceeds 20 wiki files');
  const symlinkRoots = kind === 'intake' ? ['inbox'] : ['wiki', 'raw', 'inbox', 'docs', '.learnings'];
  if (git(root, ['ls-files', '--stage', '-z', '--', ...symlinkRoots])
    .split('\0').some(line => line.startsWith('120000 '))) {
    throw new Error('Symlinks are not eligible for automatic refresh');
  }
}

export function validateMaintenancePatch(root: string, base: string) {
  validateAutomatedPatch(root, base, 'maintenance');
}

export class SubstantiveConflictError extends Error {
  constructor(message = 'Substantive conflict requires human review') {
    super(message);
    this.name = 'SubstantiveConflictError';
  }
}

export function mergeMaintenanceBranch(root: string, main: string, kind: AutomatedPullKind = 'maintenance') {
  const head = git(root, ['rev-parse', 'HEAD']).trim();
  if (git(root, ['merge-base', head, main]).trim() === main) return false;
  const base = git(root, ['merge-base', head, main]).trim();
  const result = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', 'merge', '--no-commit', '--no-ff', main], {
    cwd: root, encoding: 'utf8', timeout: 120000
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const conflicts = git(root, ['diff', '--name-only', '--diff-filter=U', '-z']).split('\0').filter(Boolean);
    if (kind === 'intake' || conflicts.length !== 1 || conflicts[0] !== 'wiki/log.md') {
      throw new SubstantiveConflictError();
    }
    const merged = mergeMaintenanceLog(
      git(root, ['show', `${base}:wiki/log.md`]),
      git(root, ['show', `${head}:wiki/log.md`]),
      git(root, ['show', `${main}:wiki/log.md`])
    );
    writeFileSync(join(root, 'wiki/log.md'), merged);
    git(root, ['add', '--', 'wiki/log.md']);
  }
  validateAutomatedPatch(root, main, kind);
  git(root, ['diff', '--check', '--cached']);
  return true;
}

type Pull = {
  number: number; state: string; draft?: boolean; body: string | null;
  labels?: Array<{ name: string }>;
  user: { login: string };
  head: { sha: string; ref: string; repo: { full_name: string } | null };
  base: { ref: string };
};

export type JudgeVerdict = 'approved' | 'needs-human-review' | null;

export type IssueCommentSummary = {
  user?: { login?: string } | null;
  body?: string | null;
};

export function parseJudgeVerdict(comments: readonly IssueCommentSummary[], headSha: string): JudgeVerdict {
  if (!/^[0-9a-f]{40}$/i.test(headSha)) return null;
  let verdict: JudgeVerdict = null;
  const pattern = /Judge verdict:\s*`?(approved|needs-human-review)`?\s*\\?\|\s*head\\?_sha:\s*`?([0-9a-f]{40})`?/i;
  for (const comment of comments) {
    if ((comment.user?.login ?? '').toLowerCase() !== 'github-actions[bot]') continue;
    const match = (comment.body ?? '').match(pattern);
    if (!match) continue;
    if (match[2].toLowerCase() === headSha.toLowerCase()) {
      verdict = match[1].toLowerCase() as 'approved' | 'needs-human-review';
    }
  }
  return verdict;
}

export function isContentOnlyContextFile(status: string, path: string): boolean {
  const normalized = status === 'added' ? 'A' : status === 'modified' ? 'M' : status;
  if (!['A', 'M'].includes(normalized)) return false;
  if (/^wiki\/.+\.md$/.test(path)) return true;
  if (/^raw\/.+$/.test(path)) return normalized === 'A';
  if (/^docs\/context-maintenance-reports\/[^/]+\.json$/.test(path)) return normalized === 'A';
  if (/^inbox\/issues\/[^/]+\/triage\.(json|md)$/.test(path)) return true;
  if (/^\.learnings\/(LEARNINGS|ERRORS|FEATURE_REQUESTS|HEALS)\.md$/.test(path)) return true;
  return false;
}

export function extractClosingIssueNumbers(body: string | null | undefined): number[] {
  if (!body) return [];
  const numbers = new Set<number>();
  const pattern = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#([1-9]\d*)\b/gi;
  for (const match of body.matchAll(pattern)) {
    numbers.add(Number(match[1]));
  }
  return [...numbers];
}

export type ReviewSummary = {
  user?: { login?: string } | null;
  state?: string;
};

export function hasBlockingChangesRequested(reviews: readonly ReviewSummary[]): boolean {
  const latestByUser = new Map<string, string>();
  for (const review of reviews) {
    const login = (review.user?.login ?? '').toLowerCase();
    const state = (review.state ?? '').toUpperCase();
    if (!login || state === 'COMMENTED' || state === 'PENDING') continue;
    latestByUser.set(login, state);
  }
  return [...latestByUser.values()].includes('CHANGES_REQUESTED');
}

export function classifyAutomatedPull(pr: Pull, repo: string): AutomatedPullKind | null {
  if (pr.state !== 'open' || pr.user.login !== 'github-actions[bot]'
    || pr.base.ref !== 'main' || pr.head.repo?.full_name !== repo
    || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(pr.head.ref)) {
    return null;
  }
  const body = pr.body ?? '';
  if (/^(?:context-)?maintenance\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(pr.head.ref)
    && body.includes('<!-- gh-aw-workflow-id: weekly-context-maintenance -->')) {
    return 'maintenance';
  }
  if (/^context-intake\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(pr.head.ref)
    && body.includes('<!-- gh-aw-workflow-id: issue-context-intake -->')) {
    return 'intake';
  }
  return null;
}

export function isHeldForHumanReview(pr: Pick<Pull, 'labels'>): boolean {
  return (pr.labels ?? []).some(label => label.name.toLowerCase() === 'needs-human-review');
}

function api<T>(repo: string, path: string): T {
  return JSON.parse(execFileSync('gh', ['api', `repos/${repo}/${path}`], {
    encoding: 'utf8', timeout: 60000
  })) as T;
}

export type WorkflowRunSummary = {
  status: string;
  conclusion: string | null;
  head_sha?: string;
};

export function hasExecutedValidationRun(runs: readonly WorkflowRunSummary[]): boolean {
  return runs.some(run => run.status !== 'action_required' && run.conclusion !== 'action_required');
}

function ensureJudgeRun(repo: string, prNumber: number, headSha: string) {
  const comments = api<IssueCommentSummary[]>(repo, `issues/${prNumber}/comments?per_page=100`);
  if (parseJudgeVerdict(comments, headSha) !== null) return;
  const runs = api<{ workflow_runs: WorkflowRunSummary[] }>(repo,
    'actions/workflows/pr-context-judge.lock.yml/runs?per_page=10');
  if (runs.workflow_runs.some(run => run.status === 'queued' || run.status === 'in_progress' || run.status === 'waiting')) {
    return;
  }
  execFileSync('gh', ['api', `repos/${repo}/actions/workflows/pr-context-judge.lock.yml/dispatches`,
    '--method', 'POST', '--input', '-'], {
    input: JSON.stringify({ ref: 'main', inputs: { pr_number: String(prNumber) } }),
    timeout: 60000, stdio: ['pipe', 'pipe', 'pipe']
  });
  console.log(`#${prNumber}: dispatched pr-context-judge for ${headSha.slice(0, 7)}`);
}

type PrFileSummary = { filename: string; status: string };
type CheckRunSummary = { name: string; status: string; conclusion: string | null };

function tryMergeJudgeApprovedPull(repo: string, pr: Pull): boolean {
  if (pr.state !== 'open' || pr.draft || pr.base.ref !== 'main' || pr.head.repo?.full_name !== repo) return false;
  const labels = new Set((pr.labels ?? []).map(label => label.name.toLowerCase()));
  if (!labels.has('judge:approved') || labels.has('needs-human-review')) return false;
  if (pr.head.ref.startsWith('context-intake/')) return false;

  const comments = api<IssueCommentSummary[]>(repo, `issues/${pr.number}/comments?per_page=100`);
  if (parseJudgeVerdict(comments, pr.head.sha) !== 'approved') return false;

  const files = api<PrFileSummary[]>(repo, `pulls/${pr.number}/files?per_page=100`);
  if (!files.length || files.length >= 100 || !files.every(file => isContentOnlyContextFile(file.status, file.filename))) {
    console.log(`#${pr.number}: skipped auto-merge (not strictly content-only shared context)`);
    return false;
  }

  const reviews = api<ReviewSummary[]>(repo, `pulls/${pr.number}/reviews?per_page=100`);
  if (hasBlockingChangesRequested(reviews)) {
    console.log(`#${pr.number}: skipped auto-merge (changes requested)`);
    return false;
  }

  const checks = api<{ check_runs: CheckRunSummary[] }>(repo, `commits/${pr.head.sha}/check-runs?per_page=100`);
  const validateRun = checks.check_runs.find(run => run.name === 'validate' && run.status === 'completed' && run.conclusion === 'success');
  const evidenceRun = checks.check_runs.find(run => run.name === 'evidence-review' && run.status === 'completed' && run.conclusion === 'success');
  const hasFailure = checks.check_runs.some(run => run.status === 'completed' && ['failure', 'timed_out', 'cancelled', 'action_required'].includes(run.conclusion ?? ''));
  const hasPending = checks.check_runs.some(run => run.status !== 'completed');
  if (!validateRun || !evidenceRun || hasFailure || hasPending) {
    console.log(`#${pr.number}: waiting for checks before judge-approved merge`);
    return false;
  }

  execFileSync('gh', ['api', `repos/${repo}/pulls/${pr.number}/merge`, '--method', 'PUT', '--input', '-'], {
    input: JSON.stringify({ merge_method: 'squash', sha: pr.head.sha }),
    timeout: 60000, stdio: ['pipe', 'pipe', 'pipe']
  });
  console.log(`#${pr.number}: squash-merged after pr-context-judge approval (${pr.head.sha.slice(0, 7)})`);

  for (const issueNumber of extractClosingIssueNumbers(pr.body)) {
    try {
      const issue = api<{ state: string }>(repo, `issues/${issueNumber}`);
      if (issue.state === 'open') {
        execFileSync('gh', ['api', `repos/${repo}/issues/${issueNumber}`, '--method', 'PATCH', '--input', '-'], {
          input: JSON.stringify({ state: 'closed', state_reason: 'completed' }),
          timeout: 60000, stdio: ['pipe', 'pipe', 'pipe']
        });
        console.log(`#${pr.number}: closed linked issue #${issueNumber}`);
      }
    } catch {
      console.error(`#${pr.number}: could not verify/close linked issue #${issueNumber}`);
    }
  }

  try {
    execFileSync('gh', ['api', `repos/${repo}/git/refs/heads/${encodeURIComponent(pr.head.ref)}`, '--method', 'DELETE'], {
      timeout: 60000, stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch {
    // Branch may already be deleted by repository settings.
  }
  return true;
}

function ensureValidationRuns(repo: string, ref: string, sha: string) {
  for (const workflow of ['context-check.yml', 'context-decay.yml']) {
    const runs = api<{ workflow_runs: WorkflowRunSummary[] }>(repo,
      `actions/workflows/${workflow}/runs?head_sha=${sha}&per_page=20`);
    if (hasExecutedValidationRun(runs.workflow_runs)) continue;
    execFileSync('gh', ['api', `repos/${repo}/actions/workflows/${workflow}/dispatches`,
      '--method', 'POST', '--input', '-'], {
      input: JSON.stringify({ ref }), timeout: 60000, stdio: ['pipe', 'pipe', 'pipe']
    });
  }
}

export async function refreshMaintenancePulls(repo: string, apply: boolean): Promise<boolean> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('Invalid repository');
  const prs = api<Pull[]>(repo, 'pulls?state=open&base=main&sort=created&direction=asc&per_page=100');
  const eligible = prs
    .map(pr => ({ pr, kind: classifyAutomatedPull(pr, repo) }))
    .filter((item): item is { pr: Pull; kind: AutomatedPullKind } => item.kind !== null);
  if (prs.length === 100 || eligible.length > 10) throw new Error('Refresh batch exceeds bounded capacity');
  let complete = true;
  const refreshed = new Set<number>();
  for (const { pr, kind } of eligible) {
    if (isHeldForHumanReview(pr)) {
      console.log(`#${pr.number} (${kind}): skipped refresh (held for human review)`);
      continue;
    }
    const root = mkdtempSync(join(tmpdir(), 'kg-maintenance-refresh-'));
    try {
      git(root, ['init', '--quiet']);
      git(root, ['config', 'user.name', 'github-actions[bot]']);
      git(root, ['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com']);
      git(root, ['config', 'commit.gpgsign', 'false']);
      git(root, ['remote', 'add', 'origin', `https://github.com/${repo}.git`]);
      git(root, ['config', 'credential.helper', '!gh auth git-credential']);
      git(root, ['fetch', '--quiet', 'origin', 'refs/heads/main', `refs/heads/${pr.head.ref}`]);
      const main = git(root, ['rev-parse', 'origin/main']).trim();
      const fetchedHead = git(root, ['rev-parse', `refs/remotes/origin/${pr.head.ref}`]).trim();
      if (fetchedHead !== pr.head.sha) throw new Error('PR changed during refresh; retry on the next run');
      git(root, ['checkout', '--quiet', '--detach', pr.head.sha]);
      if (!mergeMaintenanceBranch(root, main, kind)) {
        validateAutomatedPatch(root, main, kind);
        if (apply) {
          const live = api<Pull>(repo, `pulls/${pr.number}`);
          if (classifyAutomatedPull(live, repo) !== kind || live.head.sha !== pr.head.sha || live.head.ref !== pr.head.ref) {
            throw new Error('PR changed before validation dispatch');
          }
          ensureValidationRuns(repo, pr.head.ref, pr.head.sha);
          if (kind === 'maintenance') {
            ensureJudgeRun(repo, pr.number, pr.head.sha);
          }
        }
        console.log(`#${pr.number} (${kind}): already current`);
        continue;
      }
      const cli = fileURLToPath(new URL('./cli.js', import.meta.url));
      execFileSync(process.execPath, [cli, 'lint', root], { timeout: 60000, stdio: 'pipe' });
      const decay = JSON.parse(execFileSync(process.execPath, [cli, 'context:decay', root, '--json'], {
        encoding: 'utf8', timeout: 60000
      }));
      if (decay.counts.invalid !== 0) throw new Error('Invalid evidence metadata');
      if (!apply) {
        console.log(`#${pr.number} (${kind}): validated refresh (dry run; no push)`);
        continue;
      }
      const live = api<Pull>(repo, `pulls/${pr.number}`);
      const liveMain = api<{ object: { sha: string } }>(repo, 'git/ref/heads/main');
      if (classifyAutomatedPull(live, repo) !== kind || live.head.sha !== pr.head.sha
        || live.head.ref !== pr.head.ref || liveMain.object.sha !== main) throw new Error('Base or PR changed; refresh deferred');
      git(root, ['commit', '--quiet', '-m', `Refresh automated ${kind} proposal against main`,
        '-m', 'Preserve checked context and combine only additive wiki log entries.']);
      const pushAuth = resolvePushToken(process.env);
      const pushEnv = pushAuth.token ? { ...process.env, GH_TOKEN: pushAuth.token } : undefined;
      git(root, ['push', '--quiet', 'origin', `HEAD:refs/heads/${pr.head.ref}`], pushEnv);
      refreshed.add(pr.number);
      const newHead = git(root, ['rev-parse', 'HEAD']).trim();
      if (pushAuth.isCiTriggerToken) {
        console.log(`#${pr.number} (${kind}): refreshed with CI trigger token; pull_request checks triggered`);
      } else {
        console.log(`#${pr.number} (${kind}): refreshed; validators dispatched`);
        ensureValidationRuns(repo, pr.head.ref, newHead);
        if (kind === 'maintenance') {
          ensureJudgeRun(repo, pr.number, newHead);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message.split('\n')[0] : 'Refresh failed';
      if (error instanceof SubstantiveConflictError) {
        console.log(`#${pr.number}: skipped (${message})`);
      } else {
        complete = false;
        console.error(`#${pr.number}: ${message}`);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  if (apply) {
    for (const pr of prs) {
      if (refreshed.has(pr.number)) continue;
      try {
        tryMergeJudgeApprovedPull(repo, pr);
      } catch (error) {
        const message = error instanceof Error ? error.message.split('\n')[0] : 'Judge merge failed';
        console.error(`#${pr.number}: ${message}`);
      }
    }
  }
  return complete;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--apply')) throw new Error('Usage: maintenance-pr-refresh [--apply]');
  const repo = process.env.GITHUB_REPOSITORY?.trim();
  if (!repo) throw new Error('GITHUB_REPOSITORY environment variable is required (owner/repo).');
  refreshMaintenancePulls(repo, args.includes('--apply'))
    .then(ok => { if (!ok) process.exitCode = 1; })
    .catch(() => {
      console.error('Maintenance refresh failed before processing; inspect repository access and batch bounds.');
      process.exitCode = 1;
    });
}
