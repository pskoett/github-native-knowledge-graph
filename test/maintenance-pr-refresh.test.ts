import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  extractClosingIssueNumbers,
  hasBlockingChangesRequested,
  isContentOnlyContextFile,
  mergeMaintenanceLog,
  parseJudgeVerdict,
  resolvePushToken
} from '../src/maintenance-pr-refresh.js';

const sha = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';

test('parseJudgeVerdict handles plain and gh-aw Markdown-escaped verdicts for matching head_sha', () => {
  assert.equal(
    parseJudgeVerdict(
      [{ user: { login: 'github-actions[bot]' }, body: `Judge verdict: approved | head_sha: ${sha}` }],
      sha
    ),
    'approved'
  );
  assert.equal(
    parseJudgeVerdict(
      [{ user: { login: 'github-actions[bot]' }, body: `Judge verdict: approved \\| head\\_sha: ${sha}` }],
      sha
    ),
    'approved'
  );
  assert.equal(
    parseJudgeVerdict(
      [
        { user: { login: 'github-actions[bot]' }, body: `Judge verdict: approved \\| head\\_sha: ${sha}` },
        { user: { login: 'github-actions[bot]' }, body: `Judge verdict: needs-human-review \\| head\\_sha: ${sha}` }
      ],
      sha
    ),
    'needs-human-review'
  );
  assert.equal(
    parseJudgeVerdict(
      [{ user: { login: 'someone-else' }, body: `Judge verdict: approved | head_sha: ${sha}` }],
      sha
    ),
    null
  );
});

test('resolvePushToken prefers GH_AW_CI_TRIGGER_TOKEN and falls back cleanly to GH_TOKEN', () => {
  assert.deepEqual(resolvePushToken({ GH_AW_CI_TRIGGER_TOKEN: 'ci-pat', GH_TOKEN: 'ghs-tok' }), {
    token: 'ci-pat',
    isCiTriggerToken: true
  });
  assert.deepEqual(resolvePushToken({ GH_AW_CI_TRIGGER_TOKEN: '  ', GH_TOKEN: 'ghs-tok' }), {
    token: 'ghs-tok',
    isCiTriggerToken: false
  });
  assert.deepEqual(resolvePushToken({}), {
    token: undefined,
    isCiTriggerToken: false
  });
});

test('refresh-maintenance-prs workflow has checks:read and GH_AW_CI_TRIGGER_TOKEN wired safely', () => {
  const workflow = readFileSync(
    join(process.cwd(), '.github/workflows/refresh-maintenance-prs.yml'),
    'utf8'
  );
  assert.ok(workflow.includes('checks: read'));
  assert.ok(workflow.includes('"maintenance/**"'));
  assert.ok(workflow.includes('GH_AW_CI_TRIGGER_TOKEN: ${{ secrets.GH_AW_CI_TRIGGER_TOKEN }}'));
  assert.ok(workflow.includes('persist-credentials: false'));
  assert.ok(!workflow.includes('pull_request_target'));

  const skillPath = join(process.cwd(), '.github/skills/gh-aw-operations/SKILL.md');
  const skill = readFileSync(skillPath, 'utf8');
  assert.match(skill, /^---\nname: gh-aw-operations\ndescription: .+\n---\n/);
  for (const wf of [
    'weekly-context-maintenance',
    'pr-context-judge',
    'issue-context-intake',
    'weekly-context-evaluation'
  ]) {
    const source = readFileSync(join(process.cwd(), `.github/workflows/${wf}.md`), 'utf8');
    assert.ok(source.includes('.github/skills/gh-aw-operations/SKILL.md'), `${wf}.md must load gh-aw-operations`);
  }

  const sharedContextSkill = readFileSync(
    join(process.cwd(), '.github/skills/shared-context/SKILL.md'),
    'utf8'
  );
  assert.match(sharedContextSkill, /^---\nname: shared-context\ndescription:/);
  assert.ok(sharedContextSkill.includes('get_copilot_space'));
  assert.ok(sharedContextSkill.includes('get_file_contents'));

  const corePages = JSON.parse(
    readFileSync(join(process.cwd(), 'docs/space/core-pages.json'), 'utf8')
  ) as { pages: string[]; optionalAnchorPages: string[] };
  for (const page of [...corePages.pages, ...corePages.optionalAnchorPages]) {
    assert.ok(readFileSync(join(process.cwd(), page), 'utf8').length > 0, `Core Space page must exist: ${page}`);
  }
});

test('content-only path guard, review blocking, closing issue extraction, and additive log merge work', () => {
  assert.equal(isContentOnlyContextFile('modified', 'wiki/teams/checkout-team/index.md'), true);
  assert.equal(isContentOnlyContextFile('added', 'raw/context-maintenance/2026-12-07.md'), true);
  assert.equal(isContentOnlyContextFile('modified', 'raw/context-maintenance/2026-12-07.md'), false);
  assert.equal(isContentOnlyContextFile('modified', 'src/cli.ts'), false);

  assert.equal(
    hasBlockingChangesRequested([
      { user: { login: 'alice' }, state: 'CHANGES_REQUESTED' },
      { user: { login: 'alice' }, state: 'APPROVED' }
    ]),
    false
  );
  assert.equal(
    hasBlockingChangesRequested([{ user: { login: 'alice' }, state: 'CHANGES_REQUESTED' }]),
    true
  );

  assert.deepEqual(extractClosingIssueNumbers('Refs #12 and Closes #42 and fixes #42'), [42]);

  const header = '---\nid: log\nkind: log\ntitle: Wiki Change Log\nscope: navigation\nupdated: 2026-12-05\n---\n\n# Wiki Change Log\n\n';
  const baseEntry = '## [2026-12-05] Seed\n\n- Base.\n\n';
  const mainEntry = '## [2026-12-06] Main update\n\n- Main.\n\n';
  const headEntry = '## [2026-12-07] Head update\n\n- Head.\n\n';
  const merged = mergeMaintenanceLog(
    header + baseEntry,
    header.replace('2026-12-05', '2026-12-07') + headEntry + baseEntry,
    header.replace('2026-12-05', '2026-12-06') + mainEntry + baseEntry
  );
  assert.ok(merged.includes('updated: 2026-12-07'));
  assert.ok(merged.includes(headEntry));
  assert.ok(merged.includes(mainEntry));
  assert.ok(merged.includes(baseEntry));
});
