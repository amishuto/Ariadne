// src/common/constants.ts
var EVIDENCE_MAX_PER_K = {
  citationsPerK: 8,
  quoteLikePerK: 12,
  numericPerK: 30,
  certaintyCuePerK: 15
};
var CURATION_WEIGHTS = {
  hasRecBlocks: 1.2,
  hasInfiniteScroll: 1,
  hasExtVendorScripts: 0.8,
  hasUtmParams: 0.6
};

// src/common/scorer.ts
var UTM_PARAMS = /(utm_|si=|algo=)/i;
function computeScores(pf, tf, ev, history) {
  const diversity = 1 - hhi(history.domainProbs) * 0.6 + evenness(history.topicClusters) * 0.4;
  const confirmation = sigmoid(2 * corr(tf.stanceProxy, mean(history.rollingStance)));
  const dwellSec = Math.max(ev.dwellMs / 1e3, 0);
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
function computeBreakdown(pf, tf, history, scores, baselines) {
  const medianSimilarity = median(history.recentSimilarities);
  const citeAvg = baselines?.citations ?? 0;
  const recAvg = baselines?.recBlocks ?? 0;
  const simAvg = baselines?.similarity ?? 0;
  const evidenceAvg = baselines?.evidence ?? 1 - scores.evidenceThin;
  const bubbleAvg = baselines?.bubble ?? scores.bubble;
  const entries = [
    {
      label: pf.linkStats.citations === 0 ? "\u51FA\u5178\u304C\u898B\u5F53\u305F\u3089\u306A\u3044" : "\u51FA\u5178\u304C\u5C11\u306A\u3081",
      detail: `\u51FA\u5178 ${pf.linkStats.citations}\u4EF6\uFF0F\u3042\u306A\u305F\u306E\u5E73\u5747 ${citeAvg.toFixed(1)}\u4EF6`,
      weight: citeAvg - pf.linkStats.citations
    },
    {
      label: "\u63A8\u5968\u67A0\u304C\u591A\u3044",
      detail: `${pf.recBlockCount}\u4EF6\uFF08\u5E73\u5747 ${recAvg.toFixed(1)}\u4EF6\uFF09`,
      weight: pf.recBlockCount - recAvg
    },
    {
      label: "\u4F3C\u305F\u8A71\u984C\u304C\u7D9A\u304F",
      detail: `\u76F4\u8FD1\u985E\u4F3C\u5EA6 ${medianSimilarity.toFixed(2)}\uFF0F\u5E73\u5747 ${simAvg.toFixed(2)}`,
      weight: medianSimilarity - simAvg
    },
    {
      label: "\u6839\u62E0\u304C\u8584\u3081",
      detail: `Evidence ${(1 - scores.evidenceThin).toFixed(2)}\uFF0F\u5E73\u5747 ${evidenceAvg.toFixed(2)}`,
      weight: evidenceAvg - (1 - scores.evidenceThin)
    },
    {
      label: "\u30D0\u30D6\u30EB\u6C17\u5473",
      detail: `Bubble ${scores.bubble.toFixed(2)}\uFF0F\u5E73\u5747 ${bubbleAvg.toFixed(2)}`,
      weight: scores.bubble - bubbleAvg
    }
  ];
  if (tf.persuasionCue > 0) {
    entries.push({
      label: "\u6247\u52D5\u30FB\u5F37\u8ABF\u8868\u73FE",
      detail: `\u8AAC\u5F97\u30B7\u30B0\u30CA\u30EB ${tf.persuasionCue.toFixed(2)}\uFF0F\u611F\u5606\u8A18\u53F7 ${pf.emphasisMarks}`,
      weight: tf.persuasionCue - 0.25
    });
  }
  entries.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  return entries.filter((entry, index) => index < 3).map((entry) => ({ label: entry.label, detail: entry.detail }));
}
function computeLensPoint(pf, tf, ev, history, lens, evidenceThin) {
  const evidence = clamp01(1 - evidenceThin);
  const curation = computeCurationScore(deriveCurationSignals(pf));
  const stanceMean = mean(history.rollingStance);
  const stanceDeviation = clamp01(Math.abs(tf.stanceProxy - stanceMean));
  const novelty = clamp01(1 - Math.max(0, ...history.recentSimilarities));
  switch (lens) {
    case "bubble":
      return { x: evidence, y: stanceDeviation };
    case "discovery":
      return { x: evidence, y: novelty };
    case "epistemic":
    default:
      return { x: evidence, y: curation };
  }
}
function computeEvidenceScore(input, weights = { c: 0.35, q: 0.25, n: 0.25, s: 0.15 }) {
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
function computeCurationScore(signals) {
  const z = (signals.hasRecBlocks ? CURATION_WEIGHTS.hasRecBlocks : 0) + (signals.hasInfiniteScroll ? CURATION_WEIGHTS.hasInfiniteScroll : 0) + (signals.hasExtVendorScripts ? CURATION_WEIGHTS.hasExtVendorScripts : 0) + (signals.hasUtmParams ? CURATION_WEIGHTS.hasUtmParams : 0);
  return clamp(sigmoid(z));
}
function ratio(a, b) {
  if (b <= 0) return 0;
  return Math.max(0, Math.min(1, a / b));
}
function deriveCurationSignals(pf) {
  return {
    hasRecBlocks: pf.recBlockCount > 0,
    hasInfiniteScroll: pf.hasInfiniteScroll,
    hasExtVendorScripts: pf.extScriptVendors.length > 0,
    hasUtmParams: UTM_PARAMS.test(pf.url)
  };
}
function perK(count, tokens) {
  return count / Math.max(1, tokens / 1e3);
}
function minmax01(value, maxValue) {
  const z = value / Math.max(1e-9, maxValue);
  return Math.max(0, Math.min(1, z));
}
function perMinute(value, seconds) {
  if (seconds <= 0) return 0;
  return value / seconds * 60;
}
function sigmoid(x) {
  return 1 / (1 + Math.exp(-x));
}
function clamp(value) {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
function clamp01(value) {
  return clamp(value);
}
function hhi(probs) {
  return Object.values(probs).reduce((sum, p) => sum + p * p, 0);
}
function evenness(clusters) {
  const sum = clusters.reduce((s, v) => s + v, 0) || 1;
  const normalized = clusters.map((v) => v / sum);
  const entropy = -normalized.reduce((acc, p) => p > 0 ? acc + p * Math.log(p) : acc, 0);
  return Math.min(1, entropy / Math.log(clusters.length || 1));
}
function corr(value, reference) {
  return value - reference;
}
function mean(arr) {
  if (!arr.length) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}
function normalizeZ(values) {
  const meanValue = mean(values);
  const variance = values.map((v) => (v - meanValue) ** 2).reduce((acc, v) => acc + v, 0);
  const std = Math.sqrt(variance / Math.max(values.length - 1, 1)) || 1;
  const score = values.reduce((acc, v) => acc + (v - meanValue) / std, 0) / values.length;
  return clamp(0.5 + score / 6);
}
function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// src/background/history.ts
var WINDOW_SIZE = 20;
async function updateHistory(pf, tf, ev) {
  const key = "cc:historyEntries";
  const data = await chrome.storage.local.get(key);
  const entries = data[key] ?? [];
  const source = ev.nextHop === "recommended" ? "recommended" : ev.nextHop === "ad" ? "auto" : "self";
  entries.unshift({ domain: pf.domain, topicTokens: tf.topicTokens.slice(0, 12), stance: tf.stanceProxy, source });
  if (entries.length > WINDOW_SIZE) entries.length = WINDOW_SIZE;
  await chrome.storage.local.set({ [key]: entries });
  return aggregate(entries, ev);
}
function aggregate(entries, ev) {
  const domainCounts = {};
  const sourceCounts = { self: 0, recommended: 0, auto: 0 };
  const stanceVals = [];
  const sims = [];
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
function normalizeMap(map) {
  const total = Object.values(map).reduce((sum, val) => sum + val, 0) || 1;
  const out = {};
  Object.entries(map).forEach(([key, val]) => {
    out[key] = val / total;
  });
  return out;
}
function jaccard(a, b) {
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  setA.forEach((token) => {
    if (setB.has(token)) inter += 1;
  });
  const union = setA.size + setB.size - inter || 1;
  return inter / union;
}

// src/common/icon.ts
var COLORS = {
  red: "#E53935",
  orange: "#FB8C00",
  blue: "#1E88E5",
  green: "#43A047",
  gray: "#9E9E9E"
};
var BADGES = {
  red: "!",
  orange: "\u25B2",
  blue: "\u25EF",
  green: "\u2713",
  gray: "\u2026"
};
var defaultThresholds = {
  bubbleHi: 0.75,
  evidenceLo: 0.3,
  evidenceHi: 0.6,
  attentionHi: 0.7,
  persuasionHi: 0.7,
  agencyHi: 0.6,
  diversityGood: 0.5
};
function deriveStateColor(scores, thresholds = defaultThresholds) {
  if (scores.bubble > thresholds.bubbleHi && scores.evidenceThin > thresholds.evidenceHi) {
    return { color: COLORS.red, badge: BADGES.red, reason: ["\u30D0\u30D6\u30EB\u304C\u9AD8\u3044", "\u6839\u62E0\u304C\u8584\u3044"] };
  }
  if (scores.attentionFragment > thresholds.attentionHi || scores.persuasion > thresholds.persuasionHi) {
    return { color: COLORS.orange, badge: BADGES.orange, reason: ["\u96C6\u4E2D\u304C\u4E71\u308C", "\u6247\u52D5\u30D1\u30BF\u30FC\u30F3\u691C\u77E5"] };
  }
  if (scores.agency > thresholds.agencyHi && scores.diversity > thresholds.diversityGood) {
    return { color: COLORS.blue, badge: BADGES.blue, reason: ["\u63A2\u7D22\u30E2\u30FC\u30C9", "\u81EA\u5F8B\u884C\u52D5\u9AD8"] };
  }
  if (scores.evidenceThin < thresholds.evidenceLo && scores.diversity > thresholds.diversityGood) {
    return { color: COLORS.green, badge: BADGES.green, reason: ["\u6839\u62E0\u304C\u5341\u5206", "\u591A\u69D8\u6027OK"] };
  }
  return { color: COLORS.gray, badge: BADGES.gray, reason: ["\u30C7\u30FC\u30BF\u4E0D\u8DB3"] };
}
async function applyIconState(state) {
  const canvas = new OffscreenCanvas(32, 32);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, 32, 32);
  ctx.fillStyle = state.color;
  ctx.beginPath();
  ctx.arc(16, 16, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0d1117";
  ctx.font = "16px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(state.badge, 16, 17);
  await chrome.action.setIcon({ imageData: { 32: ctx.getImageData(0, 0, 32, 32) } });
  await chrome.action.setBadgeText({ text: state.badge });
  await chrome.action.setBadgeBackgroundColor({ color: "#111" });
  await chrome.action.setTitle({ title: `\u72B6\u614B: ${state.reason.join(" / ")}` });
}

// src/common/phrase.ts
var JA_STOPS = /* @__PURE__ */ new Set(["\u3053\u3068", "\u3082\u306E", "\u3053\u308C", "\u305D\u308C", "\u305F\u3081", "\u3088\u3046", "\u3055\u3093", "\u3067\u3059", "\u307E\u3059", "\u3059\u308B", "\u3044\u308B", "\u3042\u308B", "\u306A\u308B"]);
var EN_STOPS = /* @__PURE__ */ new Set(["the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "by", "is", "are", "was", "were"]);
function extractKeyphrases(title, bodySample, maxTerms = 5) {
  const segmenter = typeof Intl.Segmenter !== "undefined" ? new Intl.Segmenter("ja", { granularity: "word" }) : null;
  const tokens = [];
  const pushTok = (t) => {
    const s = t.trim();
    if (!s) return;
    if (/^[\p{P}\p{S}]+$/u.test(s)) return;
    tokens.push(s);
  };
  const feed = (txt) => {
    if (segmenter) {
      for (const part of segmenter.segment(txt)) pushTok(part.segment);
    } else {
      for (const part of txt.split(/[\s\u3000、。・,.:;!?()\[\]{}"“”『』]+/)) pushTok(part);
    }
  };
  feed(title);
  feed(bodySample.slice(0, 800));
  const score = /* @__PURE__ */ new Map();
  tokens.forEach((token, index) => {
    const isJa = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(token);
    const isEn = /[A-Za-z]/.test(token);
    if (isJa && (JA_STOPS.has(token) || token.length <= 1)) return;
    if (isEn && (EN_STOPS.has(token.toLowerCase()) || token.length <= 2)) return;
    const properBonus = /^[A-Z]/.test(token) || /[\p{Script=Han}][\p{Script=Katakana}]/u.test(token) ? 0.5 : 0;
    const posBonus = Math.max(0, 1 - index / 20);
    const next = (score.get(token) || 0) + 1 + properBonus + posBonus;
    score.set(token, next);
  });
  return [...score.entries()].map(([text, sc]) => ({ text, score: sc })).filter((k) => k.text.length <= 12).sort((a, b) => b.score - a.score).slice(0, maxTerms);
}

// src/common/query.ts
function buildAltPerspectiveQuery(title, bodySample, domain) {
  const keys = extractKeyphrases(title, bodySample, 4).map((k) => `"${k.text}"`);
  const terms = keys.length ? keys.join(" OR ") : `"${title.slice(0, 60)}"`;
  return `(${terms}) -site:${domain} -site:news.google.com`;
}
function buildPrimarySourceQuery(title, bodySample) {
  const keys = extractKeyphrases(title, bodySample, 3).map((k) => `"${k.text}"`);
  const terms = keys.length ? keys.join(" OR ") : `"${title.slice(0, 60)}"`;
  return `(${terms}) (site:gov OR site:edu OR site:doi.org) filetype:pdf`;
}

// src/background/service_worker.ts
var DEFAULT_HISTORY = {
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
var lastPageMeta = null;
var LENSES = ["epistemic", "bubble", "discovery"];
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "PAGE_FACTS_COLLECTED") {
    void handlePageFacts(
      message.payload
    );
    sendResponse({ ok: true });
  }
  if (message?.type === "HUD_ACTION") {
    void handleHudAction(message.action);
  }
  if (message?.type === "HUD_WEIGHT_TWEAK") {
    void saveHudWeight(message.key, message.value);
  }
  if (message?.type === "OPEN_LINK") {
    chrome.tabs.create({ url: message.url }).catch(() => void 0);
  }
  if (message?.type === "CC_OPEN_URLS") {
    openUrls(message.urls).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === "CC_SAVE_LATER") {
    saveReadLater(message.meta).then((saved) => sendResponse({ ok: saved })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === "HUD_LENS_SET") {
    void chrome.storage.local.set({ "cc:lensChoice": message.lens });
  }
});
async function handlePageFacts(payload) {
  const historyWindow = await updateHistory(payload.facts, payload.text, payload.events);
  const hist = historyWindow ?? DEFAULT_HISTORY;
  const scores = computeScores(payload.facts, payload.text, payload.events, hist);
  const baselines = await updateFeatureBaselines({
    citations: payload.facts.linkStats.citations,
    recBlocks: payload.facts.recBlockCount,
    similarity: median2(hist.recentSimilarities),
    bubble: scores.bubble,
    evidence: 1 - scores.evidenceThin
  });
  const reasons = computeBreakdown(payload.facts, payload.text, hist, scores, baselines);
  const lensPoints = Object.fromEntries(
    LENSES.map((lens) => [lens, computeLensPoint(payload.facts, payload.text, payload.events, hist, lens, scores.evidenceThin)])
  );
  const metrics = await updateMetricHistory(scores, lensPoints);
  const storedLens = (await chrome.storage.local.get("cc:lensChoice"))["cc:lensChoice"] ?? "epistemic";
  const actionLinks = buildActionPayload(payload.context, payload.facts, payload.text);
  await chrome.storage.local.set({ "cc:lastQueries": actionLinks });
  const slrc = buildSlrcBlock(scores, payload.facts, reasons);
  const hudPayload = {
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
    summary: buildSummary(payload.facts.textSample || payload.text.topicTokens.join(" "))
  };
  await chrome.storage.local.set({
    "cc:lastSnapshot": { updatedAt: Date.now(), scores },
    "cc:history": historyWindow,
    "cc:hudState": hudPayload,
    "cc:lensChoice": storedLens
  });
  await broadcastHudState(hudPayload);
  const thresholds = (await chrome.storage.local.get("cc:thresholds"))["cc:thresholds"] ?? defaultThresholds;
  const iconState = deriveStateColor(scores, thresholds);
  await applyIconState(iconState);
}
async function handleHudAction(action) {
  if (action === "later" && lastPageMeta) {
    await saveReadLater();
  }
}
function buildSummary(text) {
  return text.split(/[。.!?]/).map((s) => s.trim()).filter(Boolean).slice(0, 5);
}
async function updateMetricHistory(scores, lensPoints) {
  const key = "cc:metricHistory";
  const data = (await chrome.storage.local.get(key))[key];
  const store = data ?? {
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
  ["evidence", "curation", "novelty", "diversity"].forEach((keyStrip) => {
    const arr = store.strips[keyStrip];
    if (arr.length > 12) arr.length = 12;
  });
  await chrome.storage.local.set({ [key]: store });
  return store;
}
async function saveHudWeight(key, value) {
  const stored = await chrome.storage.local.get("cc:weights");
  const weights = stored["cc:weights"] ?? {};
  weights[key] = value;
  await chrome.storage.local.set({ "cc:weights": weights });
}
async function broadcastHudState(payload) {
  try {
    await chrome.runtime.sendMessage({ type: "SCORES_UPDATED", payload });
  } catch (err) {
  }
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map(
      (tab) => tab.id ? chrome.tabs.sendMessage(tab.id, { type: "SCORES_UPDATED", payload }).catch(() => void 0) : void 0
    )
  );
}
var BASELINE_KEY = "cc:featureBaselines";
async function updateFeatureBaselines(sample) {
  const stored = (await chrome.storage.local.get(BASELINE_KEY))[BASELINE_KEY];
  const prevCount = stored?.count ?? 0;
  const next = {
    count: Math.min(prevCount + 1, 1e3),
    citations: blend(stored?.citations, sample.citations, prevCount),
    recBlocks: blend(stored?.recBlocks, sample.recBlocks, prevCount),
    similarity: blend(stored?.similarity, sample.similarity, prevCount),
    bubble: blend(stored?.bubble, sample.bubble, prevCount),
    evidence: blend(stored?.evidence, sample.evidence, prevCount)
  };
  await chrome.storage.local.set({ [BASELINE_KEY]: next });
  return next;
}
function blend(prev, sample, count) {
  if (prev === void 0 || Number.isNaN(prev)) return sample;
  const alpha = count >= 50 ? 0.1 : 1 / Math.max(count + 1, 1);
  return prev + (sample - prev) * alpha;
}
async function openUrls(urls) {
  if (!urls?.length) return;
  await Promise.all(
    urls.slice(0, 3).map(
      (url) => chrome.tabs.create({ url, active: false }).catch(() => void 0)
    )
  );
}
async function saveReadLater(meta) {
  const fallback = meta?.url ? {
    url: meta.url,
    title: meta.title ?? meta.url,
    summary: meta.summary ?? []
  } : lastPageMeta;
  if (!fallback) return false;
  const item = { ...fallback, savedAt: Date.now() };
  const list = (await chrome.storage.local.get("cc:readLater"))["cc:readLater"] ?? [];
  list.unshift(item);
  await chrome.storage.local.set({ "cc:readLater": list.slice(0, 50) });
  return true;
}
function median2(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function buildActionPayload(ctx, pf, _tf) {
  const title = pf.title || ctx.title || "";
  const bodySample = pf.textSample || "";
  const altQuery = buildAltPerspectiveQuery(title, bodySample, pf.domain || ctx.canonical);
  const primaryQuery = buildPrimarySourceQuery(title, bodySample);
  const counter = [`https://www.google.com/search?q=${encodeURIComponent(altQuery)}`];
  const evidence = [`https://www.google.com/search?q=${encodeURIComponent(primaryQuery)}`];
  const phrases = extractKeyphrases(title, bodySample, 4).map((k) => k.text);
  const debug = {
    keyPhrases: phrases,
    excludedDomains: pf.domain ? [pf.domain] : []
  };
  return { counter, evidence, debug };
}
function buildSlrcBlock(scores, pf, reasons) {
  const evidenceScore = 1 - scores.evidenceThin;
  const evidenceLabel = evidenceScore >= 0.7 ? "\u6839\u62E0\u306F\u5341\u5206" : evidenceScore >= 0.45 ? "\u6839\u62E0\u3084\u3084\u8584\u3081" : "\u6839\u62E0\u304C\u8584\u3044";
  const curationLabel = scores.algoInfluence >= 0.7 ? "\u63A8\u85A6\u4F9D\u5B58\u4E2D" : scores.algoInfluence <= 0.35 ? "\u81EA\u767A\u4E2D\u5FC3" : "\u63A8\u85A6\u304C\u6DF7\u5728";
  const state = `\u3044\u307E\u306F ${evidenceLabel}\uFF08\u51FA\u5178${pf.linkStats.citations}\u4EF6\uFF0F\u6570\u5024${pf.numericTokenCount}\u4EF6\uFF09\u30FB${curationLabel}\uFF08\u63A8\u5968\u67A0${pf.recBlockCount}\u4EF6\uFF09`;
  let risk;
  if (scores.bubble > 0.7) {
    risk = "\u4F3C\u305F\u8996\u70B9\u304C\u7D9A\u304D\u3001\u78BA\u8A3C\u30D0\u30A4\u30A2\u30B9\u306B\u5BC4\u308A\u3084\u3059\u3044\u53EF\u80FD\u6027";
  } else if (scores.evidenceThin > 0.6) {
    risk = "\u53CD\u8A3C\u304C\u4E0D\u8DB3\u3057\u3001\u6839\u62E0\u306E\u8584\u3044\u5224\u65AD\u306B\u50BE\u304F\u6050\u308C\u304C\u3042\u308A\u307E\u3059";
  } else if (scores.attentionFragment > 0.6) {
    risk = "\u96C6\u4E2D\u304C\u6563\u308A\u3001\u60C5\u5831\u306E\u53D6\u308A\u3053\u307C\u3057\u304C\u767A\u751F\u3057\u304C\u3061\u3067\u3059";
  } else {
    risk = "\u5927\u304D\u306A\u504F\u308A\u306F\u691C\u51FA\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002\u7570\u306A\u308B\u8996\u70B9\u3092\u5B9A\u671F\u7684\u306B\u78BA\u8A8D\u3057\u307E\u3057\u3087\u3046\u3002";
  }
  return { state, risk, reasons: reasons.slice(0, 2) };
}
//# sourceMappingURL=service_worker.js.map
