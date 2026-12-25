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
import { startLanguage } from './i18n/language'
import { startTheme } from './themes/useTheme'

startLanguage()
startTheme()

// GitHub Pages 没有服务器路由，用 #/… 的网址，刷新任何页面都不会 404。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* 换页时直接换，不等新画面的图片载入；没有网络时等图片会让人以为没有反应。 */}
    <HashRouter useTransitions={false}>
      <App />
    </HashRouter>
  </StrictMode>,
)
