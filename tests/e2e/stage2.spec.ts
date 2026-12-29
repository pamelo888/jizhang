import { expect, test, type Page } from '@playwright/test'
import { TEST } from './helpers'

const amountInput = (page: Page) => page.getByLabel('金额', { exact: true })
const save = (page: Page) => page.getByRole('button', { name: '保存', exact: true }).click()
const chip = (page: Page, group: string, name: string) =>
  page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click()

/** 检查首页的四个账户和总额。 */
async function expectHome(page: Page, tng: string, grab: string, cash: string, bank: string, total: string) {
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText(`RM${total}`)
  const cards = page.getByRole('list', { name: '账户' }).getByRole('link')
  for (const [index, amount] of [tng, grab, cash, bank].entries()) await expect(cards.nth(index)).toContainText(amount)
}

async function spend(page: Page, amount: string, category: string, account: string) {
  await page.goto(`${TEST}#/new`)
  await amountInput(page).fill(amount)
  await page.getByRole('button', { name: category, exact: true }).click()
  await chip(page, '账户', account)
  await save(page)
  await expect(page.getByRole('heading', { name: '记账' })).toBeVisible()
}

async function reconcile(page: Page, account: string, actual: string) {
  await page.getByRole('list', { name: '账户' }).getByRole('link', { name: account }).click()
  await page.getByRole('link', { name: '对账' }).click()
  await page.getByLabel('实际余额', { exact: true }).fill(actual)
  await page.getByRole('button', { name: '对账' }).click()
}

test.beforeEach(async ({ page }) => {
  await page.goto(TEST)
  await page.getByLabel('第 2 个账户的名称').fill('Grab')
  await page.getByLabel('TNG余额', { exact: true }).fill('60.00')
  await page.getByLabel('Grab余额', { exact: true }).fill('50.00')
  await page.getByLabel('现金余额', { exact: true }).fill('100.00')
  await page.getByRole('button', { name: '开始记账' }).click()
  await page.getByRole('link', { name: '添加账户' }).click()
  await page.getByLabel('名称').fill('Maybank')
  await page.getByLabel('初始余额', { exact: true }).fill('1000.00')
  await page.getByRole('switch').click()
  await save(page)
  await expectHome(page, '60.00', '50.00', '100.00', '1,000.00', '210.00')
})

test('你来验证：规划 6.1 节的算例', async ({ page }) => {
  await spend(page, '12.50', '吃', 'TNG')
  await expectHome(page, '47.50', '50.00', '100.00', '1,000.00', '197.50')

  await page.goto(`${TEST}#/new`)
  await page.getByRole('tab', { name: '转账' }).click()
  await amountInput(page).fill('100.00')
  await chip(page, '从哪里转出', 'Maybank')
  await chip(page, '转到哪里', 'TNG')
  await page.getByLabel('手续费').fill('0.50')
  await expect(page.getByText(/Maybank一共少 RM100\.50/)).toBeVisible()
  await save(page)
  await expectHome(page, '147.50', '50.00', '100.00', '899.50', '297.50')

  await spend(page, '80.00', '购物', '现金')
  await expectHome(page, '147.50', '50.00', '20.00', '899.50', '217.50')

  await page.getByRole('link', { name: /^🛍️购物/ }).or(page.getByRole('link', { name: /购物.*80/ })).first().click()
  await page.getByRole('link', { name: '记退款' }).click()
  await expect(amountInput(page)).toHaveValue('80.00')
  await amountInput(page).fill('30.00')
  await chip(page, '退到哪个账户', 'TNG')
  await save(page)
  await expect(page.getByText('已退 RM30.00，还能退 RM50.00')).toBeVisible()
  await page.getByRole('button', { name: '返回' }).click()
  await expectHome(page, '177.50', '50.00', '20.00', '899.50', '247.50')

  await reconcile(page, 'Grab', '45.00')
  await expect(page.getByText('少了 RM5.00')).toBeVisible()
  await page.getByRole('button', { name: '确认调整' }).click()
  await page.getByRole('button', { name: '返回' }).click()
  await expectHome(page, '177.50', '45.00', '20.00', '899.50', '242.50')

  await spend(page, '25.00', '吃', '现金')
  await expectHome(page, '177.50', '45.00', '-5.00', '899.50', '217.50')
  // 同一个月内：12.50 + 0.50 + 80 − 30 + 25
  await expect(page.getByText('RM88.00')).toBeVisible()
  await expect(page.locator('dl.month')).toContainText('RM0.00')
})

test('转账：手续费一起改、一起删，撤销后一起回来', async ({ page }) => {
  await page.goto(`${TEST}#/new`)
  await page.getByRole('tab', { name: '转账' }).click()
  await amountInput(page).fill('20.00')
  await save(page)
  await expect(page.getByText('请选择转到哪个账户')).toBeVisible()
  await chip(page, '转到哪里', '现金')
  await page.getByLabel('手续费').fill('1.00')
  await save(page)
  await expectHome(page, '39.00', '50.00', '120.00', '1,000.00', '209.00')

  await page.getByRole('link', { name: /手续费/ }).click()
  await expect(page.getByRole('heading', { name: '转账' })).toBeVisible()
  await page.getByRole('link', { name: '修改' }).click()
  await expect(page.getByLabel('手续费')).toHaveValue('1.00')
  await page.getByLabel('手续费').fill('2.00')
  await save(page)
  await expect(page.getByText('RM2.00')).toBeVisible()
  await page.getByRole('button', { name: '删除' }).click()
  await expectHome(page, '60.00', '50.00', '100.00', '1,000.00', '210.00')
  await page.getByRole('button', { name: '撤销' }).click()
  await expectHome(page, '38.00', '50.00', '120.00', '1,000.00', '208.00')
})

test('退款不能超额；有退款的支出不能直接删除', async ({ page }) => {
  await spend(page, '80.00', '购物', '现金')
  await page.getByRole('link', { name: /购物/ }).click()
  await page.getByRole('link', { name: '记退款' }).click()
  await amountInput(page).fill('80.01')
  await save(page)
  await expect(page.getByText('最多还能退 RM80.00', { exact: true })).toBeVisible()
  await amountInput(page).fill('80.00')
  await save(page)
  await expect(page.getByText('还能退 RM0.00')).toBeVisible()
  await expect(page.getByRole('link', { name: '记退款' })).toHaveCount(0)
  await page.getByRole('button', { name: '删除' }).click()
  await expect(page.getByText('这笔支出有退款，要先删除退款')).toBeVisible()
})

test('对账：余额一致不生成记录；对账后再记账会提醒并可重新对账', async ({ page }) => {
  await reconcile(page, 'Grab', '50.00')
  await expect(page.getByText('余额一致，不用调整')).toBeVisible()
  await expect(page.getByText('这个账户还没有记录。')).toBeVisible()
  await page.goto(`${TEST}#/`)
  await reconcile(page, 'Grab', '45.00')
  await page.getByRole('button', { name: '确认调整' }).click()
  await expect(page.getByText('余额调整')).toBeVisible()

  await page.goto(`${TEST}#/new`)
  await amountInput(page).fill('5.00')
  await page.getByRole('button', { name: '吃' }).click()
  await chip(page, '账户', 'Grab')
  await expect(page.getByText(/对过账.*RM40\.00/)).toBeVisible()
  await save(page)
  await page.getByRole('button', { name: '重新对账' }).click()
  await expect(page.getByRole('heading', { name: 'Grab对账' })).toBeVisible()
})

test('归档：余额为 0 才行，归档后从首页消失，可以恢复', async ({ page }) => {
  await reconcile(page, 'Grab', '45.00')
  await page.getByRole('button', { name: '确认调整' }).click()
  await page.getByRole('link', { name: '编辑' }).click()
  await expect(page.getByText(/还有 RM45\.00，余额为 0 才能归档/)).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: '对账' }).click()
  await page.getByLabel('实际余额', { exact: true }).fill('0.00')
  await page.getByRole('button', { name: '对账' }).click()
  await page.getByRole('button', { name: '确认调整' }).click()
  await page.getByRole('button', { name: '归档账户' }).click()
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM160.00')
  await expect(page.getByRole('list', { name: '账户' }).getByRole('link', { name: 'Grab' })).toHaveCount(0)
  await page.goto(`${TEST}#/accounts`)
  await page.getByRole('link', { name: 'Grab' }).click()
  await page.getByRole('button', { name: '恢复使用' }).click()
  await expect(page.getByRole('link', { name: '对账' })).toBeVisible()
})
