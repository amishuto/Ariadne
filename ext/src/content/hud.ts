import type { HudStatePayload, Lens } from '../common/types';
import { pickIconColor, type Axis, type Scheme } from '../ui/colors';
import { buildAltPerspectiveQuery, buildPrimarySourceQuery } from '../common/query';
import { Perf } from '../common/perf';

let root: ShadowRoot | null = null;
let wrap: HTMLElement | null = null;
let latestState: HudStatePayload | null = null;
let panelVisible = false;
let vizMode: 'map' | 'radar' = 'map';
let weightCache: Record<string, number> = { diversity: 0.6, evidence: 0.7, arousal: 0.3 };
let activeLens: Lens = 'epistemic';
type LensPreset = 'evidence' | 'explore' | 'calm';
const renderPerf = new Perf();
const actionPerf = new Perf();

export function mountHud() {
  if (document.getElementById('cc-hud-host')) return;
  const host = document.createElement('div');
  host.id = 'cc-hud-host';
  host.style.position = 'fixed';
  host.style.right = '20px';
  host.style.bottom = '20px';
  host.style.zIndex = '2147483647';
  document.documentElement.appendChild(host);
  root = host.attachShadow({ mode: 'open' });
  wrap = document.createElement('div');
  wrap.id = 'wrap';
  const style = document.createElement('style');
  style.textContent = HUD_CSS;
  root.append(style, wrap);
  chrome.storage.local.get('cc:weights').then((res) => {
    weightCache = { ...weightCache, ...(res['cc:weights'] ?? {}) };
    render();
  });
}

export function renderHud(state: HudStatePayload) {
  renderPerf.start('hud-render');
  latestState = normalizeState(state);
  render();
  renderPerf.end('hud-render');
  maybeLogPerf('hud-render', renderPerf);
}

function render() {
  if (!wrap) return;
  const state = latestState;
  if (state) activeLens = state.activeLens ?? activeLens;
  const detailMarkup = state ? renderDetails(state) : '';
  wrap.innerHTML = `
    <div class="dot" ${dotStyle(state)}></div>
    <div class="panel ${panelVisible ? 'open' : ''}">
      ${state ? renderMini(state) : '<div class="hint dim">観測を蓄積しています…</div>'}
      ${detailMarkup}
    </div>`;
  wrap.querySelector('.dot')?.addEventListener('click', togglePanel);
  if (!state) return;
  wrap.querySelector('#cc-alt')?.addEventListener('click', () => openAction('counter'));
  wrap.querySelector('#cc-evi')?.addEventListener('click', () => openAction('evidence'));
  wrap.querySelector('#cc-read')?.addEventListener('click', () =>
    chrome.runtime.sendMessage({ type: 'CC_SAVE_LATER', meta: getPageMetaSnapshot() })
  );
  wrap.querySelector('[data-view-toggle]')?.addEventListener('click', toggleVizMode);
  wrap.querySelectorAll('[data-choice]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      const choice = (event.currentTarget as HTMLElement).dataset.choice as 'counter' | 'evidence' | 'later';
      if (choice === 'later') {
        chrome.runtime.sendMessage({ type: 'CC_SAVE_LATER', meta: getPageMetaSnapshot() });
      } else {
        openAction(choice);
      }
    });
  });
  wrap.querySelectorAll('input[data-weight]').forEach((input) => {
    input.addEventListener('input', (event) => {
      const target = event.currentTarget as HTMLInputElement;
      const key = target.dataset.weight as string;
      const value = Number(target.value);
      updateWeight(key, value);
    });
  });
  wrap.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      const preset = (event.currentTarget as HTMLElement).dataset.preset as LensPreset | undefined;
      if (preset) applyLensPreset(preset);
    });
  });
  wrap.querySelectorAll('[data-lens-choice]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      const lens = (event.currentTarget as HTMLElement).dataset.lensChoice as Lens | undefined;
      if (lens && lens !== activeLens) {
        activeLens = lens;
        chrome.runtime.sendMessage({ type: 'HUD_LENS_SET', lens });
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
  vizMode = vizMode === 'map' ? 'radar' : 'map';
  render();
}

function openAction(kind: 'counter' | 'evidence') {
  if (kind === 'counter' || kind === 'evidence') {
    const label = `hud-${kind}`;
    actionPerf.start(label);
    const query = buildQuery(kind);
    if (query) {
      window.open(`https://www.google.com/search?q=${encodeURIComponent(query)}`, '_blank');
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
  chrome.runtime.sendMessage({ type: 'CC_OPEN_URLS', urls: targets });
}

function renderMini(state: HudStatePayload): string {
  const { scores, hint } = state;
  return `
    <div class="mini">
      <div class="cc-bars">
        ${miniBar('D', '多様性（出所・視点の広さ）', clamp01(scores.diversity), 'cc-d')}
        ${miniBar('E', '根拠（1 - Evidence Thinness）', clamp01(1 - scores.evidenceThin), 'cc-e')}
        ${miniBar('Em', '情動の強さ（Arousal Intake）', clamp01(scores.arousalIntake), 'cc-em')}
      </div>
      <div class="cc-hint" title="D: 多様性 / E: Evidence / Em: 情動">${hint}</div>
      <div class="cc-actions">
        <button id="cc-alt">別視点</button>
        <button id="cc-evi">一次情報</button>
        <button id="cc-read">後で読む</button>
      </div>
    </div>`;
}

function miniBar(tag: string, description: string, value: number, cls: string): string {
  return `
    <div class="cc-bar" title="${description}">
      <span class="cc-tag ${cls}">${tag}</span>
      <div class="cc-track">
        <div class="cc-fill ${cls}" style="width:${pct(value)}"></div>
      </div>
      <span class="cc-value">${formatScore(value)}</span>
    </div>`;
}

function renderDetails(state: HudStatePayload): string {
  return `
    <details class="more cc-detail" ${panelVisible ? 'open' : ''}>
      <summary>詳細を見る</summary>
      <div class="detail-grid">
        <div class="col map-col">
          <div class="viz-header">
            <span>現在地の俯瞰</span>
            <button type="button" data-view-toggle>
              ${vizMode === 'map' ? 'レーダー表示' : 'マップ表示'}
            </button>
          </div>
          ${vizMode === 'map' ? renderMapSection(state) : renderRadar(state)}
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

function renderMapSection(state: HudStatePayload): string {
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

function initializeVisuals(state: HudStatePayload) {
  const mapEl = wrap?.querySelector('.cc-map') as HTMLElement | null;
  if (mapEl) drawMap(mapEl, state.lensPaths[activeLens] ?? []);
}

function drawMap(container: HTMLElement, path: Array<{ x: number; y: number }>) {
  const canvas = container.querySelector('canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const rect = container.getBoundingClientRect();
  const width = Math.round(rect.width || 240);
  const height = Math.round(clamp(width * 0.6, 160, 280));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== width * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(15,20,31,0.9)';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(width / 2, 0);
  ctx.lineTo(width / 2, height);
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(67,160,71,0.45)';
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
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.beginPath();
  points.forEach((p, index) => {
    const x = width * p.x;
    const y = height * (1 - p.y);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const current = points[0];
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(width * current.x, height * (1 - current.y), 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function renderRadar(state: HudStatePayload): string {
  const axes = [
    { label: 'D', value: clamp01(state.scores.diversity) },
    { label: 'E', value: clamp01(1 - state.scores.evidenceThin) },
    { label: 'Em', value: clamp01(state.scores.arousalIntake) },
    { label: 'Ag', value: clamp01(state.scores.agency) },
    { label: 'Bubble', value: clamp01(1 - state.scores.bubble) },
    { label: 'Persuasion', value: clamp01(1 - state.scores.persuasion) }
  ];
  const size = 260;
  const center = size / 2;
  const radius = size / 2 - 24;
  const levels = [0.33, 0.66, 1];
  const polygon = axes
    .map((axis, idx) => {
      const angle = (Math.PI * 2 * idx) / axes.length - Math.PI / 2;
      const r = radius * axis.value;
      const x = center + r * Math.cos(angle);
      const y = center + r * Math.sin(angle);
      return `${x},${y}`;
    })
    .join(' ');
  const grid = levels
    .map((level) => {
      const points = axes
        .map((_, idx) => {
          const angle = (Math.PI * 2 * idx) / axes.length - Math.PI / 2;
          const r = radius * level;
          const x = center + r * Math.cos(angle);
          const y = center + r * Math.sin(angle);
          return `${x},${y}`;
        })
        .join(' ');
      return `<polygon points="${points}" class="radar-grid" />`;
    })
    .join('');
  const labels = axes
    .map((axis, idx) => {
      const angle = (Math.PI * 2 * idx) / axes.length - Math.PI / 2;
      const r = radius + 12;
      const x = center + r * Math.cos(angle);
      const y = center + r * Math.sin(angle);
      return `<text x="${x}" y="${y}" class="radar-label">${axis.label}</text>`;
    })
    .join('');
  return `
    <div class="radar">
      <svg viewBox="0 0 ${size} ${size}" role="img" aria-label="D/E/Em/Agency/Bubble/Persuasion のレーダー">
        ${grid}
        <polygon points="${polygon}" class="radar-shape" />
        ${labels}
      </svg>
    </div>`;
}

function renderHistoryStrips(state: HudStatePayload): string {
  const strips = state.historyStrips;
  return `
    <div class="history-strips">
      ${stripRow('Evidence', strips.evidence, 'var(--cc-blue)')}
      ${stripRow('Curation', strips.curation, 'var(--cc-orange)')}
      ${stripRow('Novelty', strips.novelty, 'var(--cc-green)')}
      ${diversityRow(strips.diversity)}
    </div>`;
}

function stripRow(label: string, values: number[], color: string): string {
  const points = (values ?? []).slice(0, 10);
  const dots = points
    .map(
      (val) => `<span class="strip-dot" style="height:${6 + val * 10}px; opacity:${0.45 + val * 0.5}; background:${color};"></span>`
    )
    .join('');
  return `
    <div class="strip">
      <div class="strip-label">${label}</div>
      <div class="strip-track">${dots}</div>
    </div>`;
}

function diversityRow(values: number[]): string {
  const val = values?.[0] ?? 0;
  return `
    <div class="strip diversity">
      <div class="strip-label">Diversity</div>
      <div class="diversity-gauge"><span style="width:${pct(val)}"></span></div>
      <span class="strip-value">${formatScore(val)}</span>
    </div>`;
}

function renderScoreTable(state: HudStatePayload): string {
  const s = state.scores;
  const rows = [
    ['Diversity', s.diversity],
    ['Confirmation', s.confirmation],
    ['Arousal', s.arousalIntake],
    ['Attention', s.attentionFragment],
    ['Agency', s.agency],
    ['Algo Influence', s.algoInfluence],
    ['Bubble', s.bubble],
    ['Persuasion', s.persuasion],
    ['Evidence Thin', s.evidenceThin]
  ]
    .map((row) => `<div class="score-row"><span>${row[0]}</span><strong>${row[1].toFixed(2)}</strong></div>`)
    .join('');
  return `<div class="score-table">${rows}</div>`;
}

function renderReasons(state: HudStatePayload): string {
  const chips = state.reasons
    .map((reason) => `<div class="chip"><strong>${reason.label}</strong><span>${reason.detail}</span></div>`)
    .join('');
  return `<div class="reasons"><div class="section-title">要因トップ3</div>${chips}</div>`;
}

function renderSlrc(state: HudStatePayload): string {
  const block = state.slrc;
  const reasonList = block.reasons
    .map((reason) => `<li>${reason.label} — ${reason.detail}</li>`)
    .join('');
  return `
    <section class="slrc">
      <div class="slrc-row"><span class="slrc-tag">S</span><p>${block.state}</p></div>
      <div class="slrc-row"><span class="slrc-tag">L</span><p>${block.risk}</p></div>
      <div class="slrc-row">
        <span class="slrc-tag">R</span>
        <div>
          <p>要因トップ2</p>
          <ul>${reasonList}</ul>
        </div>
      </div>
    </section>`;
}

function renderChoices(): string {
  return `
    <section class="choices">
      <div class="choices-grid">
        <button type="button" data-choice="counter">反対側を見る（2件・2分）</button>
        <button type="button" data-choice="evidence">一次資料で確かめる（PDF/統計）</button>
        <button type="button" data-choice="later">保存して後で比較</button>
      </div>
    </section>`;
}

function renderQueryDebug(state: HudStatePayload): string {
  const debug = state.actionLinks?.debug;
  if (!debug) return '';
  const keys = debug.keyPhrases.join(' / ') || '―';
  const excluded = debug.excludedDomains.join(', ') || '―';
  return `
    <div class="query-debug">
      <div>使ったキーフレーズ：<span>${keys}</span></div>
      <div>除外サイト：<span>${excluded}</span></div>
    </div>`;
}

function renderLensControls(): string {
  return `
    <div class="cc-lens">
      <div class="section-title">表示レンズ</div>
      <p class="lens-help">Epistemic=根拠✕推薦、Bubble=普段とのズレ、Discovery=新規性。状況に合わせて見え方を切り替えられます。</p>
      <div class="cc-lens-presets">
        <button type="button" data-preset="evidence">証拠重視</button>
        <button type="button" data-preset="explore">探索モード</button>
        <button type="button" data-preset="calm">落ち着き</button>
      </div>
      <div class="weights">
        <label>D<input data-weight="diversity" type="range" min="0" max="1" step="0.05" value="${weightCache.diversity}"></label>
        <label>E<input data-weight="evidence" type="range" min="0" max="1" step="0.05" value="${weightCache.evidence}"></label>
        <label>Em<input data-weight="arousal" type="range" min="0" max="1" step="0.05" value="${weightCache.arousal}"></label>
      </div>
    </div>`;
}

function renderLensToggle(): string {
  const lenses: Array<{ id: Lens; label: string }> = [
    { id: 'epistemic', label: 'Epistemic' },
    { id: 'bubble', label: 'Bubble' },
    { id: 'discovery', label: 'Discovery' }
  ];
  const subtitle = LENS_COPY[activeLens]?.subtitle ?? '';
  return `
    <div class="cc-lens-toggle">
      ${lenses
        .map(
          (lens) => `
          <button type="button" data-lens-choice="${lens.id}" class="${lens.id === activeLens ? 'active' : ''}">
            ${lens.label}
          </button>`
        )
        .join('')}
    </div>
    <div class="lens-subcopy">${subtitle}</div>`;
}


function dotStyle(state: HudStatePayload | null) {
  if (!state) return '';
  const scheme = getScheme();
  const color = pickIconColor({ axis: selectAxis(state), value: selectDotValue(state), scheme }).hex;
  return `style=\"background:${color}\"`;
}

function selectAxis(state: HudStatePayload): Axis {
  if (state.scores.bubble > 0.7 && state.scores.evidenceThin > 0.6) return 'risk';
  if (state.scores.diversity < 0.4) return 'diversity';
  return 'confidence';
}

function selectDotValue(state: HudStatePayload): number {
  const axis = selectAxis(state);
  switch (axis) {
    case 'risk':
      return state.scores.bubble;
    case 'diversity':
      return state.scores.diversity;
    default:
      return 1 - state.scores.evidenceThin;
  }
}

function getScheme(): Scheme {
  return document.documentElement.dataset.theme === 'cvd-safe' ? 'cvd_safe' : 'default';
}

function pct(value: number) {
  return Math.round(clamp01(value) * 100) + '%';
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function formatScore(value: number) {
  return clamp01(value).toFixed(2);
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

const LENS_PRESETS: Record<LensPreset, Record<'diversity' | 'evidence' | 'arousal', number>> = {
  evidence: { diversity: 0.4, evidence: 0.9, arousal: 0.2 },
  explore: { diversity: 0.85, evidence: 0.4, arousal: 0.3 },
  calm: { diversity: 0.5, evidence: 0.6, arousal: 0.1 }
};

function applyLensPreset(preset: LensPreset) {
  const config = LENS_PRESETS[preset];
  if (!config) return;
  (Object.keys(config) as Array<keyof typeof config>).forEach((key) => {
    const value = config[key];
    const input = wrap?.querySelector(`input[data-weight="${key}"]`) as HTMLInputElement | null;
    if (input) input.value = value.toString();
    updateWeight(key, value);
  });
}

function updateWeight(key: string, value: number) {
  const clamped = clamp01(value);
  weightCache[key] = clamped;
  chrome.runtime.sendMessage({ type: 'HUD_WEIGHT_TWEAK', key, value: clamped });
}

function normalizeState(state: HudStatePayload): HudStatePayload {
  const normalizedPaths: typeof state.lensPaths = {
    epistemic: state.lensPaths?.epistemic ?? [],
    bubble: state.lensPaths?.bubble ?? [],
    discovery: state.lensPaths?.discovery ?? []
  };
  const normalizedStrips: typeof state.historyStrips = {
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
    state: state.hint ?? '観測を蓄積しています',
    risk: '傾向を計測中です',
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

function buildFallbackLinks(kind: 'counter' | 'evidence'): string[] {
  const title = document.title || '';
  const host = location.hostname || '';
  const base = title ? `"${title.slice(0, 80)}"` : host;
  if (kind === 'counter') {
    return [`https://www.google.com/search?q=${encodeURIComponent(`${base} criticism OR concerns`)}&tbm=nws&tbs=qdr:w`];
  }
  return [
    `https://www.google.com/search?q=${encodeURIComponent(`${base} site:doi.org OR site:arxiv.org filetype:pdf`)}`,
    `https://www.google.com/search?q=${encodeURIComponent(`${base} site:.gov OR site:.edu OR site:*.go.jp`)}`
  ];
}

function buildQuery(kind: 'counter' | 'evidence'): string | null {
  const meta = getPageMetaSnapshot();
  const title = meta?.title || document.title || '';
  const bodySample =
    meta?.bodySample || document.body?.innerText?.replace(/\s+/g, ' ').slice(0, 2000) || '';
  const domain = meta?.domain || location.hostname || '';
  if (!title && !bodySample) return null;
  if (kind === 'counter') {
    return buildAltPerspectiveQuery(title, bodySample, domain);
  }
  return buildPrimarySourceQuery(title, bodySample);
}

function maybeLogPerf(label: string, perf: Perf) {
  if (perf.count() >= 50) {
    console.info(`[CC Perf] ${label} p95=${perf.p95().toFixed(1)}ms`);
  }
}

type PageMetaSnapshot = {
  url: string;
  title: string;
  summary: string[];
  domain?: string;
  bodySample?: string;
};

function getPageMetaSnapshot(): PageMetaSnapshot | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (window as any).__ccPageMeta ?? null;
}

const LENS_COPY: Record<
  Lens,
  {
    title: string;
    subtitle: string;
    quadrants: { tl: string; tr: string; bl: string; br: string };
  }
> = {
  epistemic: {
    title: 'Epistemic Lens（Evidence × Curation）',
    subtitle: '根拠と推薦の強さで“今の立脚点”を捉えます',
    quadrants: {
      tl: '一次資料へ<br>出典・データ確認',
      tr: '良好：自律で確認',
      bl: '視野を広げる<br>他出所へ',
      br: '別視点を当てる<br>推薦依存に注意'
    }
  },
  bubble: {
    title: 'Bubble Lens（Evidence × Stance Deviation）',
    subtitle: '普段の自分からのズレ量を把握します',
    quadrants: {
      tl: '普段と違う視点<br>偏りにくい状態',
      tr: '反証チャンス<br>逆立場を記録',
      bl: '自己バイアス近傍<br>意図的に反証へ',
      br: '同調ゾーン<br>別視点を開く'
    }
  },
  discovery: {
    title: 'Discovery Lens（Evidence × Novelty）',
    subtitle: '最近見ていない新規性を可視化します',
    quadrants: {
      tl: '未知領域<br>時間を区切って確認',
      tr: '未知 × 根拠厚め<br>発見をメモ',
      bl: '既知範囲<br>深掘り or 切り上げ',
      br: '既知 × 根拠薄<br>判断保留'
    }
  }
};

const HUD_CSS = `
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
