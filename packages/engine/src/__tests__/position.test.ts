import { describe, expect, it } from 'vitest';
import { computePosition } from '../position/compute';
import type { PageFacts } from '../contracts';

const page = {
  url: 'https://tech.example/p1',
  domain: 'tech.example',
  title: '政策案への賛否',
  linkDensity: 0.6,
  hasCitation: true,
  hasNumbers: false,
  ui: { clickbait: false, infiniteScroll: false, popup: false },
  metrics: { dwellMs: 10000, scrollDepth: 70 },
  ts: Date.now(),
  tags: ['tech', 'policy']
} satisfies PageFacts;

const history: PageFacts[] = [
  { ...page, url: 'https://a.com/1', domain: 'a.com', ts: Date.now() - 1000 },
  { ...page, url: 'https://b.com/2', domain: 'b.com', ts: Date.now() - 2000 }
];

describe('position compute', () => {
  it('returns bounded metrics', () => {
    const pos = computePosition(page, history);
    expect(pos.diversity).toBeGreaterThan(0);
    expect(pos.evidence).toBeLessThanOrEqual(1);
    expect(pos.emotion).toBeLessThanOrEqual(1);
    expect(pos.recency).toBeLessThanOrEqual(1);
  });
});
