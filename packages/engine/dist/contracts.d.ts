export type PageFacts = {
    url: string;
    domain: string;
    title: string;
    h1?: string;
    text?: string;
    date?: string;
    linkDensity: number;
    hasCitation: boolean;
    hasNumbers: boolean;
    ui: {
        clickbait: boolean;
        infiniteScroll: boolean;
        popup: boolean;
    };
    metrics: {
        dwellMs: number;
        scrollDepth: number;
    };
    tags?: string[];
    ts: number;
};
export type Position = {
    diversity: number;
    evidence: number;
    emotion: number;
    recency: number;
    topic?: string;
    stance?: 'pro' | 'con' | 'neutral';
};
export type Card = {
    id: string;
    title: string;
    url: string;
    summary: string[];
    tags: string[];
    score: number;
    breakdown: Record<string, number>;
    reason?: string;
};
export type Prefs = {
    goalTags: string[];
    prefTags: string[];
    mode: 'explore' | 'compare' | 'decide';
    mentalEnergy: 'low' | 'mid' | 'high';
};
export interface Engine {
    summarize(page: PageFacts): string[];
    structure(page: PageFacts): {
        entities: unknown;
        events: unknown;
        task: unknown;
    };
    detect(page: PageFacts, history: PageFacts[]): {
        badges: string[];
    };
    position(page: PageFacts, history: PageFacts[]): Position;
    rank(cands: PageFacts[], view: 'purpose' | 'counter' | 'evidence', prefs: Prefs): Card[];
}
//# sourceMappingURL=contracts.d.ts.map