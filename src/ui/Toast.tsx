import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { explainError, writeStage } from '../actions/core'
import { t } from '../i18n/t'

interface Toast {
  text: string
  action?: { label: string; run: () => Promise<void> | void }
}

const ToastContext = createContext<(toast: Toast) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const show = useCallback((next: Toast) => setToast(next), [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.action || toast.text.length > 30 ? 7000 : 3500)
    return () => clearTimeout(timer)
  }, [toast])

  const act = async () => {
    setToast(null)
    try {
      await toast!.action!.run()
    } catch (error) {
      setToast({ text: explainError(error) })
    }
  }

  return (
    <ToastContext value={show}>
      {children}
      <div className="toast-area" role="status">
        {toast && (
          <div className="toast">
            <span>{toast.text}</span>
            {toast.action && <button type="button" onClick={() => void act()}>{toast.action.label}</button>}
          </div>
        )}
      </div>
    </ToastContext>
  )
}

export const useToast = () => useContext(ToastContext)

const SLOW_MS = 2_000
const STUCK_MS = 8_000

/**
 * 执行一次写入：期间 busy 为真，出错时返回说明并保留画面上的内容。
 * 存进手机通常一瞬间就好，太久就要说出来，不能让人以为没按到。`mayBeSlow` 用在上传和处理文件，画面上另有说明。
 */
export function useAction({ mayBeSlow = false } = {}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (work: () => Promise<void>): Promise<boolean> => {
    if (busy) return false
    setBusy(true)
    setError(null)
    const timers = mayBeSlow ? [] : [
      setTimeout(() => toast({ text: t('正在保存，请稍等…') }), SLOW_MS),
      setTimeout(() => setError(
        t('等了 {seconds} 秒还没存好，正在再试，先不要关掉。请截图告诉开发的人（版本 {version}，停在「{stage}」，{network}）', {
          seconds: STUCK_MS / 1000, version: __APP_VERSION__, stage: writeStage(), network: navigator.onLine ? t('有网络') : t('没有网络'),
        }),
      ), STUCK_MS),
    ]
    try {
      await work()
      setError(null)
      return true
    } catch (cause) {
      setError(explainError(cause))
      return false
    } finally {
      timers.forEach(clearTimeout)
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}
