import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'

const CODE = `https://script.google.com/macros/s/${'AKfycb'.padEnd(60, 'x')}/exec`

/** 假的备份脚本。真的脚本会先转到另一个网址才回复，这里直接给出最后的回复。 */
async function fakeScript(page: Page) {
  const saved: string[] = []
  let working = true
  await page.context().route(CODE, async (route) => {
    if (!working) return route.fulfill({ status: 200, contentType: 'text/html', body: '<html>出错</html>' })
    const { date, file } = JSON.parse(route.request().postData()!)
    saved.push(file)
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json',
      body: JSON.stringify({ ok: true, saved: `记账测试备份-${date}.json` }),
    })
  })
  return { saved, setWorking: (value: boolean) => { working = value } }
}

async function connect(page: Page) {
  await page.goto(`${TEST}#/drive`)
  await page.getByLabel('连接码').fill(CODE)
  await page.getByRole('button', { name: '连接并备份' }).click()
  await expect(page.getByText('全部已备份')).toBeVisible()
}

async function eat(page: Page, amount: string) {
  await page.goto(`${TEST}#/new`)
  await page.getByLabel('金额', { exact: true }).fill(amount)
  await page.getByRole('button', { name: '吃', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: '记账' })).toBeVisible()
}

const amounts = (file: string) =>
  JSON.parse(file).data.transactions.map((t: { amountSen: number }) => t.amountSen).sort()

test.beforeEach(({ page }) => setUp(page))

test('记账后约半分钟自动备份，断网时等恢复后补传', async ({ page, context }) => {
  const script = await fakeScript(page)
  await connect(page)
  expect(script.saved).toHaveLength(1)

  await page.clock.install()
  await eat(page, '12.50')
  // 画面更新后才开始算那半分钟，太早拨快时钟会少算。
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM197.50')
  await page.clock.runFor(20_000)
  expect(script.saved).toHaveLength(1)
  await page.clock.runFor(15_000)
  await expect.poll(() => script.saved.length).toBe(2)
  expect(amounts(script.saved[1]!)).toEqual([1250])

  await context.setOffline(true)
  await eat(page, '8.00')
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM189.50')
  await page.clock.runFor(120_000)
  expect(script.saved).toHaveLength(2)
  await context.setOffline(false)
  await expect.poll(() => script.saved.length).toBe(3)
  expect(amounts(script.saved[2]!)).toEqual([1250, 800])

  // 从 Drive 下载的文件能恢复。
  await page.goto(`${TEST}#/backup`)
  await page.getByLabel('选择备份文件').setInputFiles({
    name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(script.saved[1]!),
  })
  await page.getByRole('button', { name: '确认覆盖' }).click()
  await expect(page.getByLabel('可支配总额', { exact: true })).toContainText('RM197.50')
})

test('失败时不会显示成功，下次打开 App 会补传', async ({ page }) => {
  const script = await fakeScript(page)
  await connect(page)
  script.setWorking(false)
  await eat(page, '12.50')
  await page.goto(`${TEST}#/drive`)
  await page.getByRole('button', { name: '现在备份' }).click()
  await expect(page.getByRole('alert')).toContainText('备份脚本')
  await expect(page.getByText('上次没有成功，会自动再试')).toBeVisible()
  await expect(page.getByText('全部已备份')).toHaveCount(0)

  script.setWorking(true)
  await page.reload()
  await expect(page.getByText('全部已备份')).toBeVisible()
  expect(amounts(script.saved.at(-1)!)).toEqual([1250])
})

test('连接失败不会记住连接码', async ({ page }) => {
  const script = await fakeScript(page)
  script.setWorking(false)
  await page.goto(`${TEST}#/drive`)
  await page.getByLabel('连接码').fill('随便写的')
  await page.getByRole('button', { name: '连接并备份' }).click()
  await expect(page.getByRole('alert')).toContainText('连接码不对')
  await page.getByLabel('连接码').fill(CODE)
  await page.getByRole('button', { name: '连接并备份' }).click()
  await expect(page.getByRole('alert')).toContainText('备份脚本')
  await page.reload()
  await expect(page.getByRole('button', { name: '连接并备份' })).toBeVisible()
})
