import { useEffect, useState } from 'react'
import { Copy, Eye, EyeOff, Globe, KeyRound, Lock, LockOpen, Plus, Search, ShieldCheck, Trash2, X } from 'lucide-react'
import type { PasswordPublic } from '@shared/types'
import { formatDate } from '@shared/format'
import { useBrowser } from '../browser/BrowserProvider'
import { EmptyState, PageHeader } from '../components/ui'

function hostOf(origin: string): string {
  try {
    return new URL(origin).host
  } catch {
    return origin
  }
}

export function PasswordsPage() {
  const { confirm, toast, openInternal, vaultStatus, refreshVaultStatus, openVaultPrompt, lockVault } = useBrowser()
  const [items, setItems] = useState<PasswordPublic[]>([])
  const [query, setQuery] = useState('')
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [adding, setAdding] = useState(false)
  const [origin, setOrigin] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)

  const load = async () => {
    try {
      setItems(await window.liuguang.passwords.list())
    } catch {
      toast('读取密码失败')
    }
  }

  useEffect(() => {
    void load()
    void refreshVaultStatus()
    const unsubscribe = window.liuguang.passwords.onChanged(() => {
      void load()
      void refreshVaultStatus()
    })
    return unsubscribe
  }, [])

  const filtered = items.filter((item) => {
    const q = query.trim().toLowerCase()
    return !q || (item.origin + ' ' + item.username).toLowerCase().includes(q)
  })

  const toggleReveal = async (item: PasswordPublic) => {
    if (revealed[item.id]) {
      setRevealed((current) => {
        const next = { ...current }
        delete next[item.id]
        return next
      })
      return
    }
    try {
      const value = await window.liuguang.passwords.reveal(item.id)
      setRevealed((current) => ({ ...current, [item.id]: value.password }))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message.includes('VAULT_LOCKED') || message.includes('VAULT_SETUP_REQUIRED')) {
        void openVaultPrompt(message.includes('VAULT_SETUP_REQUIRED') ? 'setup' : 'unlock')
        return
      }
      toast('无法解密此密码')
    }
  }

  const copy = async (item: PasswordPublic, field: 'username' | 'password') => {
    try {
      await window.liuguang.passwords.copy(item.id, field)
      toast(field === 'password' ? '密码已复制，30 秒后自动清除剪贴板' : '用户名已复制')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message.includes('VAULT_LOCKED') || message.includes('VAULT_SETUP_REQUIRED')) {
        void openVaultPrompt(message.includes('VAULT_SETUP_REQUIRED') ? 'setup' : 'unlock')
        return
      }
      toast('复制失败')
    }
  }

  const remove = async (item: PasswordPublic) => {
    const ok = await confirm({
      title: '删除密码',
      message: '删除 ' + hostOf(item.origin) + ' 的账号 ' + item.username + ' 后无法恢复。',
      confirmLabel: '删除',
      danger: true
    })
    if (!ok) return
    try {
      await window.liuguang.passwords.remove(item.id)
      await load()
    } catch {
      toast('删除失败')
    }
  }

  const saveNew = async () => {
    const trimmedOrigin = origin.trim()
    if (!/^https?:\/\//i.test(trimmedOrigin)) {
      toast('站点地址需要以 http:// 或 https:// 开头')
      return
    }
    if (!username.trim() || !password) {
      toast('请填写用户名和密码')
      return
    }
    try {
      await window.liuguang.passwords.save({ origin: trimmedOrigin, username, password, url: trimmedOrigin })
      setOrigin('')
      setUsername('')
      setPassword('')
      setAdding(false)
      await load()
      toast('密码已保存')
    } catch (error) {
      const message = error instanceof Error ? error.message : '保存失败'
      if (message.includes('VAULT_LOCKED') || message.includes('VAULT_SETUP_REQUIRED')) {
        void openVaultPrompt(message.includes('VAULT_SETUP_REQUIRED') ? 'setup' : 'unlock')
        return
      }
      toast(message)
    }
  }

  return (
    <div className="internal-page passwords-page">
      <div className="page-scroll">
        <PageHeader
          title="密码管理器"
          subtitle={vaultStatus?.mode === 'portable' ? '便携版密码库使用主密码加密，可随 Data 文件夹一起迁移' : '密码使用 Windows 系统加密保存在本机'}
          icon={<KeyRound size={22} />}
          actions={
            <button type="button" className="primary-button" onClick={() => setAdding((value) => !value)}>
              {adding ? <X size={14} /> : <Plus size={14} />} {adding ? '取消' : '添加密码'}
            </button>
          }
        />


        {vaultStatus?.mode === 'portable' && (
          <div className={'vault-banner' + (vaultStatus.hasVault && vaultStatus.unlocked ? ' is-unlocked' : '')}>
            <div className="vault-banner-icon">
              {vaultStatus.hasVault && vaultStatus.unlocked ? <LockOpen size={19} /> : <Lock size={19} />}
            </div>
            <div className="vault-banner-text">
              <strong>
                {!vaultStatus.hasVault ? '便携版密码库尚未设置主密码' : vaultStatus.unlocked ? '密码库已解锁' : '密码库已锁定'}
              </strong>
              <span>
                {!vaultStatus.hasVault
                  ? '设置主密码后，保存的密码会加密写入 Data 文件夹，换电脑也能带走。'
                  : vaultStatus.unlocked
                    ? '自动填充和查看密码已可用。使用完毕后可立即锁定密码库。'
                    : '输入主密码后才能自动填充、查看或保存新密码。'}
              </span>
            </div>
            {vaultStatus.hasVault && vaultStatus.unlocked ? (
              <button type="button" className="secondary-button" onClick={() => void lockVault()}>立即锁定</button>
            ) : (
              <button
                type="button"
                className="primary-button"
                onClick={() => void openVaultPrompt(vaultStatus.hasVault ? 'unlock' : 'setup')}
              >
                {vaultStatus.hasVault ? '解锁密码库' : '设置主密码'}
              </button>
            )}
          </div>
        )}

        {adding && (
          <div className="password-add-card">
            <div className="password-add-title">添加登录信息</div>
            <div className="password-add-grid">
              <label>
                <span>站点地址</span>
                <input value={origin} onChange={(event) => setOrigin(event.target.value)} placeholder="https://example.com" autoFocus />
              </label>
              <label>
                <span>用户名</span>
                <input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="name@example.com" />
              </label>
              <label>
                <span>密码</span>
                <div className="password-input-wrap">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="密码"
                  />
                  <button type="button" className="icon-button tiny" aria-label="显示密码" onClick={() => setShowNewPassword((value) => !value)}>
                    {showNewPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </label>
            </div>
            <div className="password-add-actions">
              <button type="button" className="secondary-button" onClick={() => setAdding(false)}>取消</button>
              <button type="button" className="primary-button" onClick={() => void saveNew()}>保存密码</button>
            </div>
          </div>
        )}

        <div className="security-note">
          <ShieldCheck size={16} />
          <span>
            {vaultStatus?.mode === 'portable'
              ? '密码使用主密码通过 AES-256-GCM 加密后保存在 Data 文件夹，不会同步或上传到任何服务器。'
              : '密码通过 Windows DPAPI 加密后保存在本机，不会同步或上传到任何服务器。'}
          </span>
          <button type="button" className="text-button" onClick={() => openInternal('settings')}>密码设置</button>
        </div>

        <div className="search-row">
          <Search size={16} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索站点或用户名" aria-label="搜索密码" />
          {query && <button type="button" className="icon-button tiny" aria-label="清除搜索" onClick={() => setQuery('')}><X size={14} /></button>}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<KeyRound size={30} />}
            title={query ? '没有找到匹配的密码' : '还没有保存的密码'}
            description={query ? '试试其他关键词。' : '登录网站时，流光浏览器会询问是否保存密码。'}
          />
        ) : (
          <div className="password-list">
            <div className="password-list-head">
              <span>站点</span>
              <span>用户名</span>
              <span>密码</span>
              <span>更新时间</span>
              <span />
            </div>
            {filtered.map((item) => (
              <div key={item.id} className="password-row">
                <div className="password-site">
                  <span className="password-site-icon"><Globe size={15} /></span>
                  <span>
                    <strong>{hostOf(item.origin)}</strong>
                    <small>{item.origin}</small>
                  </span>
                </div>
                <div className="password-username">
                  <span title={item.username}>{item.username}</span>
                  <button type="button" className="icon-button tiny" title="复制用户名" aria-label="复制用户名" onClick={() => void copy(item, 'username')}>
                    <Copy size={13} />
                  </button>
                </div>
                <div className="password-value">
                  <span className="mono">{revealed[item.id] ?? '••••••••••'}</span>
                  <button type="button" className="icon-button tiny" title={revealed[item.id] ? '隐藏密码' : '显示密码'} aria-label="显示或隐藏密码" onClick={() => void toggleReveal(item)}>
                    {revealed[item.id] ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button type="button" className="icon-button tiny" title="复制密码" aria-label="复制密码" onClick={() => void copy(item, 'password')}>
                    <Copy size={13} />
                  </button>
                </div>
                <div className="password-date">{formatDate(item.updatedAt)}</div>
                <div className="password-actions">
                  <button type="button" className="icon-button tiny danger" title="删除" aria-label="删除" onClick={() => void remove(item)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
