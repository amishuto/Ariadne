export type PageFacts = {
  url: string;
  domain: string;
  tld: string;
  title: string;
  lang?: string;
  hasInfiniteScroll: boolean;
  recBlockCount: number;
  extScriptVendors: string[];
  headings: { h1: number; h2: number; h3: number };
  linkStats: {
    total: number;
    external: number;
    citations: number;
    internal: number;
    numeric: number;
  };
  textSample: string;
  tokenCount: number;
  numericTokenCount: number;
  quoteLikeCount: number;
  emphasisMarks: number;
  namedEntities: string[];
  yearCandidates: number[];
};

export type SessionEvents = {
  dwellMs: number;
  activeMs: number;
  scrollStops: number;
  scrollSpeedVar: number;
  tabSwitches: number;
  findQueries: number;
  clicks: {
    total: number;
    source: number;
    recommended: number;
    citation: number;
    external: number;
  };
  nextHop: 'self_search' | 'recommended' | 'ad' | 'citation' | 'internal';
};

export type TextFeatures = {
  topicTokens: string[];
  polarity: number; // -1..1
  arousalCue: number; // 0..1
  certaintyCue: number;
  modalityAssertive: number;
  stanceProxy: number; // -1..1
  persuasionCue: number; // 0..1
  namedEntities: string[];
  yearCandidates: number[];
};

export type PageContext = {
  title: string;
  desc?: string;
  canonical: string;
  tokens: string[];
  entities: string[];
  lang: string;
  doi?: string | null;
};

export type Scores = {
  diversity: number;
  confirmation: number;
  arousalIntake: number;
  attentionFragment: number;
  agency: number;
  algoInfluence: number;
  bubble: number;
  persuasion: number;
  evidenceThin: number;
};

export type Lens = 'epistemic' | 'bubble' | 'discovery';

export type QueryDebug = {
  keyPhrases: string[];
  excludedDomains: string[];
};

export type ActionLinks = {
  counter: string[];
  evidence: string[];
  debug: QueryDebug;
};

export type UserWeights = {
  diversity: number;
  evidence: number;
  arousal: number;
  attention: number;
  agency: number;
};

export type Thresholds = {
  bubbleHi: number;
  evidenceLo: number;
  evidenceHi: number;
  attentionHi: number;
  persuasionHi: number;
  agencyHi: number;
  diversityGood: number;
};

export type ReadLaterItem = {
  url: string;
  title: string;
  summary: string[];
  savedAt: number;
};

export type HistoryWindow = {
  domainProbs: Record<string, number>;
  topicClusters: number[];
  rollingStance: number[];
  recentSimilarities: number[];
  sourceProbs: Record<string, number>;
  sessionSplits: number;
  selfInitiated: number;
  recommended: number;
  autoNext: number;
};

export type HudReason = {
  label: string;
  detail: string;
};

export type SlrcBlock = {
  state: string;
  risk: string;
  reasons: HudReason[];
};

export type HudLensPaths = Record<Lens, Array<{ x: number; y: number }>>;

export type HudHistoryStrips = {
  evidence: number[];
  curation: number[];
  novelty: number[];
  diversity: number[];
};

export type FeatureBaselines = {
  count: number;
  citations: number;
  recBlocks: number;
  similarity: number;
  bubble: number;
  evidence: number;
};

export type LinkContext = {
  domain: string;
  topicTokens: string[];
  namedEntities: string[];
  stance: number;
};

export type HudStatePayload = {
  scores: Scores;
  hint: string;
  slrc: SlrcBlock;
  reasons: HudReason[];
  lensPaths: HudLensPaths;
  historyStrips: HudHistoryStrips;
  activeLens: Lens;
  actionLinks: ActionLinks;
  linkContext: LinkContext;
};
