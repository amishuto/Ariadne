chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== 'OFFSCREEN_PING') return false;
  sendResponse({ ok: true });
  return true;
});
