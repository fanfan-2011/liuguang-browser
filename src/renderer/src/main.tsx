import { createRoot } from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { installTouchUi } from './lib/touch'
import './styles/app.css'

installTouchUi()

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

createRoot(container).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
)
