import type { ReactElement } from 'react'
import type { InternalRoute } from '@shared/types'
import { useBrowser } from '../browser/BrowserProvider'
import { NewTabPage } from '../pages/NewTabPage'
import { SettingsPage } from '../pages/SettingsPage'
import { HistoryPage } from '../pages/HistoryPage'
import { DownloadsPage } from '../pages/DownloadsPage'
import { BookmarksPage } from '../pages/BookmarksPage'
import { PasswordsPage } from '../pages/PasswordsPage'
import { AboutPage } from '../pages/AboutPage'
import { PdfPage } from '../pages/PdfPage'
import { ExtensionsPage } from '../pages/ExtensionsPage'

const PAGES: Record<InternalRoute, () => ReactElement> = {
  newtab: NewTabPage,
  settings: SettingsPage,
  history: HistoryPage,
  downloads: DownloadsPage,
  bookmarks: BookmarksPage,
  passwords: PasswordsPage,
  extensions: ExtensionsPage,
  pdf: PdfPage,
  about: AboutPage
}

export function InternalView({ route, url }: { route: InternalRoute; url?: string }) {
  const Page = PAGES[route] ?? NewTabPage
  return (
    <div className="internal-layer" data-route={route} data-url={url}>
      <Page />
    </div>
  )
}
