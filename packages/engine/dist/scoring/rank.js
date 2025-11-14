import { fiveBullets } from '../summary/fiveBullets';
import { computeScoreParts } from './breakdown';
const BASE_WEIGHTS = {
    semantic: 0.4,
    dependency: 0.25,
    recency: 0.2,
    preference: 0.15,
    dup: -0.2
};
const VIEW_OVERRIDES = {
    purpose: {},
    counter: { dependency: -0.1, preference: 0.05, semantic: 0.2 },
    evidence: { semantic: 0.2, dependency: 0.1, preference: 0.05 }
};
export function rank(cands, view, prefs) {
    const duplicates = new Set();
    const weights = { ...BASE_WEIGHTS, ...VIEW_OVERRIDES[view] };
    return cands
        .map((item, idx) => {
        const parts = computeScoreParts(item, { previous: cands[idx - 1], duplicates }, prefs);
        if (parts.semantic > 0.8 && cands[idx - 1]?.domain === item.domain) {
            duplicates.add(item.url);
        }
        const breakdown = {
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
        }
        else if (view === 'evidence') {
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
        };
    })
        .sort((a, b) => b.score - a.score);
}
function explainReason(breakdown) {
    const sorted = Object.entries(breakdown)
        .filter(([key]) => key !== 'dup')
        .sort((a, b) => b[1] - a[1]);
    const [topKey, value] = sorted[0] ?? ['semantic', 0];
    const reasonMap = {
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
function rounds(value) {
    return Number(value.toFixed(3));
}
