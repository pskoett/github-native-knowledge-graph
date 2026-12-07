import type { GraphProjection, WikiPage } from './types';

const BASE_URL = import.meta.env.BASE_URL;

export interface SiteConfig {
  eyebrow: string;
  title: string;
  description: string;
  repository: string;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  eyebrow: 'Shared Context',
  title: 'Knowledge Graph',
  description: 'Interactive organizational knowledge graph generated from versioned Markdown shared context.',
  repository: (import.meta.env.VITE_GITHUB_REPOSITORY as string | undefined)?.trim() ?? ''
};

function encodeStaticPageId(id: string): string {
  const bytes = new TextEncoder().encode(id);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export function getGraph(signal?: AbortSignal): Promise<GraphProjection> {
  return getJson(`${BASE_URL}data/graph.json`, signal);
}

export function getPage(id: string, signal?: AbortSignal): Promise<WikiPage> {
  return getJson(`${BASE_URL}data/pages/${encodeStaticPageId(id)}.json`, signal);
}

export async function getSiteConfig(signal?: AbortSignal): Promise<SiteConfig> {
  try {
    const remote = await getJson<Partial<SiteConfig>>(`${BASE_URL}data/site.json`, signal);
    return {
      eyebrow: remote.eyebrow?.trim() || DEFAULT_SITE_CONFIG.eyebrow,
      title: remote.title?.trim() || DEFAULT_SITE_CONFIG.title,
      description: remote.description?.trim() || DEFAULT_SITE_CONFIG.description,
      repository: remote.repository?.trim() || DEFAULT_SITE_CONFIG.repository
    };
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}
