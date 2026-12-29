import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'

const open = async (page: Page, path: string) => {
  // 只换 # 后面的部分，不会重新载入。
  await page.evaluate((hash) => { location.hash = hash }, `#/${path}`)
}
const amount = (page: Page) => page.getByLabel('金额', { exact: true })
const save = (page: Page) => page.getByRole('button', { name: '保存', exact: true }).click()
const home = (page: Page) => expect(page.getByRole('heading', { name: '记账', exact: true })).toBeVisible()
const total = (page: Page) => page.getByLabel('可支配总额', { exact: true })

for (const network of ['没有网络', '有讯号但连不上'] as const) {
  test(`${network}：重新打开后，每一种保存都马上完成`, async ({ page, context }) => {
    await setUp(page)
    await page.goto(`${TEST}#/settings`)
    await expect(page.getByText('已准备好，断网也能打开')).toBeVisible()
    if (network === '没有网络') await context.setOffline(true)
    // 请求送出去了，但永远等不到回应。
    else await context.route('**/*', () => {})
    await page.reload()
    // 都不用等：比提示「正在保存」的时间还短。
    page.setDefaultTimeout(2_000)
    const quick = expect.configure({ timeout: 1_500 })

    await open(page, '')
    await open(page, 'new')
    await amount(page).fill('10.00')
    await page.getByRole('button', { name: '吃', exact: true }).click()
    await save(page)
    await quick(total(page)).toContainText('RM200.00')

    await open(page, 'new')
    await page.getByRole('tab', { name: '转账' }).click()
    await amount(page).fill('5.00')
    await page.getByRole('group', { name: '转到哪里' }).getByRole('button', { name: '现金', exact: true }).click()
    await save(page)
    await home(page)

    await open(page, 'new')
    await page.getByRole('tab', { name: '欠款' }).click()
    await page.getByRole('button', { name: '我欠朋友', exact: true }).click()
    await amount(page).fill('20.00')
    await page.getByLabel('朋友的名字').fill('小美')
    await save(page)
    await quick(total(page)).toContainText('RM220.00')
    await page.getByRole('link', { name: /我欠小美/ }).first().click()
    await page.getByRole('link', { name: '记还款' }).click()
    await save(page)
    await quick(page.getByRole('button', { name: '保存', exact: true })).toHaveCount(0)
    await open(page, '')
    await quick(total(page)).toContainText('RM200.00')

    await open(page, '')
    await page.getByRole('list', { name: '账户' }).getByRole('link', { name: /现金/ }).click()
    await page.getByRole('link', { name: '对账' }).click()
    await page.getByRole('textbox', { name: '实际余额' }).fill('90.00')
    await page.getByRole('button', { name: '对账', exact: true }).click()
    await page.getByRole('button', { name: '确认调整' }).click()
    await quick(page.locator('.total-amount')).toHaveText('RM90.00')
    await quick(page.getByRole('heading', { name: '现金', exact: true })).toBeVisible()

    await open(page, 'budget')
    await page.getByRole('link', { name: '设置吃的预算' }).click()
    await page.getByLabel('每周的额度').fill('100.00')
    await page.getByRole('button', { name: '保存' }).click()
    await quick(page.getByText('RM10.00 / RM100.00')).toBeVisible()

    await open(page, 'accounts/new')
    await page.getByLabel('名称').fill('ShopeePay')
    await page.getByRole('button', { name: '保存' }).click()
    await open(page, 'accounts')
    await quick(page.getByText('ShopeePay')).toBeVisible()

    await open(page, 'categories/new')
    await page.getByLabel('名称').fill('宠物')
    await page.getByRole('button', { name: '保存' }).click()
    await open(page, 'categories')
    await quick(page.getByText('宠物')).toBeVisible()

    await open(page, 'settings')
    await page.getByRole('switch', { name: /打开 App 直接记一笔/ }).click()
    await quick(page.getByRole('switch', { name: /打开 App 直接记一笔/ })).not.toBeChecked()
    await open(page, 'theme')
    await page.getByRole('radio', { name: '手帐' }).check()
    await open(page, '')
    await page.getByRole('button', { name: '隐藏金额' }).click()
    await quick(total(page)).toContainText('••••')
  })
}

test('浏览器迟迟没有回到上一页时，保存后也会离开表单', async ({ page }) => {
  await setUp(page)
  await page.evaluate(() => { history.go = () => {}; history.back = () => {} })
  await open(page, 'new')
  await amount(page).fill('10.00')
  await page.getByRole('button', { name: '吃', exact: true }).click()
  await save(page)
  await expect(total(page)).toContainText('RM200.00')
})

test('存得太慢时会说出来，存好后照常完成', async ({ page }) => {
  await setUp(page)
  await open(page, 'new')
  await amount(page).fill('10.00')
  await page.getByRole('button', { name: '吃', exact: true }).click()
  // 另一边占住数据库，让这次保存一直等。
  await page.evaluate(() => new Promise<void>((resolve) => {
    const request = indexedDB.open('jizhang-ledger-test')
    request.onsuccess = () => {
      const store = request.result.transaction('transactions', 'readwrite').objectStore('transactions')
      const until = Date.now() + 9_500
      const hold = () => { if (Date.now() < until) store.count().onsuccess = hold; else request.result.close() }
      hold()
      resolve()
    }
  }))
  await save(page)
  await expect(page.getByText('正在保存，请稍等…')).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: '还没存好' })).toBeVisible({ timeout: 10_000 })
  await expect(total(page)).toContainText('RM200.00', { timeout: 10_000 })
})

test('一直存不进去时说明没有存，内容还在，放开后能再存', async ({ page }) => {
  await setUp(page)
  await open(page, 'new')
  await amount(page).fill('10.00')
  await page.getByRole('button', { name: '吃', exact: true }).click()
  await page.evaluate(() => new Promise<void>((resolve) => {
    const request = indexedDB.open('jizhang-ledger-test')
    request.onsuccess = () => {
      const store = request.result.transaction('transactions', 'readwrite').objectStore('transactions')
      const hold = () => { if (!(window as { release?: boolean }).release) store.count().onsuccess = hold; else request.result.close() }
      hold()
      resolve()
    }
  }))
  await save(page)
  await expect(page.getByRole('alert').filter({ hasText: '没有存进去（停在「等待账本」）' })).toBeVisible({ timeout: 20_000 })
  await expect(amount(page)).toHaveValue('10.00')
  await page.evaluate(() => { (window as { release?: boolean }).release = true })
  await save(page)
  await expect(total(page)).toContainText('RM200.00')
})

test('在背景的页面不读账本，回来时才更新', async ({ page, context }) => {
  await setUp(page)
  const setVisibility = (state: string) => page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)
  await setVisibility('hidden')
  const other = await context.newPage()
  await other.goto(`${TEST}#/new`)
  await amount(other).fill('10.00')
  await other.getByRole('button', { name: '吃', exact: true }).click()
  await save(other)
  await expect(total(other)).toContainText('RM200.00')
  await page.waitForTimeout(500)
  await expect(total(page)).toContainText('RM210.00')
  await setVisibility('visible')
  await expect(total(page)).toContainText('RM200.00')
})

test('另一个页面读账本读到一半被手机暂停时，这边照样马上存好', async ({ page, context }) => {
  await setUp(page)
  const other = await context.newPage()
  // 下一次读整本账时停在一半，等着被暂停。
  await other.addInitScript(() => {
    const state = window as { holdNext?: boolean; holding?: boolean }
    const start = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...args) {
      const transaction = start.apply(this, args)
      if (state.holdNext && transaction.mode === 'readonly' && transaction.objectStoreNames.length > 5) {
        state.holdNext = false
        state.holding = true
        const store = transaction.objectStore('transactions')
        const hold = () => { if (state.holding) store.count().onsuccess = hold }
        hold()
      }
      return transaction
    }
  })
  await other.goto(`${TEST}#/settings`)
  await expect(other.getByText('版本', { exact: true })).toBeVisible()
  await other.evaluate(() => { (window as { holdNext?: boolean }).holdNext = true })

  const spend = async (sen: string) => {
    await open(page, 'new')
    await amount(page).fill(sen)
    await page.getByRole('button', { name: '吃', exact: true }).click()
    await save(page)
  }
  await spend('10.00')
  await expect(total(page)).toContainText('RM200.00')
  await other.waitForFunction(() => (window as { holding?: boolean }).holding)
  // Playwright 里的页面不会真的被暂停，所以只送出浏览器在暂停前发的通知。
  await other.evaluate(() => { document.dispatchEvent(new Event('freeze')) })

  await spend('5.00')
  await expect(total(page)).toContainText('RM195.00', { timeout: 1_500 })

  // 放弃读取的页面会重新读，看到最新的账。
  await open(other, '')
  await expect(total(other)).toContainText('RM195.00')
})
