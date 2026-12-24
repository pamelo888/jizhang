import { describe, expect, it } from 'vitest'
import { pressKey, type Key } from '../../src/domain/keypad'

const type = (keys: string) => [...keys].reduce((text, key) => pressKey(text, (key === '<' ? 'erase' : key) as Key), '')

describe('数字键盘', () => {
  it.each([
    ['12.50+3', '12.50+3'],
    ['.5', '0.5'],
    ['1.2.3', '1.23'],
    ['05', '5'],
    ['0.05', '0.05'],
    ['10+05', '10+5'],
    ['5+-3', '5-3'],
    ['+5', '5'],
    ['12<', '1'],
    ['1<<', ''],
    ['3+.5', '3+0.5'],
  ])('按 %s → %s', (keys, text) => expect(type(keys)).toBe(text))
})
