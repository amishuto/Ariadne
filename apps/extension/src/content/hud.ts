import type { Card, Position, Prefs } from '@context-compass/engine';
import { sendMessage } from '../adapters/browser/messaging';
import { pickIconColor, type Axis, type Scheme } from '@ui/colors';

let shadowRoot: ShadowRoot | null = null;
let wrapEl: HTMLElement | null = null;
let snoozeHandler: (() => void) | null = null;
let panelVisible = false;

export type HudMountOptions = {
  onSnooze: () => void;
};

type HudPayload = {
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

export function mountHud(options: HudMountOptions) {
  snoozeHandler = options.onSnooze;
  const host = document.createElement('div');
  host.id = 'cc-hud-container';
  host.style.position = 'fixed';
  host.style.right = '16px';
  host.style.bottom = '16px';
  host.style.zIndex = '2147483647';
  document.documentElement.appendChild(host);
  shadowRoot = host.attachShadow({ mode: 'open' });
  wrapEl = document.createElement('div');
  wrapEl.id = 'wrap';
  const style = document.createElement('style');
  style.textContent = HUD_STYLE;
  shadowRoot.append(style, wrapEl);
}

export function updateHud(state: HudPayload) {
  if (!wrapEl) return;
  const scheme = getScheme();
  if (state?.snoozedUntil && state.snoozedUntil > Date.now()) {
    panelVisible = false;
    wrapEl.innerHTML = '<div class="dot snoozed" aria-label="Context Compass"></div>';
    wrapEl.querySelector('.dot')?.addEventListener('click', () => {
      panelVisible = !panelVisible;
      renderPanel(state);
    });
    return;
  }
  renderPanel(state, scheme);
}

function renderPanel(state: HudPayload, scheme: Scheme) {
  if (!wrapEl) return;
  const position = state.position ?? neutralPosition();
  const hint = makeHint(position, state.history, state.prefs.mentalEnergy);
  const breakdown = state.cards.purpose[0]?.breakdown ?? {};
  const nextBest = state.cards.purpose[1];
  const indicator = resolveIndicator(state, scheme);

  wrapEl.innerHTML = `
    <div class="dot" aria-label="Context Compass" style="background:${indicator.hex}; box-shadow:0 3px 10px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.12);"></div>
    <div class="panel" ${panelVisible ? '' : 'hidden'}>
      <div class="always">
        ${renderRibbon(position, scheme)}
        <div class="hint">${hint}</div>
        <div class="actions">
          <button id="open-counter" ${!state.cards.counter[0] ? 'disabled' : ''}>別視点を開く</button>
          <button id="open-evidence" ${!state.cards.evidence[0] ? 'disabled' : ''}>一次情報を確認</button>
        </div>
        <button class="snooze" id="cc-snooze-mini">15分休止</button>
      </div>
      <details class="more">
        <summary>詳細を見る</summary>
        ${renderCompass(position, state, scheme)}
        ${renderBullet(state.evidenceSignals, scheme)}
        ${renderTernary(position, scheme)}
        ${renderDiffs(position, state.history, scheme)}
        ${renderSparklines(state.history, scheme)}
        <div class="cc-chips">${renderChips(breakdown)}</div>
        ${renderWhyNot(nextBest)}
      </details>
    </div>
  `;

  const dot = wrapEl.querySelector('.dot');
  const panel = wrapEl.querySelector('.panel');
  dot?.addEventListener('click', () => {
    panelVisible = !panelVisible;
    panel?.toggleAttribute('hidden', !panelVisible);
  });
  wrapEl.querySelector('#open-counter')?.addEventListener('click', () => openInNewTab(state.cards.counter[0]?.url));
  wrapEl.querySelector('#open-evidence')?.addEventListener('click', () => openInNewTab(state.cards.evidence[0]?.url));
  wrapEl.querySelector('#cc-snooze-mini')?.addEventListener('click', () => snoozeHandler?.());
  wrapEl.querySelector('.seg.d')?.addEventListener('click', () => openInNewTab(state.cards.counter[0]?.url));
  wrapEl.querySelector('.seg.e')?.addEventListener('click', () => openInNewTab(state.cards.evidence[0]?.url));
  wrapEl
    .querySelector('.seg.m')
    ?.addEventListener('click', () => openInNewTab(state.lowEmotionUrl ?? state.cards.purpose[0]?.url));
}

function renderRibbon(position: Position, scheme: Scheme) {
  const defaults = { diversity: 0.33, evidence: 0.34, emotion: 0.33 };
  const diversityColor = axisColor('diversity', position.diversity ?? defaults.diversity, scheme);
  const evidenceColor = axisColor('confidence', position.evidence ?? defaults.evidence, scheme);
  const emotionColor = axisColor('attention', position.emotion ?? defaults.emotion, scheme);
  return `
    <div class="cc-ribbon" title="D / E / Em">
      <i class="seg d" style="--weight:${position.diversity ?? defaults.diversity};background:${diversityColor}"></i>
      <i class="seg e" style="--weight:${position.evidence ?? defaults.evidence};background:${evidenceColor}"></i>
      <i class="seg m" style="--weight:${position.emotion ?? defaults.emotion};background:${emotionColor}"></i>
    </div>
  `;
}

function renderCompass(position: Position, state: HudPayload, scheme: Scheme) {
  const topicAngle = topicAngleDeg(position.topic);
  const recencyRadius = (position.recency ?? 0) * 60 + 20;
  const stanceDir = stanceDirection(position.stance);
  const evidenceStroke = 2 + (position.evidence ?? 0) * 4;
  const haloOpacity = 0.2 + (position.emotion ?? 0) * 0.5;
  const modeValue = state.prefs.mode === 'explore' ? 0 : state.prefs.mode === 'compare' ? 0.5 : 1;
  const arrowColor = axisColor('mode', modeValue, scheme);
  const haloColor = axisColor('risk', 1 - (position.diversity ?? 0.5), scheme);
  const center = { x: 80, y: 80 };
  const arrow = polarPoint(center, topicAngle + stanceDir.angleOffset, recencyRadius * stanceDir.length);
  return `
    <div class="cc-compass">
      <svg viewBox="0 0 160 160" role="img" aria-label="コンパス">
        <circle cx="${center.x}" cy="${center.y}" r="60" fill="none" stroke="#2c2c2c" stroke-dasharray="4 4" />
        <circle cx="${center.x}" cy="${center.y}" r="${recencyRadius}" fill="none" stroke="${haloColor}" stroke-opacity="${haloOpacity}" />
        ${['北','東','南','西'].map((label, idx) => {
          const angle = idx * 90;
          const point = polarPoint(center, angle, 60);
          return `<text x="${point.x}" y="${point.y}" font-size="10" fill="#6c6c6c">${label}</text>`;
        }).join('')}
        <line x1="${center.x}" y1="${center.y}" x2="${arrow.x}" y2="${arrow.y}" stroke="${arrowColor}" stroke-width="${evidenceStroke}" marker-end="url(#arrowhead)" />
        <defs>
          <marker id="arrowhead" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <polygon points="0 0, 6 3, 0 6" fill="${arrowColor}" />
          </marker>
        </defs>
      </svg>
    </div>
  `;
}

function renderBullet(signals: HudPayload['evidenceSignals'], scheme: Scheme) {
  const segments = [
    { value: signals.citation, axis: 'confidence' as Axis },
    { value: signals.numbers, axis: 'cognitive_load' as Axis },
    { value: signals.links, axis: 'attention' as Axis }
  ].map((segment) => `<i style="width:${pct(segment.value)};background:${axisColor(segment.axis, segment.value, scheme)}"></i>`);
  return `
    <div class="cc-bullet">
      <label>Evidence 内訳 (引用 / 数値 / リンク密度)</label>
      <div class="track">${segments.join('')}</div>
    </div>
  `;
}

function renderTernary(position: Position, scheme: Scheme) {
  const { x, y } = ternaryPoint(position.diversity ?? 0, position.evidence ?? 0, position.emotion ?? 0);
  const dotColor = axisColor('diversity', position.diversity ?? 0.5, scheme);
  return `
    <div class="cc-ternary">
      <svg viewBox="0 0 120 110">
        <polygon points="60,5 5,105 115,105" fill="none" stroke="#2f2f2f" />
        <circle cx="${x}" cy="${y}" r="4" fill="${dotColor}" />
      </svg>
    </div>
  `;
}

function renderDiffs(position: Position, history: HudPayload['history'], scheme: Scheme) {
  const latest = {
    diversity: position.diversity ?? 0,
    evidence: position.evidence ?? 0,
    emotion: position.emotion ?? 0
  };
  const prev = {
    diversity: history.diversity[history.diversity.length - 2] ?? latest.diversity,
    evidence: history.evidence[history.evidence.length - 2] ?? latest.evidence,
    emotion: history.emotion[history.emotion.length - 2] ?? latest.emotion
  };
  const pills = (
    [
      { label: 'diversity', axis: 'diversity', current: latest.diversity, previous: prev.diversity },
      { label: 'evidence', axis: 'confidence', current: latest.evidence, previous: prev.evidence },
      { label: 'emotion', axis: 'attention', current: latest.emotion, previous: prev.emotion }
    ] as Array<{ label: string; axis: Axis; current: number; previous: number }>
  ).map(({ label, axis, current, previous }) => diffPill(label, axis, current, previous, scheme));
  return `<div class="diff-row">${pills.join('')}</div>`;
}

function diffPill(label: string, axis: Axis, current: number, previous: number, scheme: Scheme) {
  const delta = current - previous;
  const arrow = delta >= 0 ? '▲' : '▼';
  const color = axisColor(axis, Math.abs(delta), scheme);
  return `<span class="diff-pill" style="border-color:${color};color:${color}">${label}: ${arrow}${Math.abs(delta).toFixed(2)}</span>`;
}

function renderChips(breakdown: Record<string, number>) {
  const chips = Object.entries(breakdown)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 3)
    .map(([key, value]) => `<span class="cc-chip">${key}: ${value.toFixed(2)}</span>`);
  return chips.join('') || '<span class="cc-chip">理由データなし</span>';
}

function renderWhyNot(card?: Card) {
  if (!card) return '<p class="cc-why-not">Why not?: 候補なし</p>';
  const [reason] = Object.entries(card.breakdown).sort((a, b) => a[1] - b[1]);
  const text = reason ? `${reason[0]}が相対的に低い` : '多様性維持のため';
  return `<p class="cc-why-not">Why not?: ${text}</p>`;
}

function renderSparklines(history: HudPayload['history'], scheme: Scheme) {
  const entries: Array<{ label: string; data: number[]; axis: Axis }> = [
    { label: 'Diversity', data: history.diversity, axis: 'diversity' },
    { label: 'Evidence', data: history.evidence, axis: 'confidence' },
    { label: 'Emotion', data: history.emotion, axis: 'attention' }
  ];
  return `
    <div class="cc-sparklines">
      ${entries
        .map((entry) => {
          const path = sparklinePath(entry.data);
          const color = axisColor(entry.axis, entry.data.at(-1) ?? 0.5, scheme);
          return `<figure>${entry.label}<svg viewBox="0 0 60 20"><polyline points="${path}" fill="none" stroke="${color}" stroke-width="1.4" /></svg></figure>`;
        })
        .join('')}
    </div>
  `;
}

function openInNewTab(url?: string) {
  if (!url) return;
  sendMessage({ type: 'OPEN_URL', payload: { url } }).catch(() => undefined);
}

const TOPIC_MAP: Record<string, number> = { 政策: 0, テック: 90, 科学: 180, 経済: 270 };

function topicAngleDeg(topic?: string) {
  return TOPIC_MAP[topic ?? ''] ?? 45;
}

function stanceDirection(stance?: Position['stance']) {
  switch (stance) {
    case 'pro':
      return { angleOffset: 0, length: 1 };
    case 'con':
      return { angleOffset: 180, length: 0.8 };
    default:
      return { angleOffset: 90, length: 0.5 };
  }
}

function polarPoint(origin: { x: number; y: number }, angle: number, radius: number) {
  const rad = ((angle - 90) * Math.PI) / 180;
  return { x: origin.x + radius * Math.cos(rad), y: origin.y + radius * Math.sin(rad) };
}

function ternaryPoint(d: number, e: number, m: number) {
  const sum = d + e + m || 1;
  const nd = d / sum;
  const ne = e / sum;
  const nm = m / sum;
  const x = 60 * nd + 0 * ne + 120 * nm;
  const y = 100 - 90 * nd + 0 * ne - 90 * nm;
  return { x, y };
}

function sparklinePath(values: number[]) {
  if (values.length === 0) return '';
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  return values
    .map((val, idx) => {
      const x = (idx / Math.max(values.length - 1, 1)) * 60;
      const y = 20 - ((val - min) / range) * 18;
      return `${x},${y}`;
    })
    .join(' ');
}

function makeHint(position: Position, history: HudPayload['history'], energy: Prefs['mentalEnergy']) {
  const diffs: Array<[string, number]> = [
    ['多様性', position.diversity - average(history.diversity)],
    ['根拠', position.evidence - average(history.evidence)],
    ['情動', position.emotion - average(history.emotion)]
  ];
  const largest = diffs.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  if (largest && Math.abs(largest[1]) > 0.05) {
    const sign = largest[1] >= 0 ? '+' : '';
    return `${largest[0]} ${sign}${largest[1].toFixed(2)}（過去比）`;
  }
  return energyHintFor(energy);
}

function average(values: number[]) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function energyHintFor(level: Prefs['mentalEnergy']) {
  switch (level) {
    case 'low':
      return 'スローモードで確認中';
    case 'high':
      return '攻めの視点でキャッチアップ';
    default:
      return 'バランス重視';
  }
}

function neutralPosition(): Position {
  return { diversity: 0, evidence: 0, emotion: 0, recency: 0, topic: undefined, stance: 'neutral' };
}

function axisColor(axis: Axis, value: number, scheme: Scheme) {
  return pickIconColor({ axis, value, scheme }).hex;
}

function getScheme(): Scheme {
  return document.documentElement.dataset.theme === 'cvd-safe' ? 'cvd_safe' : 'default';
}

function pct(value?: number) {
  return `${Math.round((value ?? 0) * 100)}%`;
}

function resolveIndicator(state: HudPayload, scheme: Scheme) {
  const axis = selectAxis(state);
  const value = selectValue(axis, state);
  return pickIconColor({ axis, value, scheme });
}

function selectAxis(state: HudPayload): Axis {
  if (state.badges.includes('感情スパイク')) return 'cognitive_load';
  if (state.badges.includes('偏り注意')) return 'diversity';
  if (state.badges.includes('根拠が薄い')) return 'risk';
  return 'confidence';
}

function selectValue(axis: Axis, state: HudPayload): number {
  const pos = state.position;
  switch (axis) {
    case 'cognitive_load':
      return pos?.emotion ?? 0.9;
    case 'diversity':
      return pos?.diversity ?? 0.2;
    case 'risk':
      return 1 - (pos?.evidence ?? 0.4);
    case 'confidence':
      return pos?.evidence ?? 0.5;
    default:
      return 0.5;
  }
}

const HUD_STYLE = `
:host{
  --cc-bg:#16181c;
  --cc-fg:#e6e7ea;
  --cc-muted:#a9acb4;
  --cc-border:#2a2e34;
  --cc-e1:#6b7280;
  --cc-e2:#a1a8b0;
  --cc-e3:#d1d5db;
}
#wrap{font:12px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,'Noto Sans JP',sans-serif;color:var(--cc-fg);}
.dot{width:22px;height:22px;border-radius:999px;background:#1f252b;box-shadow:0 3px 10px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.07);cursor:pointer;}
.dot.snoozed{background:#3a3a3a;}
.panel{position:absolute;right:0;bottom:24px;width:320px;background:var(--cc-bg);color:var(--cc-fg);border:1px solid var(--cc-border);border-radius:12px;padding:12px;box-shadow:0 10px 28px rgba(0,0,0,.45);max-height:60vh;overflow-y:auto;}
.panel[hidden]{display:none;}
.always{display:grid;gap:10px;}
.cc-ribbon{height:10px;border-radius:6px;overflow:hidden;background:#1f2328;outline:1px solid rgba(255,255,255,.04);display:flex;}
.cc-ribbon .seg{flex:var(--weight,0.33);height:100%;cursor:pointer;}
.cc-ribbon .d{background:repeating-linear-gradient(45deg,var(--cc-e1) 0 6px,#4b5563 6px 12px);} 
.cc-ribbon .e{background:var(--cc-e2);} 
.cc-ribbon .m{background:repeating-linear-gradient(135deg,var(--cc-e3) 0 6px,#bfc6ce 6px 12px);} 
.hint{color:var(--cc-muted);} 
.actions{display:flex;gap:8px;} 
.actions button{flex:1 1 auto;padding:6px 8px;border-radius:8px;border:1px solid var(--cc-border);background:#20242a;color:var(--cc-fg);cursor:pointer;} 
.actions button:hover{background:#252a31;} 
.more{margin-top:8px;color:var(--cc-fg);} 
.more summary{cursor:pointer;color:var(--cc-muted);} 
.cc-compass svg{width:100%;height:160px;} 
.cc-bullet{font-size:12px;margin:8px 0;} 
.cc-bullet .track{display:flex;gap:4px;} 
.cc-bullet .track i{height:6px;background:#bdbdbd;flex:1;border-radius:3px;} 
.cc-ternary svg{width:100%;height:120px;} 
.cc-sparklines{display:grid;gap:6px;margin-top:8px;} 
.cc-sparklines figure{margin:0;font-size:11px;color:#bbb;} 
.diff-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;} 
.diff-pill{font-size:11px;border:1px solid #444;padding:2px 6px;border-radius:999px;} 
.cc-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;} 
.cc-chip{font-size:11px;padding:2px 8px;border-radius:999px;background:#1f2028;} 
.cc-why-not{font-size:11px;color:#ffb4d0;margin-top:8px;} 
.snooze{font-size:11px;border:1px dashed var(--cc-border);background:transparent;color:var(--cc-muted);padding:4px 6px;border-radius:6px;cursor:pointer;} 
.snooze:hover{color:var(--cc-fg);} 
`;
