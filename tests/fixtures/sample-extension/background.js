chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'content-ready') sendResponse({ ok: true });
  return false;
});
