import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { t } from '../i18n/t'

let registration: ServiceWorkerRegistration | undefined

/** 有新版本时提示，由用户决定何时更新，不打断正在输入的内容。 */
export function UpdateNotice() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW: (_url, registered) => { registration = registered },
  })

  // 添加到桌面后 App 可能几天都不重新载入，所以每次切回来时检查一次。
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) registration?.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  if (!needRefresh) return null
  return (
    <div className="notice" role="status">
      <span>{t('有新版本')}</span>
      <button type="button" onClick={() => void updateServiceWorker(true)}>{t('点此更新')}</button>
    </div>
  )
}
