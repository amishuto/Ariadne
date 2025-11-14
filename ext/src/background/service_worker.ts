import { computeBreakdown, computeLensPoint, computeScores } from '../common/scorer';
import { buildAltQueries, buildEvidenceLinks, type SearchSeed } from '../common/featureizer';
import type {
  FeatureBaselines,
  HistoryWindow,
  HudReason,
  HudStatePayload,
  Lens,
  PageContext,
  PageFacts,
  ReadLaterItem,
  SessionEvents,
  ActionLinks,
  SlrcBlock,
  TextFeatures,
  Thresholds,
  Scores
} from '../common/types';
import { updateHistory } from './history';
import { applyIconState, deriveStateColor, defaultThresholds } from '../common/icon';

const DEFAULT_HISTORY: HistoryWindow = {
  domainProbs: {},
  topicClusters: [1],
  rollingStance: [],
  recentSimilarities: [],
  sourceProbs: {},
  sessionSplits: 0,
  selfInitiated: 1,
  recommended: 1,
  autoNext: 0
};

let lastPageMeta: { url: string; title: string; summary: string[] } | null = null;
const LENSES: Lens[] = ['epistemic', 'bubble', 'discovery'];

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'PAGE_FACTS_COLLECTED') {
    void handlePageFacts(
      message.payload as { facts: PageFacts; text: TextFeatures; events: SessionEvents; context: PageContext }
    );
    sendResponse({ ok: true });
  }
  if (message?.type === 'HUD_ACTION') {
    void handleHudAction(message.action);
  }
  if (message?.type === 'HUD_WEIGHT_TWEAK') {
    void saveHudWeight(message.key, message.value);
  }
  if (message?.type === 'OPEN_LINK') {
    chrome.tabs.create({ url: message.url }).catch(() => undefined);
  }
  if (message?.type === 'CC_OPEN_URLS') {
    openUrls(message.urls as string[] | undefined)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === 'CC_SAVE_LATER') {
    saveReadLater(message.meta as Partial<ReadLaterItem> | undefined)
      .then((saved) => sendResponse({ ok: saved }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === 'HUD_LENS_SET') {
    void chrome.storage.local.set({ 'cc:lensChoice': message.lens as Lens });
  }
});

async function handlePageFacts(payload: {
  facts: PageFacts;
  text: TextFeatures;
  events: SessionEvents;
  context: PageContext;
}) {
  const historyWindow = await updateHistory(payload.facts, payload.text, payload.events);
  const hist = historyWindow ?? DEFAULT_HISTORY;
  const scores = computeScores(payload.facts, payload.text, payload.events, hist);
  const baselines = await updateFeatureBaselines({
    citations: payload.facts.linkStats.citations,
    recBlocks: payload.facts.recBlockCount,
    similarity: median(hist.recentSimilarities),
    bubble: scores.bubble,
    evidence: 1 - scores.evidenceThin
  });
  const reasons = computeBreakdown(payload.facts, payload.text, hist, scores, baselines);
  const lensPoints = Object.fromEntries(
    LENSES.map((lens) => [lens, computeLensPoint(payload.facts, payload.text, payload.events, hist, lens, scores.evidenceThin)])
  ) as Record<Lens, { x: number; y: number }>;
  const metrics = await updateMetricHistory(scores, lensPoints);
  const storedLens = ((await chrome.storage.local.get('cc:lensChoice'))['cc:lensChoice'] as Lens) ?? 'epistemic';
  const actionLinks = buildActionPayload(payload.context, payload.facts, payload.text);
  await chrome.storage.local.set({ 'cc:lastQueries': actionLinks });
  const slrc = buildSlrcBlock(scores, payload.facts, reasons);
  const hudPayload: HudStatePayload = {
    scores,
    hint: slrc.state,
    slrc,
    reasons,
    lensPaths: metrics.paths,
    historyStrips: metrics.strips,
    activeLens: storedLens,
    actionLinks,
    linkContext: {
      domain: payload.facts.domain,
      topicTokens: payload.text.topicTokens,
      namedEntities: payload.text.namedEntities,
      stance: payload.text.stanceProxy
    }
  };
  lastPageMeta = {
    url: payload.facts.url,
    title: payload.facts.title,
    summary: buildSummary(payload.facts.textSample || payload.text.topicTokens.join(' '))
  };
  await chrome.storage.local.set({
    'cc:lastSnapshot': { updatedAt: Date.now(), scores },
    'cc:history': historyWindow,
    'cc:hudState': hudPayload,
    'cc:lensChoice': storedLens
  });
  await broadcastHudState(hudPayload);
  const thresholds = ((await chrome.storage.local.get('cc:thresholds'))['cc:thresholds'] as Thresholds) ?? defaultThresholds;
  const iconState = deriveStateColor(scores, thresholds);
  await applyIconState(iconState);
}

async function handleHudAction(action: 'counter' | 'evidence' | 'later') {
  if (action === 'later' && lastPageMeta) {
    await saveReadLater();
  }
  // counter/evidence handled in HUD via OPEN_LINK message
}

function buildSummary(text: string): string[] {
  return text
    .split(/[。.!?]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
}

type MetricHistoryStore = {
  paths: Record<Lens, Array<{ x: number; y: number }>>;
  strips: {
    evidence: number[];
    curation: number[];
    novelty: number[];
    diversity: number[];
  };
};

async function updateMetricHistory(
  scores: Scores,
  lensPoints: Record<Lens, { x: number; y: number }>
): Promise<MetricHistoryStore> {
  const key = 'cc:metricHistory';
  const data = (await chrome.storage.local.get(key))[key] as MetricHistoryStore | undefined;
  const store: MetricHistoryStore =
    data ?? {
      paths: { epistemic: [], bubble: [], discovery: [] },
      strips: { evidence: [], curation: [], novelty: [], diversity: [] }
    };
  if (!store.paths) {
    store.paths = { epistemic: [], bubble: [], discovery: [] };
  }
  if (!store.strips) {
    store.strips = { evidence: [], curation: [], novelty: [], diversity: [] };
  }
  LENSES.forEach((lens) => {
    store.paths[lens] = store.paths[lens] ?? [];
    store.paths[lens].unshift(lensPoints[lens]);
    if (store.paths[lens].length > 12) store.paths[lens].length = 12;
  });
  store.strips.evidence.unshift(1 - scores.evidenceThin);
  store.strips.curation.unshift(lensPoints.epistemic.y);
  const noveltyPoint = lensPoints.discovery.y;
  store.strips.novelty.unshift(noveltyPoint);
  store.strips.diversity.unshift(scores.diversity);
  ['evidence', 'curation', 'novelty', 'diversity'].forEach((keyStrip) => {
    const arr = store.strips[keyStrip as keyof MetricHistoryStore['strips']];
    if (arr.length > 12) arr.length = 12;
  });
  await chrome.storage.local.set({ [key]: store });
  return store;
}

async function saveHudWeight(key: string, value: number) {
  const stored = await chrome.storage.local.get('cc:weights');
  const weights = stored['cc:weights'] ?? {};
  weights[key] = value;
  await chrome.storage.local.set({ 'cc:weights': weights });
}

async function broadcastHudState(payload: HudStatePayload) {
  try {
    await chrome.runtime.sendMessage({ type: 'SCORES_UPDATED', payload });
  } catch (err) {
    // ignored; content scripts may not be ready
  }
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map((tab) =>
      tab.id
        ? chrome.tabs.sendMessage(tab.id, { type: 'SCORES_UPDATED', payload }).catch(() => undefined)
        : undefined
    )
  );
}

type BaselineSample = {
  citations: number;
  recBlocks: number;
  similarity: number;
  bubble: number;
  evidence: number;
};

const BASELINE_KEY = 'cc:featureBaselines';

async function updateFeatureBaselines(sample: BaselineSample): Promise<FeatureBaselines> {
  const stored = (await chrome.storage.local.get(BASELINE_KEY))[BASELINE_KEY] as FeatureBaselines | undefined;
  const prevCount = stored?.count ?? 0;
  const next: FeatureBaselines = {
    count: Math.min(prevCount + 1, 1000),
    citations: blend(stored?.citations, sample.citations, prevCount),
    recBlocks: blend(stored?.recBlocks, sample.recBlocks, prevCount),
    similarity: blend(stored?.similarity, sample.similarity, prevCount),
    bubble: blend(stored?.bubble, sample.bubble, prevCount),
    evidence: blend(stored?.evidence, sample.evidence, prevCount)
  };
  await chrome.storage.local.set({ [BASELINE_KEY]: next });
  return next;
}

function blend(prev: number | undefined, sample: number, count: number) {
  if (prev === undefined || Number.isNaN(prev)) return sample;
  const alpha = count >= 50 ? 0.1 : 1 / Math.max(count + 1, 1);
  return prev + (sample - prev) * alpha;
}

async function openUrls(urls?: string[]) {
  if (!urls?.length) return;
  await Promise.all(
    urls.slice(0, 3).map((url) =>
      chrome.tabs.create({ url, active: false }).catch(() => undefined)
    )
  );
}

async function saveReadLater(meta?: Partial<ReadLaterItem>): Promise<boolean> {
  const fallback = meta?.url
    ? {
        url: meta.url,
        title: meta.title ?? meta.url,
        summary: meta.summary ?? []
      }
    : lastPageMeta;
  if (!fallback) return false;
  const item: ReadLaterItem = { ...fallback, savedAt: Date.now() };
  const list = ((await chrome.storage.local.get('cc:readLater'))['cc:readLater'] as ReadLaterItem[]) ?? [];
  list.unshift(item);
  await chrome.storage.local.set({ 'cc:readLater': list.slice(0, 50) });
  return true;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function buildActionPayload(ctx: PageContext, pf: PageFacts, tf: TextFeatures): ActionLinks {
  const seed = prepareSearchSeed(ctx, pf, tf);
  const counter = buildAltQueries(seed);
  const evidence = buildEvidenceLinks(seed);
  const debug = {
    keyPhrases: seed.terms,
    excludedDomains: seed.domain ? [seed.domain] : []
  };
  return { counter, evidence, debug };
}

function buildSlrcBlock(scores: Scores, pf: PageFacts, reasons: HudReason[]): SlrcBlock {
  const evidenceScore = 1 - scores.evidenceThin;
  const evidenceLabel = evidenceScore >= 0.7 ? '根拠は十分' : evidenceScore >= 0.45 ? '根拠やや薄め' : '根拠が薄い';
  const curationLabel =
    scores.algoInfluence >= 0.7 ? '推薦依存中' : scores.algoInfluence <= 0.35 ? '自発中心' : '推薦が混在';
  const state = `いまは ${evidenceLabel}（出典${pf.linkStats.citations}件／数値${pf.numericTokenCount}件）・${curationLabel}（推奨枠${pf.recBlockCount}件）`;
  let risk: string;
  if (scores.bubble > 0.7) {
    risk = '似た視点が続き、確証バイアスに寄りやすい可能性';
  } else if (scores.evidenceThin > 0.6) {
    risk = '反証が不足し、根拠の薄い判断に傾く恐れがあります';
  } else if (scores.attentionFragment > 0.6) {
    risk = '集中が散り、情報の取りこぼしが発生しがちです';
  } else {
    risk = '大きな偏りは検出されていません。異なる視点を定期的に確認しましょう。';
  }
  return { state, risk, reasons: reasons.slice(0, 2) };
}

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  values.forEach((value) => {
    if (value && !seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  });
  return out;
}

function hostnameFrom(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function prepareSearchSeed(ctx: PageContext, pf: PageFacts, tf: TextFeatures): SearchSeed {
  const candidateLists = [
    tf.topicTokens ?? [],
    ctx.tokens ?? [],
    tf.namedEntities ?? [],
    ctx.entities ?? [],
    pf.namedEntities ?? [],
    [ctx.title ?? '', pf.title ?? '', pf.domain ?? '']
  ];
  const normalized = dedupeStrings(
    candidateLists
      .flat()
      .map((term) => normalizeTerm(term))
      .filter((term) => term && term.length > 1)
  );
  const fallbackTerms = (ctx.title || pf.title || pf.url || 'context')
    .split(/[\s、。]+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 1);
  const terms = (normalized.length ? normalized : fallbackTerms).slice(0, 5);
  const lang: 'ja' | 'en' = ctx.lang?.startsWith('ja') ? 'ja' : 'en';
  const domain = hostnameFrom(ctx.canonical || pf.url || pf.domain);
  const base = composeBaseString(terms.length ? terms : fallbackTerms.slice(0, 3));
  return {
    base: base || composeBaseString(fallbackTerms.slice(0, 3)) || 'context',
    lang,
    stance: tf.stanceProxy ?? 0,
    domain,
    doi: ctx.doi,
    terms: terms.slice(0, 4)
  };
}

function composeBaseString(terms: string[]): string {
  const cleaned = terms
    .map((term) => term.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 4);
  if (!cleaned.length) return '';
  return cleaned.map((term) => (/\s/.test(term) ? `"${term}"` : term)).join(' ');
}

function normalizeTerm(term: string | null | undefined): string {
  if (!term) return '';
  return term.replace(/\s+/g, ' ').trim();
}
