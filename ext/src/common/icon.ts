import type { Scores, Thresholds } from './types';

const COLORS = {
  red: '#E53935',
  orange: '#FB8C00',
  blue: '#1E88E5',
  green: '#43A047',
  gray: '#9E9E9E'
};

const BADGES: Record<string, string> = {
  red: '!',
  orange: '▲',
  blue: '◯',
  green: '✓',
  gray: '…'
};

export const defaultThresholds: Thresholds = {
  bubbleHi: 0.75,
  evidenceLo: 0.3,
  evidenceHi: 0.6,
  attentionHi: 0.7,
  persuasionHi: 0.7,
  agencyHi: 0.6,
  diversityGood: 0.5
};

export function deriveStateColor(scores: Scores, thresholds: Thresholds = defaultThresholds) {
  if (scores.bubble > thresholds.bubbleHi && scores.evidenceThin > thresholds.evidenceHi) {
    return { color: COLORS.red, badge: BADGES.red, reason: ['バブルが高い', '根拠が薄い'] };
  }
  if (scores.attentionFragment > thresholds.attentionHi || scores.persuasion > thresholds.persuasionHi) {
    return { color: COLORS.orange, badge: BADGES.orange, reason: ['集中が乱れ', '扇動パターン検知'] };
  }
  if (scores.agency > thresholds.agencyHi && scores.diversity > thresholds.diversityGood) {
    return { color: COLORS.blue, badge: BADGES.blue, reason: ['探索モード', '自律行動高'] };
  }
  if (scores.evidenceThin < thresholds.evidenceLo && scores.diversity > thresholds.diversityGood) {
    return { color: COLORS.green, badge: BADGES.green, reason: ['根拠が十分', '多様性OK'] };
  }
  return { color: COLORS.gray, badge: BADGES.gray, reason: ['データ不足'] };
}

export async function applyIconState(state: { color: string; badge: string; reason: string[] }) {
  const canvas = new OffscreenCanvas(32, 32);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, 32, 32);
  ctx.fillStyle = state.color;
  ctx.beginPath();
  ctx.arc(16, 16, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d1117';
  ctx.font = '16px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.badge, 16, 17);
  await chrome.action.setIcon({ imageData: { 32: ctx.getImageData(0, 0, 32, 32) } });
  await chrome.action.setBadgeText({ text: state.badge });
  await chrome.action.setBadgeBackgroundColor({ color: '#111' });
  await chrome.action.setTitle({ title: `状態: ${state.reason.join(' / ')}` });
}
