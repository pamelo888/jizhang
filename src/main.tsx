import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import { App } from './App'
import './styles.css'
import './themes/themes.css'
import './themes/look.css'
import './themes/wallet.css'
import './themes/sky.css'
import './themes/journal.css'
import { startTheme } from './themes/useTheme'

startTheme()

// GitHub Pages 没有服务器路由，用 #/… 的网址，刷新任何页面都不会 404。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
