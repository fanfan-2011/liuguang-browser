import type { ReactElement } from 'react'
import { BrowserProvider } from './browser/BrowserProvider'
import { AppShell } from './components/AppShell'

export default function App(): ReactElement {
  return (
    <BrowserProvider>
      <AppShell />
    </BrowserProvider>
  )
}
