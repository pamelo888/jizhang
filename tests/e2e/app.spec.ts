import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'
// @ts-expect-error 测试用的小服务器，没有类型
import { serveSite } from '../../scripts/serve-site.mjs'

const PRODUCTION = '/jizhang/'

async function waitUntilOffline(page: Page, url: string) {
  await setUp(page, url)
  await page.goto(`${url}#/settings`)
  await expect(page.getByText('已准备好，断网也能打开')).toBeVisible()
}

/** 直接往指定数据库写一位朋友，模拟已有的账。 */
const addPerson = (page: Page, database: string) =>
  page.evaluate((name) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const tx = request.result.transaction('people', 'readwrite')
      tx.objectStore('people').add({ id: 'p', name: '阿明', createdAt: 0, updatedAt: 0 })
      tx.oncomplete = () => { request.result.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  }), database)

const countPeople = (page: Page, database: string) =>
  page.evaluate((name) => new Promise<number>((resolve, reject) => {
    const request = indexedDB.open(name)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const count = request.result.transaction('people').objectStore('people').count()
      count.onsuccess = () => { request.result.close(); resolve(count.result) }
      count.onerror = () => reject(count.error)
    }
  }), database)

test('五个入口和设置都能打开', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await setUp(page)
  await expect(page.getByText('测试版 · 请不要记真账')).toBeVisible()
  const nav = page.getByRole('navigation')
  for (const label of ['明细', '预算', '统计']) {
    await nav.getByRole('link', { name: label }).click()
    await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible()
  }
  await nav.getByRole('link', { name: '首页' }).click()
  for (const label of ['账户', '分类', '欠款清单', '朋友', '出行名称', '回收站', '备份与恢复', '自动备份']) {
    await page.goto(`${TEST}#/settings`)
    await page.getByRole('link', { name: label }).click()
    await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible()
  }
  for (const path of ['', 'new', 'settings', 'accounts', 'accounts/new', 'categories', 'categories/new', 'backup', 'drive', 'album', 'debts', 'people', 'new?type=debt', 'stats', 'records', 'trips', 'budget', 'budget/eat/edit', 'budget/play/edit']) {
    await page.goto(`${TEST}#/${path}`)
    await expect(page.locator('main')).not.toBeEmpty()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0)
  }
  expect(errors).toEqual([])
})

test('断网后仍能打开', async ({ page, context }) => {
  await waitUntilOffline(page, TEST)
  await context.setOffline(true)
  await page.goto('about:blank')
  await page.goto(TEST)
  await page.getByRole('button', { name: '吃' }).click()
  await page.getByLabel('金额', { exact: true }).fill('12.50')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM197.50')
})

test('正式版离线时，不会冒充测试版', async ({ page, context }) => {
  await waitUntilOffline(page, PRODUCTION)
  await expect(page.getByText('测试版')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '一键清空' })).toHaveCount(0)
  // 让正式版接管之后的访问，再断网打开从没去过的测试版。
  await page.reload()
  await context.setOffline(true)
  await expect(page.goto(TEST)).rejects.toThrow()
})

test('清空测试版，正式版的数据还在', async ({ page }) => {
  await setUp(page, PRODUCTION)
  await addPerson(page, 'jizhang-ledger')
  await setUp(page, TEST)
  await addPerson(page, 'jizhang-ledger-test')
  await page.goto(`${TEST}#/settings`)
  await page.getByRole('button', { name: '一键清空' }).click()
  await page.getByRole('button', { name: '确认清空' }).click()
  await expect(page.getByRole('button', { name: '开始记账' })).toBeVisible()

  expect(await countPeople(page, 'jizhang-ledger-test')).toBe(0)
  expect(await countPeople(page, 'jizhang-ledger')).toBe(1)
})

test('两个版本可以分别安装', async ({ request }) => {
  const manifest = async (url: string) => (await request.get(`${url}manifest.webmanifest`)).json()
  const [production, testing] = [await manifest(PRODUCTION), await manifest(TEST)]
  expect(production).toMatchObject({ id: PRODUCTION, scope: PRODUCTION, name: '记账' })
  expect(testing).toMatchObject({ id: TEST, scope: TEST, name: '记账 测试版' })
  for (const [base, { icons }] of [[PRODUCTION, production], [TEST, testing]] as const) {
    for (const icon of icons) expect((await request.get(base + icon.src)).status()).toBe(200)
  }
})

test('有新版本时先提示，点了才更新', async ({ page }) => {
  const directory = await mkdtemp(join(tmpdir(), 'jizhang-'))
  await cp('site', directory, { recursive: true })
  const server = await serveSite(directory, 0)
  try {
    const url = `http://localhost:${(server.address() as AddressInfo).port}${TEST}`
    await waitUntilOffline(page, url)

    const file = (name: string) => join(directory, 'test', name)
    const replace = async (name: string, from: string | RegExp, to: string) => {
      const before = await readFile(file(name), 'utf8')
      const after = before.replace(from, to)
      expect(after).not.toBe(before)
      await writeFile(file(name), after)
    }
    await replace('index.html', '<title>记账 测试版</title>', '<title>新版本</title>')
    await replace('sw.js', /(url:"index\.html",revision:")[^"]+/, '$1new')

    await page.reload()
    await expect(page.getByText('有新版本')).toBeVisible()
    await expect(page).toHaveTitle('记账 测试版')
    await page.getByRole('button', { name: '点此更新' }).click()
    await expect(page).toHaveTitle('新版本')
  } finally {
    server.closeAllConnections()
    server.close()
    await rm(directory, { recursive: true, force: true })
  }
})
