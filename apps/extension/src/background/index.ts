import type { Card, PageFacts, Prefs, Position } from '@context-compass/engine';
import { engine, normalizePageFacts } from '@context-compass/engine';
import { getShort, latestStructure, recentShort, saveLong, saveShort, saveStructure } from '../adapters/storage/db';
import type { ShortContextRecord } from '../adapters/storage/db';

const PREFS_KEY = 'cc_prefs';
const SNOOZE_KEY = 'cc_hud_snooze';
const DEFAULT_PREFS: Prefs = {
  goalTags: ['テック', '政策'],
  prefTags: ['公共性'],
  mode: 'explore',
  mentalEnergy: 'mid'
};

chrome.runtime.onInstalled.addListener(() => {
  void seedData();
  void loadPrefs();
});

void loadPrefs();
void seedData();

async function loadPrefs(): Promise<Prefs> {
  const stored = await storageGet<Prefs>(PREFS_KEY);
  prefsCache = { ...DEFAULT_PREFS, ...(stored ?? {}) };
  return prefsCache;
}

async function savePrefs(next: Prefs) {
  prefsCache = next;
  await storageSet(PREFS_KEY, next);
}

let prefsCache: Prefs = DEFAULT_PREFS;

async function seedData() {
  const records = await recentShort(1);
  if (records.length > 0) return;
  const now = Date.now();
  const dummyFacts: PageFacts = {
    url: 'https://seed.local/tech-policy',
    domain: 'seed.local',
    title: 'シード: テック政策まとめ',
    h1: 'シード要約',
    text: 'ダミーデータ: テック政策の賛否を短期的に確認する。',
    date: new Date().toISOString(),
    linkDensity: 0.2,
    hasCitation: true,
    hasNumbers: true,
    ui: { clickbait: false, infiniteScroll: false, popup: false },
    metrics: { dwellMs: 5000, scrollDepth: 60 },
    tags: ['seed', 'tech'],
    ts: now
  };
  const analysis = await runAnalysis(dummyFacts, []);
  await saveShort({
    id: dummyFacts.url,
    facts: analysis.facts,
    summary: analysis.summary,
    structure: analysis.structure,
    position: analysis.position,
    badges: analysis.badges,
    createdAt: now,
    revisits: 1
  });
  await saveStructure({ id: `struct-${now}`, payload: analysis.structure, createdAt: now });
}

type AnalyzeResult = {
  facts: PageFacts;
  summary: string[];
  structure: { entities: unknown; events: unknown; task: unknown };
  position: Position;
  badges: string[];
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { type, payload } = message ?? {};
  (async () => {
    switch (type) {
      case 'PAGE_CAPTURED':
        await handlePageCaptured(payload as RawCapturePayload);
        sendResponse({ ok: true });
        break;
      case 'REQUEST_HUD_STATE':
        sendResponse(await buildHudState());
        break;
      case 'SNOOZE_HUD':
        await snoozeHud();
        sendResponse({ ok: true });
        break;
      case 'GET_PREFS':
        sendResponse(await loadPrefs());
        break;
      case 'UPDATE_PREFS':
        await savePrefs(payload as Prefs);
        sendResponse({ ok: true });
        void notifyClients();
        break;
      case 'OPEN_URL':
        if (typeof (payload as { url?: string })?.url === 'string') {
          await openUrl((payload as { url: string }).url);
        }
        sendResponse({ ok: true });
        break;
      default:
        sendResponse({ ok: false });
    }
  })();
  return true;
});

async function handlePageCaptured(payload: RawCapturePayload) {
  const now = Date.now();
  const historyRecords = await recentShort(10);
  const analysis = await runAnalysis({ ...payload, ts: now }, historyRecords.map((record) => record.facts));
  const existing = await getShort(analysis.facts.url);
  const record = {
    id: analysis.facts.url,
    facts: analysis.facts,
    summary: analysis.summary,
    structure: analysis.structure,
    position: analysis.position,
    badges: analysis.badges,
    createdAt: now,
    revisits: (existing?.revisits ?? 0) + 1
  };
  await saveShort(record);
  await saveStructure({ id: `struct-${now}`, payload: analysis.structure, createdAt: now });
  if (record.revisits >= 3) {
    await saveLong({ id: `long-${record.id}`, text: record.summary.join('\n'), tags: record.facts.tags ?? [], createdAt: now });
  }
  await notifyClients();
}

async function notifyClients() {
  const hudState = await buildHudState();
  const tabs = await queryTabs();
  await Promise.all(
    tabs.map((tab) => (tab.id ? sendMessageToTab(tab.id, { type: 'HUD_UPDATE', payload: hudState }) : undefined))
  );
}

function sendMessageToTab(tabId: number, message: unknown) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, message, () => {
      const err = chrome.runtime.lastError;
      if (err && err.message?.includes('Receiving end does not exist')) {
        resolve(undefined);
        return;
      }
      resolve(undefined);
    });
  });
}

function queryTabs(): Promise<chrome.tabs.Tab[]> {
  return new Promise((resolve) => {
    chrome.tabs.query({}, (tabs) => resolve(tabs));
  });
}

type HudState = {
  indicator: 'safe' | 'warn' | 'alert';
  position: Position | null;
  badges: string[];
  cards: {
    purpose: Card[];
    counter: Card[];
    evidence: Card[];
  };
  prefs: Prefs;
  structure?: { entities: unknown; events: unknown; task: unknown };
  snoozedUntil?: number;
  history: {
    diversity: number[];
    evidence: number[];
    emotion: number[];
    timestamps: number[];
  };
  evidenceSignals: {
    citation: number;
    numbers: number;
    links: number;
  };
  lowEmotionUrl?: string;
};

async function buildHudState(): Promise<HudState> {
  const records = await recentShort(12);
  const latest = records[0];
  const prefs = prefsCache;
  const baseCards = records.map((record) => record.facts);
  const [purpose, counter, evidence] = await Promise.all([
    rankCards(baseCards, 'purpose', prefs),
    rankCards(baseCards, 'counter', prefs),
    rankCards(baseCards, 'evidence', prefs)
  ]);
  const indicator = deriveIndicator(latest?.position, latest?.badges ?? []);
  const snoozedUntil = await storageGet<number>(SNOOZE_KEY);
  const history = buildHistory(records);
  const evidenceSignals = buildEvidenceSignals(latest?.facts);
  const lowEmotionUrl = records
    .slice()
    .sort((a, b) => (a.position.emotion ?? 0) - (b.position.emotion ?? 0))[0]?.facts.url;
  return {
    indicator,
    position: latest?.position ?? null,
    badges: latest?.badges ?? [],
    cards: {
      purpose: purpose.slice(0, 3),
      counter: counter.slice(0, 3),
      evidence: evidence.slice(0, 3)
    },
    prefs,
    structure: (await latestStructure())?.payload,
    snoozedUntil,
    history,
    evidenceSignals,
    lowEmotionUrl
  };
}

function deriveIndicator(position?: Position, badges: string[] = []): HudState['indicator'] {
  if (!position) return 'warn';
  if (badges.includes('感情スパイク') || badges.includes('偏り注意')) return 'alert';
  if (position.evidence < 0.4) return 'warn';
  return 'safe';
}

async function snoozeHud() {
  const until = Date.now() + 15 * 60 * 1000;
  await storageSet(SNOOZE_KEY, until);
  await notifyClients();
}

async function openUrl(url: string) {
  await new Promise<void>((resolve) => {
    chrome.tabs.create({ url }, () => resolve());
  });
}

async function runAnalysis(page: PageFacts, history: PageFacts[]): Promise<AnalyzeResult> {
  const normalized = normalizePageFacts(page);
  const summary = engine.summarize(normalized);
  const structure = engine.structure(normalized);
  const badges = engine.detect(normalized, history).badges;
  const position = engine.position(normalized, history);
  return { facts: normalized, summary, structure, badges, position };
}

function rankCards(pages: PageFacts[], view: 'purpose' | 'counter' | 'evidence', prefs: Prefs): Card[] {
  return engine.rank(pages.map((page) => normalizePageFacts(page)), view, prefs);
}

function buildHistory(records: ShortContextRecord[]) {
  const within24 = records
    .filter((record) => Date.now() - record.facts.ts <= 24 * 60 * 60 * 1000)
    .slice()
    .reverse();
  return {
    diversity: within24.map((record) => record.position.diversity ?? 0),
    evidence: within24.map((record) => record.position.evidence ?? 0),
    emotion: within24.map((record) => record.position.emotion ?? 0),
    timestamps: within24.map((record) => record.facts.ts)
  };
}

function buildEvidenceSignals(facts?: PageFacts) {
  if (!facts) {
    return { citation: 0, numbers: 0, links: 0 };
  }
  return {
    citation: facts.hasCitation ? 1 : 0,
    numbers: facts.hasNumbers ? 1 : 0,
    links: facts.linkDensity ?? 0
  };
}

function storageGet<T>(key: string): Promise<T | undefined> {
  return new Promise((resolve) => {
    chrome.storage.local.get(key, (result) => resolve(result[key] as T | undefined));
  });
}

function storageSet<T>(key: string, value: T): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [key]: value }, () => resolve());
  });
}

type RawCapturePayload = PageFacts;
