import { expect, type Page } from '@playwright/test'

export const TEST = '/jizhang/test/'

/** 完成首次设置：TNG 60、Grab 50、现金 100。 */
export async function setUp(page: Page, url = TEST) {
  await page.goto(url)
  await page.getByLabel('第 2 个账户的名称').fill('Grab')
  await page.getByLabel('TNG余额', { exact: true }).fill('60.00')
  await page.getByLabel('Grab余额', { exact: true }).fill('50.00')
  await page.getByLabel('现金余额', { exact: true }).fill('100.00')
  await page.getByRole('button', { name: '开始记账' }).click()
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM210.00')
}
