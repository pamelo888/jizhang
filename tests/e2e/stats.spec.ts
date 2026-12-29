import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'

const amountInput = (page: Page) => page.getByLabel('金额', { exact: true })
const save = async (page: Page) => {
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: '记账', exact: true })).toBeVisible()
}

async function spend(page: Page, amount: string, category: string, { trip = '', note = '' } = {}) {
  await page.goto(`${TEST}#/new`)
  await amountInput(page).fill(amount)
  await page.getByRole('button', { name: category, exact: true }).click()
  if (trip) {
    const outing = page.getByRole('switch', { name: /出去玩/ })
    if (!await outing.isChecked()) await outing.click()
    await page.getByLabel('出行名称').fill(trip)
  }
  await page.getByLabel('备注').fill(note)
  await save(page)
}

test.beforeEach(({ page }) => setUp(page))

test('你来验证：吃 + 本月的合计等于统计；槟城旅行共 RM110', async ({ page }) => {
  await spend(page, '12.00', '吃', { note: '鸡饭' })
  await spend(page, '60.00', '吃', { trip: '槟城旅行', note: '好料' })
  await spend(page, '20.00', '交通', { trip: '槟城旅行' })
  await spend(page, '30.00', '玩', { trip: '槟城旅行' })

  await page.goto(`${TEST}#/stats`)
  const categories = page.getByLabel('支出分类')
  await expect(categories.getByRole('link', { name: /吃/ })).toContainText('RM72.00')
  await expect(categories.getByRole('link', { name: /吃/ })).toContainText('59%')
  await expect(page.locator('dl.month')).toContainText('RM122.00')

  await page.goto(`${TEST}#/records`)
  await page.getByRole('button', { name: '筛选' }).click()
  await page.getByRole('button', { name: '本月', exact: true }).click()
  await page.getByLabel('分类').selectOption({ label: '吃' })
  await expect(page.getByRole('status').filter({ hasText: '共' })).toContainText('共 2 笔支出 RM72.00 · 收入 RM0.00')
  await expect(page.getByRole('button', { name: '筛选 3' })).toBeVisible()

  // 看完一笔返回，条件还在；再点导航的「明细」就清掉。
  await page.getByRole('link', { name: /好料/ }).click()
  await page.getByRole('button', { name: '返回' }).click()
  await expect(page.getByText('共 2 笔')).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: '明细' }).click()
  await expect(page.getByText('共 2 笔')).toHaveCount(0)

  await page.goto(`${TEST}#/stats`)
  await categories.getByRole('link', { name: /吃/ }).click()
  await expect(page.getByText('共 2 笔')).toBeVisible()
  await page.goto(`${TEST}#/stats`)
  await page.getByLabel('出行花费').getByRole('link', { name: /槟城旅行/ }).click()
  await expect(page.getByLabel('整趟花费')).toContainText('RM110.00')
})

test('搜索：边打边找，没有结果时有说明，可以清除', async ({ page }) => {
  await spend(page, '8.00', '吃', { note: '椰浆饭' })
  await spend(page, '5.00', '交通')
  await page.goto(`${TEST}#/records`)
  await page.getByLabel('搜索').pressSequentially('椰浆')
  await expect(page.getByLabel('搜索')).toHaveValue('椰浆')
  await expect(page.getByText('共 1 笔')).toBeVisible()
  await page.getByLabel('搜索').fill('没有这个')
  await expect(page.getByText('没有符合的记录。')).toBeVisible()
  await page.getByRole('button', { name: '清除条件' }).click()
  await expect(page.getByLabel('搜索')).toHaveValue('')
  await expect(page.getByRole('main').getByRole('link', { name: /交通/ })).toBeVisible()
})

test('换月份：不能看未来，点图里的月份会跳过去，隐藏金额也有效', async ({ page }) => {
  await spend(page, '40.00', '吃')
  await page.goto(`${TEST}#/stats`)
  await expect(page.getByRole('button', { name: '下个月' })).toBeDisabled()
  await page.getByRole('button', { name: '上个月' }).click()
  await expect(page.getByText('这个月还没有支出。')).toBeVisible()
  const bars = page.getByLabel('每月变化').getByRole('button')
  await expect(bars).toHaveCount(6)
  await bars.last().click()
  await expect(page.getByLabel('支出分类').getByRole('link', { name: /吃/ })).toContainText('RM40.00')
  await page.getByText('看数字').click()
  await expect(page.getByRole('row').nth(1)).toContainText('RM40.00')
  await page.goto(`${TEST}#/`)
  await page.getByRole('button', { name: '隐藏金额' }).click()
  await page.goto(`${TEST}#/stats`)
  await expect(page.getByLabel('支出分类')).toContainText('••••')
  await expect(page.getByRole('main')).not.toContainText('40')
})

test('1 万条记录时，首页、筛选和统计都在 1 秒内显示', async ({ page }) => {
  await spend(page, '1.00', '吃')
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('jizhang-ledger-test')
    request.onsuccess = () => {
      const store = request.result.transaction('transactions', 'readwrite').objectStore('transactions')
      const all = store.getAll()
      all.onsuccess = () => {
        const sample = all.result[0]
        const start = Date.parse('2023-01-01')
        for (let i = 0; i < 10_000; i++) {
          const date = new Date(start + (i % 1400) * 86_400_000).toISOString().slice(0, 10)
          store.add({ ...sample, id: `bulk-${i}`, date, note: `第${i}笔`, amountSen: 100 + i })
        }
      }
      store.transaction.oncomplete = () => { request.result.close(); resolve() }
      store.transaction.onerror = () => reject(store.transaction.error)
    }
  }))
  const timed = async (work: () => Promise<void>) => {
    const start = Date.now()
    await work()
    return Date.now() - start
  }
  await page.goto('about:blank')
  await page.goto(`${TEST}#/settings`)
  await expect(page.getByRole('heading', { name: '设置' })).toBeVisible()
  const times = {
    首页: await timed(async () => {
      await page.goto(`${TEST}#/`)
      await expect(page.getByText('最近记录')).toBeVisible()
    }),
    明细: await timed(async () => {
      await page.goto(`${TEST}#/records`)
      await expect(page.locator('.row').first()).toBeVisible()
    }),
    筛选: await timed(async () => {
      await page.getByLabel('搜索').fill('第9999笔')
      await expect(page.getByText('共 1 笔')).toBeVisible()
    }),
    统计: await timed(async () => {
      await page.goto(`${TEST}#/stats`)
      await expect(page.getByLabel('每月变化')).toBeVisible()
    }),
  }
  console.log(JSON.stringify(times))
  for (const [name, time] of Object.entries(times)) expect(time, name).toBeLessThan(1000)
})
