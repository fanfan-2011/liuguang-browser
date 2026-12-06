const runtime = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? 'ok' : 'missing'
document.getElementById('runtime').textContent = 'runtime: ' + runtime
document.body.dataset.runtime = runtime
