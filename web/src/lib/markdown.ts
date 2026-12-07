export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'strong'; value: string }
  | { type: 'em'; value: string }
  | { type: 'code'; value: string }
  | { type: 'wikilink'; target: string; label: string }
  | { type: 'link'; href: string; label: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; tokens: InlineToken[] }
  | { type: 'paragraph'; tokens: InlineToken[] }
  | { type: 'list'; ordered: boolean; items: InlineToken[][] }
  | { type: 'table'; headers: InlineToken[][]; rows: InlineToken[][][] }
  | { type: 'code'; language: string; content: string }
  | { type: 'blockquote'; tokens: InlineToken[] }
  | { type: 'hr' };

export interface ParsedWikiMarkdown {
  frontmatter: Record<string, string>;
  blocks: MarkdownBlock[];
}

export function stripFrontmatter(markdown: string): {
  frontmatter: Record<string, string>;
  body: string;
} {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { frontmatter: {}, body: normalized };
  }
  const end = normalized.indexOf('\n---\n', 4);
  if (end === -1) {
    return { frontmatter: {}, body: normalized };
  }
  const rawFm = normalized.slice(4, end);
  const frontmatter: Record<string, string> = {};
  for (const line of rawFm.split('\n')) {
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1];
    const value = match[2].trim().replace(/^["']|["']$/g, '');
    if (value) frontmatter[key] = value;
  }
  return { frontmatter, body: normalized.slice(end + 5) };
}

export function isSafeExternalHref(href: string): boolean {
  try {
    const parsed = new URL(href);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseInlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern =
    /\[\[([^\]]+)\]\]|\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) {
      const raw = match[1].trim();
      const pipe = raw.indexOf('|');
      const target = (pipe >= 0 ? raw.slice(0, pipe) : raw).trim();
      const label = (pipe >= 0 ? raw.slice(pipe + 1) : raw).trim();
      tokens.push({ type: 'wikilink', target, label: label || target });
    } else if (match[2] !== undefined && match[3] !== undefined) {
      tokens.push({ type: 'link', label: match[2], href: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'code', value: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'strong', value: match[5] });
    } else if (match[6] !== undefined) {
      tokens.push({ type: 'em', value: match[6] });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed);
}

export function parseWikiMarkdown(markdown: string): ParsedWikiMarkdown {
  const { frontmatter, body } = stripFrontmatter(markdown);
  const lines = body.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', language, content: codeLines.join('\n') });
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (heading) {
      const level = heading[1].length as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level, tokens: parseInlineTokens(heading[2].trim()) });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', tokens: parseInlineTokens(quoteLines.join(' ')) });
      continue;
    }

    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line).map(parseInlineTokens);
      i += 2;
      const rows: InlineToken[][][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]).map(parseInlineTokens));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    const unorderedMatch = /^[-*+]\s+(.+)$/.exec(trimmed);
    const orderedMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (unorderedMatch || orderedMatch) {
      const ordered = Boolean(orderedMatch);
      const itemPattern = ordered ? /^\d+\.\s+(.+)$/ : /^[-*+]\s+(.+)$/;
      const items: InlineToken[][] = [];
      while (i < lines.length) {
        const current = lines[i].trim();
        const match = itemPattern.exec(current);
        if (!match) break;
        const parts = [match[1]];
        i += 1;
        while (
          i < lines.length &&
          lines[i].trim() !== '' &&
          /^\s{2,}/.test(lines[i]) &&
          !itemPattern.test(lines[i].trim())
        ) {
          parts.push(lines[i].trim());
          i += 1;
        }
        items.push(parseInlineTokens(parts.join(' ')));
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'paragraph', tokens: parseInlineTokens(paragraphLines.join(' ')) });
  }

  return { frontmatter, blocks };
}

function normalizePageTarget(target: string): string {
  return target
    .split('#')[0]
    .replace(/^wiki\//, '')
    .replace(/\.md$/, '')
    .replace(/\/+$/, '');
}

/**
 * Resolves a `[[wikilink]]` or relative Markdown `.md` link from `currentPath`
 * to a graph node id, if it exists in the indexed graph.
 */
export function resolveWikiLinkTarget(
  target: string,
  currentPath: string,
  nodes: { id: string; pageKey: string; title: string }[]
): string | null {
  if (!target || isSafeExternalHref(target)) return null;
  const cleaned = target.split('#')[0].trim();
  if (!cleaned) return null;

  let candidate = cleaned;
  if (cleaned.startsWith('./') || cleaned.startsWith('../') || cleaned.endsWith('.md')) {
    const baseParts = currentPath.replace(/^wiki\//, '').split('/');
    baseParts.pop();
    const relParts = cleaned.split('/');
    const stack = [...baseParts];
    for (const part of relParts) {
      if (!part || part === '.') continue;
      if (part === '..') stack.pop();
      else stack.push(part);
    }
    candidate = stack.join('/');
  }

  const normalized = normalizePageTarget(candidate);
  const direct = nodes.find(
    (node) =>
      node.id === cleaned ||
      node.pageKey === normalized ||
      node.pageKey === `${normalized}/index` ||
      normalizePageTarget(node.pageKey) === normalized
  );
  if (direct) return direct.id;

  const lower = normalized.toLowerCase();
  const byTitle = nodes.find((node) => node.title.toLowerCase() === lower);
  return byTitle?.id ?? null;
}
