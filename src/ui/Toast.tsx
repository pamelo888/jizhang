import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { explainError } from '../actions/core'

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

/** 执行一次写入：期间 busy 为真，出错时返回说明并保留画面上的内容。 */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (work: () => Promise<void>): Promise<boolean> => {
    if (busy) return false
    setBusy(true)
    setError(null)
    try {
      await work()
      return true
    } catch (cause) {
      setError(explainError(cause))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}
