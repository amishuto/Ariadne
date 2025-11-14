import type { Card, PageFacts, Prefs } from '../contracts';
import { fiveBullets } from '../summary/fiveBullets';
import { computeScoreParts } from './breakdown';

const BASE_WEIGHTS = {
  semantic: 0.4,
  dependency: 0.25,
  recency: 0.2,
  preference: 0.15,
  dup: -0.2
};

const VIEW_OVERRIDES: Record<'purpose' | 'counter' | 'evidence', Partial<typeof BASE_WEIGHTS>> = {
  purpose: {},
  counter: { dependency: -0.1, preference: 0.05, semantic: 0.2 },
  evidence: { semantic: 0.2, dependency: 0.1, preference: 0.05 }
};

export function rank(cands: PageFacts[], view: 'purpose' | 'counter' | 'evidence', prefs: Prefs): Card[] {
  const duplicates = new Set<string>();
  const weights = { ...BASE_WEIGHTS, ...VIEW_OVERRIDES[view] };
  return cands
    .map((item, idx) => {
      const parts = computeScoreParts(item, { previous: cands[idx - 1], duplicates }, prefs);
      if (parts.semantic > 0.8 && cands[idx - 1]?.domain === item.domain) {
        duplicates.add(item.url);
      }
      const breakdown: Record<string, number> = {
        semantic: rounds(parts.semantic * weights.semantic),
        dependency: rounds(parts.dependency * weights.dependency),
        recency: rounds(parts.recency * weights.recency),
        preference: rounds(parts.preference * weights.preference),
        dup: rounds(parts.dup * weights.dup)
      };
      let score = Object.values(breakdown).reduce((sum, value) => sum + value, 0);
      if (view === 'counter') {
        const anchorDomain = cands[0]?.domain;
        score += item.domain !== anchorDomain ? 0.15 : -0.05;
      } else if (view === 'evidence') {
        score += Math.min(0.1, (item.linkDensity ?? 0) * 0.1);
      }
      const summary = fiveBullets({ title: item.title, h1: item.h1, text: item.text });
      const reason = explainReason(breakdown);
      return {
        id: item.url,
        title: item.title,
        url: item.url,
        summary,
        tags: item.tags ?? [],
        score: Number(score.toFixed(3)),
        breakdown,
        reason
      } satisfies Card;
    })
    .sort((a, b) => b.score - a.score);
}

function explainReason(breakdown: Record<string, number>): string {
  const sorted = Object.entries(breakdown)
    .filter(([key]) => key !== 'dup')
    .sort((a, b) => b[1] - a[1]);
  const [topKey, value] = sorted[0] ?? ['semantic', 0];
  const reasonMap: Record<string, string> = {
    semantic: '目的タグとの一致が高い',
    dependency: '比較モードで連続チェック推奨',
    recency: '最新性を優先',
    preference: '嗜好タグと一致'
  };
  if (topKey === 'dup' || value === 0) {
    return 'カバレッジ確保のため補助枠で選出';
  }
  return reasonMap[topKey] ?? '多面的評価で選出';
}

function rounds(value: number): number {
  return Number(value.toFixed(3));
}
