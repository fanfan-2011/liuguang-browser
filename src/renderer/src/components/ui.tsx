import type { ReactNode } from 'react'

export function PageHeader({
  title,
  subtitle,
  icon,
  actions
}: {
  title: string
  subtitle?: string
  icon?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="page-header">
      <div className="page-heading">
        {icon && <div className="page-heading-icon">{icon}</div>}
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  )
}

export function SectionCard({
  title,
  description,
  children,
  footer
}: {
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <section className="section-card">
      <div className="section-card-head">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      <div className="section-card-body">{children}</div>
      {footer && <div className="section-card-foot">{footer}</div>}
    </section>
  )
}

export function SettingRow({
  title,
  description,
  children,
  danger
}: {
  title: string
  description?: string
  children?: ReactNode
  danger?: boolean
}) {
  return (
    <div className={'setting-row' + (danger ? ' is-danger' : '')}>
      <div className="setting-row-text">
        <div className="setting-row-title">{title}</div>
        {description && <div className="setting-row-desc">{description}</div>}
      </div>
      {children && <div className="setting-row-control">{children}</div>}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  disabled = false
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={'switch' + (checked ? ' is-on' : '') + (disabled ? ' is-disabled' : '')}
      role="switch"
      aria-checked={checked}
      aria-disabled={disabled}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked)
      }}
    >
      <span className="switch-thumb" />
    </button>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="segmented" role="group">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={'segmented-item' + (option.value === value ? ' is-active' : '')}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="empty-state">
      {icon && <div className="empty-icon">{icon}</div>}
      <div className="empty-title">{title}</div>
      {description && <div className="empty-desc">{description}</div>}
      {action}
    </div>
  )
}
