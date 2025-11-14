import { engine, normalizePageFacts, type Card, type PageFacts, type Prefs } from '@context-compass/engine';

type WorkerRequest = {
  id: number;
  action: string;
  payload: unknown;
};

type AnalyzePayload = {
  page: PageFacts;
  history: PageFacts[];
};

type RankPayload = {
  pages: PageFacts[];
  view: 'purpose' | 'counter' | 'evidence';
  prefs: Prefs;
};

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, action, payload } = event.data;
  try {
    switch (action) {
      case 'ANALYZE_PAGE': {
        const { page, history } = payload as AnalyzePayload;
        const normalized = normalizePageFacts(page);
        const summary = engine.summarize(normalized);
        const structure = engine.structure(normalized);
        const badges = engine.detect(normalized, history).badges;
        const position = engine.position(normalized, history);
        postMessage({ id, result: { facts: normalized, summary, structure, badges, position } });
        break;
      }
      case 'RANK': {
        const { pages, view, prefs } = payload as RankPayload;
        const normalized = pages.map((page) => normalizePageFacts(page));
        const cards = engine.rank(normalized, view, prefs) as Card[];
        postMessage({ id, result: cards });
        break;
      }
      default:
        postMessage({ id, error: `Unknown action: ${action}` });
    }
  } catch (error) {
    postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
