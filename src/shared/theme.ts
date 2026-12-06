import type { ThemeSetting } from './types'

export function resolveTheme(setting: ThemeSetting, systemDark: boolean): 'light' | 'dark' {
  if (setting === 'system') return systemDark ? 'dark' : 'light'
  return setting
}

export const ACCENTS: { id: string; name: string; color: string }[] = [
  { id: 'aurora', name: '极光', color: '#6366f1' },
  { id: 'ocean', name: '海洋', color: '#0891b2' },
  { id: 'forest', name: '森林', color: '#059669' },
  { id: 'sunset', name: '日落', color: '#ea580c' },
  { id: 'rose', name: '玫瑰', color: '#e11d48' }
]
