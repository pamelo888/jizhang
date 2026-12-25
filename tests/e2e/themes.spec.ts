import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'

// 不直接引入 themes.ts，因为它带着图片，测试程序读不了。
const THEMES = [
  { id: 'paper', name: '宣纸' },
  { id: 'lucky', name: '招财猫' },
  { id: 'wallet', name: '皮夹' },
  { id: 'sky', name: '天色' },
  { id: 'journal', name: '手帐' },
]

const barColor = (page: Page) => page.locator('meta[name="theme-color"]').getAttribute('content')

const themeOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme)

test('在设置里更换风格，重新打开后还在，账目不变', async ({ page, context }) => {
  await setUp(page)
  expect(await themeOf(page)).toBe('paper')
  await page.goto(`${TEST}#/settings`)
  await page.getByRole('link', { name: '更换风格' }).click()
  await expect(page.getByRole('radio', { name: '宣纸' })).toBeChecked()
  await expect(page.getByRole('radio')).toHaveCount(THEMES.length)
  const colors = new Set<string | null>()

  for (const theme of THEMES) {
    await page.getByRole('radio', { name: theme.name }).check()
    expect(await themeOf(page)).toBe(theme.id)
    colors.add(await barColor(page))
  }
  expect(colors.size).toBe(THEMES.length)
  await page.reload()
  await expect(page.getByRole('radio', { name: '手帐' })).toBeChecked()
  await page.goto(`${TEST}#/settings`)
  await expect(page.getByRole('link', { name: '更换风格' })).toContainText('手帐')
  await page.goto(`${TEST}#/`)
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM210.00')

  // 正式版不跟着测试版换。
  const production = await context.newPage()
  await production.goto('/jizhang/')
  await expect(production.getByRole('button', { name: '开始记账' })).toBeVisible()
  expect(await themeOf(production)).toBe('paper')
})

for (const theme of THEMES) {
  test(`${theme.name}：图画都能显示，断网也在，不会左右滑动`, async ({ page, context }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript((id) => localStorage.setItem('jizhang-ledger-test-theme', id), theme.id)
    await setUp(page)
    await page.goto(`${TEST}#/settings`)
    await expect(page.getByText('已准备好，断网也能打开')).toBeVisible()
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('heading', { name: '设置', exact: true })).toBeVisible()
    for (const path of ['', 'records', 'budget', 'stats', 'new', 'theme', 'settings']) {
      await page.goto(`${TEST}#/${path}`)
      await expect(page.locator('main')).not.toBeEmpty()
      await expect.poll(() => page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0)
    }
    await page.goto(`${TEST}#/`)
    await page.getByRole('button', { name: '隐藏金额' }).click()
    await expect(page.locator('main')).not.toContainText('210.00')
    expect(errors).toEqual([])
  })
}
