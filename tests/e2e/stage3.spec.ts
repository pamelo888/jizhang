import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'

const total = (page: Page) => page.getByLabel('可支配总额', { exact: true })

async function spend(page: Page, amount: string) {
  await page.goto(`${TEST}#/new`)
  await page.getByLabel('金额', { exact: true }).fill(amount)
  await page.getByRole('button', { name: '吃', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: '记账' })).toBeVisible()
}

async function download(page: Page, button: string) {
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: button, exact: true }).click()
  const file = await waiting
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') }
}

const choose = (page: Page, text: string) =>
  page.getByLabel('选择备份文件').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) })

test.beforeEach(({ page }) => setUp(page))

test('你来验证：导出 → 删几笔 → 恢复 → 数字全部回来', async ({ page }) => {
  await spend(page, '12.50')
  await spend(page, '20.00')
  await expect(total(page)).toContainText('RM177.50')

  await page.goto(`${TEST}#/backup`)
  await expect(page.getByText('还没有备份过')).toBeVisible()
  const { name, text } = await download(page, '导出备份')
  expect(name).toMatch(/^记账测试备份-\d{4}-\d\d-\d\d\.json$/)
  await expect(page.getByText('还没有备份过')).toHaveCount(0)

  await page.goto(`${TEST}#/`)
  for (const amount of ['12\\.50', '20\\.00']) {
    await page.getByRole('link', { name: new RegExp(`吃.*${amount}`) }).click()
    await page.getByRole('button', { name: '删除' }).click()
    await expect(page.getByRole('heading', { name: '记账' })).toBeVisible()
  }
  await expect(total(page)).toContainText('RM210.00')

  await page.goto(`${TEST}#/backup`)
  await choose(page, text)
  await expect(page.getByText('2 笔', { exact: true })).toBeVisible()
  await expect(page.getByText('RM177.50')).toBeVisible()
  await page.getByRole('button', { name: '确认覆盖' }).click()
  await expect(total(page)).toContainText('RM177.50')
  await expect(page.getByRole('link', { name: /吃.*12\.50/ })).toBeVisible()
})

test('换新手机：在首次设置画面恢复', async ({ page, browser }) => {
  await spend(page, '12.50')
  await page.goto(`${TEST}#/backup`)
  const { text } = await download(page, '导出备份')

  const phone = await browser.newContext({ baseURL: 'http://localhost:4173' })
  const fresh = await phone.newPage()
  await fresh.goto(TEST)
  await fresh.getByRole('button', { name: '我有备份文件，从备份恢复' }).click()
  await choose(fresh, text)
  await fresh.getByRole('button', { name: '恢复这份备份' }).click()
  await fresh.goto(`${TEST}#/`)
  await expect(total(fresh)).toContainText('RM197.50')
  await phone.close()
})

test('损坏、较新或不相关的文件会被拒绝，原数据不变', async ({ page }) => {
  await page.goto(`${TEST}#/backup`)
  const { text } = await download(page, '导出备份')
  await spend(page, '12.50')
  await page.goto(`${TEST}#/backup`)
  for (const [bad, message] of [
    ['你好', '打不开'],
    ['{"a":1}', '这不是记账 App 的备份文件'],
    [text.replace('"format":4', '"format":5'), '更新版本'],
    [text.replace('TNG', 'TNX'), '已损坏'],
  ] as const) {
    await choose(page, bad)
    await expect(page.getByText(message)).toBeVisible()
    await expect(page.getByRole('button', { name: '确认覆盖' })).toHaveCount(0)
  }
  await page.goto(`${TEST}#/`)
  await expect(total(page)).toContainText('RM197.50')
})

test('导出 CSV', async ({ page }) => {
  await page.goto(`${TEST}#/backup`)
  await expect(page.getByRole('button', { name: '还没有记录可以导出' })).toBeDisabled()
  await spend(page, '12.50')
  await page.goto(`${TEST}#/backup`)
  const { name, text } = await download(page, '导出 CSV')
  expect(name).toMatch(/^记账明细-.*\.csv$/)
  expect(text.startsWith('\uFEFF日期,类型,金额')).toBe(true)
  expect(text).toContain(',支出,12.50,马币,吃,TNG,')
})

test('超过 7 天没备份会提醒，可以延后 3 天', async ({ page }) => {
  const reminder = page.getByText(/天没有备份了/)
  const later = async (days: number) => {
    await page.clock.setFixedTime(Date.now() + days * 86_400_000)
    await page.goto('about:blank')
    // 从设置打开，避开「打开 App 直接记一笔」。
    await page.goto(`${TEST}#/settings`)
    await expect(page.getByRole('heading', { level: 1, name: '设置' })).toBeVisible()
    await page.goto(`${TEST}#/`)
    await expect(total(page)).toBeVisible()
  }
  await spend(page, '12.50')
  await expect(reminder).toHaveCount(0)
  await later(8)
  await expect(reminder).toContainText('已经 8 天')
  await page.getByRole('button', { name: '3 天后再提醒' }).click()
  await expect(reminder).toHaveCount(0)
  await later(10)
  await expect(reminder).toHaveCount(0)
  await later(12)
  await page.getByRole('link', { name: '去备份' }).click()
  await download(page, '导出备份')
  await page.goto(`${TEST}#/`)
  await expect(total(page)).toBeVisible()
  await expect(reminder).toHaveCount(0)
})

test('退款画面说明钱会退到哪个账户', async ({ page }) => {
  await spend(page, '80.00')
  await page.getByRole('link', { name: /吃.*80\.00/ }).click()
  await page.getByRole('link', { name: '记退款' }).click()
  await expect(page.getByText('钱会退到TNG（原来付款的账户）')).toBeVisible()
  await page.getByRole('group', { name: '退到哪个账户' }).getByRole('button', { name: '现金', exact: true }).click()
  await expect(page.getByText('钱会退到现金，原来是用TNG付的。')).toBeVisible()
})
