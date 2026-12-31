import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import App from './App'
import { Setup } from '@/components/loading'
import { useLang } from '@/lib/i18n'
import './index.css'

const Everything = () => { useLang(); return <Setup><App /></Setup> }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <Everything />
    </ThemeProvider>
  </StrictMode>,
)
