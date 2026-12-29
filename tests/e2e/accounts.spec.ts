import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'

const cards = (page: Page) => page.getByRole('list', { name: '账户' }).getByRole('link')
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).click()

async function addAccount(page: Page, name: string, balance: string) {
  await page.goto(`${TEST}#/accounts/new`)
  await page.getByLabel('名称').fill(name)
  await page.getByLabel('初始余额', { exact: true }).fill(balance)
  await press(page, '保存')
  await expect(page.getByRole('heading', { name: '添加账户' })).toHaveCount(0)
}

test('四个账户时全部显示，还能直接添加', async ({ page }) => {
  await setUp(page)
  await addAccount(page, 'Maybank', '1.00')
  await page.goto(`${TEST}#/`)
  await expect(cards(page)).toHaveText([/TNG/, /Grab/, /现金/, /Maybank/, '添加账户'])
})

test('首页只显示前四个，收起来的照样算进总额，换顺序后跟着变', async ({ page }) => {
  await setUp(page)
  await addAccount(page, 'Maybank', '1.00')
  await addAccount(page, 'ShopeePay', '5.00')
  await expect(page.getByText('已添加「ShopeePay」，首页只显示前 4 个')).toBeVisible()
  await page.goto(`${TEST}#/`)
  await expect(cards(page)).toHaveText([/TNG/, /Grab/, /现金/, /Maybank/, '查看全部 5 个账户'])
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM216.00')

  await page.getByRole('link', { name: '查看全部 5 个账户' }).click()
  await expect(page.getByRole('link', { name: /ShopeePay/ })).toContainText('5.00')
  await press(page, '调整顺序')
  await expect(page.getByRole('button', { name: '把 TNG 往上移' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '把 ShopeePay 往下移' })).toBeDisabled()
  await press(page, '把 ShopeePay 往上移')
  await expect(page.locator('.order-name')).toHaveText(['TNG', 'Grab', '现金', 'ShopeePay', 'Maybank'])
  await press(page, '完成')
  await press(page, '返回')
  await expect(cards(page)).toHaveText([/TNG/, /Grab/, /现金/, /ShopeePay/, '查看全部 5 个账户'])
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM216.00')

  // 重新打开会直接进入记一笔：也用这个顺序，而且全部都能选。
  await page.reload()
  await expect(page.getByRole('group', { name: '账户' }).getByRole('button', { name: /TNG|Grab|现金|ShopeePay|Maybank/ }))
    .toHaveText([/TNG/, /Grab/, /现金/, /ShopeePay/, /Maybank/])
  await page.goto(`${TEST}#/`)
  await expect(cards(page).nth(3)).toContainText('ShopeePay')
})
