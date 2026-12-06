document.documentElement.setAttribute('data-liuguang-test-ext', 'on');
try {
  chrome.runtime.sendMessage({ type: 'content-ready', url: location.href }).catch(() => {});
} catch {}
