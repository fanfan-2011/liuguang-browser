const runtime = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? 'ok' : 'missing'
document.getElementById('runtime').textContent = 'runtime: ' + runtime
document.body.dataset.runtime = runtime
try {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    document.getElementById('tab').textContent = 'tabs: ' + (tabs && tabs.length ? tabs.length : 0)
  })
} catch (error) {
  document.getElementById('tab').textContent = 'tabs: ' + error.message
}
