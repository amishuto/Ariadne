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

const EPS = 1e-6;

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

  const algoInfluence = computeCurationScore(pf, ev);
  const bubble = 0.5 * median(history.recentSimilarities) + 0.5 * hhi(history.sourceProbs);
  const persuasion = clamp(0.5 * tf.persuasionCue + 0.2 * pf.emphasisMarks / 20 + 0.3 * tf.arousalCue);
  const evidenceThin = clamp(
    1 -
      normalize([pf.linkStats.citations, pf.numericTokenCount, pf.quoteLikeCount, tf.certaintyCue])
  );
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
  const curation = computeCurationScore(pf, ev);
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

export function computeCurationScore(pf: PageFacts, ev: SessionEvents): number {
  return sigmoid(
    1.1 * Number(pf.hasInfiniteScroll) +
      0.8 * pf.recBlockCount +
      0.6 * Number(/(utm_|si=|algo=)/i.test(pf.url)) +
      0.7 * (pf.extScriptVendors.length > 0 ? 1 : 0) +
      0.9 * (ev.nextHop === 'recommended' ? 1 : 0) -
      2.0
  );
}

function ratio(a: number, b: number) {
  if (b <= 0) return 0;
  return Math.max(0, Math.min(1, a / b));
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

function normalize(arr: number[]) {
  const max = Math.max(...arr, EPS);
  return arr.reduce((acc, v) => acc + v / max, 0) / arr.length;
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
