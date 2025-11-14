import type { PageFacts, Prefs } from '../contracts';
export type ScoreParts = {
    semantic: number;
    dependency: number;
    recency: number;
    preference: number;
    dup: number;
};
export declare function computeScoreParts(item: PageFacts, context: {
    previous?: PageFacts;
    duplicates?: Set<string>;
}, prefs: Prefs, now?: number): ScoreParts;
//# sourceMappingURL=breakdown.d.ts.map