import { describe, expect, it } from 'vitest';
import { rank } from '../scoring/rank';
import type { PageFacts, Prefs } from '../contracts';

const basePage = (overrides: Partial<PageFacts>): PageFacts => ({
  url: 'https://example.com/' + Math.random().toString(36).slice(2, 6),
  domain: 'example.com',
  title: 'Tech policy update',
  text: 'Policy update with evidence and numbers 42%.',
  linkDensity: 0.5,
  hasCitation: true,
  hasNumbers: true,
  ui: { clickbait: false, infiniteScroll: false, popup: false },
  metrics: { dwellMs: 15000, scrollDepth: 75 },
  tags: ['tech', 'policy'],
  ts: Date.now(),
  ...overrides
});

const prefs: Prefs = {
  goalTags: ['tech'],
  prefTags: ['policy'],
  mode: 'explore',
  mentalEnergy: 'mid'
};

describe('rank', () => {
  it('orders cards by score and provides reasons', () => {
    const cards = rank([basePage({}), basePage({ tags: ['health'] })], 'purpose', prefs);
    expect(cards[0].score).toBeGreaterThanOrEqual(cards[1].score);
    expect(cards[0].summary).toHaveLength(5);
    expect(cards[0].reason).toBeTruthy();
  });

  it('counter view promotes diversity', () => {
    const similar = basePage({ domain: 'same.com' });
    const alt = basePage({ domain: 'other.com', tags: ['alternative'] });
    const cards = rank([similar, alt], 'counter', prefs);
    expect(cards[0].url).toBe(alt.url);
  });
});
