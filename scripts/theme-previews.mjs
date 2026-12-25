// 重新拍「更换风格」页的小样。改了风格的样子后：先 npm run build:site -- --production=current，再运行这个，然后重新构建。
// 用法：CHROMIUM_PATH=/路径 node scripts/theme-previews.mjs
import { readdirSync, readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { serveSite } from './serve-site.mjs'

const ids = [...readFileSync('src/themes/themes.ts', 'utf8').matchAll(/^\s+id: '(\w+)'/gm)].map((match) => match[1])
const server = await serveSite('site', 0)
const url = `http://localhost:${server.address().port}/jizhang/`
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 390, height: 585 } })

const save = async () => {
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByRole('heading', { name: /^(记账|预算)$/ }).waitFor()
}

await page.goto(url)
for (const [name, balance] of [['TNG', '160'], ['Maybank', '320.50'], ['现金', '100']]) {
  await page.getByLabel(`${name}余额`, { exact: true }).fill(balance)
}
await page.getByRole('button', { name: '开始记账' }).click()
await page.goto(`${url}#/budget/cycle`)
await page.getByRole('textbox', { name: /^吃/ }).fill('100')
await page.getByRole('textbox', { name: /^玩/ }).fill('100')
await save()
for (const [amount, category] of [['38', '吃'], ['25', '玩']]) {
  await page.goto(`${url}#/new`)
  await page.getByLabel('金额', { exact: true }).fill(amount)
  await page.getByRole('button', { name: category, exact: true }).click()
  await save()
}

for (const id of ids) {
  await page.evaluate((theme) => localStorage.setItem('jizhang-ledger-theme', theme), id)
  await page.goto(`${url}#/settings`)
  await page.reload()
  // 等设置页出来再去首页，不然会当成刚打开 App，直接进入记一笔。
  await page.getByRole('heading', { name: '设置', exact: true }).waitFor()
  await page.goto(`${url}#/`)
  await page.getByLabel('可支配总额', { exact: true }).waitFor()
  await page.addStyleTag({ content: '.nav, .toast-area, .notice { display: none !important; }' })
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `src/themes/previews/${id}.jpg`, type: 'jpeg', quality: 80 })
}
await browser.close()
server.close()
console.log(readdirSync('src/themes/previews').join(' '))
