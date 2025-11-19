"use strict";
(() => {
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

  // src/common/constants.ts
  var EWMA_ALPHA = 0.1;
  var NOVELTY_WINDOW_K = 10;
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
  function perK(count, tokens) {
    return count / Math.max(1, tokens / 1e3);
  }
  function minmax01(value, maxValue) {
    const z = value / Math.max(1e-9, maxValue);
    return Math.max(0, Math.min(1, z));
  }
  function sigmoid(x) {
    return 1 / (1 + Math.exp(-x));
  }
  function clamp(value) {
    if (Number.isNaN(value)) return 0;
    return Math.max(0, Math.min(1, value));
  }

  // src/pilot.ts
  (() => {
    if (window.__CC_V2_ACTIVE__) return;
    window.__CC_V2_ACTIVE__ = true;
    const MODE_KEY = "cc.mode";
    const HARD_OFF = "cc.hardOff";
    window.addEventListener("keydown", (e) => {
      if (e.altKey && e.shiftKey && e.code === "KeyP") {
        chrome.storage.local.set({ [MODE_KEY]: "v1" });
        const host = document.getElementById("cc2-hud-host");
        if (host) host.remove();
        console.warn("[CC V2] Panic rollback \u2192 v1");
      }
    });
    function healthCheck() {
      setTimeout(() => {
        if (!document.getElementById("cc2-hud-host")) {
          chrome.storage.local.set({ [MODE_KEY]: "v1" });
          console.warn("[CC V2] Healthcheck failed \u2192 fallback v1");
        }
      }, 2e3);
    }
    const ENTITY_MAX = 50;
    const COS_EPS = 1e-9;
    const CF_KEY = "cc2.casefiles";
    const BL_KEY = "cc2.baseline";
    async function addCaseFile(cf) {
      const got = await chrome.storage.local.get(CF_KEY);
      const arr = got[CF_KEY] ?? [];
      const next = arr.concat(cf).slice(-200);
      await chrome.storage.local.set({ [CF_KEY]: next });
    }
    async function getRecent(n = NOVELTY_WINDOW_K) {
      const got = await chrome.storage.local.get(CF_KEY);
      const arr = got[CF_KEY] ?? [];
      return arr.slice(-n);
    }
    async function getBaseline() {
      const got = await chrome.storage.local.get(BL_KEY);
      return got[BL_KEY] ?? null;
    }
    async function setBaseline(bl) {
      await chrome.storage.local.set({ [BL_KEY]: bl });
    }
    function canonicalTitle(raw) {
      if (!raw) return "";
      return raw.split(" | ")[0].split(" - ")[0].trim();
    }
    function getDomain(u) {
      try {
        return new URL(u).hostname.replace(/^www\./, "");
      } catch {
        return "";
      }
    }
    function extractText() {
      const blockers = /* @__PURE__ */ new Set(["script", "style", "noscript"]);
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const buf = [];
      let node;
      while (node = w.nextNode()) {
        const p = (node.parentElement?.tagName || "").toLowerCase();
        if (blockers.has(p)) continue;
        const s = (node.textContent || "").replace(/\s+/g, " ").trim();
        if (s.length >= 2) buf.push(s);
      }
      return buf.join(" ");
    }
    const STOPWORDS_COMMON = ["http", "https", "nbsp", "amp", "quot", "nbsp;", "amp;"];
    const STOPWORDS_LATIN = [
      "the",
      "and",
      "that",
      "this",
      "with",
      "from",
      "were",
      "will",
      "would",
      "could",
      "should",
      "have",
      "has",
      "had",
      "been",
      "into",
      "your",
      "their",
      "about",
      "after",
      "before",
      "while",
      "where",
      "which",
      "when",
      "also",
      "than",
      "then",
      "them",
      "they",
      "you",
      "for",
      "are",
      "was",
      "but",
      "not",
      "his",
      "her",
      "its",
      "who",
      "what",
      "why",
      "how",
      "can",
      "may",
      "might",
      "such",
      "our",
      "out",
      "over",
      "under",
      "per",
      "each",
      "any",
      "all",
      "more",
      "most",
      "many",
      "much",
      "other",
      "some",
      "just",
      "like"
    ];
    const STOPWORDS_JA = [
      "\u3053\u308C",
      "\u305D\u308C",
      "\u3042\u308C",
      "\u3053\u3068",
      "\u3082\u306E",
      "\u305F\u3081",
      "\u3088\u3046",
      "\u3055\u3093",
      "\u3044\u308B",
      "\u3042\u308B",
      "\u306A\u3044",
      "\u3067\u3059",
      "\u307E\u3059",
      "\u3059\u308B",
      "\u3057\u305F",
      "\u3057\u3066",
      "\u3044\u308B",
      "\u307E\u305F",
      "\u305D\u3057\u3066",
      "\u3057\u304B\u3057",
      "\u3067\u304D\u308B",
      "\u306A\u308B",
      "\u3088\u3046\u306B",
      "\u3053\u306E",
      "\u305D\u306E",
      "\u3042\u306E",
      "\u306A\u3069",
      "\u307E\u3067",
      "\u3067\u3082",
      "\u304B\u3089",
      "\u306E\u3067",
      "\u305F\u3081\u306B",
      "\u306B\u3064\u3044\u3066",
      "\u306A\u304C\u3089",
      "\u3068\u3044\u3046",
      "\u306B\u3088\u308A",
      "\u3068\u3068\u3082\u306B",
      "\u3055\u3089\u306B",
      "\u307E\u305A",
      "\u305F\u3060",
      "\u8A18\u4E8B",
      "\u4F1A\u54E1",
      "\u9650\u5B9A",
      "\u3053\u3061\u3089",
      "\u90E8\u5206",
      "\u4F01\u696D",
      "\u30B5\u30FC\u30D3\u30B9",
      "\u5229\u7528",
      "\u5834\u5408",
      "\u8A73\u7D30",
      "\u53C2\u7167",
      "\u5E0C\u671B",
      "\u8A2D\u5B9A",
      "\u30ED\u30B0\u30A4\u30F3",
      "\u767B\u9332",
      "\u5185\u5BB9",
      "\u60C5\u5831",
      "\u63D0\u4F9B",
      "\u5229\u7528\u898F\u7D04",
      "\u65E5\u7D4C",
      "\u682A\u5F0F\u4F1A\u793E",
      "\u30D8\u30C3\u30C0\u30FC",
      "\u30D5\u30C3\u30BF\u30FC",
      "\u30B3\u30E1\u30F3\u30C8",
      "\u6CE8\u610F",
      "\u901F\u5831",
      "\u7121\u6599",
      "\u6709\u6599",
      "\u3053\u3061\u3089\u304B\u3089",
      "\u69D8",
      "\u69D8\u3005",
      "\u6BCE\u65E5"
    ];
    const CERTAINTY_WORDS = ["\u5FC5\u305A", "\u65AD\u8A00", "\u660E\u3089\u304B", "\u7D76\u5BFE", "\u78BA\u5B9F", "\u9593\u9055\u3044\u306A\u304F", "definitely", "certainly", "must", "guaranteed", "undeniable"];
    function extractEntitiesAndPhrases(text) {
      const words = text.split(/\s+/).filter(Boolean);
      const entities = /* @__PURE__ */ new Set();
      for (let i = 0; i < words.length - 1; i++) {
        const w1 = words[i], w2 = words[i + 1];
        if (/^[A-Z][a-z]/.test(w1) && /^[A-Z][a-z]/.test(w2)) entities.add(`${w1} ${w2}`);
      }
      const keyphrases = deriveKeyphrases(text);
      return { entities: Array.from(entities).slice(0, 30), keyphrases };
    }
    function deriveKeyphrases(text) {
      const locale = (document.documentElement.lang || navigator.language || "en").toLowerCase();
      const isJa = locale.startsWith("ja") || /[\u3040-\u30ff\u4e00-\u9fff]/.test(text);
      const stopwords = buildStopwordSet(locale, isJa);
      const tokens = segmentText(text, locale, isJa);
      const freq = /* @__PURE__ */ new Map();
      for (const raw of tokens) {
        const token = normalizeToken(raw, isJa);
        if (!token || token.length < (isJa ? 2 : 3)) continue;
        const stopwordKey = isJa ? token : token.toLowerCase();
        if (stopwords.has(stopwordKey)) continue;
        freq.set(token, (freq.get(token) ?? 0) + 1);
      }
      const minFreq = isJa ? 2 : 1;
      const maxLen = isJa ? 12 : 32;
      let ranked = Array.from(freq.entries()).filter(([word, count]) => count >= minFreq && word.length <= maxLen).sort((a, b) => b[1] - a[1]).map(([word]) => word).slice(0, 50);
      if (ranked.length < 5) {
        ranked = Array.from(freq.entries()).filter(([word]) => word.length <= maxLen).sort((a, b) => b[1] - a[1]).map(([word]) => word).slice(0, 50);
      }
      const meta = readMetaKeywords(stopwords, isJa);
      return Array.from(/* @__PURE__ */ new Set([...meta, ...ranked])).slice(0, 20);
    }
    function buildStopwordSet(locale, isJa) {
      const set = /* @__PURE__ */ new Set();
      const base = [...STOPWORDS_COMMON, ...isJa ? STOPWORDS_JA : STOPWORDS_LATIN];
      base.forEach((w) => set.add(w.toLowerCase()));
      return set;
    }
    function normalizeToken(raw, isJa) {
      let token = raw.trim();
      if (!token) return "";
      if (!isJa) token = token.toLowerCase();
      token = token.replace(/[\"“”'’‘、。，．・「」『』（）()［］\[\]{}《》]/g, "");
      if (!token || /^\d+([\.,]\d+)?$/.test(token)) return "";
      return token;
    }
    function segmentText(text, locale, isJa) {
      if (isJa) {
        const jaTokens = [];
        const regex = /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー]{2,12}/gu;
        let match;
        while (match = regex.exec(text)) {
          const token = match[0].trim();
          if (token) jaTokens.push(token);
        }
        if (!jaTokens.length) {
          jaTokens.push(...text.split(/[\s、，。.!?！？\r\n]+/).filter((s) => s.length >= 2));
        }
        return jaTokens;
      }
      const tokens = [];
      const Segmenter = Intl.Segmenter;
      if (Segmenter) {
        try {
          const segmenter = new Segmenter(locale || "en", { granularity: "word" });
          const iterable = segmenter.segment(text);
          for (const part of iterable) {
            const seg = part.segment;
            if (!seg) continue;
            if (part.isWordLike === false) continue;
            const trimmed = seg.trim();
            if (trimmed) tokens.push(trimmed);
          }
        } catch {
        }
      }
      if (!tokens.length) {
        const fallback = text.toLowerCase().match(/\p{Letter}[\p{Letter}\p{Mark}\p{Number}-]{1,}/gu) ?? [];
        tokens.push(...fallback);
      }
      return tokens;
    }
    function readMetaKeywords(stopwords, isJa) {
      const selectors = [
        'meta[name="keywords"]',
        'meta[name="news_keywords"]',
        'meta[property="article:tag"]',
        'meta[property="og:tag"]'
      ];
      const nodes = document.querySelectorAll(selectors.join(","));
      const keywords = [];
      nodes.forEach((node) => {
        const content = node.getAttribute("content") || "";
        content.split(isJa ? /[、，,|/]/ : /[,|/]/).forEach((part) => {
          const raw = part.trim();
          if (!raw || raw.length < 2) return;
          const normalized = isJa ? raw : raw.toLowerCase();
          if (stopwords.has(normalized)) return;
          keywords.push(normalized);
        });
      });
      return Array.from(new Set(keywords)).slice(0, 10);
    }
    function countNumbersQuotes(text) {
      const nums = Array.from(text.matchAll(/\b\d[\d,\.]*\b/g)).map((m) => Number((m[0] || "").replace(/,/g, "")));
      const quotes = Array.from(text.matchAll(/“([^”]+)”|"([^"]+)"/g)).map((m) => m[1] || m[2]).slice(0, 20);
      return { numbers: nums.slice(0, 50), quotes };
    }
    function detectPersuasionCues(text) {
      const t = text.toLowerCase();
      const assertive = /\b(always|never|undeniable|proven)\b/.test(t);
      const urgency = /\b(now|immediately|urgent|last chance)\b/.test(t);
      const repetition = /(!!+|\?{2,})/.test(text);
      return { assertive, repetition, urgency };
    }
    function detectRecBlocks() {
      const sel = ['[role="feed"]', '[data-test*="recommend"]', '[aria-label*="Recommended"]'];
      const hasRecBlocks = sel.some((s) => document.querySelector(s));
      const vendorNames = [];
      document.querySelectorAll("script[src],link[href]").forEach((el) => {
        const u = el.src || el.href || "";
        try {
          const h = new URL(u).hostname;
          if (/doubleclick|googletag|taboola|outbrain|criteo/i.test(h)) vendorNames.push(h);
        } catch {
        }
      });
      const infiniteScroll = !!document.querySelector('[data-testid*="infinite"], .infinite-scroll');
      return { hasRecBlocks, vendorNames: Array.from(new Set(vendorNames)), infiniteScroll };
    }
    function tokenizeForEvidence(text) {
      return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    }
    function countCertaintyCues(tokens) {
      const set = new Set(CERTAINTY_WORDS.map((w) => w.toLowerCase()));
      let total = 0;
      tokens.forEach((token) => {
        const normalized = token.toLowerCase();
        if (set.has(normalized)) total++;
      });
      return total;
    }
    function countExternalCitations(domain) {
      const base = domain.replace(/^www\./, "");
      let total = 0;
      document.querySelectorAll("a[href]").forEach((a) => {
        const href = a.getAttribute("href") || "";
        try {
          const parsed = new URL(href, location.href);
          const host = parsed.hostname.replace(/^www\./, "");
          if (host && host !== base) total++;
        } catch {
        }
      });
      return total;
    }
    function bag(arr) {
      const m = {};
      for (const k of arr) m[k] = (m[k] || 0) + 1;
      return m;
    }
    function cosine(a, b) {
      let dot = 0, na = 0, nb = 0;
      const keys = /* @__PURE__ */ new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) {
        const x = a[k] || 0, y = b[k] || 0;
        dot += x * y;
        na += x * x;
        nb += y * y;
      }
      return dot / (Math.sqrt(na + COS_EPS) * Math.sqrt(nb + COS_EPS));
    }
    function updateBaseline(oldBl, cf) {
      const cur = bag(cf.entities.concat(cf.keyphrases));
      if (!oldBl) {
        const total2 = Object.values(cur).reduce((s, v) => s + v, 0);
        return { entityCounts: cur, total: total2, updatedAt: Date.now() };
      }
      const next = { ...oldBl.entityCounts };
      for (const [k, v] of Object.entries(cur)) next[k] = (1 - EWMA_ALPHA) * (oldBl.entityCounts[k] || 0) + EWMA_ALPHA * v;
      const top = Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, ENTITY_MAX);
      const entityCounts = Object.fromEntries(top);
      const total = Object.values(entityCounts).reduce((s, v) => s + v, 0);
      return { entityCounts, total, updatedAt: Date.now() };
    }
    function deviation(bl, cf) {
      if (!bl) return 0.5;
      const cur = bag(cf.entities.concat(cf.keyphrases));
      return Math.max(0, Math.min(1, 1 - cosine(bl.entityCounts, cur)));
    }
    function novelty(recent, cf) {
      const cur = bag(cf.entities.concat(cf.keyphrases));
      let maxSim = 0;
      for (const r of recent) {
        const rb = bag(r.entities.concat(r.keyphrases));
        const sim = cosine(rb, cur);
        if (sim > maxSim) maxSim = sim;
      }
      return Math.max(0, Math.min(1, 1 - maxSim));
    }
    function reasonsTop(cf) {
      const r = [];
      if (cf.quotes.length === 0) r.push("\u51FA\u5178/\u5F15\u7528\u304C\u5C11\u306A\u3044");
      if (cf.numbers.length >= 10) r.push(`\u6570\u5024\u304C\u591A\u3044\uFF08${cf.numbers.length}\uFF09`);
      if (cf.recSignals.hasRecBlocks) r.push("\u63A8\u85A6\u67A0\u3042\u308A");
      if (cf.recSignals.vendorNames.length > 0) r.push("\u5916\u90E8\u30EC\u30B3\u30D9\u30F3\u30C0\u8AAD\u8FBC");
      return r.slice(0, 3);
    }
    function mountHUD(color = "#45b48a") {
      if (document.getElementById("cc2-hud-host")) return;
      const host = document.createElement("div");
      host.id = "cc2-hud-host";
      document.documentElement.appendChild(host);
      const shadow = host.attachShadow({ mode: "open" });
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = chrome.runtime.getURL("cc-v2.css");
      shadow.appendChild(link);
      const root = document.createElement("div");
      root.className = "cc2-root";
      root.innerHTML = `
      <button class="cc2-indicator" title="Context Compass"></button>
      <div class="cc2-panel" hidden>
        <div class="cc2-row">
          <div class="cc2-title">Context Compass (V2)</div>
          <button class="cc2-close">\xD7</button>
        </div>
        <div class="cc2-scores">
          <div>Evidence: <span data-k="evidence">\u2013</span></div>
          <div>Curation: <span data-k="curation">\u2013</span></div>
          <div>Deviation*: <span data-k="deviation">\u2013</span></div>
          <div>Novelty*: <span data-k="novelty">\u2013</span></div>
          <div class="cc2-note">*\u66AB\u5B9A\u30ED\u30B8\u30C3\u30AF\uFF08\u4ECA\u5F8C\u7CBE\u7DFB\u5316\uFF09</div>
        </div>
        <div class="cc2-reasons"><span class="cc2-reasons-title">\u7406\u7531:</span> <span data-k="reasons">\u2013</span></div>
        <div class="cc2-actions">
          <button class="cc2-btn" data-act="alt">\u5225\u8996\u70B9</button>
          <button class="cc2-btn" data-act="primary">\u4E00\u6B21\u8CC7\u6599</button>
          <button class="cc2-btn" data-act="later">\u5F8C\u3067\u6BD4\u8F03</button>
        </div>
        <div class="cc2-footer">Local-first / No exfiltration</div>
      </div>
    `;
      shadow.appendChild(root);
      shadow.querySelector(".cc2-indicator").style.background = color;
      const indicator = shadow.querySelector(".cc2-indicator");
      const panel = shadow.querySelector(".cc2-panel");
      const close = shadow.querySelector(".cc2-close");
      indicator.addEventListener("click", () => {
        panel.hidden = !panel.hidden;
      });
      close.addEventListener("click", () => {
        panel.hidden = true;
      });
    }
    function updateHUD(scores, reasons) {
      const shadow = document.getElementById("cc2-hud-host")?.shadowRoot;
      if (!shadow) return;
      const set = (k, v) => shadow.querySelector(`[data-k="${k}"]`).textContent = v;
      set("evidence", scores.evidence.toFixed(2));
      set("curation", scores.curation.toFixed(2));
      set("deviation", scores.deviation.toFixed(2));
      set("novelty", scores.novelty.toFixed(2));
      shadow.querySelector('[data-k="reasons"]').textContent = reasons.join(" / ");
    }
    function bindActions(title, bodySample, domain) {
      const root = document.getElementById("cc2-hud-host").shadowRoot.querySelector(".cc2-root");
      root.querySelector('[data-act="alt"]').addEventListener("click", () => {
        const q = buildAltPerspectiveQuery(title, bodySample, domain);
        window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, "_blank");
      });
      root.querySelector('[data-act="primary"]').addEventListener("click", () => {
        const q = buildPrimarySourceQuery(title, bodySample);
        window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, "_blank");
      });
      root.querySelector('[data-act="later"]').addEventListener("click", () => {
        alert("\u5F8C\u3067\u6BD4\u8F03\u30AD\u30E5\u30FC\u306B\u8FFD\u52A0\u3057\u307E\u3057\u305F\uFF08V2 prototype\uFF09");
      });
    }
    chrome.storage.local.get([MODE_KEY, HARD_OFF], async (cfg) => {
      const mode = cfg?.[MODE_KEY] || "v1";
      const hardOff = !!cfg?.[HARD_OFF];
      if (hardOff || mode !== "v2") return;
      try {
        mountHUD("#45b48a");
        healthCheck();
        const url = location.href;
        const title = canonicalTitle(document.title) || document.title || "";
        const domain = getDomain(url);
        const text = extractText();
        const { entities, keyphrases } = extractEntitiesAndPhrases(text);
        const { numbers, quotes } = countNumbersQuotes(text);
        const persuasionCues = detectPersuasionCues(text);
        const recSignals = detectRecBlocks();
        const tokensForEvidence = tokenizeForEvidence(text);
        const certaintyCount = countCertaintyCues(tokensForEvidence);
        const citationCount = countExternalCitations(domain);
        const curationSignals = {
          hasRecBlocks: recSignals.hasRecBlocks,
          hasInfiniteScroll: recSignals.infiniteScroll,
          hasExtVendorScripts: recSignals.vendorNames.length > 0,
          hasUtmParams: /(utm_|si=|algo=)/i.test(url)
        };
        const tmpCF = {
          url,
          ts: Date.now(),
          title,
          domain,
          entities,
          keyphrases,
          numbers,
          quotes,
          persuasionCues,
          recSignals
        };
        const recent = await getRecent(NOVELTY_WINDOW_K);
        const bl = await getBaseline();
        const temp = { ...tmpCF, similarity: { toRecentMax: 0 }, scores: { evidence: 0, curation: 0, deviation: 0, novelty: 0 }, reasonsTop: [] };
        const ev = computeEvidenceScore({
          tokens: Math.max(1, tokensForEvidence.length),
          citations: citationCount,
          quoteLike: quotes.length,
          numericTokens: numbers.length,
          certaintyCues: certaintyCount
        });
        const cu = computeCurationScore(curationSignals);
        const dev = deviation(bl, temp);
        const nov = novelty(recent, temp);
        const cf = {
          ...tmpCF,
          similarity: { toRecentMax: 1 - nov },
          scores: { evidence: ev, curation: cu, deviation: dev, novelty: nov },
          reasonsTop: reasonsTop(temp)
        };
        updateHUD(cf.scores, cf.reasonsTop);
        await addCaseFile(cf);
        const nextBL = updateBaseline(bl, cf);
        await setBaseline(nextBL);
        bindActions(title, text, domain);
      } catch (e) {
        console.error("[CC V2] boot error \u2192 fallback v1", e);
        chrome.storage.local.set({ [MODE_KEY]: "v1" });
      }
    });
  })();
})();
