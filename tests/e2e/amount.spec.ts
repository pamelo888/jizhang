import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'

const amountInput = (page: Page) => page.getByLabel('金额', { exact: true })
const total = (page: Page) => page.getByLabel('可支配总额', { exact: true })

test.beforeEach(({ page }) => setUp(page))

test('记一笔：8、0、0 推成 8.00，按 + 后重新推，存进去的数目正确', async ({ page }) => {
  const press = async (...names: string[]) => {
    for (const name of names) await page.getByLabel('数字键盘').getByRole('button', { name, exact: true }).click()
  }
  await page.goto(`${TEST}#/new`)
  await press('8')
  await expect(amountInput(page)).toHaveValue('0.08')
  await press('0')
  await expect(amountInput(page)).toHaveValue('0.80')
  await press('0')
  await expect(amountInput(page)).toHaveValue('8.00')
  await press('加', '3')
  await expect(amountInput(page)).toHaveValue('8.00+0.03')
  await press('5', '0', '0', '删除')
  await expect(page.getByText('= RM11.50')).toBeVisible()
  await page.getByRole('button', { name: '吃', exact: true }).click()
  await page.getByRole('button', { name: '保存' }).click()
  await expect(total(page)).toContainText('RM198.50')
})

test('光标一直在最右边，从中间点进去也照样往左推', async ({ page }) => {
  await page.goto(`${TEST}#/new`)
  await amountInput(page).pressSequentially('1234')
  await page.keyboard.press('Home')
  await page.keyboard.press('5')
  await expect(amountInput(page)).toHaveValue('123.45')
  await page.keyboard.press('Backspace')
  await expect(amountInput(page)).toHaveValue('12.34')
})

test('算式太长时，看得到正在按的数字', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto(`${TEST}#/new`)
  for (const name of [...'800+350+12500+12345'].map((key) => (key === '+' ? '加' : key))) {
    await page.getByLabel('数字键盘').getByRole('button', { name, exact: true }).click()
  }
  await expect(amountInput(page)).toHaveValue('8.00+3.50+125.00+123.45')
  await expect.poll(() => amountInput(page).evaluate((input) => input.scrollWidth - input.clientWidth - input.scrollLeft)).toBeLessThan(2)
})

test('手续费、朋友的份、预算、对账、初始余额、筛选也一样', async ({ page }) => {
  const push = async (label: string, digits: string, shown: string) => {
    const input = page.getByLabel(label, { exact: true })
    await input.pressSequentially(digits)
    await expect(input).toHaveValue(shown)
  }
  await page.goto(`${TEST}#/new`)
  await page.getByRole('switch', { name: '有朋友的份' }).click()
  await push('朋友的份（RM）', '1250', '12.50')
  await page.getByRole('tab', { name: '转账' }).click()
  await push('手续费（选填）', '50', '0.50')
  await page.goto(`${TEST}#/budget/eat/edit`)
  await push('每周的额度（RM）', '10000', '100.00')
  await page.goto(`${TEST}#/accounts/new`)
  await page.getByRole('button', { name: '初始余额是负数' }).click()
  await push('初始余额', '2000', '-20.00')

  await page.goto(`${TEST}#/new`)
  await push('金额', '800', '8.00')
  await page.getByRole('button', { name: '吃', exact: true }).click()
  await page.getByRole('button', { name: '保存' }).click()
  await expect(total(page)).toContainText('RM202.00')
  await page.goto(`${TEST}#/records`)
  await page.getByRole('button', { name: '筛选' }).click()
  await push('最少（RM）', '801', '8.01')
  await expect(page.getByText('没有符合的记录。')).toBeVisible()
})
