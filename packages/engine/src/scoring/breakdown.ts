import type { PageFacts, Prefs } from '../contracts';

export type ScoreParts = {
  semantic: number;
  dependency: number;
  recency: number;
  preference: number;
  dup: number;
};

export function computeScoreParts(
  item: PageFacts,
  context: { previous?: PageFacts; duplicates?: Set<string> },
  prefs: Prefs,
  now = Date.now()
): ScoreParts {
  const semantic = jaccard(item.tags ?? [], prefs.goalTags ?? []);
  const dependency = prefs.mode === 'compare' && context.previous && context.previous.domain === item.domain ? 1 : 0;
  const recency = Math.exp(-Math.abs(now - item.ts) / 3_600_000);
  const preference = jaccard(item.tags ?? [], prefs.prefTags ?? []);
  const dup = context.duplicates?.has(item.url) ? 1 : 0;
  return { semantic, dependency, recency, preference, dup };
}

function jaccard(a: string[], b: string[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  const intersection = [...setA].filter((value) => setB.has(value)).length;
  const union = new Set([...a, ...b]).size;
  return union ? intersection / union : 0;
}
