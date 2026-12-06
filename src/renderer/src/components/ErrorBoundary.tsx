import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryState {
  error: Error | null
  stack: string
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, stack: '' }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('界面渲染出错:', error, info.componentStack)
    this.setState({ stack: info.componentStack ?? '' })
  }

  render(): ReactNode {
    const { error, stack } = this.state
    if (!error) return this.props.children
    return (
      <div className="crash-screen">
        <div className="crash-card">
          <h1>界面出了点问题</h1>
          <p>流光浏览器的界面组件遇到了一个错误。你可以重新加载界面，浏览数据不会丢失。</p>
          <pre className="crash-detail">{error.message || String(error)}
{stack}</pre>
          <div className="crash-actions">
            <button type="button" className="primary-button" onClick={() => window.location.reload()}>
              重新加载界面
            </button>
          </div>
        </div>
      </div>
    )
  }
}
