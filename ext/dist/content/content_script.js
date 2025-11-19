// src/common/featureizer.ts
var RECOMMENDATION_LABELS = [/おすすめ/i, /for you/i, /関連/i];
var CITATION_SUFFIX = /\.(pdf|gov|edu)$/i;
var EMOTION_WORDS = ["\u885D\u6483", "\u9A5A\u6115", "shock", "angry", "fear", "panic", "urgent"];
var PERSUASION_WORDS = ["\u4ECA\u3059\u3050", "\u9650\u5B9A", "fear", "enemy", "secret", "deny"];
var SUPPORT_WORDS = ["\u8CDB\u6210", "\u652F\u6301", "\u63A8\u9032", "benefit", "support", "advocate"];
var CRITIC_WORDS = ["\u53CD\u5BFE", "\u6279\u5224", "\u61F8\u5FF5", "oppose", "concern", "risk"];
var CERTAINTY_WORDS = ["\u5FC5\u305A", "\u65AD\u8A00", "\u660E\u3089\u304B", "\u7D76\u5BFE", "\u78BA\u5B9F", "\u9593\u9055\u3044\u306A\u304F", "definitely", "certainly", "undeniable", "must", "guaranteed"];
var STOPWORDS_EN = /* @__PURE__ */ new Set([
  "the",
  "and",
  "for",
  "with",
  "this",
  "that",
  "was",
  "were",
  "have",
  "from",
  "of",
  "in",
  "to",
  "a",
  "an",
  "on",
  "\u3084",
  "\u306E",
  "\u3053\u3068",
  "\u305F\u3081",
  "\u3053\u308C",
  "\u305D\u308C",
  "\u306B\u306F",
  "\u306A\u3069",
  "\u305D\u3057\u3066",
  "\u307E\u305F",
  "\u3088\u3046",
  "\u3044\u308B",
  "\u3059\u308B"
]);
var STOPWORDS_JA = /* @__PURE__ */ new Set([
  "\u3053\u308C",
  "\u305D\u308C",
  "\u3042\u308C",
  "\u3053\u3068",
  "\u3082\u306E",
  "\u305F\u3081",
  "\u3088\u3046",
  "\u306E\u3067",
  "\u304B\u3089",
  "\u305D\u3057\u3066",
  "\u307E\u305F",
  "\u3053\u3053",
  "\u305D\u3053",
  "\u3067\u306F",
  "\u306B\u306F"
]);
function collectPageFacts() {
  const url = location.href;
  const domain = location.hostname;
  const tld = domain.split(".").pop() ?? "";
  const title = document.title ?? "";
  const hasInfiniteScroll = Boolean(document.querySelector("[data-infinite-scroll], .infinite-scroll"));
  const recBlockCount = countRecommendationBlocks();
  const extScriptVendors = Array.from(document.querySelectorAll("script[src]")).map((el) => el.getAttribute("src") || "").filter((src) => /(recommend|analytics|personalize)/i.test(src)).slice(0, 10);
  const headings = {
    h1: document.querySelectorAll("h1").length,
    h2: document.querySelectorAll("h2").length,
    h3: document.querySelectorAll("h3").length
  };
  const links = Array.from(document.querySelectorAll("a[href]"));
  const linkStats = {
    total: links.length,
    external: links.filter((a) => !a.href.includes(domain)).length,
    citations: links.filter((a) => CITATION_SUFFIX.test(a.href)).length,
    internal: links.filter((a) => a.href.includes(domain)).length,
    numeric: links.filter((a) => /\d/.test(a.textContent ?? "")).length
  };
  const textSample = extractBodyText();
  const tokenCount = tokenize(textSample).length;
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
    lang: document.documentElement.lang || void 0,
    hasInfiniteScroll,
    recBlockCount,
    extScriptVendors,
    headings,
    linkStats,
    textSample,
    tokenCount,
    numericTokenCount,
    quoteLikeCount,
    emphasisMarks,
    namedEntities,
    yearCandidates
  };
}
function countRecommendationBlocks() {
  let total = 0;
  const nodes = document.querySelectorAll("*");
  RECOMMENDATION_LABELS.forEach((regex) => {
    total += Array.from(nodes).filter((el) => regex.test(el.textContent || "")).length;
  });
  return Math.min(total, 20);
}
function extractTextFeatures(pf) {
  const tokens = tokenize(pf.textSample);
  const topicTokens = rake(pf.textSample, tokens);
  const polarity = sentiment(tokens);
  const arousalCue = clamp(countMatches(tokens, EMOTION_WORDS) / Math.max(tokens.length, 1));
  const certaintyCueCount = countMatches(tokens, CERTAINTY_WORDS);
  const modalityAssertive = clamp(pf.quoteLikeCount / Math.max(pf.textSample.length / 500, 1));
  const stanceProxy = stanceScore(tokens) || stanceLexiconScore(pf.textSample, pf.lang?.startsWith("ja") ? "ja" : "en");
  const persuasionCue = clamp(countMatches(tokens, PERSUASION_WORDS) / Math.max(tokens.length, 1));
  return {
    topicTokens,
    polarity,
    arousalCue,
    certaintyCue: certaintyCueCount,
    modalityAssertive,
    stanceProxy,
    persuasionCue,
    namedEntities: pf.namedEntities,
    yearCandidates: pf.yearCandidates
  };
}
function deriveSessionEvents() {
  return {
    dwellMs: performance.now(),
    activeMs: performance.now(),
    scrollStops: 0,
    scrollSpeedVar: 0,
    tabSwitches: 0,
    findQueries: 0,
    clicks: { total: 0, source: 0, recommended: 0, citation: 0, external: 0 },
    nextHop: "internal"
  };
}
function tokenize(text2) {
  return text2.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
function sentiment(tokens) {
  const positive = ["good", "benefit", "\u6539\u5584"];
  const negative = ["bad", "\u5371\u6A5F", "worst"];
  const pos = countMatches(tokens, positive);
  const neg = countMatches(tokens, negative);
  if (pos + neg === 0) return 0;
  return clamp((pos - neg) / (pos + neg));
}
function countMatches(tokens, lexicon) {
  const set = new Set(lexicon);
  return tokens.filter((tok) => set.has(tok)).length;
}
function clamp(value) {
  if (Number.isNaN(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}
function extractBodyText() {
  return extractBodyTextFromDoc(document);
}
function extractBodyTextFromDoc(doc) {
  const main = doc.querySelector('article, main, [role="main"]');
  const text2 = (main?.textContent || doc.body?.innerText || "").replace(/\s+/g, " ");
  return text2.slice(0, 6e3);
}
function extractMainText(options) {
  const base = extractBodyTextFromDoc(options?.doc ?? document);
  if (options?.maxChars) return base.slice(0, options.maxChars);
  return base;
}
function aggregateHeadings(title) {
  const parts = [title];
  document.querySelectorAll("h1, h2").forEach((node) => {
    if (node.textContent) parts.push(node.textContent);
  });
  return parts.join(" ");
}
function extractNamedEntities(headerText, body) {
  const entities = /* @__PURE__ */ new Set();
  const regex = /[A-Z][a-z]+(?:\s[A-Z][a-z]+)*/g;
  let match;
  while ((match = regex.exec(headerText)) !== null) {
    entities.add(match[0]);
  }
  const quoteRegex = /[「《](.+?)[」》]/g;
  while ((match = quoteRegex.exec(body)) !== null) {
    if (match[1].length >= 2) entities.add(match[1]);
  }
  return Array.from(entities);
}
function rake(text2, tokens) {
  const phrases = [];
  let current = [];
  text2.toLowerCase().split(/[^a-zA-Z0-9\u3040-\u30ff\u4e00-\u9faf]+/).forEach((word) => {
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
  const freq = /* @__PURE__ */ new Map();
  const degree = /* @__PURE__ */ new Map();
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
    return { phrase: phrase.join(" "), score };
  });
  return scores.sort((a, b) => b.score - a.score).map((s) => s.phrase).concat(tokens.slice(0, 5)).filter(Boolean).slice(0, 10);
}
function stanceScore(tokens) {
  const support = countMatches(tokens, SUPPORT_WORDS);
  const critic = countMatches(tokens, CRITIC_WORDS);
  if (support + critic === 0) return 0;
  return clamp((support - critic) / (support + critic));
}
function stanceLexiconScore(text2, lang) {
  const positive = lang === "ja" ? [/支持/g, /推進/g, /賛成/g, /有効/g] : [/support/g, /benefit/g, /effective/g, /\bpro\b/g];
  const negative = lang === "ja" ? [/批判/g, /反対/g, /懸念/g, /危険/g, /問題/g] : [/criticis/g, /oppose/g, /concern/g, /risk/g, /problem/g];
  const score = regexCount(text2, positive) - regexCount(text2, negative);
  return Math.max(-1, Math.min(1, score));
}
function regexCount(text2, regs) {
  return regs.reduce((acc, reg) => acc + (text2.match(reg)?.length ?? 0), 0);
}
function buildContextFromDOM(doc = document) {
  const title = pick(
    metaContent(doc, "property", "og:title"),
    metaContent(doc, "name", "twitter:title"),
    textContent(doc, "h1"),
    doc.title
  );
  const desc = pick(
    metaContent(doc, "name", "description"),
    metaContent(doc, "property", "og:description"),
    textContent(doc, '[role="main"] p')
  );
  const keywordsMeta = metaContent(doc, "name", "keywords") || "";
  const keywords = keywordsMeta.split(",").map((s) => s.trim()).filter(Boolean);
  const jsonldEntries = Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).map((node) => safeParse(node.textContent || "")).filter(
    (obj) => obj && obj["@type"] && /Article|NewsArticle/i.test(Array.isArray(obj["@type"]) ? obj["@type"][0] : obj["@type"])
  );
  const jl = jsonldEntries[0] || {};
  const headline = jl.headline || jl.name;
  const aboutList = [].concat(jl.about ?? []).concat(jl.keywords ?? []).map((item) => typeof item === "string" ? item : "");
  const canonical = attr(doc, "link[rel=canonical]", "href") || location.href;
  const main = extractMainText({ doc, maxChars: 8e3 });
  const combined = [title, desc, main].filter(Boolean).join("\n");
  const { lang, tokens, phrases } = extractKeyphrasesJPEN(combined);
  const entities = extractEntitiesHeuristic(title ?? "", main);
  const dedupedTokens = dedupe([...phrases, ...keywords]);
  const dedupedEntities = dedupe([...aboutList, ...entities]);
  const doi = findFirstDOI(doc);
  return {
    title: (headline || title || "").trim(),
    desc: desc?.trim(),
    canonical,
    tokens: dedupedTokens.slice(0, 10),
    entities: dedupedEntities.slice(0, 10),
    lang,
    doi
  };
}
function metaContent(doc, attrName, value) {
  return doc.querySelector(`meta[${attrName}="${value}"]`)?.getAttribute("content") || null;
}
function attr(doc, selector, attribute) {
  return doc.querySelector(selector)?.getAttribute(attribute) || null;
}
function textContent(doc, selector) {
  return doc.querySelector(selector)?.textContent?.trim() || null;
}
function pick(...values) {
  for (const val of values) {
    if (val && val.trim()) return val;
  }
  return null;
}
function safeParse(payload) {
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}
function dedupe(list) {
  const set = /* @__PURE__ */ new Set();
  const result = [];
  list.forEach((item) => {
    if (item && !set.has(item)) {
      set.add(item);
      result.push(item);
    }
  });
  return result;
}
function detectLang(text2) {
  return /[\u3040-\u30ff\u4e00-\u9faf]/.test(text2) ? "ja" : "en";
}
function extractKeyphrasesJPEN(text2) {
  const lang = detectLang(text2);
  const tokens = lang === "ja" ? tokenizeJa(text2) : tokenizeEn(text2);
  const phrases = buildPhrases(tokens, lang);
  return { lang, tokens, phrases };
}
function tokenizeEn(text2) {
  return text2.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((tok) => tok.length > 2 && !STOPWORDS_EN.has(tok));
}
function tokenizeJa(text2) {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
    return Array.from(segmenter.segment(text2)).map((seg) => seg.segment.trim()).filter((tok) => tok.length > 1 && !STOPWORDS_JA.has(tok));
  }
  return text2.split(/[\s、。]+/).map((t) => t.trim()).filter((tok) => tok.length > 1 && !STOPWORDS_JA.has(tok));
}
function buildPhrases(tokens, lang) {
  if (lang === "en") return tokens;
  const phrases = [];
  let buffer = [];
  tokens.forEach((token) => {
    if (token.length <= 1) {
      if (buffer.length) {
        phrases.push(buffer.join(""));
        buffer = [];
      }
    } else {
      buffer.push(token);
    }
  });
  if (buffer.length) phrases.push(buffer.join(""));
  return phrases;
}
function extractEntitiesHeuristic(title, body) {
  const entities = /* @__PURE__ */ new Set();
  const enMatches = title.match(/[A-Z][a-z]+(?:\s[A-Z][a-z]+)*/g) || [];
  enMatches.forEach((m) => entities.add(m));
  const katakanaMatches = body.match(/[ァ-ヴー]{3,}/g) || [];
  katakanaMatches.forEach((m) => entities.add(m));
  const kanjiMatches = body.match(/[一-龥]{2,}(?:問題|計画|協定|市場|政策|委員会)/g) || [];
  kanjiMatches?.forEach((m) => entities.add(m));
  return Array.from(entities);
}
function findFirstDOI(doc) {
  const anchor = doc.querySelector('a[href*="doi.org/"]');
  if (anchor) {
    const match = anchor.getAttribute("href")?.match(/doi\.org\/(.+)$/);
    if (match) return match[1];
  }
  const text2 = doc.body?.innerText || "";
  const regex = /10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i;
  const found = text2.match(regex);
  return found ? found[0] : null;
}

// src/ui/colors.ts
var P = {
  load_scale: ["#2C7FB8", "#E6C229", "#D95F02"],
  conf_scale: ["#A6A6A6", "#7DB7E8", "#2C7FB8"],
  risk_cat: ["#3CB371", "#F0C419", "#D92D20"],
  att_scale: ["#8DA0CB", "#66C2A5", "#F29A61"],
  mode_bin: { explore: "#2C7FB8", exploit: "#3CB371", over: "#F29A61" },
  agency_scale: ["#A6A6A6", "#3CB371", "#F29A61"],
  div_scale: ["#3CB371", "#F0C419", "#D92D20"],
  fg: "#E6E7EA",
  bg: "#1F2328"
};
var CVD = {
  load_scale: ["#2C7FB8", "#F2C744", "#D95F02"],
  conf_scale: ["#9E9E9E", "#8DA0CB", "#4E79A7"],
  risk_cat: ["#4E79A7", "#F28E2B", "#E15759"],
  att_scale: ["#B39DDB", "#80CBC4", "#F28E2B"],
  mode_bin: { explore: "#4E79A7", exploit: "#80CBC4", over: "#F28E2B" },
  agency_scale: ["#9E9E9E", "#80CBC4", "#F28E2B"],
  div_scale: ["#80CBC4", "#F2C744", "#E15759"],
  fg: "#FFFFFF",
  bg: "#1F2328"
};
function clamp2(v) {
  return Math.max(0, Math.min(1, v));
}
function lerpColor(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = pa >> 16 & 255;
  const g = pa >> 8 & 255;
  const bl = pa & 255;
  const r2 = pb >> 16 & 255;
  const g2 = pb >> 8 & 255;
  const b2 = pb & 255;
  const nr = Math.round(r + (r2 - r) * t);
  const ng = Math.round(g + (g2 - g) * t);
  const nb = Math.round(bl + (b2 - bl) * t);
  return "#" + ((1 << 24) + (nr << 16) + (ng << 8) + nb).toString(16).slice(1);
}
function piecewiseScale(scale, value) {
  const t = clamp2(value);
  if (t <= 0.5) return lerpColor(scale[0], scale[1], t * 2);
  return lerpColor(scale[1], scale[2], (t - 0.5) * 2);
}
function bucket3(scale, value) {
  if (value < 0.34) return { hex: scale[0], label: "safe" };
  if (value < 0.67) return { hex: scale[1], label: "warn" };
  return { hex: scale[2], label: "risk" };
}
var last = {};
function applyHysteresis(axis, next) {
  const previous = last[axis];
  if (!previous) {
    last[axis] = next;
    return next;
  }
  if (previous.label === next.label) {
    last[axis] = next;
    return next;
  }
  const isHardFlip = previous.label === "safe" && next.label === "risk" || previous.label === "risk" && next.label === "safe";
  if (isHardFlip) return previous;
  last[axis] = next;
  return next;
}
function pickIconColor(input) {
  const scheme = input.scheme === "cvd_safe" ? CVD : P;
  const value = clamp2(input.value);
  switch (input.axis) {
    case "cognitive_load": {
      const hex = piecewiseScale(scheme.load_scale, value);
      const label = value < 0.33 ? "safe" : value < 0.66 ? "warn" : "risk";
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case "confidence": {
      const hex = piecewiseScale(scheme.conf_scale, value);
      const label = value < 0.33 ? "info" : value < 0.66 ? "neutral" : "safe";
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case "risk": {
      const result = applyHysteresis("risk", bucket3(scheme.risk_cat, value));
      return { hex: result.hex, fg: scheme.fg, bg: scheme.bg, label: result.label };
    }
    case "attention": {
      const overFocus = (input.secondary ?? 0) > 0.75;
      const hex = overFocus ? scheme.att_scale[2] : piecewiseScale(scheme.att_scale, value);
      const label = overFocus ? "warn" : value < 0.33 ? "warn" : value < 0.66 ? "safe" : "warn";
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case "mode": {
      const hex = value < 0.4 ? scheme.mode_bin.explore : value < 0.8 ? scheme.mode_bin.exploit : scheme.mode_bin.over;
      const label = value < 0.4 ? "info" : value < 0.8 ? "safe" : "warn";
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case "agency": {
      const hex = value < 0.4 ? scheme.agency_scale[0] : value < 0.8 ? scheme.agency_scale[1] : scheme.agency_scale[2];
      const label = value < 0.4 ? "neutral" : value < 0.8 ? "safe" : "warn";
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    case "diversity": {
      const { hex, label } = bucket3(scheme.div_scale, 1 - value);
      return { hex, fg: scheme.fg, bg: scheme.bg, label };
    }
    default:
      return { hex: scheme.bg, fg: scheme.fg, bg: scheme.bg, label: "neutral" };
  }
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
  return [...score.entries()].map(([text2, sc]) => ({ text: text2, score: sc })).filter((k) => k.text.length <= 12).sort((a, b) => b.score - a.score).slice(0, maxTerms);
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

// src/common/perf.ts
var Perf = class {
  constructor() {
    this.samples = [];
  }
  start(label) {
    performance.mark(`${label}-s`);
  }
  end(label) {
    performance.mark(`${label}-e`);
    performance.measure(label, `${label}-s`, `${label}-e`);
    const measures = performance.getEntriesByName(label);
    const latest = measures[measures.length - 1];
    if (latest) this.samples.push(latest.duration);
    performance.clearMarks(`${label}-s`);
    performance.clearMarks(`${label}-e`);
    performance.clearMeasures(label);
  }
  p95() {
    if (!this.samples.length) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const idx = Math.ceil(0.95 * sorted.length) - 1;
    return sorted[Math.max(0, idx)];
  }
  count() {
    return this.samples.length;
  }
};

// src/content/hud.ts
var root = null;
var wrap = null;
var latestState = null;
var panelVisible = false;
var vizMode = "map";
var weightCache = { diversity: 0.6, evidence: 0.7, arousal: 0.3 };
var activeLens = "epistemic";
var renderPerf = new Perf();
var actionPerf = new Perf();
function mountHud() {
  if (document.getElementById("cc-hud-host")) return;
  const host = document.createElement("div");
  host.id = "cc-hud-host";
  host.style.position = "fixed";
  host.style.right = "20px";
  host.style.bottom = "20px";
  host.style.zIndex = "2147483647";
  document.documentElement.appendChild(host);
  root = host.attachShadow({ mode: "open" });
  wrap = document.createElement("div");
  wrap.id = "wrap";
  const style = document.createElement("style");
  style.textContent = HUD_CSS;
  root.append(style, wrap);
  chrome.storage.local.get("cc:weights").then((res) => {
    weightCache = { ...weightCache, ...res["cc:weights"] ?? {} };
    render();
  });
}
function renderHud(state) {
  renderPerf.start("hud-render");
  latestState = normalizeState(state);
  render();
  renderPerf.end("hud-render");
  maybeLogPerf("hud-render", renderPerf);
}
function render() {
  if (!wrap) return;
  const state = latestState;
  if (state) activeLens = state.activeLens ?? activeLens;
  const detailMarkup = state ? renderDetails(state) : "";
  wrap.innerHTML = `
    <div class="dot" ${dotStyle(state)}></div>
    <div class="panel ${panelVisible ? "open" : ""}">
      ${state ? renderMini(state) : '<div class="hint dim">\u89B3\u6E2C\u3092\u84C4\u7A4D\u3057\u3066\u3044\u307E\u3059\u2026</div>'}
      ${detailMarkup}
    </div>`;
  wrap.querySelector(".dot")?.addEventListener("click", togglePanel);
  if (!state) return;
  wrap.querySelector("#cc-alt")?.addEventListener("click", () => openAction("counter"));
  wrap.querySelector("#cc-evi")?.addEventListener("click", () => openAction("evidence"));
  wrap.querySelector("#cc-read")?.addEventListener(
    "click",
    () => chrome.runtime.sendMessage({ type: "CC_SAVE_LATER", meta: getPageMetaSnapshot() })
  );
  wrap.querySelector("[data-view-toggle]")?.addEventListener("click", toggleVizMode);
  wrap.querySelectorAll("[data-choice]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      const choice = event.currentTarget.dataset.choice;
      if (choice === "later") {
        chrome.runtime.sendMessage({ type: "CC_SAVE_LATER", meta: getPageMetaSnapshot() });
      } else {
        openAction(choice);
      }
    });
  });
  wrap.querySelectorAll("input[data-weight]").forEach((input) => {
    input.addEventListener("input", (event) => {
      const target = event.currentTarget;
      const key = target.dataset.weight;
      const value = Number(target.value);
      updateWeight(key, value);
    });
  });
  wrap.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      const preset = event.currentTarget.dataset.preset;
      if (preset) applyLensPreset(preset);
    });
  });
  wrap.querySelectorAll("[data-lens-choice]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      const lens = event.currentTarget.dataset.lensChoice;
      if (lens && lens !== activeLens) {
        activeLens = lens;
        chrome.runtime.sendMessage({ type: "HUD_LENS_SET", lens });
        render();
      }
    });
  });
  initializeVisuals(state);
}
function togglePanel() {
  panelVisible = !panelVisible;
  render();
}
function toggleVizMode() {
  vizMode = vizMode === "map" ? "radar" : "map";
  render();
}
function openAction(kind) {
  if (kind === "counter" || kind === "evidence") {
    const label = `hud-${kind}`;
    actionPerf.start(label);
    const query = buildQuery(kind);
    if (query) {
      window.open(`https://www.google.com/search?q=${encodeURIComponent(query)}`, "_blank");
      actionPerf.end(label);
      maybeLogPerf(label, actionPerf);
      return;
    }
    actionPerf.end(label);
  }
  const links = latestState?.actionLinks?.[kind] ?? [];
  const validLinks = links.filter(Boolean);
  const targets = validLinks.length ? validLinks : buildFallbackLinks(kind);
  if (!targets.length) return;
  chrome.runtime.sendMessage({ type: "CC_OPEN_URLS", urls: targets });
}
function renderMini(state) {
  const { scores, hint } = state;
  return `
    <div class="mini">
      <div class="cc-bars">
        ${miniBar("D", "\u591A\u69D8\u6027\uFF08\u51FA\u6240\u30FB\u8996\u70B9\u306E\u5E83\u3055\uFF09", clamp01(scores.diversity), "cc-d")}
        ${miniBar("E", "\u6839\u62E0\uFF081 - Evidence Thinness\uFF09", clamp01(1 - scores.evidenceThin), "cc-e")}
        ${miniBar("Em", "\u60C5\u52D5\u306E\u5F37\u3055\uFF08Arousal Intake\uFF09", clamp01(scores.arousalIntake), "cc-em")}
      </div>
      <div class="cc-hint" title="D: \u591A\u69D8\u6027 / E: Evidence / Em: \u60C5\u52D5">${hint}</div>
      <div class="cc-actions">
        <button id="cc-alt">\u5225\u8996\u70B9</button>
        <button id="cc-evi">\u4E00\u6B21\u60C5\u5831</button>
        <button id="cc-read">\u5F8C\u3067\u8AAD\u3080</button>
      </div>
    </div>`;
}
function miniBar(tag, description, value, cls) {
  return `
    <div class="cc-bar" title="${description}">
      <span class="cc-tag ${cls}">${tag}</span>
      <div class="cc-track">
        <div class="cc-fill ${cls}" style="width:${pct(value)}"></div>
      </div>
      <span class="cc-value">${formatScore(value)}</span>
    </div>`;
}
function renderDetails(state) {
  return `
    <details class="more cc-detail" ${panelVisible ? "open" : ""}>
      <summary>\u8A73\u7D30\u3092\u898B\u308B</summary>
      <div class="detail-grid">
        <div class="col map-col">
          <div class="viz-header">
            <span>\u73FE\u5728\u5730\u306E\u4FEF\u77B0</span>
            <button type="button" data-view-toggle>
              ${vizMode === "map" ? "\u30EC\u30FC\u30C0\u30FC\u8868\u793A" : "\u30DE\u30C3\u30D7\u8868\u793A"}
            </button>
          </div>
          ${vizMode === "map" ? renderMapSection(state) : renderRadar(state)}
          ${renderHistoryStrips(state)}
          ${renderQueryDebug(state)}
        </div>
        <div class="col narrative-col">
          ${renderSlrc(state)}
          ${renderReasons(state)}
          ${renderChoices()}
          ${renderLensControls()}
        </div>
      </div>
    </details>`;
}
function renderMapSection(state) {
  const copy = LENS_COPY[activeLens];
  return `
    <div class="map">
      ${renderLensToggle()}
      <div class="map-header">${copy.title}</div>
      <div class="cc-map" data-map>
        <canvas class="cc-map-canvas" aria-label="${copy.title}"></canvas>
        <div class="cc-q q-tl">${copy.quadrants.tl}</div>
        <div class="cc-q q-tr">${copy.quadrants.tr}</div>
        <div class="cc-q q-bl">${copy.quadrants.bl}</div>
        <div class="cc-q q-br">${copy.quadrants.br}</div>
      </div>
    </div>`;
}
function initializeVisuals(state) {
  const mapEl = wrap?.querySelector(".cc-map");
  if (mapEl) drawMap(mapEl, state.lensPaths[activeLens] ?? []);
}
function drawMap(container, path) {
  const canvas = container.querySelector("canvas");
  if (!canvas) return;
  const rect = container.getBoundingClientRect();
  const width = Math.round(rect.width || 240);
  const height = Math.round(clamp3(width * 0.6, 160, 280));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== width * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "rgba(15,20,31,0.9)";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(width / 2, 0);
  ctx.lineTo(width / 2, height);
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(67,160,71,0.45)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const rx = width * 0.18;
  const ry = height * 0.18;
  ctx.ellipse(width * 0.76, height * 0.28, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  const points = (path.length ? path : [{ x: 0.5, y: 0.5 }]).map((p) => ({
    x: clamp01(p.x),
    y: clamp01(p.y)
  }));
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.beginPath();
  points.forEach((p, index) => {
    const x = width * p.x;
    const y = height * (1 - p.y);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  const current = points[0];
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(width * current.x, height * (1 - current.y), 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
function renderRadar(state) {
  const axes = [
    { label: "D", value: clamp01(state.scores.diversity) },
    { label: "E", value: clamp01(1 - state.scores.evidenceThin) },
    { label: "Em", value: clamp01(state.scores.arousalIntake) },
    { label: "Ag", value: clamp01(state.scores.agency) },
    { label: "Bubble", value: clamp01(1 - state.scores.bubble) },
    { label: "Persuasion", value: clamp01(1 - state.scores.persuasion) }
  ];
  const size = 260;
  const center = size / 2;
  const radius = size / 2 - 24;
  const levels = [0.33, 0.66, 1];
  const polygon = axes.map((axis, idx) => {
    const angle = Math.PI * 2 * idx / axes.length - Math.PI / 2;
    const r = radius * axis.value;
    const x = center + r * Math.cos(angle);
    const y = center + r * Math.sin(angle);
    return `${x},${y}`;
  }).join(" ");
  const grid = levels.map((level) => {
    const points = axes.map((_, idx) => {
      const angle = Math.PI * 2 * idx / axes.length - Math.PI / 2;
      const r = radius * level;
      const x = center + r * Math.cos(angle);
      const y = center + r * Math.sin(angle);
      return `${x},${y}`;
    }).join(" ");
    return `<polygon points="${points}" class="radar-grid" />`;
  }).join("");
  const labels = axes.map((axis, idx) => {
    const angle = Math.PI * 2 * idx / axes.length - Math.PI / 2;
    const r = radius + 12;
    const x = center + r * Math.cos(angle);
    const y = center + r * Math.sin(angle);
    return `<text x="${x}" y="${y}" class="radar-label">${axis.label}</text>`;
  }).join("");
  return `
    <div class="radar">
      <svg viewBox="0 0 ${size} ${size}" role="img" aria-label="D/E/Em/Agency/Bubble/Persuasion \u306E\u30EC\u30FC\u30C0\u30FC">
        ${grid}
        <polygon points="${polygon}" class="radar-shape" />
        ${labels}
      </svg>
    </div>`;
}
function renderHistoryStrips(state) {
  const strips = state.historyStrips;
  return `
    <div class="history-strips">
      ${stripRow("Evidence", strips.evidence, "var(--cc-blue)")}
      ${stripRow("Curation", strips.curation, "var(--cc-orange)")}
      ${stripRow("Novelty", strips.novelty, "var(--cc-green)")}
      ${diversityRow(strips.diversity)}
    </div>`;
}
function stripRow(label, values, color) {
  const points = (values ?? []).slice(0, 10);
  const dots = points.map(
    (val) => `<span class="strip-dot" style="height:${6 + val * 10}px; opacity:${0.45 + val * 0.5}; background:${color};"></span>`
  ).join("");
  return `
    <div class="strip">
      <div class="strip-label">${label}</div>
      <div class="strip-track">${dots}</div>
    </div>`;
}
function diversityRow(values) {
  const val = values?.[0] ?? 0;
  return `
    <div class="strip diversity">
      <div class="strip-label">Diversity</div>
      <div class="diversity-gauge"><span style="width:${pct(val)}"></span></div>
      <span class="strip-value">${formatScore(val)}</span>
    </div>`;
}
function renderReasons(state) {
  const chips = state.reasons.map((reason) => `<div class="chip"><strong>${reason.label}</strong><span>${reason.detail}</span></div>`).join("");
  return `<div class="reasons"><div class="section-title">\u8981\u56E0\u30C8\u30C3\u30D73</div>${chips}</div>`;
}
function renderSlrc(state) {
  const block = state.slrc;
  const reasonList = block.reasons.map((reason) => `<li>${reason.label} \u2014 ${reason.detail}</li>`).join("");
  return `
    <section class="slrc">
      <div class="slrc-row"><span class="slrc-tag">S</span><p>${block.state}</p></div>
      <div class="slrc-row"><span class="slrc-tag">L</span><p>${block.risk}</p></div>
      <div class="slrc-row">
        <span class="slrc-tag">R</span>
        <div>
          <p>\u8981\u56E0\u30C8\u30C3\u30D72</p>
          <ul>${reasonList}</ul>
        </div>
      </div>
    </section>`;
}
function renderChoices() {
  return `
    <section class="choices">
      <div class="choices-grid">
        <button type="button" data-choice="counter">\u53CD\u5BFE\u5074\u3092\u898B\u308B\uFF082\u4EF6\u30FB2\u5206\uFF09</button>
        <button type="button" data-choice="evidence">\u4E00\u6B21\u8CC7\u6599\u3067\u78BA\u304B\u3081\u308B\uFF08PDF/\u7D71\u8A08\uFF09</button>
        <button type="button" data-choice="later">\u4FDD\u5B58\u3057\u3066\u5F8C\u3067\u6BD4\u8F03</button>
      </div>
    </section>`;
}
function renderQueryDebug(state) {
  const debug = state.actionLinks?.debug;
  if (!debug) return "";
  const keys = debug.keyPhrases.join(" / ") || "\u2015";
  const excluded = debug.excludedDomains.join(", ") || "\u2015";
  return `
    <div class="query-debug">
      <div>\u4F7F\u3063\u305F\u30AD\u30FC\u30D5\u30EC\u30FC\u30BA\uFF1A<span>${keys}</span></div>
      <div>\u9664\u5916\u30B5\u30A4\u30C8\uFF1A<span>${excluded}</span></div>
    </div>`;
}
function renderLensControls() {
  return `
    <div class="cc-lens">
      <div class="section-title">\u8868\u793A\u30EC\u30F3\u30BA</div>
      <p class="lens-help">Epistemic=\u6839\u62E0\u2715\u63A8\u85A6\u3001Bubble=\u666E\u6BB5\u3068\u306E\u30BA\u30EC\u3001Discovery=\u65B0\u898F\u6027\u3002\u72B6\u6CC1\u306B\u5408\u308F\u305B\u3066\u898B\u3048\u65B9\u3092\u5207\u308A\u66FF\u3048\u3089\u308C\u307E\u3059\u3002</p>
      <div class="cc-lens-presets">
        <button type="button" data-preset="evidence">\u8A3C\u62E0\u91CD\u8996</button>
        <button type="button" data-preset="explore">\u63A2\u7D22\u30E2\u30FC\u30C9</button>
        <button type="button" data-preset="calm">\u843D\u3061\u7740\u304D</button>
      </div>
      <div class="weights">
        <label>D<input data-weight="diversity" type="range" min="0" max="1" step="0.05" value="${weightCache.diversity}"></label>
        <label>E<input data-weight="evidence" type="range" min="0" max="1" step="0.05" value="${weightCache.evidence}"></label>
        <label>Em<input data-weight="arousal" type="range" min="0" max="1" step="0.05" value="${weightCache.arousal}"></label>
      </div>
    </div>`;
}
function renderLensToggle() {
  const lenses = [
    { id: "epistemic", label: "Epistemic" },
    { id: "bubble", label: "Bubble" },
    { id: "discovery", label: "Discovery" }
  ];
  const subtitle = LENS_COPY[activeLens]?.subtitle ?? "";
  return `
    <div class="cc-lens-toggle">
      ${lenses.map(
    (lens) => `
          <button type="button" data-lens-choice="${lens.id}" class="${lens.id === activeLens ? "active" : ""}">
            ${lens.label}
          </button>`
  ).join("")}
    </div>
    <div class="lens-subcopy">${subtitle}</div>`;
}
function dotStyle(state) {
  if (!state) return "";
  const scheme = getScheme();
  const color = pickIconColor({ axis: selectAxis(state), value: selectDotValue(state), scheme }).hex;
  return `style="background:${color}"`;
}
function selectAxis(state) {
  if (state.scores.bubble > 0.7 && state.scores.evidenceThin > 0.6) return "risk";
  if (state.scores.diversity < 0.4) return "diversity";
  return "confidence";
}
function selectDotValue(state) {
  const axis = selectAxis(state);
  switch (axis) {
    case "risk":
      return state.scores.bubble;
    case "diversity":
      return state.scores.diversity;
    default:
      return 1 - state.scores.evidenceThin;
  }
}
function getScheme() {
  return document.documentElement.dataset.theme === "cvd-safe" ? "cvd_safe" : "default";
}
function pct(value) {
  return Math.round(clamp01(value) * 100) + "%";
}
function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
function formatScore(value) {
  return clamp01(value).toFixed(2);
}
function clamp3(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
var LENS_PRESETS = {
  evidence: { diversity: 0.4, evidence: 0.9, arousal: 0.2 },
  explore: { diversity: 0.85, evidence: 0.4, arousal: 0.3 },
  calm: { diversity: 0.5, evidence: 0.6, arousal: 0.1 }
};
function applyLensPreset(preset) {
  const config = LENS_PRESETS[preset];
  if (!config) return;
  Object.keys(config).forEach((key) => {
    const value = config[key];
    const input = wrap?.querySelector(`input[data-weight="${key}"]`);
    if (input) input.value = value.toString();
    updateWeight(key, value);
  });
}
function updateWeight(key, value) {
  const clamped = clamp01(value);
  weightCache[key] = clamped;
  chrome.runtime.sendMessage({ type: "HUD_WEIGHT_TWEAK", key, value: clamped });
}
function normalizeState(state) {
  const normalizedPaths = {
    epistemic: state.lensPaths?.epistemic ?? [],
    bubble: state.lensPaths?.bubble ?? [],
    discovery: state.lensPaths?.discovery ?? []
  };
  const normalizedStrips = {
    evidence: state.historyStrips?.evidence ?? [],
    curation: state.historyStrips?.curation ?? [],
    novelty: state.historyStrips?.novelty ?? [],
    diversity: state.historyStrips?.diversity ?? []
  };
  const normalizedActions = state.actionLinks ?? {
    counter: [],
    evidence: [],
    debug: { keyPhrases: [], excludedDomains: [] }
  };
  const normalizedSlrc = state.slrc ?? {
    state: state.hint ?? "\u89B3\u6E2C\u3092\u84C4\u7A4D\u3057\u3066\u3044\u307E\u3059",
    risk: "\u50BE\u5411\u3092\u8A08\u6E2C\u4E2D\u3067\u3059",
    reasons: state.reasons?.slice(0, 2) ?? []
  };
  return {
    ...state,
    lensPaths: normalizedPaths,
    historyStrips: normalizedStrips,
    activeLens: state.activeLens ?? activeLens,
    actionLinks: normalizedActions,
    slrc: normalizedSlrc
  };
}
function buildFallbackLinks(kind) {
  const title = document.title || "";
  const host = location.hostname || "";
  const base = title ? `"${title.slice(0, 80)}"` : host;
  if (kind === "counter") {
    return [`https://www.google.com/search?q=${encodeURIComponent(`${base} criticism OR concerns`)}&tbm=nws&tbs=qdr:w`];
  }
  return [
    `https://www.google.com/search?q=${encodeURIComponent(`${base} site:doi.org OR site:arxiv.org filetype:pdf`)}`,
    `https://www.google.com/search?q=${encodeURIComponent(`${base} site:.gov OR site:.edu OR site:*.go.jp`)}`
  ];
}
function buildQuery(kind) {
  const meta = getPageMetaSnapshot();
  const title = meta?.title || document.title || "";
  const bodySample = meta?.bodySample || document.body?.innerText?.replace(/\s+/g, " ").slice(0, 2e3) || "";
  const domain = meta?.domain || location.hostname || "";
  if (!title && !bodySample) return null;
  if (kind === "counter") {
    return buildAltPerspectiveQuery(title, bodySample, domain);
  }
  return buildPrimarySourceQuery(title, bodySample);
}
function maybeLogPerf(label, perf) {
  if (perf.count() >= 50) {
    console.info(`[CC Perf] ${label} p95=${perf.p95().toFixed(1)}ms`);
  }
}
function getPageMetaSnapshot() {
  return window.__ccPageMeta ?? null;
}
var LENS_COPY = {
  epistemic: {
    title: "Epistemic Lens\uFF08Evidence \xD7 Curation\uFF09",
    subtitle: "\u6839\u62E0\u3068\u63A8\u85A6\u306E\u5F37\u3055\u3067\u201C\u4ECA\u306E\u7ACB\u811A\u70B9\u201D\u3092\u6349\u3048\u307E\u3059",
    quadrants: {
      tl: "\u4E00\u6B21\u8CC7\u6599\u3078<br>\u51FA\u5178\u30FB\u30C7\u30FC\u30BF\u78BA\u8A8D",
      tr: "\u826F\u597D\uFF1A\u81EA\u5F8B\u3067\u78BA\u8A8D",
      bl: "\u8996\u91CE\u3092\u5E83\u3052\u308B<br>\u4ED6\u51FA\u6240\u3078",
      br: "\u5225\u8996\u70B9\u3092\u5F53\u3066\u308B<br>\u63A8\u85A6\u4F9D\u5B58\u306B\u6CE8\u610F"
    }
  },
  bubble: {
    title: "Bubble Lens\uFF08Evidence \xD7 Stance Deviation\uFF09",
    subtitle: "\u666E\u6BB5\u306E\u81EA\u5206\u304B\u3089\u306E\u30BA\u30EC\u91CF\u3092\u628A\u63E1\u3057\u307E\u3059",
    quadrants: {
      tl: "\u666E\u6BB5\u3068\u9055\u3046\u8996\u70B9<br>\u504F\u308A\u306B\u304F\u3044\u72B6\u614B",
      tr: "\u53CD\u8A3C\u30C1\u30E3\u30F3\u30B9<br>\u9006\u7ACB\u5834\u3092\u8A18\u9332",
      bl: "\u81EA\u5DF1\u30D0\u30A4\u30A2\u30B9\u8FD1\u508D<br>\u610F\u56F3\u7684\u306B\u53CD\u8A3C\u3078",
      br: "\u540C\u8ABF\u30BE\u30FC\u30F3<br>\u5225\u8996\u70B9\u3092\u958B\u304F"
    }
  },
  discovery: {
    title: "Discovery Lens\uFF08Evidence \xD7 Novelty\uFF09",
    subtitle: "\u6700\u8FD1\u898B\u3066\u3044\u306A\u3044\u65B0\u898F\u6027\u3092\u53EF\u8996\u5316\u3057\u307E\u3059",
    quadrants: {
      tl: "\u672A\u77E5\u9818\u57DF<br>\u6642\u9593\u3092\u533A\u5207\u3063\u3066\u78BA\u8A8D",
      tr: "\u672A\u77E5 \xD7 \u6839\u62E0\u539A\u3081<br>\u767A\u898B\u3092\u30E1\u30E2",
      bl: "\u65E2\u77E5\u7BC4\u56F2<br>\u6DF1\u6398\u308A or \u5207\u308A\u4E0A\u3052",
      br: "\u65E2\u77E5 \xD7 \u6839\u62E0\u8584<br>\u5224\u65AD\u4FDD\u7559"
    }
  }
};
var HUD_CSS = `
:host{
  font-family: 'Inter', 'Noto Sans JP', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  color: var(--cc-fg, #e6e7ea);
  --cc-green: #43A047;
  --cc-blue: #1E88E5;
  --cc-orange: #FB8C00;
  --cc-gray: #9E9E9E;
  --cc-bg: #16181c;
  --cc-surface: #1f2328;
  --cc-border: #2a2e34;
  --cc-fg: #e6e7ea;
  --cc-muted: #a9acb4;
  --cc-radar: clamp(180px, 22vw, 260px);
}
#wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  color: var(--cc-fg);
}
.dot {
  width: 32px;
  height: 32px;
  border-radius: 999px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45), inset 0 0 0 1px rgba(255,255,255,.08);
  cursor: pointer;
}
.panel {
  width: 340px;
  max-height: 60vh;
  overflow-y: auto;
  background: var(--cc-bg);
  border: 1px solid var(--cc-border);
  border-radius: 16px;
  padding: 14px;
  display: none;
  box-shadow: 0 16px 32px rgba(0,0,0,.45);
  color: var(--cc-fg);
  mix-blend-mode: normal;
}
.panel.open { display: block; }
.mini { display: flex; flex-direction: column; gap: 8px; }
.cc-bars { display: flex; flex-direction: column; gap: 8px; margin-bottom: 4px; }
.cc-bar { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--cc-muted); }
.cc-tag { width: 28px; text-align: center; color: #fff; font-weight: 700; border-radius: 6px; padding: 2px 0; font-size: 11px; }
.cc-tag.cc-d { background: var(--cc-green); }
.cc-tag.cc-e { background: var(--cc-blue); }
.cc-tag.cc-em { background: var(--cc-orange); }
.cc-track { flex: 1; height: 8px; background: #232731; border-radius: 999px; overflow: hidden; }
.cc-fill { height: 100%; border-radius: 999px; transition: width .25s ease; }
.cc-fill.cc-d { background: var(--cc-green); }
.cc-fill.cc-e { background: var(--cc-blue); }
.cc-fill.cc-em { background: var(--cc-orange); }
.cc-value { min-width: 42px; text-align: right; font-variant-numeric: tabular-nums; color: var(--cc-fg); }
.cc-hint { font-size: 12px; color: var(--cc-muted); }
.cc-actions { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.cc-actions button {
  border: 1px solid var(--cc-border);
  border-radius: 10px;
  padding: 6px 8px;
  font-size: 12px;
  cursor: pointer;
  background: #1d202b;
  color: var(--cc-fg);
}
.cc-actions button:hover { background: #262a33; }
.hint.dim { color: var(--cc-muted); font-size: 12px; }
.more { margin-top: 12px; color: var(--cc-fg); }
.more summary { cursor: pointer; font-size: 13px; color: var(--cc-muted); }
.more[open] summary { margin-bottom: 10px; }
.cc-detail { max-height: clamp(260px, 40vh, 520px); overflow: auto; }
@media (min-width: 1200px) and (min-height: 800px) {
  .cc-detail { max-height: none; overflow: visible; }
}
.detail-grid { display: grid; grid-template-columns: 1fr; gap: 16px; }
@media (min-width: 900px) {
  .detail-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
}
.col { display: flex; flex-direction: column; gap: 12px; }
.viz-header { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--cc-muted); margin-bottom: 6px; }
.viz-header button {
  border: 1px solid var(--cc-border);
  background: #202431;
  color: var(--cc-fg);
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 11px;
  cursor: pointer;
}
.cc-lens-toggle { display: flex; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
.cc-lens-toggle button {
  flex: 1;
  border: 1px solid var(--cc-border);
  border-radius: 999px;
  padding: 4px 0;
  font-size: 11px;
  background: transparent;
  color: var(--cc-muted);
  cursor: pointer;
}
.cc-lens-toggle button.active {
  background: #1d2332;
  color: var(--cc-fg);
  border-color: var(--cc-blue);
}
.lens-subcopy { font-size: 11px; color: var(--cc-muted); margin-top: -4px; }
.map { margin: 8px 0 4px; }
.map-header { font-size: 12px; color: var(--cc-muted); margin-bottom: 6px; }
.cc-map { position: relative; width: 100%; }
.cc-map-canvas { display: block; width: 100%; height: auto; border-radius: 10px; border: 1px solid #2a2e34; }
.cc-q { position: absolute; color: var(--cc-muted); font: 600 12px/1.3 system-ui; max-width: 46%; word-break: break-word; }
.q-tl { left: 6px; top: 6px; }
.q-tr { right: 6px; top: 6px; text-align: right; }
.q-bl { left: 6px; bottom: 6px; }
.q-br { right: 6px; bottom: 6px; text-align: right; }
.radar { width: var(--cc-radar); max-width: 100%; margin: 0 auto; }
.radar svg { width: 100%; height: auto; }
.radar-grid { fill: none; stroke: #2e3342; stroke-width: 1; }
.radar-shape { fill: rgba(30,136,229,0.18); stroke: #1E88E5; stroke-width: 2; }
.radar-label { font-size: 11px; fill: var(--cc-muted); text-anchor: middle; dominant-baseline: middle; }
.history-strips { margin-top: 10px; display: flex; flex-direction: column; gap: 6px; }
.strip { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--cc-muted); }
.strip-label { min-width: 70px; }
.strip-track { flex: 1; display: flex; gap: 2px; align-items: flex-end; }
.strip-dot { width: 6px; border-radius: 3px; background: var(--cc-blue); display: inline-block; }
.strip.diversity { align-items: center; }
.diversity-gauge { flex: 1; height: 6px; background: #1f2331; border-radius: 999px; overflow: hidden; }
.diversity-gauge span { display: block; height: 100%; background: var(--cc-green); }
.strip-value { font-variant-numeric: tabular-nums; color: var(--cc-fg); font-size: 12px; min-width: 40px; text-align: right; }
.slrc { background: #111622; border-radius: 12px; padding: 10px; display: flex; flex-direction: column; gap: 10px; }
.slrc-row { display: flex; gap: 10px; font-size: 12px; color: var(--cc-fg); }
.slrc-row ul { margin: 4px 0 0; padding-left: 16px; color: var(--cc-muted); }
.slrc-tag { width: 22px; height: 22px; border-radius: 999px; background: #1f2332; color: var(--cc-fg); display: inline-flex; align-items: center; justify-content: center; font-weight: 700; }
.choices { margin-top: 12px; }
.choices-grid { display: grid; gap: 8px; }
.choices button {
  border: 1px solid var(--cc-border);
  border-radius: 10px;
  padding: 8px 10px;
  background: #1c202c;
  color: var(--cc-fg);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.choices button:hover { background: #242936; }
.query-debug { font-size: 11px; color: var(--cc-muted); display: flex; flex-direction: column; gap: 2px; }
.query-debug span { color: var(--cc-fg); }
.score-table { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-top: 12px; font-size: 12px; }
.score-row { display: flex; justify-content: space-between; background: #0e1119; padding: 6px 8px; border-radius: 8px; }
.reasons { margin-top: 12px; }
.section-title { font-size: 13px; font-weight: 600; margin-bottom: 6px; }
.chip { background: #111522; padding: 8px; border-radius: 10px; font-size: 12px; margin-bottom: 6px; }
.chip strong { display: block; color: #fff; margin-bottom: 2px; }
.cc-lens { margin-top: 12px; }
.lens-help { font-size: 11px; color: var(--cc-muted); margin-bottom: 6px; line-height: 1.4; }
.cc-lens-presets { display: flex; gap: 8px; margin-bottom: 8px; }
.cc-lens-presets button {
  flex: 1;
  border: 1px solid var(--cc-border);
  border-radius: 8px;
  padding: 6px;
  font-size: 12px;
  background: #1b1f2c;
  color: var(--cc-fg);
  cursor: pointer;
}
.cc-lens-presets button:hover { background: #212634; }
.weights { margin-top: 6px; font-size: 12px; display: grid; gap: 8px; }
.weights label { display: flex; gap: 8px; align-items: center; color: var(--cc-muted); }
.weights input { flex: 1; accent-color: var(--cc-blue); }
.panel::-webkit-scrollbar { width: 6px; }
.panel::-webkit-scrollbar-thumb { background: #2f3442; border-radius: 999px; }
`;

// src/content/content_script.ts
mountHud();
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "SCORES_UPDATED") {
    renderHud(message.payload);
  }
});
chrome.storage.local.get("cc:hudState").then((res) => {
  const payload = res["cc:hudState"];
  if (payload) renderHud(payload);
});
var facts = collectPageFacts();
var text = extractTextFeatures(facts);
var events = deriveSessionEvents();
var context = buildContextFromDOM();
var pageMeta = {
  url: facts.url,
  title: facts.title,
  summary: buildLocalSummary(facts.textSample),
  domain: facts.domain,
  bodySample: facts.textSample.slice(0, 2e3)
};
window.__ccPageMeta = pageMeta;
chrome.runtime.sendMessage({
  type: "PAGE_FACTS_COLLECTED",
  payload: { facts, text, events, context }
});
function buildLocalSummary(sample) {
  return (sample || "").split(/[。.!?]/).map((line) => line.trim()).filter(Boolean).slice(0, 3);
}
//# sourceMappingURL=content_script.js.map
