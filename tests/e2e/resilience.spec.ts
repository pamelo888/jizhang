import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { setUp, TEST } from './helpers'

test('画面出错时不会空白：可以导出备份，重新打开后账还在', async ({ page }) => {
  await setUp(page)
  // 让记一笔的画面一打开就出错。
  await page.evaluate(() => { crypto.randomUUID = () => { throw new Error('测试用的错误') } })
  await page.getByRole('navigation').getByRole('link', { name: '记一笔' }).click()
  await expect(page.getByRole('heading', { name: '画面出错了' })).toBeVisible()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出备份' }).click()
  const backup = JSON.parse(await readFile(await (await downloading).path(), 'utf8')) as object
  expect(JSON.stringify(backup)).toContain('Grab')
  await expect(page.getByText(/^已导出「/)).toBeVisible()
  await page.getByRole('button', { name: '重新打开' }).click()
  await expect(page.getByLabel('金额', { exact: true })).toBeVisible()
  await page.goto(`${TEST}#/settings`)
  await page.goto(`${TEST}#/`)
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM210.00')
})

test('App 一直开着，过了午夜和月底，今天、本月和预算会跟着变，填到一半的内容不变', async ({ page }) => {
  // 马来西亚时间 1 月 31 日 23:58。
  await page.clock.install({ time: new Date('2027-01-31T15:58:00Z') })
  await setUp(page)
  await page.goto(`${TEST}#/budget/eat/edit`)
  await page.getByRole('button', { name: '每月' }).click()
  await page.getByLabel(/从几号开始/).selectOption('1')
  await page.getByLabel('每月的额度').fill('100.00')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('1月1日 – 1月31日')).toBeVisible()
  await page.goto(`${TEST}#/new`)
  await page.getByLabel('金额', { exact: true }).fill('30.00')
  await page.getByRole('button', { name: '吃', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const month = page.locator('dl.month')
  await expect(month).toContainText('RM30.00')
  await expect(page.getByRole('main')).toContainText('今天')

  await page.clock.runFor(3 * 60_000)
  await expect(month).not.toContainText('RM30.00')
  await expect(page.getByRole('main')).toContainText('1月31日 星期日')
  await expect(page.getByRole('link', { name: '预算进度' })).toContainText('还剩RM170.00每月 · 已用 0%')

  await page.goto(`${TEST}#/new`)
  await page.getByLabel('金额', { exact: true }).fill('8.00')
  await page.clock.runFor(24 * 60 * 60_000)
  await expect(page.getByLabel('金额', { exact: true })).toHaveValue('8.00')
  await expect(page.getByLabel('日期')).toHaveValue('2027-02-01')
})
