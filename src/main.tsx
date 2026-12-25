import '@fontsource-variable/schibsted-grotesk/wght.css'
import './ui/tokens.css'
import './ui/styles.css'
import './ui/mobile/shell.css'
import './ui/mobile/dashboard.css'
import './ui/mobile/library.css'
import './ui/mobile/search.css'
import './ui/mobile/details.css'
import './ui/mobile/popular.css'
import './ui/mobile/settings.css'
import './ui/desktop/tokens.css'
import './ui/desktop/shell.css'
import './ui/desktop/quick-jump.css'
import './ui/desktop/dashboard.css'
import './ui/desktop/library.css'
import './ui/desktop/search.css'
import './ui/desktop/details.css'
import './ui/desktop/popular.css'
import './ui/desktop/settings.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'

import { motionProperties } from './ui/motion'

for (const [name, value] of Object.entries(motionProperties)) {
  document.documentElement.style.setProperty(name, String(value))
}

const root = document.getElementById('root')
if (!root) throw new Error('App root is missing.')

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
