import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { screen, type BrowserWindow, type Rectangle } from 'electron'

interface WindowState {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

const DEFAULT: WindowState = { width: 1280, height: 820, maximized: false }

export class WindowStateKeeper {
  private path: string
  private state: WindowState
  private timer: NodeJS.Timeout | null = null
  private win: BrowserWindow | null = null

  constructor(userData: string) {
    this.path = join(userData, 'window-state.json')
    this.state = this.load()
  }

  private load(): WindowState {
    try {
      if (!existsSync(this.path)) return { ...DEFAULT }
      const parsed = JSON.parse(readFileSync(this.path, 'utf8')) as Partial<WindowState>
      const state: WindowState = {
        x: typeof parsed.x === 'number' ? parsed.x : undefined,
        y: typeof parsed.y === 'number' ? parsed.y : undefined,
        width: typeof parsed.width === 'number' ? Math.max(1024, parsed.width) : DEFAULT.width,
        height: typeof parsed.height === 'number' ? Math.max(700, parsed.height) : DEFAULT.height,
        maximized: Boolean(parsed.maximized)
      }
      if (state.x !== undefined && state.y !== undefined) {
        const visible = screen.getAllDisplays().some((display) => {
          const area: Rectangle = display.workArea
          return state.x! < area.x + area.width - 80 && state.x! + state.width > area.x + 80 && state.y! >= area.y - 10 && state.y! < area.y + area.height - 80
        })
        if (!visible) {
          state.x = undefined
          state.y = undefined
        }
      }
      return state
    } catch {
      return { ...DEFAULT }
    }
  }

  get(): WindowState {
    return this.state
  }

  attach(win: BrowserWindow): void {
    this.win = win
    const save = (): void => {
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(() => this.capture(), 300)
    }
    win.on('resize', save)
    win.on('move', save)
    win.on('maximize', save)
    win.on('unmaximize', save)
    win.on('close', () => this.capture())
  }

  private capture(): void {
    try {
      const win = this.win
      if (!win || win.isDestroyed()) return
      const maximized = win.isMaximized()
      this.state.maximized = maximized
      if (!maximized && !win.isFullScreen()) {
        const bounds = win.getBounds()
        this.state.x = bounds.x
        this.state.y = bounds.y
        this.state.width = Math.max(1024, bounds.width)
        this.state.height = Math.max(700, bounds.height)
      }
      writeFileSync(this.path, JSON.stringify(this.state, null, 2), 'utf8')
    } catch {
      // ignore
    }
  }
}
