import { useEffect, useState } from 'react'
import {
  Database,
  Download,
  FileText,
  Fingerprint,
  FolderOpen,
  Home,
  Info,
  KeyRound,
  Languages,
  Palette,
  Puzzle,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2
} from 'lucide-react'
import type {
  Accent,
  LoginRecordSite,
  LoginRecordStatus,
  SearchEngineId,
  ThemeSetting
} from '@shared/types'
import { formatDate } from '@shared/format'
import { ACCENTS } from '@shared/theme'
import { SEARCH_ENGINES } from '@shared/search'
import {
  TRANSLATE_FOLLOW_SYSTEM,
  TRANSLATE_LANGUAGES,
  resolveTranslateTarget
} from '@shared/translate'
import { useBrowser } from '../browser/BrowserProvider'
import { PageHeader, SectionCard, SettingRow, Switch, Segmented } from '../components/ui'

export function SettingsPage() {
  const { settings, appInfo, activeTab, updateSettings, chooseDirectory, confirm, privacyClear, toast, openExternal, extensions, openInternal } = useBrowser()
  const [homepage, setHomepage] = useState(settings.homepage)
  const [customSearch, setCustomSearch] = useState(settings.customSearchUrl)
  const [loginStatus, setLoginStatus] = useState<LoginRecordStatus | null>(null)
  const [loginSites, setLoginSites] = useState<LoginRecordSite[]>([])
  const [loginBusy, setLoginBusy] = useState(false)
  const systemTranslateTarget = resolveTranslateTarget(TRANSLATE_FOLLOW_SYSTEM, appInfo?.locale)

  useEffect(() => setHomepage(settings.homepage), [settings.homepage])
  useEffect(() => setCustomSearch(settings.customSearchUrl), [settings.customSearchUrl])

  const refreshLoginRecords = async () => {
    try {
      const [status, sites] = await Promise.all([
        window.liuguang.loginRecords.status(),
        window.liuguang.loginRecords.list()
      ])
      setLoginStatus(status)
      setLoginSites(sites)
    } catch {
      toast('读取登录记录失败')
    }
  }

  useEffect(() => {
    void refreshLoginRecords()
  }, [])

  const toggleLoginRecords = async (enabled: boolean) => {
    setLoginBusy(true)
    try {
      await updateSettings({ loginRecordsEnabled: enabled })
      await refreshLoginRecords()
      toast(enabled ? '已开启登录记录' : '已关闭登录记录')
    } catch {
      toast('设置失败')
    } finally {
      setLoginBusy(false)
    }
  }

  const removeLoginSite = async (site: string) => {
    const ok = await confirm({
      title: '删除登录记录',
      message: '将从便携版登录记录中删除 ' + site + '。当前浏览器里已登录的网站不会被退出。',
      confirmLabel: '删除',
      danger: true
    })
    if (!ok) return
    setLoginBusy(true)
    try {
      await window.liuguang.loginRecords.remove(site)
      await refreshLoginRecords()
      toast('已删除登录记录')
    } catch {
      toast('删除失败')
    } finally {
      setLoginBusy(false)
    }
  }

  const clearLoginRecords = async () => {
    const ok = await confirm({
      title: '清除全部登录记录',
      message: '便携版 Data 文件夹中的登录记录会被清空。当前浏览器里已登录的网站不会被退出。',
      confirmLabel: '清除',
      danger: true
    })
    if (!ok) return
    setLoginBusy(true)
    try {
      await window.liuguang.loginRecords.clear()
      await refreshLoginRecords()
      toast('已清除登录记录')
    } catch {
      toast('清除失败')
    } finally {
      setLoginBusy(false)
    }
  }

  const loginPortable = loginStatus?.portable ?? appInfo?.portable ?? false
  const loginEnabled = loginStatus?.enabled ?? settings.loginRecordsEnabled
  const loginUpdatedAt = loginStatus?.updatedAt ? formatDate(loginStatus.updatedAt) : '—'

  const chooseDir = async () => {
    const dir = await chooseDirectory('选择下载文件夹')
    if (dir) await updateSettings({ downloadDir: dir })
  }

  const clearData = async (kind: 'history' | 'cookies' | 'cache' | 'all') => {
    const labels = { history: '浏览历史', cookies: 'Cookie 和站点数据', cache: '缓存文件', all: '所有浏览数据' }
    const ok = await confirm({
      title: '清除' + labels[kind],
      message: '此操作无法撤销。' + (kind === 'cookies' || kind === 'all' ? '清除 Cookie 后，已登录的网站需要重新登录。' : ''),
      confirmLabel: '清除',
      danger: true
    })
    if (ok) await privacyClear(kind)
  }

  const resetSettings = async () => {
    const ok = await confirm({
      title: '恢复默认设置',
      message: '将恢复主题、搜索、启动和下载等设置。收藏、历史与密码不会被删除。',
      confirmLabel: '恢复默认'
    })
    if (!ok) return
    await updateSettings({
      theme: 'system',
      accent: 'aurora',
      searchEngine: 'bing',
      customSearchUrl: 'https://www.bing.com/search?q=%s',
      homepage: 'dsh://internal/newtab',
      startup: 'restore',
      bookmarksBarVisible: true,
      askDownloadPath: false,
      savePasswords: true,
      autofillPasswords: true,
      translateEnabled: true,
      translateTarget: TRANSLATE_FOLLOW_SYSTEM,
      downloadsButtonVisible: true,
      loginRecordsEnabled: true,
      clearOnExit: { history: false, cookies: false, cache: false }
    })
    toast('已恢复默认设置')
  }

  return (
    <div className="internal-page settings-page">
      <div className="page-scroll">
        <PageHeader
          title="设置"
          subtitle="调整流光浏览器的外观、搜索、翻译、PDF、隐私与下载行为"
          icon={<Palette size={22} />}
          actions={<button type="button" className="secondary-button" onClick={() => void resetSettings()}><RefreshCw size={14} /> 恢复默认</button>}
        />

        <div className="settings-layout">
          <nav className="settings-nav">
            <a href="#settings-appearance">外观</a>
            <a href="#settings-search">搜索</a>
            <a href="#settings-startup">启动与主页</a>
            <a href="#settings-downloads">下载</a>
            <a href="#settings-passwords">密码</a>
            <a href="#settings-login-records">登录记录</a>
            <a href="#settings-translate">翻译</a>
            <a href="#settings-pdf">PDF 阅读器</a>
            <a href="#settings-passkey">通行密钥</a>
            <a href="#settings-privacy">隐私与安全</a>
            <a href="#settings-extensions">扩展</a>
            <a href="#settings-about">关于</a>
          </nav>

          <div className="settings-sections">
            <SectionCard title="外观" description="选择浅色、深色或跟随 Windows 系统主题。">
              <div id="settings-appearance" className="anchor-target" />
              <SettingRow title="主题" description="界面配色会立即应用，网页内容不受影响。">
                <Segmented<ThemeSetting>
                  value={settings.theme}
                  options={[
                    { value: 'system', label: '跟随系统' },
                    { value: 'light', label: '浅色' },
                    { value: 'dark', label: '深色' }
                  ]}
                  onChange={(value) => void updateSettings({ theme: value })}
                />
              </SettingRow>
              <SettingRow title="强调色" description="用于按钮、选中态和新标签页光晕。">
                <div className="accent-picker">
                  {ACCENTS.map((accent) => (
                    <button
                      key={accent.id}
                      type="button"
                      className={'accent-swatch' + (settings.accent === accent.id ? ' is-active' : '')}
                      style={{ background: accent.color }}
                      title={accent.name}
                      aria-label={accent.name}
                      onClick={() => void updateSettings({ accent: accent.id as Accent })}
                    />
                  ))}
                </div>
              </SettingRow>
              <SettingRow title="收藏夹栏" description="在工具栏下方显示收藏的网页和文件夹。">
                <Switch
                  checked={settings.bookmarksBarVisible}
                  label="显示收藏夹栏"
                  onChange={(value) => void updateSettings({ bookmarksBarVisible: value })}
                />
              </SettingRow>
            </SectionCard>

            <SectionCard title="搜索" description="地址栏和新标签页使用同一个默认搜索引擎。">
              <div id="settings-search" className="anchor-target" />
              <SettingRow title="默认搜索引擎">
                <select
                  className="select"
                  value={settings.searchEngine}
                  onChange={(event) => void updateSettings({ searchEngine: event.target.value as SearchEngineId })}
                >
                  {SEARCH_ENGINES.map((engine) => (
                    <option key={engine.id} value={engine.id}>{engine.name}</option>
                  ))}
                  <option value="custom">自定义</option>
                </select>
              </SettingRow>
              {settings.searchEngine === 'custom' && (
                <SettingRow title="自定义搜索地址" description="使用 %s 代表搜索关键词。">
                  <input
                    className="text-input"
                    value={customSearch}
                    onChange={(event) => setCustomSearch(event.target.value)}
                    onBlur={() => {
                      if (customSearch.trim() && customSearch !== settings.customSearchUrl) {
                        void updateSettings({ customSearchUrl: customSearch.trim() })
                      }
                    }}
                    placeholder="https://example.com/search?q=%s"
                  />
                </SettingRow>
              )}
              <div className="setting-hint">
                <Search size={14} /> 输入内容包含空格，或不是有效域名时，将使用默认搜索引擎搜索。
              </div>
            </SectionCard>

            <SectionCard title="启动与主页" description="控制每次打开浏览器时看到的内容。">
              <div id="settings-startup" className="anchor-target" />
              <SettingRow title="启动时" description="恢复上次打开的标签页，或打开新标签页。">
                <Segmented
                  value={settings.startup}
                  options={[
                    { value: 'restore', label: '恢复上次会话' },
                    { value: 'newtab', label: '打开新标签页' }
                  ]}
                  onChange={(value) => void updateSettings({ startup: value })}
                />
              </SettingRow>
              <SettingRow title="主页" description="点击主页按钮时打开此地址。">
                <div className="inline-field">
                  <input
                    className="text-input"
                    value={homepage}
                    onChange={(event) => setHomepage(event.target.value)}
                    onBlur={() => {
                      if (homepage.trim() && homepage !== settings.homepage) void updateSettings({ homepage: homepage.trim() })
                    }}
                    placeholder="dsh://internal/newtab"
                  />
                  <button
                    type="button"
                    className="secondary-button compact"
                    disabled={activeTab?.kind !== 'web'}
                    onClick={() => setHomepage(activeTab?.url ?? settings.homepage)}
                  >
                    使用当前页
                  </button>
                </div>
              </SettingRow>
              <div className="setting-hint">
                <Home size={14} /> 内置地址：dsh://internal/newtab、dsh://internal/history、dsh://internal/bookmarks。
              </div>
            </SectionCard>

            <SectionCard title="下载" description="管理下载文件的保存位置和询问方式。">
              <div id="settings-downloads" className="anchor-target" />
              <SettingRow title="下载位置" description={settings.downloadDir || appInfo?.downloads || '系统默认下载文件夹'}>
                <button type="button" className="secondary-button" onClick={() => void chooseDir()}>
                  <FolderOpen size={14} /> 更改
                </button>
              </SettingRow>
              <SettingRow title="下载前询问保存位置" description="关闭后，文件会直接保存到下载位置。">
                <Switch
                  checked={settings.askDownloadPath}
                  label="下载前询问保存位置"
                  onChange={(value) => void updateSettings({ askDownloadPath: value })}
                />
              </SettingRow>
              <SettingRow title="在工具栏显示下载按钮" description="关闭后可从菜单打开下载弹窗和下载内容页。">
                <Switch
                  checked={settings.downloadsButtonVisible}
                  label="在工具栏显示下载按钮"
                  onChange={(value) => void updateSettings({ downloadsButtonVisible: value })}
                />
              </SettingRow>
              <div className="setting-hint">
                <Download size={14} /> 暂停、恢复和已下载文件都可以在下载内容页中管理。
              </div>
            </SectionCard>

            <SectionCard
              title="密码"
              description={
                appInfo?.portable
                  ? '便携版使用主密码加密密码库，Data 文件夹可随程序迁移；安装版使用 Windows 系统加密。'
                  : '密码使用 Windows 系统加密（DPAPI）保存在本机，不会上传。'
              }
            >
              <div id="settings-passwords" className="anchor-target" />
              <SettingRow title="提供保存密码" description="在登录表单提交后询问是否保存密码。">
                <Switch
                  checked={settings.savePasswords}
                  label="提供保存密码"
                  onChange={(value) => void updateSettings({ savePasswords: value })}
                />
              </SettingRow>
              <SettingRow title="自动填充密码" description="打开已保存过密码的网站时自动填入凭据。">
                <Switch
                  checked={settings.autofillPasswords}
                  label="自动填充密码"
                  onChange={(value) => void updateSettings({ autofillPasswords: value })}
                />
              </SettingRow>
              {settings.neverSavePasswords.length > 0 && (
                <div className="never-list">
                  <div className="never-list-title">不再提示保存密码的网站</div>
                  {settings.neverSavePasswords.map((origin) => (
                    <div key={origin} className="never-row">
                      <span>{origin}</span>
                      <button
                        type="button"
                        className="text-button"
                        onClick={async () => {
                          try {
                            await window.liuguang.passwords.setNeverSave(origin, false)
                            toast('已移除限制')
                          } catch {
                            toast('操作失败')
                          }
                        }}
                      >
                        移除
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="登录记录"
              description={
                loginPortable
                  ? '加密保存网站的登录状态，复制 Data 文件夹到新电脑后可继续登录。'
                  : '仅便携版支持跨电脑恢复登录；安装版的数据与当前 Windows 账户绑定。'
              }
            >
              <div id="settings-login-records" className="anchor-target" />
              <SettingRow
                title="保存登录记录"
                description={
                  loginPortable
                    ? '记录 Cookie（包括 HttpOnly、会话和第三方 Cookie），并在启动时恢复。'
                    : '安装版暂不支持此功能。'
                }
              >
                <Switch
                  checked={loginEnabled}
                  disabled={!loginPortable || loginBusy}
                  label="保存登录记录"
                  onChange={(value) => void toggleLoginRecords(value)}
                />
              </SettingRow>
              {loginPortable && loginEnabled && (
                <>
                  <div className="login-records-summary">
                    <span>
                      {loginStatus
                        ? loginStatus.siteCount + ' 个站点 · ' + loginStatus.cookieCount + ' 条 Cookie · ' + loginStatus.sessionCount + ' 个会话'
                        : '正在读取登录记录…'}
                    </span>
                    <span>更新于 {loginUpdatedAt}</span>
                  </div>
                  {loginStatus?.lastError && (
                    <div className="setting-hint is-error">{loginStatus.lastError}</div>
                  )}
                  {loginSites.length > 0 ? (
                    <div className="login-record-list">
                      {loginSites.map((site) => (
                        <div className="login-record-row" key={site.site}>
                          <div className="login-record-main">
                            <div className="login-record-site">{site.site}</div>
                            <div className="login-record-meta">
                              {site.cookieCount} 条 Cookie
                              {site.sessionCount > 0 ? ' · ' + site.sessionCount + ' 个会话' : ''}
                              {' · ' + formatDate(site.updatedAt)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="text-button"
                            disabled={loginBusy}
                            onClick={() => void removeLoginSite(site.site)}
                          >
                            删除
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="setting-hint">
                      <ShieldCheck size={14} /> 还没有登录记录。打开并登录网站后会自动记录。
                    </div>
                  )}
                  {loginSites.length > 0 && (
                    <div className="login-records-actions">
                      <button
                        type="button"
                        className="danger-button"
                        disabled={loginBusy}
                        onClick={() => void clearLoginRecords()}
                      >
                        <Trash2 size={14} /> 清除全部登录记录
                      </button>
                    </div>
                  )}
                </>
              )}
              <div className="setting-hint">
                <KeyRound size={14} /> 记录使用 AES-256-GCM 加密，密钥与密文都放在 Data 文件夹，不会上传；复制整个 Data 文件夹即可在新电脑恢复。请勿把 Data 文件夹交给不信任的人。
              </div>
            </SectionCard>

            <SectionCard title="翻译" description="使用必应翻译把外语网页和选中文字翻译为你的语言。">
              <div id="settings-translate" className="anchor-target" />
              <SettingRow title="网页翻译" description="页面语言与目标语言不同时，在地址栏显示翻译按钮。">
                <Switch
                  checked={settings.translateEnabled}
                  label="网页翻译"
                  onChange={(value) => void updateSettings({ translateEnabled: value })}
                />
              </SettingRow>
              <SettingRow
                title="翻译目标语言"
                description={'当前目标：' + resolveTranslateTarget(settings.translateTarget, appInfo?.locale).name}
              >
                <select
                  className="select-input"
                  value={settings.translateTarget}
                  aria-label="翻译目标语言"
                  onChange={(event) => void updateSettings({ translateTarget: event.target.value })}
                >
                  <option value={TRANSLATE_FOLLOW_SYSTEM}>跟随系统（{systemTranslateTarget.name}）</option>
                  {TRANSLATE_LANGUAGES.map((language) => (
                    <option key={language.code} value={language.code}>
                      {language.name}
                    </option>
                  ))}
                </select>
              </SettingRow>
              <div className="setting-hint">
                <Languages size={14} /> 在网页中选中文字后可翻译所选内容；右键菜单也可以翻译整页或所选内容。
              </div>
            </SectionCard>

            <SectionCard title="PDF 阅读器" description="在流光浏览器中预览、批注、打印和翻译 PDF 文档。">
              <div id="settings-pdf" className="anchor-target" />
              <SettingRow title="在浏览器中打开 PDF" description="点击 PDF 链接或下载 PDF 时，直接用内置阅读器打开。">
                <Switch
                  checked={settings.pdfOpenInViewer}
                  label="在浏览器中打开 PDF"
                  onChange={(value) => void updateSettings({ pdfOpenInViewer: value })}
                />
              </SettingRow>
              <SettingRow title="默认 PDF 阅读器" description="需要在 Windows 默认应用设置中把 .pdf 交给流光浏览器。">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void window.liuguang.app.openSettingsPage('defaultapps')}
                >
                  <FileText size={14} /> 打开默认应用设置
                </button>
              </SettingRow>
              <div className="setting-hint">
                <Info size={14} /> 支持荧光笔、绘制、橡皮、文字批注、搜索、打印、保存与另存为；便携版无法注册文件关联，可在 Windows 设置中手动选择。
              </div>
            </SectionCard>

            <SectionCard title="通行密钥" description="使用 Windows Hello 在此设备上创建和登录通行密钥（Passkey）。">
              <div id="settings-passkey" className="anchor-target" />
              <SettingRow
                title="平台认证器"
                description={
                  appInfo?.capabilities?.platformAuthenticator
                    ? '当前设备支持 Windows Hello，网站可请求创建通行密钥。'
                    : '当前系统未检测到可用的平台认证器。'
                }
              >
                <span className={'status-pill' + (appInfo?.capabilities?.platformAuthenticator ? ' is-ok' : '')}>
                  <Fingerprint size={14} />
                  {appInfo?.capabilities?.platformAuthenticator ? '可用' : '不可用'}
                </span>
              </SettingRow>
              <SettingRow title="管理通行密钥" description="在 Windows 设置中查看、添加或删除保存在此设备上的通行密钥。">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void window.liuguang.app.openSettingsPage('signinoptions')}
                >
                  <KeyRound size={14} /> 登录选项
                </button>
              </SettingRow>
              <div className="setting-hint">
                <Fingerprint size={14} /> 通行密钥由 Chromium 内建 WebAuthn 与 Windows Hello 提供，浏览器不会保存你的指纹或 PIN。
              </div>
            </SectionCard>

            <SectionCard title="隐私与安全" description="清除本机保存的浏览记录、站点数据和缓存。">
              <div id="settings-privacy" className="anchor-target" />
              <SettingRow title="关闭浏览器时清除" description="退出时自动清理选中的数据类型。">
                <div className="checkbox-group">
                  {([
                    ['history', '历史'],
                    ['cookies', 'Cookie'],
                    ['cache', '缓存']
                  ] as const).map(([key, label]) => (
                    <label key={key} className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={settings.clearOnExit[key]}
                        onChange={(event) =>
                          void updateSettings({
                            clearOnExit: { ...settings.clearOnExit, [key]: event.target.checked }
                          })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </SettingRow>
              <div className="clear-data-grid">
                <button type="button" className="secondary-button" onClick={() => void clearData('history')}>
                  <Database size={14} /> 清除历史
                </button>
                <button type="button" className="secondary-button" onClick={() => void clearData('cookies')}>
                  <ShieldCheck size={14} /> 清除 Cookie
                </button>
                <button type="button" className="secondary-button" onClick={() => void clearData('cache')}>
                  <Trash2 size={14} /> 清除缓存
                </button>
                <button type="button" className="danger-button" onClick={() => void clearData('all')}>
                  <Trash2 size={14} /> 清除全部
                </button>
              </div>
            </SectionCard>

            <SectionCard title="扩展" description="管理本地导入的扩展、固定图标与快捷键。">
              <div id="settings-extensions" className="anchor-target" />
              <SettingRow title="已安装扩展" description={extensions.length ? extensions.length + ' 个扩展，其中 ' + extensions.filter((item) => item.enabled).length + ' 个已启用。' : '还没有安装扩展。'}> 
                <button type="button" className="secondary-button" onClick={() => openInternal('extensions')}>
                  <Puzzle size={14} /> 管理扩展
                </button>
              </SettingRow>
              <div className="setting-hint">
                <Puzzle size={14} /> 扩展从本地文件夹、.zip 或 .crx 导入；部分 Chrome 商店扩展的专有 API 可能不可用。
              </div>
            </SectionCard>

            <SectionCard title="关于" description="版本与运行环境信息。">
              <div id="settings-about" className="anchor-target" />
              <div className="about-grid">
                <div><span>版本</span><strong>{appInfo?.version ?? '—'}</strong></div>
                <div><span>Chromium</span><strong>{appInfo?.chromium ?? '—'}</strong></div>
                <div><span>Electron</span><strong>{appInfo?.electron ?? '—'}</strong></div>
                <div><span>Node.js</span><strong>{appInfo?.node ?? '—'}</strong></div>
                <div><span>安装方式</span><strong>{appInfo?.portable ? '便携版' : '安装版'}</strong></div>
                <div className="about-wide"><span>数据目录</span><strong className="path-text">{appInfo?.userData ?? '—'}</strong></div>
              </div>
              <div className="about-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    if (appInfo?.userData) void window.liuguang.app.openPath(appInfo.userData)
                  }}
                >
                  <FolderOpen size={14} /> 打开数据目录
                </button>
                <button type="button" className="secondary-button" onClick={() => void openExternal('https://www.chromium.org/')}>
                  <Info size={14} /> Chromium 项目
                </button>
              </div>
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  )
}
