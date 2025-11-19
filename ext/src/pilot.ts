import { buildAltPerspectiveQuery, buildPrimarySourceQuery } from './common/query';
import { EWMA_ALPHA, NOVELTY_WINDOW_K } from './common/constants';
import { computeEvidenceScore, computeCurationScore } from './common/scorer';

(() => {
  // ---- double-inject guard ----
  if ((window as any).__CC_V2_ACTIVE__) return;
  (window as any).__CC_V2_ACTIVE__ = true;

  const MODE_KEY = "cc.mode";     // "v1" | "v2"  (default v1)
  const HARD_OFF = "cc.hardOff";  // true disables V2 always

  // ---- panic rollback (Alt+Shift+P) ----
  window.addEventListener("keydown", (e) => {
    if (e.altKey && e.shiftKey && e.code === "KeyP") {
      chrome.storage.local.set({ [MODE_KEY]: "v1" });
      const host = document.getElementById("cc2-hud-host");
      if (host) host.remove();
      console.warn("[CC V2] Panic rollback → v1");
    }
  });

  // ---- healthcheck: fallback to v1 if HUD not mounted in 2s ----
  function healthCheck() {
    setTimeout(() => {
      if (!document.getElementById("cc2-hud-host")) {
        chrome.storage.local.set({ [MODE_KEY]: "v1" });
        console.warn("[CC V2] Healthcheck failed → fallback v1");
      }
    }, 2000);
  }

  // ---- types (local to this file) ----
  type Scores = { evidence:number; curation:number; deviation:number; novelty:number };
  type RecSignals = { hasRecBlocks:boolean; vendorNames:string[]; infiniteScroll:boolean };
  type PersuasionCues = { assertive:boolean; repetition:boolean; urgency:boolean };
  type CaseFile = {
    url:string; ts:number; title:string; domain:string; referrer?:string;
    entities:string[]; keyphrases:string[]; numbers:number[]; quotes:string[];
    persuasionCues: PersuasionCues; recSignals: RecSignals;
    similarity:{ toRecentMax:number };
    scores: Scores; reasonsTop:string[];
  };
  type Baseline = { entityCounts:Record<string,number>; total:number; updatedAt:number };

  const ENTITY_MAX = 50;
  const COS_EPS = 1e-9;

  // ---- light-weight storage (V2 namespace: cc2.*) ----
  const CF_KEY = "cc2.casefiles";
  const BL_KEY = "cc2.baseline";

  async function addCaseFile(cf: CaseFile) {
    const got = await chrome.storage.local.get(CF_KEY);
    const arr = (got[CF_KEY] as CaseFile[]|undefined) ?? [];
    const next = arr.concat(cf).slice(-200);
    await chrome.storage.local.set({ [CF_KEY]: next });
  }
  async function getRecent(n=NOVELTY_WINDOW_K): Promise<CaseFile[]> {
    const got = await chrome.storage.local.get(CF_KEY);
    const arr = (got[CF_KEY] as CaseFile[]|undefined) ?? [];
    return arr.slice(-n);
  }
  async function getBaseline(): Promise<Baseline|null> {
    const got = await chrome.storage.local.get(BL_KEY);
    return (got[BL_KEY] as Baseline|undefined) ?? null;
  }
  async function setBaseline(bl: Baseline) {
    await chrome.storage.local.set({ [BL_KEY]: bl });
  }

  // ---- featureizers (deterministic) ----
  function canonicalTitle(raw:string):string {
    if (!raw) return "";
    return raw.split(" | ")[0].split(" - ")[0].trim();
  }
  function getDomain(u:string):string { try { return new URL(u).hostname.replace(/^www\./,""); } catch { return ""; } }
  function extractText():string {
    const blockers = new Set(["script","style","noscript"]);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const buf:string[] = []; let node:Node|null;
    while ((node = w.nextNode())) {
      const p = (node.parentElement?.tagName || "").toLowerCase();
      if (blockers.has(p)) continue;
      const s = (node.textContent||"").replace(/\s+/g," ").trim();
      if (s.length>=2) buf.push(s);
    }
    return buf.join(" ");
  }
  const STOPWORDS_COMMON = ["http","https","nbsp","amp","quot","nbsp;","amp;"];
  const STOPWORDS_LATIN = [
    "the","and","that","this","with","from","were","will","would","could","should","have","has","had","been","into",
    "your","their","about","after","before","while","where","which","when","also","than","then","them","they","you",
    "for","are","was","but","not","his","her","its","who","what","why","how","can","may","might","such","our","out",
    "over","under","per","each","any","all","more","most","many","much","other","some","just","like"
  ];
  const STOPWORDS_JA = [
    "これ","それ","あれ","こと","もの","ため","よう","さん","いる","ある","ない","です","ます","する","した","して","いる",
    "また","そして","しかし","できる","なる","ように","この","その","あの","など","まで","でも","から","ので","ために",
    "について","ながら","という","により","とともに","さらに","まず","ただ","記事","会員","限定","こちら","部分",
    "企業","サービス","利用","場合","詳細","参照","希望","設定","ログイン","登録","内容","情報","提供","利用規約",
    "日経","株式会社","ヘッダー","フッター","コメント","注意","速報","無料","有料","こちらから","様","様々","毎日"
  ];
  const CERTAINTY_WORDS = ["必ず","断言","明らか","絶対","確実","間違いなく","definitely","certainly","must","guaranteed","undeniable"];

  function extractEntitiesAndPhrases(text:string){
    const words = text.split(/\s+/).filter(Boolean);
    const entities = new Set<string>();
    for (let i=0;i<words.length-1;i++){
      const w1=words[i], w2=words[i+1];
      if (/^[A-Z][a-z]/.test(w1) && /^[A-Z][a-z]/.test(w2)) entities.add(`${w1} ${w2}`);
    }
    const keyphrases = deriveKeyphrases(text);
    return { entities: Array.from(entities).slice(0,30), keyphrases };
  }

  function deriveKeyphrases(text:string):string[]{
    const locale = (document.documentElement.lang || navigator.language || "en").toLowerCase();
    const isJa = locale.startsWith("ja") || /[\u3040-\u30ff\u4e00-\u9fff]/.test(text);
    const stopwords = buildStopwordSet(locale, isJa);
    const tokens = segmentText(text, locale, isJa);
    const freq = new Map<string, number>();
    for (const raw of tokens){
      const token = normalizeToken(raw, isJa);
      if (!token || token.length< (isJa?2:3)) continue;
      const stopwordKey = isJa ? token : token.toLowerCase();
      if (stopwords.has(stopwordKey)) continue;
      freq.set(token, (freq.get(token) ?? 0) + 1);
    }
    const minFreq = isJa ? 2 : 1;
    const maxLen = isJa ? 12 : 32;
    let ranked = Array.from(freq.entries())
      .filter(([word,count])=> count >= minFreq && word.length <= maxLen)
      .sort((a,b)=> b[1]-a[1])
      .map(([word])=>word)
      .slice(0,50);
    if (ranked.length < 5) {
      ranked = Array.from(freq.entries())
        .filter(([word])=> word.length <= maxLen)
        .sort((a,b)=> b[1]-a[1])
        .map(([word])=>word)
        .slice(0,50);
    }
    const meta = readMetaKeywords(stopwords, isJa);
    return Array.from(new Set([...meta, ...ranked])).slice(0,20);
  }

  function buildStopwordSet(locale:string, isJa:boolean):Set<string>{
    const set = new Set<string>();
    const base = [...STOPWORDS_COMMON, ...(isJa ? STOPWORDS_JA : STOPWORDS_LATIN)];
    base.forEach((w)=> set.add(w.toLowerCase()));
    return set;
  }

  function normalizeToken(raw:string, isJa:boolean):string{
    let token = raw.trim();
    if (!token) return "";
    if (!isJa) token = token.toLowerCase();
    token = token.replace(/[\"“”'’‘、。，．・「」『』（）()［］\[\]{}《》]/g,"");
    if (!token || /^\d+([\.,]\d+)?$/.test(token)) return "";
    return token;
  }

  function segmentText(text:string, locale:string, isJa:boolean):string[]{
    if (isJa){
      const jaTokens:string[] = [];
      const regex = /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー]{2,12}/gu;
      let match:RegExpExecArray|null;
      while ((match = regex.exec(text))){
        const token = match[0].trim();
        if (token) jaTokens.push(token);
      }
      if (!jaTokens.length){
        jaTokens.push(...text.split(/[\s、，。.!?！？\r\n]+/).filter((s)=>s.length>=2));
      }
      return jaTokens;
    }
    const tokens:string[] = [];
    const Segmenter = (Intl as any).Segmenter;
    if (Segmenter){
      try {
        const segmenter = new Segmenter(locale || "en", { granularity:"word" });
        const iterable = segmenter.segment(text) as Iterable<{ segment:string; isWordLike?:boolean }>;
        for (const part of iterable){
          const seg = (part as any).segment;
          if (!seg) continue;
          if ((part as any).isWordLike === false) continue;
          const trimmed = seg.trim();
          if (trimmed) tokens.push(trimmed);
        }
      } catch {
        // ignore and fall back
      }
    }
    if (!tokens.length){
      const fallback = text.toLowerCase().match(/\p{Letter}[\p{Letter}\p{Mark}\p{Number}-]{1,}/gu) ?? [];
      tokens.push(...fallback);
    }
    return tokens;
  }

  function readMetaKeywords(stopwords:Set<string>, isJa:boolean):string[]{
    const selectors = [
      'meta[name="keywords"]',
      'meta[name="news_keywords"]',
      'meta[property="article:tag"]',
      'meta[property="og:tag"]'
    ];
    const nodes = document.querySelectorAll<HTMLMetaElement>(selectors.join(","));
    const keywords:string[] = [];
    nodes.forEach((node)=>{
      const content = node.getAttribute("content") || "";
      content.split(isJa ? /[、，,|/]/ : /[,|/]/).forEach((part)=>{
        const raw = part.trim();
        if (!raw || raw.length<2) return;
        const normalized = isJa ? raw : raw.toLowerCase();
        if (stopwords.has(normalized)) return;
        keywords.push(normalized);
      });
    });
    return Array.from(new Set(keywords)).slice(0,10);
  }
  function countNumbersQuotes(text:string){
    const nums = Array.from(text.matchAll(/\b\d[\d,\.]*\b/g)).map(m=> Number((m[0]||"").replace(/,/g,"")));
    const quotes = Array.from(text.matchAll(/“([^”]+)”|"([^"]+)"/g)).map(m=> m[1]||m[2]).slice(0,20);
    return { numbers: nums.slice(0,50), quotes };
  }
  function detectPersuasionCues(text:string){
    const t = text.toLowerCase();
    const assertive = /\b(always|never|undeniable|proven)\b/.test(t);
    const urgency   = /\b(now|immediately|urgent|last chance)\b/.test(t);
    const repetition= /(!!+|\?{2,})/.test(text);
    return { assertive, repetition, urgency };
  }
  function detectRecBlocks():RecSignals{
    const sel = ['[role="feed"]','[data-test*="recommend"]','[aria-label*="Recommended"]'];
    const hasRecBlocks = sel.some(s => document.querySelector(s));
    const vendorNames:string[] = [];
    document.querySelectorAll('script[src],link[href]').forEach(el=>{
      const u = (el as HTMLScriptElement).src || (el as HTMLLinkElement).href || "";
      try { const h = new URL(u).hostname; if (/doubleclick|googletag|taboola|outbrain|criteo/i.test(h)) vendorNames.push(h); } catch {}
    });
    const infiniteScroll = !!document.querySelector('[data-testid*="infinite"], .infinite-scroll');
    return { hasRecBlocks, vendorNames: Array.from(new Set(vendorNames)), infiniteScroll };
  }
  function tokenizeForEvidence(text:string):string[]{
    return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  }
  function countCertaintyCues(tokens:string[]):number{
    const set = new Set(CERTAINTY_WORDS.map((w)=>w.toLowerCase()));
    let total = 0;
    tokens.forEach((token)=>{
      const normalized = token.toLowerCase();
      if (set.has(normalized)) total++;
    });
    return total;
  }
  function countExternalCitations(domain:string):number{
    const base = domain.replace(/^www\./,"");
    let total = 0;
    document.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a)=>{
      const href = a.getAttribute("href") || "";
      try {
        const parsed = new URL(href, location.href);
        const host = parsed.hostname.replace(/^www\./,"");
        if (host && host !== base) total++;
      } catch {
        // noop
      }
    });
    return total;
  }

  // ---- self-baking & distances ----
  function bag(arr:string[]):Record<string,number>{ const m:Record<string,number>={}; for(const k of arr) m[k]=(m[k]||0)+1; return m; }
  function cosine(a:Record<string,number>, b:Record<string,number>):number{
    let dot=0, na=0, nb=0; const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys){ const x=a[k]||0, y=b[k]||0; dot+=x*y; na+=x*x; nb+=y*y; }
    return dot/(Math.sqrt(na+COS_EPS)*Math.sqrt(nb+COS_EPS));
  }
  function updateBaseline(oldBl:Baseline|null, cf:CaseFile):Baseline{
    const cur = bag(cf.entities.concat(cf.keyphrases));
    if (!oldBl){ const total = Object.values(cur).reduce((s,v)=>s+v,0); return { entityCounts: cur, total, updatedAt: Date.now() }; }
    const next:Record<string,number> = {...oldBl.entityCounts};
    for (const [k,v] of Object.entries(cur)) next[k] = (1-EWMA_ALPHA)*(oldBl.entityCounts[k]||0) + EWMA_ALPHA*v;
    const top = Object.entries(next).sort((a,b)=> b[1]-a[1]).slice(0, ENTITY_MAX);
    const entityCounts = Object.fromEntries(top); const total = Object.values(entityCounts).reduce((s,v)=>s+v,0);
    return { entityCounts, total, updatedAt: Date.now() };
  }
  function deviation(bl:Baseline|null, cf:CaseFile):number{
    if (!bl) return 0.5;
    const cur = bag(cf.entities.concat(cf.keyphrases));
    return Math.max(0, Math.min(1, 1 - cosine(bl.entityCounts, cur)));
  }
  function novelty(recent:CaseFile[], cf:CaseFile):number{
    const cur = bag(cf.entities.concat(cf.keyphrases));
    let maxSim = 0;
    for (const r of recent){
      const rb = bag(r.entities.concat(r.keyphrases));
      const sim = cosine(rb, cur);
      if (sim>maxSim) maxSim = sim;
    }
    return Math.max(0, Math.min(1, 1 - maxSim));
  }

  // ---- scoring & reasons ----
  function reasonsTop(cf:CaseFile):string[]{
    const r:string[]=[]; if(cf.quotes.length===0) r.push("出典/引用が少ない");
    if(cf.numbers.length>=10) r.push(`数値が多い（${cf.numbers.length}）`);
    if(cf.recSignals.hasRecBlocks) r.push("推薦枠あり");
    if(cf.recSignals.vendorNames.length>0) r.push("外部レコベンダ読込");
    return r.slice(0,3);
  }

  // ---- queries (domain-excluded) ----
  // ---- HUD (Shadow DOM)
  function mountHUD(color="#45b48a"){
    if (document.getElementById("cc2-hud-host")) return;
    const host = document.createElement("div");
    host.id="cc2-hud-host";
    document.documentElement.appendChild(host);
    const shadow = host.attachShadow({mode:"open"});

    const link = document.createElement("link");
    link.rel="stylesheet";
    link.href = chrome.runtime.getURL("cc-v2.css");
    shadow.appendChild(link);

    const root = document.createElement("div");
    root.className = "cc2-root";
    root.innerHTML = `
      <button class="cc2-indicator" title="Context Compass"></button>
      <div class="cc2-panel" hidden>
        <div class="cc2-row">
          <div class="cc2-title">Context Compass (V2)</div>
          <button class="cc2-close">×</button>
        </div>
        <div class="cc2-scores">
          <div>Evidence: <span data-k="evidence">–</span></div>
          <div>Curation: <span data-k="curation">–</span></div>
          <div>Deviation*: <span data-k="deviation">–</span></div>
          <div>Novelty*: <span data-k="novelty">–</span></div>
          <div class="cc2-note">*暫定ロジック（今後精緻化）</div>
        </div>
        <div class="cc2-reasons"><span class="cc2-reasons-title">理由:</span> <span data-k="reasons">–</span></div>
        <div class="cc2-actions">
          <button class="cc2-btn" data-act="alt">別視点</button>
          <button class="cc2-btn" data-act="primary">一次資料</button>
          <button class="cc2-btn" data-act="later">後で比較</button>
        </div>
        <div class="cc2-footer">Local-first / No exfiltration</div>
      </div>
    `;
    shadow.appendChild(root);
    (shadow.querySelector(".cc2-indicator") as HTMLButtonElement).style.background = color;

    const indicator = shadow.querySelector(".cc2-indicator") as HTMLButtonElement;
    const panel = shadow.querySelector(".cc2-panel") as HTMLDivElement;
    const close = shadow.querySelector(".cc2-close") as HTMLButtonElement;

    indicator.addEventListener("click", ()=> { panel.hidden = !panel.hidden; });
    close.addEventListener("click", ()=> { panel.hidden = true; });
  }
  function updateHUD(scores:Scores, reasons:string[]){
    const shadow = document.getElementById("cc2-hud-host")?.shadowRoot!;
    if (!shadow) return;
    const set = (k:string,v:string)=> (shadow.querySelector(`[data-k="${k}"]`)!.textContent = v);
    set("evidence", scores.evidence.toFixed(2));
    set("curation", scores.curation.toFixed(2));
    set("deviation", scores.deviation.toFixed(2));
    set("novelty",  scores.novelty.toFixed(2));
    shadow.querySelector('[data-k="reasons"]')!.textContent = reasons.join(" / ");
  }
  function bindActions(title:string, bodySample:string, domain:string){
    const root = document.getElementById("cc2-hud-host")!.shadowRoot!.querySelector(".cc2-root")!;
    root.querySelector('[data-act="alt"]')!.addEventListener("click", ()=>{
      const q = buildAltPerspectiveQuery(title, bodySample, domain);
      window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, "_blank");
    });
    root.querySelector('[data-act="primary"]')!.addEventListener("click", ()=>{
      const q = buildPrimarySourceQuery(title, bodySample);
      window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, "_blank");
    });
    root.querySelector('[data-act="later"]')!.addEventListener("click", ()=>{
      alert("後で比較キューに追加しました（V2 prototype）");
    });
  }

  // ---- boot by mode ----
  chrome.storage.local.get([MODE_KEY, HARD_OFF], async (cfg) => {
    const mode = (cfg?.[MODE_KEY] as string) || "v1";
    const hardOff = !!cfg?.[HARD_OFF];
    if (hardOff || mode !== "v2") return; // default OFF

    try {
      mountHUD("#45b48a"); // Epistemic lens color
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

      const tmpCF: Omit<CaseFile,"scores"|"reasonsTop"|"similarity"> = {
        url, ts: Date.now(), title, domain, entities, keyphrases, numbers, quotes, persuasionCues, recSignals
      };

      const recent = await getRecent(NOVELTY_WINDOW_K);
      const bl = await getBaseline();

      // temporary CF for scoring deps
      const temp: CaseFile = { ...tmpCF, similarity:{toRecentMax:0}, scores:{evidence:0,curation:0,deviation:0,novelty:0}, reasonsTop:[] };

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

      const cf: CaseFile = {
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
      console.error("[CC V2] boot error → fallback v1", e);
      chrome.storage.local.set({ [MODE_KEY]: "v1" });
    }
  });
})();
