/**
 * Standalone preview entry. Mounts the same <App /> used inside DSH with a
 * mock orchestrator client, a ?lang=ru|en switch (handled by App), an
 * optional ?empty=1 state, and a persisted light/dark theme toggle.
 */
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '../src/client/App.tsx'
import { MockOrchestratorClient } from './mock-client.ts'

type Theme = 'light' | 'dark'
const THEME_KEY = 'orch-preview-theme'

function readTheme(): Theme {
  const query = new URLSearchParams(window.location.search).get('theme')?.toLowerCase()
  if (query === 'dark' || query === 'light') return query
  try {
    const stored = window.localStorage.getItem(THEME_KEY)
    if (stored === 'dark' || stored === 'light') return stored
  } catch {
    // storage can be unavailable in private mode
  }
  return window.matchMedia !== undefined && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyTheme(theme: Theme): void {
  document.documentElement.dataset['theme'] = theme
  document.documentElement.style.colorScheme = theme
  if (theme === 'dark') document.body.setAttribute('data-ds-dark-theme', '')
  else document.body.removeAttribute('data-ds-dark-theme')
  try {
    window.localStorage.setItem(THEME_KEY, theme)
  } catch {
    // ignore
  }
}

const params = new URLSearchParams(window.location.search)
const emptyState = params.get('empty') === '1' || params.get('state') === 'empty'
const client = new MockOrchestratorClient({ empty: emptyState })

function Preview() {
  const [theme, setTheme] = useState<Theme>(() => readTheme())
  useEffect(() => {
    applyTheme(theme)
  }, [theme])
  return (
    <App
      client={client}
      preview
      theme={theme}
      onToggleTheme={() => setTheme(previous => (previous === 'dark' ? 'light' : 'dark'))}
    />
  )
}

const container = document.getElementById('root')
if (container !== null) {
  createRoot(container).render(
    <StrictMode>
      <Preview />
    </StrictMode>,
  )
}
