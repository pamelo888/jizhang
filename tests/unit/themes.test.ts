import { expect, it } from 'vitest'
import { findTheme, THEMES } from '../../src/themes/themes'

it('没选过、或选过的风格已经不在时，用第一种', () => {
  expect(findTheme(null)).toBe(THEMES[0])
  expect(findTheme('没有这种')).toBe(THEMES[0])
  for (const theme of THEMES) expect(findTheme(theme.id)).toBe(theme)
})
