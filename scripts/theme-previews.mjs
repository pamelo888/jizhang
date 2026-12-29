// 重新拍「更换风格」页的小样，中文和英文各一套。改了风格的样子后：先 npm run build:site -- --production=current，再运行这个，然后重新构建。
// 用法：CHROMIUM_PATH=/路径 node scripts/theme-previews.mjs
import { readdirSync, readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { serveSite } from './serve-site.mjs'

const ids = [...readFileSync('src/themes/themes.ts', 'utf8').matchAll(/^\s+id: '(\w+)'/gm)].map((match) => match[1])
const server = await serveSite('site', 0)
const url = `http://localhost:${server.address().port}/jizhang/`
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })

const LANGUAGES = {
  zh: {
    folder: 'src/themes/previews', cash: '现金', eat: '吃', play: '玩', balance: (name) => `${name}余额`, start: '开始记账', save: '保存',
    amount: '金额', limit: /的额度/, total: '可支配总额', settings: '设置', saved: /^(记账|预算)$/,
  },
  en: {
    folder: 'src/themes/previews/en', cash: 'Cash', eat: 'Food', play: 'Fun', balance: (name) => `${name} balance`, start: 'Start', save: 'Save',
    amount: 'Amount', limit: /^Amount per/, total: 'Available to spend', settings: 'Settings', saved: /^(Jizhang|Budget)$/,
  },
}

for (const [language, words] of Object.entries(LANGUAGES)) {
  const context = await browser.newContext({ viewport: { width: 390, height: 585 }, locale: language === 'zh' ? 'zh-CN' : 'en-US' })
  const page = await context.newPage()
  const save = async () => {
    await page.getByRole('button', { name: words.save, exact: true }).click()
    await page.getByRole('heading', { name: words.saved }).waitFor()
  }

  await page.goto(url)
  for (const [name, balance] of [['TNG', '160.00'], ['Maybank', '320.50'], [words.cash, '100.00']]) {
    await page.getByLabel(words.balance(name), { exact: true }).fill(balance)
  }
  await page.getByRole('button', { name: words.start }).click()
  await page.getByLabel(words.total, { exact: true }).waitFor()
  for (const scope of ['eat', 'play']) {
    await page.goto(`${url}#/budget/${scope}/edit`)
    await page.getByLabel(words.limit).fill('100.00')
    await save()
  }
  for (const [amount, category] of [['38.00', words.eat], ['25.00', words.play]]) {
    await page.goto(`${url}#/new`)
    await page.getByLabel(words.amount, { exact: true }).fill(amount)
    await page.getByRole('button', { name: category, exact: true }).click()
    await save()
  }

  for (const id of ids) {
    await page.evaluate((theme) => localStorage.setItem('jizhang-ledger-theme', theme), id)
    await page.goto(`${url}#/settings`)
    await page.reload()
    // 等设置页出来再去首页，不然会当成刚打开 App，直接进入记一笔。
    await page.getByRole('heading', { name: words.settings, exact: true }).waitFor()
    await page.goto(`${url}#/`)
    await page.getByLabel(words.total, { exact: true }).waitFor()
    await page.addStyleTag({ content: '.nav, .toast-area, .notice { display: none !important; }' })
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `${words.folder}/${id}.jpg`, type: 'jpeg', quality: 80 })
  }
}
await browser.close()
server.close()
console.log(readdirSync('src/themes/previews', { recursive: true }).join(' '))
