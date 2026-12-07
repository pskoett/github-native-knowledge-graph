import { basename } from 'node:path';

export type FrontmatterAttributes = Record<string, unknown>;

export interface ParsedFrontmatter {
  attributes: FrontmatterAttributes;
  body: string;
}

function parseScalar(rawValue: string): unknown {
  const value = rawValue.trim();
  if (!value.length) return '';
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function parseArray(rawValue: string): unknown[] {
  const inner = rawValue.slice(1, -1).trim();
  if (!inner.length) return [];
  return inner
    .split(',')
    .map((entry) => parseScalar(entry))
    .filter((entry) => entry !== '');
}

function parseFrontmatterValue(rawValue: string): unknown {
  const value = rawValue.trim();
  if (value.startsWith('[') && value.endsWith(']')) {
    return parseArray(value);
  }
  return parseScalar(value);
}

function parseStrictScalar(rawValue: string, key: string): string {
  const raw = rawValue.trim();
  let value: unknown;
  if (raw.startsWith('"')) {
    const match = raw.match(/^("(?:[^"\\]|\\.)*")\s*(?:#.*)?$/);
    if (!match) throw new Error(`Invalid quoted ${key}.`);
    value = JSON.parse(match[1]);
  } else if (raw.startsWith("'")) {
    const match = raw.match(/^'((?:[^']|'')*)'\s*(?:#.*)?$/);
    if (!match) throw new Error(`Invalid quoted ${key}.`);
    value = match[1].replaceAll("''", "'");
  } else {
    const unquoted = raw.startsWith('#') ? '' : raw.replace(/\s+#.*$/, '').trim();
    if (/^[>|[{]/.test(unquoted) || /^(?:null|~|true|false|[-+]?\d+(?:\.\d+)?)$/i.test(unquoted)) {
      throw new Error(`${key} must be a single-line string.`);
    }
    value = unquoted;
  }
  if (typeof value !== 'string' || /[\r\n]/.test(value)) {
    throw new Error(`${key} must be a single-line string.`);
  }
  return value;
}

export function parseFrontmatter(markdown: string, strictKeys: readonly string[] = []): ParsedFrontmatter {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { attributes: {}, body: normalized };
  }

  const delimiterIndex = normalized.indexOf('\n---\n', 4);
  const endIndex = delimiterIndex === -1 && normalized.endsWith('\n---')
    ? normalized.length - 4
    : delimiterIndex;
  if (endIndex === -1) {
    if (strictKeys.length) throw new Error('Unterminated frontmatter.');
    return { attributes: {}, body: normalized };
  }

  const rawFrontmatter = normalized.slice(4, endIndex);
  const body = normalized.slice(endIndex + 5);
  const attributes: FrontmatterAttributes = {};

  const lines = rawFrontmatter.split('\n');
  let activeListKey: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (activeListKey && /^\s*-\s+/.test(line)) {
      const itemText = line.replace(/^\s*-\s+/, '').trim();
      const existing = attributes[activeListKey];
      if (Array.isArray(existing) && itemText.length > 0) {
        existing.push(parseScalar(itemText));
      }
      continue;
    }

    activeListKey = null;
    const separatorIndex = trimmed.indexOf(':');
    if (separatorIndex === -1) continue;
    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1);
    if (strictKeys.includes(key)) {
      if (Object.hasOwn(attributes, key)) throw new Error(`Duplicate ${key}.`);
      attributes[key] = parseStrictScalar(value, key);
    } else if (value.trim() === '') {
      attributes[key] = [];
      activeListKey = key;
    } else {
      attributes[key] = parseFrontmatterValue(value);
    }
  }

  return { attributes, body };
}

export function firstHeading(markdown: string, fallbackPath = ''): string {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const match = normalized.match(/^#\s+(.+)$/m);
  if (match) return match[1].trim();
  return basename(fallbackPath, '.md');
}

export function firstParagraph(markdown: string): string {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const paragraphs = normalized
    .split('\n\n')
    .map((entry) => entry.replace(/\n/g, ' ').trim())
    .filter(Boolean)
    .filter((entry) => !entry.startsWith('#'));
  return paragraphs[0] ?? '';
}
