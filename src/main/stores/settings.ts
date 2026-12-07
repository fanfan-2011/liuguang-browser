import { join } from 'node:path'
import type { Accent, SearchEngineId, Settings, ThemeSetting } from '../../shared/types'
import { isSupportedTranslateCode, TRANSLATE_FOLLOW_SYSTEM } from '../../shared/translate'
import { JsonStore } from './json-store'

const THEMES: ThemeSetting[] = ['system', 'light', 'dark']
const ACCENTS: Accent[] = ['aurora', 'ocean', 'forest', 'sunset', 'rose']
const ENGINES: SearchEngineId[] = ['bing', 'baidu', 'google', 'duckduckgo', 'custom']

export function defaultSettings(downloadsDir: string): Settings {
  return {
    schemaVersion: 1,
    theme: 'system',
    accent: 'aurora',
    searchEngine: 'bing',
    customSearchUrl: 'https://www.bing.com/search?q=%s',
    homepage: 'dsh://internal/newtab',
    startup: 'restore',
    bookmarksBarVisible: true,
    downloadDir: downloadsDir,
    askDownloadPath: false,
    savePasswords: true,
    autofillPasswords: true,
    clearOnExit: { history: false, cookies: false, cache: false },
    neverSavePasswords: [],
    uiScale: 1,
    translateEnabled: true,
    translateTarget: TRANSLATE_FOLLOW_SYSTEM,
    downloadsButtonVisible: true,
    pdfOpenInViewer: true,
    loginRecordsEnabled: true
  }
}

export class SettingsStore extends JsonStore<Settings> {
  constructor(userData: string, downloadsDir: string) {
    super(join(userData, 'settings.json'), () => defaultSettings(downloadsDir))
    this.sanitize()
  }

  private sanitize(): void {
    const s = this.data
    if (!THEMES.includes(s.theme)) s.theme = 'system'
    if (!ACCENTS.includes(s.accent)) s.accent = 'aurora'
    if (!ENGINES.includes(s.searchEngine)) s.searchEngine = 'bing'
    if (!s.customSearchUrl || !s.customSearchUrl.includes('%s')) {
      s.customSearchUrl = 'https://www.bing.com/search?q=%s'
    }
    if (s.startup !== 'restore' && s.startup !== 'newtab') s.startup = 'restore'
    if (s.homepage !== 'dsh://internal/newtab' && !/^https?:\/\//i.test(s.homepage)) {
      s.homepage = 'dsh://internal/newtab'
    }
    if (!Number.isFinite(s.uiScale)) s.uiScale = 1
    s.uiScale = Math.min(1.25, Math.max(0.9, s.uiScale))
    s.neverSavePasswords = Array.isArray(s.neverSavePasswords)
      ? [...new Set(s.neverSavePasswords.filter((item) => typeof item === 'string' && item.length > 0))]
      : []
    s.downloadDir = typeof s.downloadDir === 'string' && s.downloadDir ? s.downloadDir : defaultSettings('').downloadDir
    s.bookmarksBarVisible = Boolean(s.bookmarksBarVisible)
    s.askDownloadPath = Boolean(s.askDownloadPath)
    s.savePasswords = Boolean(s.savePasswords)
    s.autofillPasswords = Boolean(s.autofillPasswords)
    s.translateEnabled = Boolean(s.translateEnabled)
    s.translateTarget =
      s.translateTarget === TRANSLATE_FOLLOW_SYSTEM || isSupportedTranslateCode(s.translateTarget)
        ? s.translateTarget
        : TRANSLATE_FOLLOW_SYSTEM
    s.downloadsButtonVisible = Boolean(s.downloadsButtonVisible)
    s.pdfOpenInViewer = s.pdfOpenInViewer !== false
    s.loginRecordsEnabled = s.loginRecordsEnabled !== false
    s.clearOnExit = {
      history: Boolean(s.clearOnExit?.history),
      cookies: Boolean(s.clearOnExit?.cookies),
      cache: Boolean(s.clearOnExit?.cache)
    }
    this.data = s
  }

  get(): Settings {
    return this.data
  }

  update(patch: Partial<Settings>): Settings {
    const allowed: (keyof Settings)[] = [
      'theme',
      'accent',
      'searchEngine',
      'customSearchUrl',
      'homepage',
      'startup',
      'bookmarksBarVisible',
      'downloadDir',
      'askDownloadPath',
      'savePasswords',
      'autofillPasswords',
      'clearOnExit',
      'neverSavePasswords',
      'uiScale',
      'translateEnabled',
      'translateTarget',
      'downloadsButtonVisible',
      'pdfOpenInViewer',
      'loginRecordsEnabled'
    ]
    const next: Settings = { ...this.data }
    for (const key of allowed) {
      if (patch[key] === undefined) continue
      ;(next as unknown as Record<string, unknown>)[key] = patch[key]
    }
    if (patch.clearOnExit) {
      next.clearOnExit = { ...this.data.clearOnExit, ...patch.clearOnExit }
    }
    this.data = next
    this.sanitize()
    this.scheduleSave()
    return this.data
  }

  setNeverSave(origin: string, never: boolean): Settings {
    const set = new Set(this.data.neverSavePasswords)
    if (never) set.add(origin)
    else set.delete(origin)
    return this.update({ neverSavePasswords: [...set] })
  }
}
