import { useLocation, useNavigate } from 'react-router'

/** 回到上一页；没有上一页（直接打开的，或打开 App 自动进来的）就去指定页面。 */
export function useGoBack(fallback = '/') {
  const navigate = useNavigate()
  const location = useLocation()
  const launched = (location.state as { launched?: boolean } | null)?.launched === true
  return () => {
    if (launched || location.key === 'default') void navigate(fallback, { replace: true })
    else void navigate(-1)
  }
}
