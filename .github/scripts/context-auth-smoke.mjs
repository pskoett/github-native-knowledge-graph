const supplied = process.env.TOKEN ?? '';
const token = supplied.trim();
if (!token) throw new Error('COPILOT_API_KEY is empty or missing.');
if (token.length > 1000 || !/^[A-Za-z0-9_]+$/.test(token)) {
  throw new Error('COPILOT_API_KEY must be a raw GitHub token, without a header prefix, Base64 encoding, or embedded whitespace.');
}
const tokenKind = token.startsWith('github_pat_') ? 'fine-grained PAT'
  : token.startsWith('gho_') ? 'OAuth'
  : token.startsWith('ghu_') ? 'GitHub App user token'
  : token.startsWith('ghp_') ? 'classic PAT'
  : 'unrecognized format';
const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
const identity = await fetch('https://api.github.com/user', {
  headers, signal: AbortSignal.timeout(30000)
});
const profile = identity.ok ? await identity.json() : null;
const catalog = await fetch('https://api.githubcopilot.com/models', {
  headers: { ...headers, 'Copilot-Integration-Id': 'agentic-workflows', 'X-GitHub-Api-Version': '2026-07-01' },
  signal: AbortSignal.timeout(30000)
});
const models = catalog.ok ? await catalog.json() : null;
const inference = await fetch('https://api.githubcopilot.com/responses', {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json', 'Copilot-Integration-Id': 'agentic-workflows' },
  body: JSON.stringify({
    model: 'gpt-6.2-sol',
    input: 'Reply with only the result of 2 + 2.',
    reasoning: { effort: 'medium' },
    max_output_tokens: 256
  }),
  signal: AbortSignal.timeout(60000)
});
const result = inference.ok ? await inference.json() : null;
const output = result?.output?.flatMap(item => item.content ?? [])
  .filter(item => item.type === 'output_text').map(item => item.text).join('').trim();
const diagnostic = {
  tokenKind,
  surroundingWhitespaceRemoved: supplied !== token,
  githubIdentityStatus: identity.status,
  githubLogin: profile?.login ?? null,
  modelCatalogStatus: catalog.status,
  modelAdvertised: models ? (models.data ?? models.models ?? []).some(model => model.id === 'gpt-6.2-sol') : null,
  inferenceStatus: inference.status,
  correctAnswer: output === '4'
};
console.log(JSON.stringify(diagnostic, null, 2));
if (!identity.ok || !inference.ok || output !== '4') {
  throw new Error('Authentication/inference smoke test did not pass; inspect the non-secret status log.');
}
