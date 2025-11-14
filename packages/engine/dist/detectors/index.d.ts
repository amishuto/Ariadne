import type { PageFacts } from '../contracts';
import { evidenceScore } from './evidence';
import { emotionScore } from './emotion';
import { diversityScore } from './diversity';
export declare function detectBadges(page: PageFacts, history: PageFacts[]): {
    badges: string[];
};
export { evidenceScore, emotionScore, diversityScore };
//# sourceMappingURL=index.d.ts.map