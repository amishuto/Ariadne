import { buildContextFromDOM, collectPageFacts, deriveSessionEvents, extractTextFeatures } from '../common/featureizer';
import { mountHud, renderHud } from './hud';
import type { HudStatePayload } from '../common/types';

mountHud();

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'SCORES_UPDATED') {
    renderHud(message.payload as HudStatePayload);
  }
});

chrome.storage.local.get('cc:hudState').then((res) => {
  const payload = res['cc:hudState'] as HudStatePayload | undefined;
  if (payload) renderHud(payload);
});

const facts = collectPageFacts();
const text = extractTextFeatures(facts);
const events = deriveSessionEvents();
const context = buildContextFromDOM();
const pageMeta = {
  url: facts.url,
  title: facts.title,
  summary: buildLocalSummary(facts.textSample),
  domain: facts.domain,
  bodySample: facts.textSample.slice(0, 2000)
};
declare global {
  interface Window {
    __ccPageMeta?: typeof pageMeta;
  }
}
window.__ccPageMeta = pageMeta;

chrome.runtime.sendMessage({
  type: 'PAGE_FACTS_COLLECTED',
  payload: { facts, text, events, context }
});

function buildLocalSummary(sample: string): string[] {
  return (sample || '')
    .split(/[。.!?]/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3);
}
