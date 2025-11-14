import { describe, expect, it } from 'vitest';
import { diversityScore } from '../detectors/diversity';
import { evidenceScore } from '../detectors/evidence';
import { emotionScore } from '../detectors/emotion';
const basePage = {
    url: 'https://example.com/1',
    domain: 'example.com',
    title: '朗報: テック政策が成功',
    linkDensity: 0.5,
    hasCitation: true,
    hasNumbers: true,
    ui: { clickbait: false, infiniteScroll: false, popup: false },
    metrics: { dwellMs: 20000, scrollDepth: 80 },
    ts: Date.now(),
    text: '朗報: テック政策が成功した。42%が賛成した。'
};
describe('detectors', () => {
    it('computes diversity via HHI complement', () => {
        const score = diversityScore(['a.com', 'b.com', 'a.com', 'c.com']);
        expect(score).toBeGreaterThan(0.4);
    });
    it('boosts evidence when citations and numbers exist', () => {
        const high = evidenceScore(basePage);
        const low = evidenceScore({ ...basePage, hasCitation: false, hasNumbers: false, linkDensity: 0 });
        expect(high).toBeGreaterThan(low);
    });
    it('increases emotion for clickbait/dwell', () => {
        const calm = emotionScore(basePage);
        const spike = emotionScore({ ...basePage, title: '衝撃! 危機が迫る', ui: { ...basePage.ui, clickbait: true } });
        expect(spike).toBeGreaterThan(calm);
    });
});
