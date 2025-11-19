import { CURATION_WEIGHTS, EVIDENCE_MAX_PER_K } from './constants';
import type {
  FeatureBaselines,
  HistoryWindow,
  HudReason,
  Lens,
  PageFacts,
  Scores,
  SessionEvents,
  TextFeatures
} from './types';

const UTM_PARAMS = /(utm_|si=|algo=)/i;

type CurationSignals = {
  hasRecBlocks: boolean;
  hasInfiniteScroll: boolean;
  hasExtVendorScripts: boolean;
  hasUtmParams: boolean;
};

export function computeScores(pf: PageFacts, tf: TextFeatures, ev: SessionEvents, history: HistoryWindow): Scores {
  const diversity = 1 - hhi(history.domainProbs) * 0.6 + evenness(history.topicClusters) * 0.4;
  const confirmation = sigmoid(2 * corr(tf.stanceProxy, mean(history.rollingStance)));
  const dwellSec = Math.max(ev.dwellMs / 1000, 0);
  const arousalIntake = Math.tanh(tf.arousalCue * Math.log(dwellSec + 1));
  const attentionFragment = normalizeZ([
    perMinute(ev.tabSwitches, dwellSec),
    ev.scrollSpeedVar,
    history.sessionSplits
  ]);
  const agency = ratio(history.selfInitiated, history.selfInitiated + history.recommended + history.autoNext);

  const curationSignals = deriveCurationSignals(pf);
  const algoInfluence = computeCurationScore(curationSignals);
  const bubble = 0.5 * median(history.recentSimilarities) + 0.5 * hhi(history.sourceProbs);
  const persuasion = clamp(0.5 * tf.persuasionCue + 0.2 * pf.emphasisMarks / 20 + 0.3 * tf.arousalCue);
  const evidenceScore = computeEvidenceScore({
    tokens: pf.tokenCount || Math.max(1, pf.textSample.split(/\s+/).length),
    citations: pf.linkStats.citations,
    quoteLike: pf.quoteLikeCount,
    numericTokens: pf.numericTokenCount,
    certaintyCues: tf.certaintyCue
  });
  const evidenceThin = clamp(1 - evidenceScore);
  return {
    diversity,
    confirmation,
    arousalIntake,
    attentionFragment,
    agency,
    algoInfluence,
    bubble,
    persuasion,
    evidenceThin
  };
}

export function computeBreakdown(
  pf: PageFacts,
  tf: TextFeatures,
  history: HistoryWindow,
  scores: Scores,
  baselines?: FeatureBaselines
): HudReason[] {
  const medianSimilarity = median(history.recentSimilarities);
  const citeAvg = baselines?.citations ?? 0;
  const recAvg = baselines?.recBlocks ?? 0;
  const simAvg = baselines?.similarity ?? 0;
  const evidenceAvg = baselines?.evidence ?? (1 - scores.evidenceThin);
  const bubbleAvg = baselines?.bubble ?? scores.bubble;

  type WeightedReason = HudReason & { weight: number };
  const entries: WeightedReason[] = [
    {
      label: pf.linkStats.citations === 0 ? '出典が見当たらない' : '出典が少なめ',
      detail: `出典 ${pf.linkStats.citations}件／あなたの平均 ${citeAvg.toFixed(1)}件`,
      weight: citeAvg - pf.linkStats.citations
    },
    {
      label: '推奨枠が多い',
      detail: `${pf.recBlockCount}件（平均 ${recAvg.toFixed(1)}件）`,
      weight: pf.recBlockCount - recAvg
    },
    {
      label: '似た話題が続く',
      detail: `直近類似度 ${medianSimilarity.toFixed(2)}／平均 ${simAvg.toFixed(2)}`,
      weight: medianSimilarity - simAvg
    },
    {
      label: '根拠が薄め',
      detail: `Evidence ${(1 - scores.evidenceThin).toFixed(2)}／平均 ${evidenceAvg.toFixed(2)}`,
      weight: evidenceAvg - (1 - scores.evidenceThin)
    },
    {
      label: 'バブル気味',
      detail: `Bubble ${scores.bubble.toFixed(2)}／平均 ${bubbleAvg.toFixed(2)}`,
      weight: scores.bubble - bubbleAvg
    }
  ];

  if (tf.persuasionCue > 0) {
    entries.push({
      label: '扇動・強調表現',
      detail: `説得シグナル ${tf.persuasionCue.toFixed(2)}／感嘆記号 ${pf.emphasisMarks}`,
      weight: tf.persuasionCue - 0.25
    });
  }

  entries.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  return entries
    .filter((entry, index) => index < 3)
    .map((entry) => ({ label: entry.label, detail: entry.detail }));
}

export function computeLensPoint(
  pf: PageFacts,
  tf: TextFeatures,
  ev: SessionEvents,
  history: HistoryWindow,
  lens: Lens,
  evidenceThin: number
) {
  const evidence = clamp01(1 - evidenceThin);
  const curation = computeCurationScore(deriveCurationSignals(pf));
  const stanceMean = mean(history.rollingStance);
  const stanceDeviation = clamp01(Math.abs(tf.stanceProxy - stanceMean));
  const novelty = clamp01(1 - Math.max(0, ...history.recentSimilarities));
  switch (lens) {
    case 'bubble':
      return { x: evidence, y: stanceDeviation };
    case 'discovery':
      return { x: evidence, y: novelty };
    case 'epistemic':
    default:
      return { x: evidence, y: curation };
  }
}

export function computeEvidenceScore(
  input: {
    tokens: number;
    citations: number;
    quoteLike: number;
    numericTokens: number;
    certaintyCues: number;
  },
  weights = { c: 0.35, q: 0.25, n: 0.25, s: 0.15 }
): number {
  const tokens = Math.max(1, input.tokens);
  const perCitation = perK(input.citations, tokens);
  const perQuote = perK(input.quoteLike, tokens);
  const perNumeric = perK(input.numericTokens, tokens);
  const perCertainty = perK(input.certaintyCues, tokens);
  const pC = minmax01(perCitation, EVIDENCE_MAX_PER_K.citationsPerK);
  const pQ = minmax01(perQuote, EVIDENCE_MAX_PER_K.quoteLikePerK);
  const pN = minmax01(perNumeric, EVIDENCE_MAX_PER_K.numericPerK);
  const pS = minmax01(perCertainty, EVIDENCE_MAX_PER_K.certaintyCuePerK);
  const raw = weights.c * pC + weights.q * pQ + weights.n * pN + weights.s * pS;
  return clamp(raw);
}

export function computeCurationScore(signals: CurationSignals): number {
  const z =
    (signals.hasRecBlocks ? CURATION_WEIGHTS.hasRecBlocks : 0) +
    (signals.hasInfiniteScroll ? CURATION_WEIGHTS.hasInfiniteScroll : 0) +
    (signals.hasExtVendorScripts ? CURATION_WEIGHTS.hasExtVendorScripts : 0) +
    (signals.hasUtmParams ? CURATION_WEIGHTS.hasUtmParams : 0);
  return clamp(sigmoid(z));
}

function ratio(a: number, b: number) {
  if (b <= 0) return 0;
  return Math.max(0, Math.min(1, a / b));
}

function deriveCurationSignals(pf: PageFacts): CurationSignals {
  return {
    hasRecBlocks: pf.recBlockCount > 0,
    hasInfiniteScroll: pf.hasInfiniteScroll,
    hasExtVendorScripts: pf.extScriptVendors.length > 0,
    hasUtmParams: UTM_PARAMS.test(pf.url)
  };
}

function perK(count: number, tokens: number): number {
  return count / Math.max(1, tokens / 1000);
}

function minmax01(value: number, maxValue: number): number {
  const z = value / Math.max(1e-9, maxValue);
  return Math.max(0, Math.min(1, z));
}

function perMinute(value: number, seconds: number) {
  if (seconds <= 0) return 0;
  return (value / seconds) * 60;
}

function sigmoid(x: number) {
  return 1 / (1 + Math.exp(-x));
}

function clamp(value: number) {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function clamp01(value: number) {
  return clamp(value);
}

function hhi(probs: Record<string, number>) {
  return Object.values(probs).reduce((sum, p) => sum + p * p, 0);
}

function evenness(clusters: number[]) {
  const sum = clusters.reduce((s, v) => s + v, 0) || 1;
  const normalized = clusters.map((v) => v / sum);
  const entropy = -normalized.reduce((acc, p) => (p > 0 ? acc + p * Math.log(p) : acc), 0);
  return Math.min(1, entropy / Math.log(clusters.length || 1));
}

function corr(value: number, reference: number) {
  return value - reference;
}

function mean(arr: number[]) {
  if (!arr.length) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function normalizeZ(values: number[]) {
  const meanValue = mean(values);
  const variance = values
    .map((v) => (v - meanValue) ** 2)
    .reduce((acc, v) => acc + v, 0);
  const std = Math.sqrt(variance / Math.max(values.length - 1, 1)) || 1;
  const score = values.reduce((acc, v) => acc + (v - meanValue) / std, 0) / values.length;
  return clamp(0.5 + score / 6);
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
