import { Cpu, ExternalLink, FolderOpen, Globe2, Heart, KeyRound, Palette, ShieldCheck, Sparkles } from 'lucide-react'
import { APP_NAME } from '@shared/constants'
import { useBrowser } from '../browser/BrowserProvider'
import { Logo } from '../components/Logo'
import { PageHeader } from '../components/ui'

const FEATURES = [
  { icon: Globe2, title: 'Chromium 内核', text: '基于 Electron 与 Chromium，兼容现代网页标准与扩展能力。' },
  { icon: KeyRound, title: '密码管理', text: '本机加密保存登录信息，支持自动填充与快捷复制。' },
  { icon: ShieldCheck, title: '隐私优先', text: '数据全部保存在本机，不收集、不上传浏览记录。' },
  { icon: Palette, title: '主题与配色', text: '浅色、深色与跟随系统，五种强调色自由搭配。' }
]

export function AboutPage() {
  const { appInfo, openExternal, openInternal } = useBrowser()

  return (
    <div className="internal-page about-page">
      <div className="page-scroll about-scroll">
        <PageHeader title="关于" subtitle={'关于 ' + APP_NAME + ' 与运行环境'} icon={<Sparkles size={22} />} />

        <section className="about-hero">
          <Logo size={76} filled />
          <div>
            <h1>{APP_NAME}</h1>
            <p>简洁、快速、属于你的浏览空间</p>
            <div className="about-version">版本 {appInfo?.version ?? '1.0.0'}</div>
          </div>
        </section>

        <div className="about-features">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="about-feature">
              <div className="about-feature-icon"><feature.icon size={19} /></div>
              <strong>{feature.title}</strong>
              <p>{feature.text}</p>
            </div>
          ))}
        </div>

        <section className="section-card">
          <div className="section-card-head">
            <h2>运行环境</h2>
            <p>当前浏览器内置的运行时版本，无需单独安装。</p>
          </div>
          <div className="section-card-body">
            <div className="about-grid">
              <div><span>应用版本</span><strong>{appInfo?.version ?? '—'}</strong></div>
              <div><span>Chromium</span><strong>{appInfo?.chromium ?? '—'}</strong></div>
              <div><span>Electron</span><strong>{appInfo?.electron ?? '—'}</strong></div>
              <div><span>Node.js</span><strong>{appInfo?.node ?? '—'}</strong></div>
              <div><span>平台</span><strong>{appInfo?.platform ?? '—'}</strong></div>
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
                <ExternalLink size={14} /> Chromium 项目
              </button>
              <button type="button" className="secondary-button" onClick={() => void openExternal('https://www.electronjs.org/')}>
                <Cpu size={14} /> Electron
              </button>
            </div>
          </div>
        </section>

        <section className="section-card about-credits">
          <div className="section-card-body">
            <p><Heart size={14} /> 使用 React、TypeScript、Electron 与 Chromium 构建。</p>
            <p>感谢所有开源软件的贡献者。浏览器不会收集你的浏览数据；所有设置、书签、历史与密码均保存在本机。</p>
            <div className="about-links">
              <button type="button" className="text-button" onClick={() => openInternal('settings')}>打开设置</button>
              <button type="button" className="text-button" onClick={() => openInternal('passwords')}>密码管理器</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
