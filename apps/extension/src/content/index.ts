import { extractDomSnapshot } from '../adapters/browser/dom';
import { sendMessage } from '../adapters/browser/messaging';
import { mountHud, updateHud } from './hud';

const start = Date.now();
let maxScroll = 0;
let flushed = false;

function handleScroll() {
  const scrollTop = window.scrollY;
  const viewHeight = window.innerHeight;
  const docHeight = document.body?.scrollHeight ?? viewHeight;
  const depth = Math.min(1, (scrollTop + viewHeight) / Math.max(docHeight, 1));
  maxScroll = Math.max(maxScroll, Math.round(depth * 100));
}

document.addEventListener('scroll', handleScroll, { passive: true });

async function flush() {
  if (flushed) return;
  flushed = true;
  const snapshot = extractDomSnapshot();
  const payload = {
    ...snapshot,
    metrics: { dwellMs: Date.now() - start, scrollDepth: maxScroll },
    ts: Date.now()
  };
  try {
    await sendMessage({ type: 'PAGE_CAPTURED', payload });
  } catch (error) {
    console.debug('Context flush failed', error);
  }
}

window.addEventListener('pagehide', flush);
window.addEventListener('beforeunload', flush);
setTimeout(() => void flush(), 20000);

mountHud({
  onSnooze: () => sendMessage({ type: 'SNOOZE_HUD' }).catch(() => undefined)
});

sendMessage({ type: 'REQUEST_HUD_STATE' })
  .then((state) => updateHud(state))
  .catch(() => undefined);

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'HUD_UPDATE') {
    updateHud(message.payload);
  }
});
