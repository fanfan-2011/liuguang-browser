import { useBrowser } from '../browser/BrowserProvider'
import { WebviewPane } from './WebviewPane'

export function WebviewLayer() {
  const { tabs, activeId } = useBrowser()
  return (
    <div className="webview-layer">
      {tabs
        .filter((tab) => tab.kind === 'web')
        .map((tab) => (
          <WebviewPane key={tab.id} tab={tab} active={tab.id === activeId} />
        ))}
    </div>
  )
}
