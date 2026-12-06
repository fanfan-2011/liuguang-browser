import { useBrowser } from '../browser/BrowserProvider'
import { TabStrip } from './TabStrip'
import { Toolbar } from './Toolbar'
import { BookmarksBar } from './BookmarksBar'
import { WebviewLayer } from './WebviewLayer'
import { FindBar } from './FindBar'
import { ConfirmHost, PasswordPrompt, PermissionPrompt, ToastHost, VaultDialog } from './Overlays'
import { QrDialog } from './QrDialog'
import { PasskeyPrompt } from './PasskeyPrompt'
import { InternalView } from './InternalView'
import { Logo } from './Logo'
import type { InternalRoute } from '@shared/types'

export function AppShell() {
  const { ready, activeTab, settings, find } = useBrowser()

  if (!ready) {
    return (
      <div className="boot-screen">
        <Logo size={64} filled />
        <div className="boot-title">流光浏览器</div>
        <div className="boot-sub">正在准备你的浏览空间…</div>
        <div className="boot-bar"><span /></div>
      </div>
    )
  }

  const internalRoute = activeTab?.kind === 'internal' ? ((activeTab.route ?? 'newtab') as InternalRoute) : null

  return (
    <div className="app-shell">
      <TabStrip />
      <Toolbar />
      {settings.bookmarksBarVisible && <BookmarksBar />}
      <main className="viewport">
        <WebviewLayer />
        {internalRoute && <InternalView route={internalRoute} url={activeTab?.url} />}
        {find.open && <FindBar />}
      </main>
      <ConfirmHost />
      <PasswordPrompt />
      <VaultDialog />
      <PermissionPrompt />
      <QrDialog />
      <PasskeyPrompt />
      <ToastHost />
    </div>
  )
}
