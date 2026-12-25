import { useLocation, useNavigate } from 'react-router'

/** 浏览器这么久还没有回到上一页，就直接去指定页面。 */
const BACK_TIMEOUT_MS = 600

const historyEntry = () => `${location.hash} ${(history.state as { key?: string } | null)?.key}`

/** 回到上一页；没有上一页（直接打开的，或打开 App 自动进来的）就去指定页面。 */
export function useGoBack(fallback = '/') {
  const navigate = useNavigate()
  const location = useLocation()
  const launched = (location.state as { launched?: boolean } | null)?.launched === true
  return () => {
    if (launched || location.key === 'default') void navigate(fallback, { replace: true })
    else {
      const before = historyEntry()
      void navigate(-1)
      setTimeout(() => { if (historyEntry() === before) void navigate(fallback, { replace: true }) }, BACK_TIMEOUT_MS)
    }
  }
}
