import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

type Plain = Record<string, unknown>

function isPlainObject(value: unknown): value is Plain {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function mergeDefaults<T>(defaults: T, stored: unknown): T {
  if (!isPlainObject(defaults) || !isPlainObject(stored)) {
    return (stored === undefined ? defaults : (stored as T))
  }
  const result: Plain = { ...(defaults as Plain) }
  for (const key of Object.keys(defaults as Plain)) {
    result[key] = mergeDefaults((defaults as Plain)[key], (stored as Plain)[key])
  }
  for (const key of Object.keys(stored)) {
    if (!(key in result)) result[key] = (stored as Plain)[key]
  }
  return result as T
}

export class JsonStore<T> {
  readonly path: string
  data: T
  private defaultFactory: () => T
  private timer: NodeJS.Timeout | null = null
  private lastError: string | null = null

  constructor(path: string, defaultFactory: () => T) {
    this.path = path
    this.defaultFactory = defaultFactory
    this.data = this.read()
  }

  private read(): T {
    try {
      if (!existsSync(this.path)) return this.defaultFactory()
      const raw = readFileSync(this.path, 'utf8')
      if (!raw.trim()) return this.defaultFactory()
      const parsed = JSON.parse(raw) as unknown
      return mergeDefaults(this.defaultFactory(), parsed)
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error)
      try {
        const backup = this.path + '.corrupt-' + Date.now()
        copyFileSync(this.path, backup)
      } catch {
        // ignore backup failure
      }
      return this.defaultFactory()
    }
  }

  get loadError(): string | null {
    return this.lastError
  }

  scheduleSave(delay = 350): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      this.save()
    }, delay)
  }

  save(): void {
    try {
      mkdirSync(dirname(this.path), { recursive: true })
      const temp = this.path + '.tmp'
      writeFileSync(temp, JSON.stringify(this.data, null, 2) + '\n', 'utf8')
      try {
        renameSync(temp, this.path)
      } catch {
        copyFileSync(temp, this.path)
        try {
          unlinkSync(temp)
        } catch {
          // ignore
        }
      }
    } catch {
      // A read-only profile must not crash the browser.
    }
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.save()
  }
}
