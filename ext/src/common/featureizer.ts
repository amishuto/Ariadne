import type { PageContext, PageFacts, SessionEvents, TextFeatures } from './types';

const RECOMMENDATION_LABELS = [/おすすめ/i, /for you/i, /関連/i];
const CITATION_SUFFIX = /\.(pdf|gov|edu)$/i;
const ALGO_PARAMS = /(utm_|si=|algo=)/i;
const EMOTION_WORDS = ['衝撃', '驚愕', 'shock', 'angry', 'fear', 'panic', 'urgent'];
const PERSUASION_WORDS = ['今すぐ', '限定', 'fear', 'enemy', 'secret', 'deny'];
const SUPPORT_WORDS = ['賛成', '支持', '推進', 'benefit', 'support', 'advocate'];
const CRITIC_WORDS = ['反対', '批判', '懸念', 'oppose', 'concern', 'risk'];
const ANTI_JA = ['批判', '懸念', '問題点', 'デメリット', '反対', 'リスク', '異論'];
const ANTI_EN = ['criticism', 'concerns', 'risks', 'downsides', 'counterarguments'];
const PRO_JA = ['メリット', '利点', '効果', '支持', '根拠'];
const PRO_EN = ['benefits', 'supporting evidence', 'advantages', 'support'];

const STOPWORDS_EN = new Set([
  'the',
  'and',
  'for',
  'with',
  'this',
  'that',
  'was',
  'were',
  'have',
  'from',
  'of',
  'in',
  'to',
  'a',
  'an',
  'on',
  'や',
  'の',
  'こと',
  'ため',
  'これ',
  'それ',
  'には',
  'など',
  'そして',
  'また',
  'よう',
  'いる',
  'する'
]);

const STOPWORDS_JA = new Set([
  'これ',
  'それ',
  'あれ',
  'こと',
  'もの',
  'ため',
  'よう',
  'ので',
  'から',
  'そして',
  'また',
  'ここ',
  'そこ',
  'では',
  'には'
]);

export function collectPageFacts(): PageFacts {
  const url = location.href;
  const domain = location.hostname;
  const tld = domain.split('.').pop() ?? '';
  const title = document.title ?? '';
  const hasInfiniteScroll = Boolean(document.querySelector('[data-infinite-scroll], .infinite-scroll'));
  const recBlockCount = countRecommendationBlocks();
  const extScriptVendors = Array.from(document.querySelectorAll('script[src]'))
    .map((el) => el.getAttribute('src') || '')
    .filter((src) => /(recommend|analytics|personalize)/i.test(src))
    .slice(0, 10);
  const headings = {
    h1: document.querySelectorAll('h1').length,
    h2: document.querySelectorAll('h2').length,
    h3: document.querySelectorAll('h3').length
  };
  const links = Array.from(document.querySelectorAll('a[href]'));
  const linkStats = {
    total: links.length,
    external: links.filter((a) => !a.href.includes(domain)).length,
    citations: links.filter((a) => CITATION_SUFFIX.test(a.href)).length,
    internal: links.filter((a) => a.href.includes(domain)).length,
    numeric: links.filter((a) => /\d/.test(a.textContent ?? '')).length
  };
  const textSample = extractBodyText();
  const numericTokenCount = (textSample.match(/\b\d+(\.\d+)?%?/g) || []).length;
  const quoteLikeCount = (textSample.match(/[「」"'《》]/g) || []).length;
  const emphasisMarks = (textSample.match(/[!！?？]/g) || []).length;
  const namedEntities = extractNamedEntities(aggregateHeadings(title), textSample).slice(0, 12);
  const yearCandidates = Array.from(new Set((textSample.match(/\b(19|20)\d{2}\b/g) || []).map((y) => Number(y))));
  return {
    url,
    domain,
    tld,
    title,
    lang: document.documentElement.lang || undefined,
    hasInfiniteScroll,
    recBlockCount,
    extScriptVendors,
    headings,
    linkStats,
    textSample,
    numericTokenCount,
    quoteLikeCount,
    emphasisMarks,
    namedEntities,
    yearCandidates
  };
}

function countRecommendationBlocks(): number {
  let total = 0;
  const nodes = document.querySelectorAll('*');
  RECOMMENDATION_LABELS.forEach((regex) => {
    total += Array.from(nodes).filter((el) => regex.test(el.textContent || '')).length;
  });
  return Math.min(total, 20);
}

export function extractTextFeatures(pf: PageFacts): TextFeatures {
  const tokens = tokenize(pf.textSample);
  const topicTokens = rake(pf.textSample, tokens);
  const polarity = sentiment(tokens);
  const arousalCue = clamp(countMatches(tokens, EMOTION_WORDS) / Math.max(tokens.length, 1));
  const certaintyCue = clamp((pf.numericTokenCount + pf.quoteLikeCount) / 80);
  const modalityAssertive = clamp(pf.quoteLikeCount / Math.max(pf.textSample.length / 500, 1));
  const stanceProxy =
    stanceScore(tokens) || stanceLexiconScore(pf.textSample, pf.lang?.startsWith('ja') ? 'ja' : 'en');
  const persuasionCue = clamp(countMatches(tokens, PERSUASION_WORDS) / Math.max(tokens.length, 1));
  return {
    topicTokens,
    polarity,
    arousalCue,
    certaintyCue,
    modalityAssertive,
    stanceProxy,
    persuasionCue,
    namedEntities: pf.namedEntities,
    yearCandidates: pf.yearCandidates
  };
}

export function deriveSessionEvents(): SessionEvents {
  return {
    dwellMs: performance.now(),
    activeMs: performance.now(),
    scrollStops: 0,
    scrollSpeedVar: 0,
    tabSwitches: 0,
    findQueries: 0,
    clicks: { total: 0, source: 0, recommended: 0, citation: 0, external: 0 },
    nextHop: 'internal'
  };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function sentiment(tokens: string[]): number {
  const positive = ['good', 'benefit', '改善'];
  const negative = ['bad', '危機', 'worst'];
  const pos = countMatches(tokens, positive);
  const neg = countMatches(tokens, negative);
  if (pos + neg === 0) return 0;
  return clamp((pos - neg) / (pos + neg));
}

function countMatches(tokens: string[], lexicon: string[]): number {
  const set = new Set(lexicon);
  return tokens.filter((tok) => set.has(tok)).length;
}

export function hasAlgorithmicParams(url: string): boolean {
  return ALGO_PARAMS.test(url);
}

function clamp(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}

function extractBodyText(): string {
  return extractBodyTextFromDoc(document);
}

function extractBodyTextFromDoc(doc: Document): string {
  const main = doc.querySelector('article, main, [role="main"]');
  const text = (main?.textContent || doc.body?.innerText || '').replace(/\s+/g, ' ');
  return text.slice(0, 6000);
}

function extractMainText(options?: { doc?: Document; maxChars?: number }): string {
  const base = extractBodyTextFromDoc(options?.doc ?? document);
  if (options?.maxChars) return base.slice(0, options.maxChars);
  return base;
}

function aggregateHeadings(title: string): string {
  const parts = [title];
  document.querySelectorAll('h1, h2').forEach((node) => {
    if (node.textContent) parts.push(node.textContent);
  });
  return parts.join(' ');
}

function extractNamedEntities(headerText: string, body: string): string[] {
  const entities = new Set<string>();
  const regex = /[A-Z][a-z]+(?:\s[A-Z][a-z]+)*/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(headerText)) !== null) {
    entities.add(match[0]);
  }
  const quoteRegex = /[「《](.+?)[」》]/g;
  while ((match = quoteRegex.exec(body)) !== null) {
    if (match[1].length >= 2) entities.add(match[1]);
  }
  return Array.from(entities);
}

function rake(text: string, tokens: string[]): string[] {
  const phrases: string[][] = [];
  let current: string[] = [];
  text
    .toLowerCase()
    .split(/[^a-zA-Z0-9\u3040-\u30ff\u4e00-\u9faf]+/)
    .forEach((word) => {
      if (!word || STOPWORDS_EN.has(word)) {
        if (current.length) {
          phrases.push(current);
          current = [];
        }
      } else {
        current.push(word);
      }
    });
  if (current.length) phrases.push(current);
  const freq = new Map<string, number>();
  const degree = new Map<string, number>();
  phrases.forEach((phrase) => {
    const unique = new Set(phrase);
    const deg = phrase.length;
    unique.forEach((word) => {
      freq.set(word, (freq.get(word) ?? 0) + 1);
      degree.set(word, (degree.get(word) ?? 0) + deg);
    });
  });
  const scores = phrases.map((phrase) => {
    let score = 0;
    phrase.forEach((word) => {
      const f = freq.get(word) ?? 1;
      const d = degree.get(word) ?? 0;
      score += d / f;
    });
    return { phrase: phrase.join(' '), score };
  });
  return scores
    .sort((a, b) => b.score - a.score)
    .map((s) => s.phrase)
    .concat(tokens.slice(0, 5))
    .filter(Boolean)
    .slice(0, 10);
}

function stanceScore(tokens: string[]): number {
  const support = countMatches(tokens, SUPPORT_WORDS);
  const critic = countMatches(tokens, CRITIC_WORDS);
  if (support + critic === 0) return 0;
  return clamp((support - critic) / (support + critic));
}

export function stanceLexiconScore(text: string, lang: 'ja' | 'en'): number {
  const positive = lang === 'ja' ? [/支持/g, /推進/g, /賛成/g, /有効/g] : [/support/g, /benefit/g, /effective/g, /\bpro\b/g];
  const negative =
    lang === 'ja'
      ? [/批判/g, /反対/g, /懸念/g, /危険/g, /問題/g]
      : [/criticis/g, /oppose/g, /concern/g, /risk/g, /problem/g];
  const score = regexCount(text, positive) - regexCount(text, negative);
  return Math.max(-1, Math.min(1, score));
}

function regexCount(text: string, regs: RegExp[]): number {
  return regs.reduce((acc, reg) => acc + (text.match(reg)?.length ?? 0), 0);
}

export function buildContextFromDOM(doc: Document = document): PageContext {
  const title = pick(
    metaContent(doc, 'property', 'og:title'),
    metaContent(doc, 'name', 'twitter:title'),
    textContent(doc, 'h1'),
    doc.title
  );
  const desc = pick(
    metaContent(doc, 'name', 'description'),
    metaContent(doc, 'property', 'og:description'),
    textContent(doc, '[role="main"] p')
  );
  const keywordsMeta = metaContent(doc, 'name', 'keywords') || '';
  const keywords = keywordsMeta
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const jsonldEntries = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))
    .map((node) => safeParse(node.textContent || ''))
    .filter(
      (obj) => obj && obj['@type'] && /Article|NewsArticle/i.test(Array.isArray(obj['@type']) ? obj['@type'][0] : obj['@type'])
    );
  const jl = jsonldEntries[0] || {};
  const headline = jl.headline || jl.name;
  const aboutList = []
    .concat(jl.about ?? [])
    .concat(jl.keywords ?? [])
    .map((item: unknown) => (typeof item === 'string' ? item : ''));
  const canonical = attr(doc, 'link[rel=canonical]', 'href') || location.href;
  const main = extractMainText({ doc, maxChars: 8000 });
  const combined = [title, desc, main].filter(Boolean).join('\n');
  const { lang, tokens, phrases } = extractKeyphrasesJPEN(combined);
  const entities = extractEntitiesHeuristic(title ?? '', main);
  const dedupedTokens = dedupe([...phrases, ...keywords]);
  const dedupedEntities = dedupe([...aboutList, ...entities]);
  const doi = findFirstDOI(doc);
  return {
    title: (headline || title || '').trim(),
    desc: desc?.trim(),
    canonical,
    tokens: dedupedTokens.slice(0, 10),
    entities: dedupedEntities.slice(0, 10),
    lang,
    doi
  };
}

export type SearchSeed = {
  base: string;
  lang: 'ja' | 'en';
  stance: number;
  domain: string;
  doi?: string | null;
  terms: string[];
};

export function buildAltQueries(seed: SearchSeed): string[] {
  const base = seed.base?.trim() || 'context';
  const lang = seed.lang ?? 'en';
  const stance = seed.stance ?? 0;
  const focusTerms = stance >= 0 ? (lang === 'ja' ? ANTI_JA : ANTI_EN) : lang === 'ja' ? PRO_JA : PRO_EN;
  const queryTail = focusTerms.join(' OR ');
  const excluded = seed.domain ? ` -site:${seed.domain}` : '';
  const recency = '&tbm=nws&tbs=qdr:w';
  return [
    `https://www.google.com/search?q=${encodeURIComponent(`${base} (${queryTail})${excluded}`)}${recency}`,
    `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(base)}`,
    `https://www.google.com/search?q=${encodeURIComponent(`${base} site:note.com OR site:medium.com (${queryTail})${excluded}`)}`
  ];
}

export function buildEvidenceLinks(seed: SearchSeed): string[] {
  const base = seed.base?.trim() || 'context';
  const links = [
    `https://www.google.com/search?q=${encodeURIComponent(`${base} site:doi.org OR site:arxiv.org filetype:pdf`)}`,
    `https://www.google.com/search?q=${encodeURIComponent(`${base} site:.gov OR site:.edu OR site:*.go.jp`)}`,
    `https://ourworldindata.org/search?q=${encodeURIComponent(base)}`
  ];
  if (seed.doi) {
    links.unshift(`https://doi.org/${seed.doi}`);
  }
  return links;
}

function metaContent(doc: Document, attrName: 'name' | 'property', value: string): string | null {
  return doc.querySelector(`meta[${attrName}="${value}"]`)?.getAttribute('content') || null;
}

function attr(doc: Document, selector: string, attribute: string): string | null {
  return doc.querySelector(selector)?.getAttribute(attribute) || null;
}

function textContent(doc: Document, selector: string): string | null {
  return doc.querySelector(selector)?.textContent?.trim() || null;
}

function pick(...values: Array<string | null | undefined>): string | null {
  for (const val of values) {
    if (val && val.trim()) return val;
  }
  return null;
}

function safeParse(payload: string): Record<string, any> | null {
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

function dedupe<T>(list: T[]): T[] {
  const set = new Set<T>();
  const result: T[] = [];
  list.forEach((item) => {
    if (item && !set.has(item)) {
      set.add(item);
      result.push(item);
    }
  });
  return result;
}

function detectLang(text: string): 'ja' | 'en' {
  return /[\u3040-\u30ff\u4e00-\u9faf]/.test(text) ? 'ja' : 'en';
}

function extractKeyphrasesJPEN(text: string) {
  const lang = detectLang(text);
  const tokens = lang === 'ja' ? tokenizeJa(text) : tokenizeEn(text);
  const phrases = buildPhrases(tokens, lang);
  return { lang, tokens, phrases };
}

function tokenizeEn(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((tok) => tok.length > 2 && !STOPWORDS_EN.has(tok));
}

function tokenizeJa(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
    return Array.from(segmenter.segment(text))
      .map((seg) => seg.segment.trim())
      .filter((tok) => tok.length > 1 && !STOPWORDS_JA.has(tok));
  }
  return text
    .split(/[\s、。]+/)
    .map((t) => t.trim())
    .filter((tok) => tok.length > 1 && !STOPWORDS_JA.has(tok));
}

function buildPhrases(tokens: string[], lang: 'ja' | 'en'): string[] {
  if (lang === 'en') return tokens;
  const phrases: string[] = [];
  let buffer: string[] = [];
  tokens.forEach((token) => {
    if (token.length <= 1) {
      if (buffer.length) {
        phrases.push(buffer.join(''));
        buffer = [];
      }
    } else {
      buffer.push(token);
    }
  });
  if (buffer.length) phrases.push(buffer.join(''));
  return phrases;
}

function extractEntitiesHeuristic(title: string, body: string): string[] {
  const entities = new Set<string>();
  const enMatches = title.match(/[A-Z][a-z]+(?:\s[A-Z][a-z]+)*/g) || [];
  enMatches.forEach((m) => entities.add(m));
  const katakanaMatches = body.match(/[ァ-ヴー]{3,}/g) || [];
  katakanaMatches.forEach((m) => entities.add(m));
  const kanjiMatches = body.match(/[一-龥]{2,}(?:問題|計画|協定|市場|政策|委員会)/g) || [];
  kanjiMatches?.forEach((m) => entities.add(m));
  return Array.from(entities);
}

function findFirstDOI(doc: Document): string | null {
  const anchor = doc.querySelector('a[href*="doi.org/"]');
  if (anchor) {
    const match = anchor.getAttribute('href')?.match(/doi\.org\/(.+)$/);
    if (match) return match[1];
  }
  const text = doc.body?.innerText || '';
  const regex = /10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i;
  const found = text.match(regex);
  return found ? found[0] : null;
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
