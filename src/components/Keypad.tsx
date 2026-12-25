import type { MouseEvent } from 'react'
import type { Key } from '../domain/keypad'
import { Icon } from './Icon'
import { t, translateKnown } from '../i18n/t'

const KEYS: [Key, string][] = [
  ['7', '7'], ['8', '8'], ['9', '9'], ['erase', '删除'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['+', '加'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['-', '减'],
  ['.', '小数点'], ['0', '0'],
]

export function Keypad({ onKey, busy }: { onKey: (key: Key) => void; busy: boolean }) {
  // 不抢走焦点：电脑上可以一边打字一边按；写备注时直接按保存，按键也不会因收起键盘而移位。
  const keepFocus = (event: MouseEvent) => event.preventDefault()
  return (
    <div className="keypad" role="group" aria-label={t('数字键盘')}>
      {KEYS.map(([key, label]) => (
        <button key={key} type="button" aria-label={translateKnown(label)} onMouseDown={keepFocus} onClick={() => onKey(key)}
          className={/[\d.]/.test(key) ? undefined : 'key-side'}>
          {key === 'erase' ? <Icon name="erase" /> : key === '-' ? '−' : key}
        </button>
      ))}
      <button type="submit" className="primary key-save" onMouseDown={keepFocus} disabled={busy}>{t('保存')}</button>
    </div>
  )
}
