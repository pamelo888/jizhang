import { useSyncExternalStore } from 'react'
import { channel } from '../channel'

/** 语言是这台设备的显示方式，和风格一样不放进账本，切换和恢复备份都不会改动账目。 */
export type Language = 'zh' | 'en'

// 和风格一样，测试版和正式版用不同的名称分开。
const KEY = `jizhang-ledger${channel === 'test' ? '-test' : ''}-language`

const listeners = new Set<() => void>()
/** 由 `startLanguage` 改成使用者的语言；测试程序没有调用它，所以一律是中文。 */
let current: Language = 'zh'

export const language = (): Language => current

/** 选过的优先；没选过时跟随手机。有这个功能之前就在记账的人看惯了中文，不能更新后突然变英文。 */
export function chooseLanguage({ saved, phone, hasLedger }: { saved: string | null; phone: string; hasLedger: boolean }): Language {
  if (saved === 'zh' || saved === 'en') return saved
  return hasLedger || /^zh\b/i.test(phone) ? 'zh' : 'en'
}

function read(): string | null {
  // 浏览器禁止存取时会抛错，不能因此打不开账本。
  try { return localStorage.getItem(KEY) } catch { return null }
}

/** 只换画面上的语言，不记住。 */
export function showLanguage(next: Language) {
  if (next === current) return
  current = next
  for (const listener of listeners) listener()
}

export function setLanguage(next: Language) {
  try { localStorage.setItem(KEY, next) } catch (error) { console.error(error) }
  showLanguage(next)
}

/** 在画面出现之前调用。这时还不知道有没有账本，先当作第一次打开。 */
export function startLanguage() {
  showLanguage(chooseLanguage({ saved: read(), phone: navigator.language, hasLedger: false }))
  // 其他标签页换了语言，这里也跟着换。
  window.addEventListener('storage', (event) => {
    if (event.key === KEY && (event.newValue === 'zh' || event.newValue === 'en')) showLanguage(event.newValue)
  })
}

/** 读到账本后调用：没选过的话，决定好并记住，之后手机换语言也不会跟着变。 */
export function settleLanguage(hasLedger: boolean) {
  const saved = read()
  if (saved === null) setLanguage(chooseLanguage({ saved, phone: navigator.language, hasLedger }))
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useLanguage = (): Language => useSyncExternalStore(subscribe, language)
