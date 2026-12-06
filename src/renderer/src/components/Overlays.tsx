import { useEffect, useRef, useState } from 'react'
import { Check, KeyRound, LockKeyhole, ShieldCheck, ShieldQuestion, X } from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'

const PERMISSION_LABELS: Record<string, string> = {
  media: '使用你的摄像头和麦克风',
  geolocation: '获取你的位置信息',
  notifications: '向你显示通知',
  'clipboard-read': '读取你的剪贴板',
  midi: '使用 MIDI 设备',
  pointerLock: '锁定你的鼠标指针',
  fullscreen: '进入全屏',
  openExternal: '打开外部应用'
}

export function ConfirmHost() {
  const { confirmState, resolveConfirm } = useBrowser()
  useEffect(() => {
    if (!confirmState) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') resolveConfirm(false)
      if (event.key === 'Enter') resolveConfirm(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmState, resolveConfirm])

  if (!confirmState) return null
  return (
    <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) resolveConfirm(false) }}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-label={confirmState.title}>
        <div className="modal-title">{confirmState.title}</div>
        <div className="modal-message">{confirmState.message}</div>
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={() => resolveConfirm(false)}>
            {confirmState.cancelLabel ?? '取消'}
          </button>
          <button
            type="button"
            className={confirmState.danger ? 'danger-button' : 'primary-button'}
            onClick={() => resolveConfirm(true)}
          >
            {confirmState.confirmLabel ?? '确定'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function ToastHost() {
  const { toastList } = useBrowser()
  if (toastList.length === 0) return null
  return (
    <div className="toast-host" aria-live="polite">
      {toastList.map((item) => (
        <div key={item.id} className="toast">
          <Check size={14} /> {item.message}
        </div>
      ))}
    </div>
  )
}

export function PasswordPrompt() {
  const { passwordPrompt, savePassword, neverSavePassword, dismissPasswordPrompt, vaultStatus } = useBrowser()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!passwordPrompt) return
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) dismissPasswordPrompt()
    }
    const onGuestPointerDown = () => dismissPasswordPrompt()
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    }
  }, [passwordPrompt, dismissPasswordPrompt])

  if (!passwordPrompt) return null
  let host = passwordPrompt.origin
  try {
    host = new URL(passwordPrompt.url).host
  } catch {
    // keep origin
  }
  return (
    <div
      ref={ref}
      className="password-prompt floating-card"
      role="dialog"
      aria-label={passwordPrompt.mode === 'update' ? '更新密码' : '保存密码'}
    >
      <button type="button" className="floating-close" aria-label="关闭" onClick={dismissPasswordPrompt}>
        <X size={14} />
      </button>
      <div className="floating-icon">
        <KeyRound size={22} />
      </div>
      <div className="floating-title">{passwordPrompt.mode === 'update' ? '更新密码？' : '保存密码？'}</div>
      <div className="floating-text">
        {passwordPrompt.mode === 'update' ? (
          <>
            更新登录 <strong>{host}</strong> 的已保存密码，{vaultStatus?.mode === 'portable' ? '使用主密码加密后随 Data 文件夹迁移。' : '仍使用 Windows 系统加密保存在本机。'}
          </>
        ) : (
          <>
            登录 <strong>{host}</strong> 的密码将{vaultStatus?.mode === 'portable' ? '使用主密码加密后随 Data 文件夹迁移。' : '使用 Windows 系统加密后保存在本机。'}
          </>
        )}
      </div>
      <div className="password-preview">
        <span>{passwordPrompt.username}</span>
        <span className="password-dots">••••••••</span>
      </div>
      <div className="floating-actions vertical">
        <button type="button" className="primary-button" onClick={() => void savePassword()}>
          {passwordPrompt.mode === 'update' ? '更新密码' : '保存'}
        </button>
        <button type="button" className="secondary-button" onClick={() => void neverSavePassword()}>
          此网站不再提示
        </button>
        <button type="button" className="text-button" onClick={dismissPasswordPrompt}>
          暂不保存
        </button>
      </div>
    </div>
  )
}


export function VaultDialog() {
  const { vaultPrompt, vaultStatus, closeVaultPrompt, setupVault, unlockVault } = useBrowser()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setPassword('')
    setConfirm('')
    setError('')
    setBusy(false)
    if (vaultPrompt) window.setTimeout(() => inputRef.current?.focus(), 30)
  }, [vaultPrompt])

  useEffect(() => {
    if (!vaultPrompt) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeVaultPrompt()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [vaultPrompt, closeVaultPrompt])

  if (!vaultPrompt) return null
  const setup = vaultPrompt === 'setup'
  const legacyCount = vaultStatus?.legacyCount ?? 0

  const submit = async () => {
    if (busy) return
    if (password.length < 8) {
      setError('主密码至少需要 8 个字符')
      return
    }
    if (setup && password !== confirm) {
      setError('两次输入的主密码不一致')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (setup) await setupVault(password)
      else await unlockVault(password)
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) closeVaultPrompt()
      }}
    >
      <div className="modal-card vault-card" role="dialog" aria-modal="true" aria-label={setup ? '设置主密码' : '解锁密码库'}>
        <div className="vault-heading">
          <div className="vault-icon">{setup ? <ShieldCheck size={24} /> : <LockKeyhole size={24} />}</div>
          <div>
            <div className="modal-title">{setup ? '设置主密码' : '解锁密码库'}</div>
            <div className="modal-message">
              {setup
                ? '便携版使用主密码加密保存网站密码，Data 文件夹可以随程序一起迁移。'
                : '密码库已锁定，输入主密码后才能自动填充和查看密码。'}
            </div>
          </div>
        </div>

        <div className="vault-field">
          <label htmlFor="vault-password">主密码</label>
          <input
            ref={inputRef}
            id="vault-password"
            type="password"
            autoComplete={setup ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submit()
            }}
            placeholder={setup ? '至少 8 个字符' : '输入主密码'}
          />
        </div>
        {setup && (
          <div className="vault-field">
            <label htmlFor="vault-confirm">确认主密码</label>
            <input
              id="vault-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit()
              }}
              placeholder="再次输入主密码"
            />
          </div>
        )}

        {setup && legacyCount > 0 && (
          <div className="vault-note">检测到 {legacyCount} 条使用 Windows 系统加密的旧密码，设置后会迁移到新密码库。</div>
        )}
        <div className="vault-note">
          主密码只保存在你的记忆中，忘记后无法找回。请妥善保管，并同步备份 Data 文件夹。
        </div>
        {error && <div className="vault-error">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={closeVaultPrompt} disabled={busy}>
            稍后
          </button>
          <button type="button" className="primary-button" onClick={() => void submit()} disabled={busy}>
            {busy ? '请稍候…' : setup ? '设置并解锁' : '解锁'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function PermissionPrompt() {
  const { permissionPrompt, respondPermission } = useBrowser()
  const [remember, setRemember] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => setRemember(false), [permissionPrompt?.requestId])
  useEffect(() => {
    if (!permissionPrompt) return
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) void respondPermission(false, false)
    }
    const onGuestPointerDown = () => void respondPermission(false, false)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    }
  }, [permissionPrompt, respondPermission])
  if (!permissionPrompt) return null
  return (
    <div ref={ref} className="permission-prompt floating-card" role="dialog" aria-label="站点权限请求">
      <button type="button" className="floating-close" aria-label="关闭" onClick={() => void respondPermission(false, false)}>
        <X size={14} />
      </button>
      <div className="floating-icon">
        <ShieldQuestion size={22} />
      </div>
      <div className="floating-title">{permissionPrompt.host} 希望</div>
      <div className="floating-text">{PERMISSION_LABELS[permissionPrompt.permission] ?? permissionPrompt.permission}</div>
      <label className="remember-check">
        <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
        记住这个选择
      </label>
      <div className="floating-actions">
        <button type="button" className="secondary-button" onClick={() => void respondPermission(false, remember)}>
          阻止
        </button>
        <button type="button" className="primary-button" onClick={() => void respondPermission(true, remember)}>
          允许
        </button>
      </div>
    </div>
  )
}
