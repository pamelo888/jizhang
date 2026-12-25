import { useSyncExternalStore } from 'react'
import { databaseName } from '../db/db'
import { channel } from '../channel'
import { findTheme, type Theme } from './themes'

/**
 * 风格只是这台设备的显示方式，所以不放进账本，备份和恢复都不受影响。
 * 测试版和正式版在同一个网域下，用不同的名称分开。
 */
const KEY = `${databaseName(channel)}-theme`

const listeners = new Set<() => void>()

function read(): string | null {
  // 浏览器禁止存取时会抛错，不能因此打不开账本。
  try { return localStorage.getItem(KEY) } catch { return null }
}

let current = findTheme(read())

function show(theme: Theme) {
  current = theme
  document.documentElement.dataset.theme = theme.id
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.barColor)
  for (const listener of listeners) listener()
}

/** 在画面出现之前调用，避免先闪一下别的风格。 */
export function startTheme() {
  show(current)
  // 其他标签页换了风格，这里也跟着换。
  window.addEventListener('storage', (event) => { if (event.key === KEY) show(findTheme(event.newValue)) })
}

export function setTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme.id) } catch (error) { console.error(error) }
  show(theme)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useTheme = (): Theme => useSyncExternalStore(subscribe, () => current)
