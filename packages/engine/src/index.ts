import type { Engine, PageFacts, Prefs } from './contracts';
import { fiveBullets } from './summary/fiveBullets';
import { detectBadges } from './detectors';
import { computePosition } from './position/compute';
import { rank } from './scoring/rank';
import { normalizePageFacts } from './context/normalize';
import { textrankSentences } from './summary/textrank';
import { yakeKeywords } from './summary/yake';

function buildStructure(page: PageFacts) {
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

function summarize(page: PageFacts): string[] {
  return fiveBullets({ title: page.title, h1: page.h1, text: page.text });
}

function structure(page: PageFacts) {
  return buildStructure(page);
}

function detect(page: PageFacts, history: PageFacts[]) {
  return detectBadges(page, history);
}

function position(page: PageFacts, history: PageFacts[]) {
  return computePosition(page, history);
}

function rankCards(cands: PageFacts[], view: Parameters<Engine['rank']>[1], prefs: Prefs) {
  return rank(cands, view, prefs);
}

export const engine: Engine = {
  summarize,
  structure,
  detect,
  position,
  rank: rankCards
};

export { normalizePageFacts };
export * from './contracts';
