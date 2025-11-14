export type RawPageSnapshot = {
  url: string;
  domain: string;
  title: string;
  h1?: string;
  text: string;
  date?: string;
  linkDensity: number;
  hasCitation: boolean;
  hasNumbers: boolean;
  ui: {
    clickbait: boolean;
    infiniteScroll: boolean;
    popup: boolean;
  };
  tags: string[];
};

const CLICKBAIT_RE = /(衝撃|驚愕|ヤバい|最強|地獄|天才|必見|!!)/;

export function extractDomSnapshot(): RawPageSnapshot {
  const url = location.href;
  const domain = location.hostname.replace(/^www\./, '');
  const title = document.title || 'Untitled';
  const h1 = document.querySelector('h1')?.textContent?.trim();
  const text = (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 8000);
  const date =
    document.querySelector('time')?.getAttribute('datetime') ||
    document.querySelector('[itemprop="datePublished"]')?.getAttribute('content') ||
    undefined;
  const linkDensity = computeLinkDensity();
  const hasCitation = /(出典|参考|doi|http)/i.test(text);
  const hasNumbers = /\d+%|\d{4}/.test(text);
  const ui = {
    clickbait: CLICKBAIT_RE.test(title),
    infiniteScroll: Boolean(document.querySelector('[data-infinite-scroll], .infinite-scroll')),
    popup: Boolean(document.querySelector('[class*="popup"], [class*="modal"]'))
  };
  const tags = collectTags(h1, text);
  return {
    url,
    domain,
    title,
    h1,
    text,
    date,
    linkDensity,
    hasCitation,
    hasNumbers,
    ui,
    tags
  };
}

function computeLinkDensity(): number {
  const links = document.querySelectorAll('a').length;
  const textLength = (document.body?.innerText || '').split(/\s+/).length;
  if (!textLength) return 0;
  return Math.min(1, links / textLength);
}

function collectTags(h1?: string | null, text?: string): string[] {
  const keywordsMeta = document.querySelector('meta[name="keywords"], meta[name="news_keywords"]')?.getAttribute('content');
  const keywords = keywordsMeta ? keywordsMeta.split(',').map((k) => k.trim()) : [];
  const titleTokens = (h1 || '').split(/\s|、|,|・/).filter((token) => token.length > 2);
  const textTokens = (text || '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 3)
    .slice(0, 5);
  return Array.from(new Set([...keywords, ...titleTokens, ...textTokens])).slice(0, 6);
}
