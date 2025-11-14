import { fiveBullets } from './summary/fiveBullets';
import { detectBadges } from './detectors';
import { computePosition } from './position/compute';
import { rank } from './scoring/rank';
import { normalizePageFacts } from './context/normalize';
import { textrankSentences } from './summary/textrank';
import { yakeKeywords } from './summary/yake';
function buildStructure(page) {
    const sentences = textrankSentences(page.text ?? '', 3);
    return {
        entities: yakeKeywords(page.text ?? '', 5).map((token, idx) => ({ id: `ent-${idx}`, name: token })),
        events: sentences.map((sentence, idx) => ({ id: `ev-${idx}`, summary: sentence })),
        task: {
            goal: page.tags?.[0] ?? page.title,
            subtasks: [
                { id: 't1', title: '肯定/否定の代表論拠の比較', done: false },
                { id: 't2', title: '一次データの確認', done: false }
            ]
        }
    };
}
function summarize(page) {
    return fiveBullets({ title: page.title, h1: page.h1, text: page.text });
}
function structure(page) {
    return buildStructure(page);
}
function detect(page, history) {
    return detectBadges(page, history);
}
function position(page, history) {
    return computePosition(page, history);
}
function rankCards(cands, view, prefs) {
    return rank(cands, view, prefs);
}
export const engine = {
    summarize,
    structure,
    detect,
    position,
    rank: rankCards
};
export { normalizePageFacts };
export * from './contracts';
