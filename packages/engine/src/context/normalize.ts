import type { PageFacts } from '../contracts';

const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'this', 'that', 'was', 'were', 'have', 'from']);

function cleanText(text?: string): string {
  if (!text) return '';
  return text
    .replace(/\s+/g, ' ')
    .replace(/https?:\S+/g, '')
    .trim();
}

export function normalizePageFacts(raw: Partial<PageFacts> & { url: string; title: string; domain?: string }): PageFacts {
  const text = cleanText(raw.text);
  const tokens = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token && !STOPWORDS.has(token));
  const linkDensity = Number.isFinite(raw.linkDensity) ? Math.min(Math.max(raw.linkDensity!, 0), 1) : 0;
  const tags = raw.tags && raw.tags.length > 0 ? raw.tags : tokens.slice(0, 5);

  return {
    url: raw.url,
    domain: raw.domain ?? new URL(raw.url).hostname.replace(/^www\./, ''),
    title: raw.title,
    h1: raw.h1 ?? raw.title,
    text,
    date: raw.date,
    linkDensity,
    hasCitation: Boolean(raw.hasCitation),
    hasNumbers: Boolean(raw.hasNumbers),
    ui: raw.ui ?? { clickbait: false, infiniteScroll: false, popup: false },
    metrics: raw.metrics ?? { dwellMs: 0, scrollDepth: 0 },
    tags,
    ts: raw.ts ?? Date.now()
  };
}
