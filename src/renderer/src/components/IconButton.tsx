import type { ReactNode } from 'react'

export function IconButton({
  label,
  onClick,
  disabled,
  active,
  children,
  className = '',
  badge,
  dataMenuTrigger,
  dataExtensionsTrigger
}: {
  label: string
  onClick?: () => void
  disabled?: boolean
  active?: boolean
  children: ReactNode
  className?: string
  badge?: number
  dataMenuTrigger?: boolean
  dataExtensionsTrigger?: boolean
}) {
  return (
    <button
      type="button"
      className={'icon-button' + (active ? ' is-active' : '') + (className ? ' ' + className : '')}
      title={label}
      aria-label={label}
      disabled={disabled}
      data-menu-trigger={dataMenuTrigger ? '' : undefined}
      data-extensions-trigger={dataExtensionsTrigger ? '' : undefined}
      onClick={onClick}
    >
      {children}
      {badge ? <span className="icon-badge">{badge > 99 ? '99+' : badge}</span> : null}
    </button>
  )
}
