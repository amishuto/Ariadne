import type { PageFacts } from '../contracts';
import { evidenceScore } from './evidence';
import { emotionScore } from './emotion';
import { diversityScore } from './diversity';

export function detectBadges(page: PageFacts, history: PageFacts[]): { badges: string[] } {
  const badges: string[] = [];
  const diversity = diversityScore([...history.map((item) => item.domain), page.domain]);
  if (diversity < 0.3) badges.push('偏り注意');
  const evidence = evidenceScore(page);
  if (evidence < 0.4) badges.push('根拠が薄い');
  const emotion = emotionScore(page);
  if (emotion > 0.7) badges.push('感情スパイク');
  return { badges };
}

export { evidenceScore, emotionScore, diversityScore };
