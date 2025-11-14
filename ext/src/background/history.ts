import type { HistoryWindow, PageFacts, TextFeatures, SessionEvents } from '../common/types';

const WINDOW_SIZE = 20;

type HistoryEntry = {
  domain: string;
  topicTokens: string[];
  stance: number;
  source: 'self' | 'recommended' | 'auto';
};

export async function updateHistory(pf: PageFacts, tf: TextFeatures, ev: SessionEvents): Promise<HistoryWindow> {
  const key = 'cc:historyEntries';
  const data = await chrome.storage.local.get(key);
  const entries = (data[key] as HistoryEntry[]) ?? [];
  const source: HistoryEntry['source'] = ev.nextHop === 'recommended' ? 'recommended' : ev.nextHop === 'ad' ? 'auto' : 'self';
  entries.unshift({ domain: pf.domain, topicTokens: tf.topicTokens.slice(0, 12), stance: tf.stanceProxy, source });
  if (entries.length > WINDOW_SIZE) entries.length = WINDOW_SIZE;
  await chrome.storage.local.set({ [key]: entries });
  return aggregate(entries, ev);
}

function aggregate(entries: HistoryEntry[], ev: SessionEvents): HistoryWindow {
  const domainCounts: Record<string, number> = {};
  const sourceCounts: Record<string, number> = { self: 0, recommended: 0, auto: 0 };
  const stanceVals: number[] = [];
  const sims: number[] = [];
  entries.forEach((entry, idx) => {
    domainCounts[entry.domain] = (domainCounts[entry.domain] ?? 0) + 1;
    sourceCounts[entry.source] = (sourceCounts[entry.source] ?? 0) + 1;
    if (idx < 5) stanceVals.push(entry.stance);
    if (idx > 0) sims.push(jaccard(entry.topicTokens, entries[idx - 1].topicTokens));
  });
  return {
    domainProbs: normalizeMap(domainCounts),
    topicClusters: Object.values(domainCounts),
    rollingStance: stanceVals,
    recentSimilarities: sims,
    sourceProbs: normalizeMap(sourceCounts),
    sessionSplits: ev.tabSwitches,
    selfInitiated: sourceCounts.self,
    recommended: sourceCounts.recommended,
    autoNext: sourceCounts.auto
  };
}

function normalizeMap(map: Record<string, number>) {
  const total = Object.values(map).reduce((sum, val) => sum + val, 0) || 1;
  const out: Record<string, number> = {};
  Object.entries(map).forEach(([key, val]) => {
    out[key] = val / total;
  });
  return out;
}

function jaccard(a: string[], b: string[]) {
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  setA.forEach((token) => {
    if (setB.has(token)) inter += 1;
  });
  const union = setA.size + setB.size - inter || 1;
  return inter / union;
}
