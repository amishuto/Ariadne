import type { PageFacts } from '../contracts';

const NEG_WORDS = /(怒り|炎上|最悪|危機|threat|anger|panic)/i;
const POS_WORDS = /(朗報|成功|hope|breakthrough|win)/i;

export function emotionScore(page: PageFacts): number {
  const dwellFactor = Math.tanh((page.metrics.dwellMs || 0) / 40000);
  let polarity = 0.2;
  if (NEG_WORDS.test(page.title)) polarity = 1;
  else if (POS_WORDS.test(page.title)) polarity = 0.6;
  if (page.ui.clickbait) polarity = Math.max(polarity, 0.8);
  return Number(Math.min(1, polarity * (0.5 + dwellFactor)).toFixed(3));
}
