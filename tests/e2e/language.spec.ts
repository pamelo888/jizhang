import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'

/** 中文字和中文标点。 */
const CHINESE = /[\p{Script=Han}，。、；：？！（）「」]/u
const DAY_MS = 86_400_000

const dayAgo = (days: number) => new Date(Date.now() + 8 * 3_600_000 - days * DAY_MS).toISOString().slice(0, 10)

/** 一本什么都有的账，自己打的名字都用英文，这样画面上出现的中文就一定是漏了翻译。 */
function fullLedger(): string {
  const now = Date.now()
  const stamps = { createdAt: now - 40 * DAY_MS, updatedAt: now }
  const account = (id: string, name: string, currency: string, sortOrder: number, more = {}) => ({
    id, name, currency, openingBalanceSen: 200000, openingDate: dayAgo(60), includeInDisposable: true, archivedAt: null,
    color: '#1f6fb5', icon: '', sortOrder, ...stamps, ...more,
  })
  const category = (id: string, kind: string, name: string, icon: string, sortOrder: number, systemKey: string | null = null) => ({
    id, kind, name, systemKey, archivedAt: null, color: '#e07a3f', icon, sortOrder, ...stamps,
  })
  const record = (id: string, type: string, amountSen: number, days: number, more = {}) => ({
    id, type, amountSen, currency: 'MYR', counterSen: null, date: dayAgo(days), accountId: 'cash', toAccountId: null, categoryId: null,
    isOuting: false, tripId: null, personId: null, splitExpenseId: null, forgivenAt: null, originalTransactionId: null,
    parentTransferId: null, note: '', photoIds: [], deletedAt: null, ...stamps, createdAt: now - days * DAY_MS, ...more,
  })
  const data = {
    accounts: [
      account('cash', 'Cash', 'MYR', 0), account('tng', 'TNG eWallet', 'MYR', 1), account('ntd', 'Taipei cash', 'TWD', 2),
      account('save', 'Savings', 'MYR', 3, { includeInDisposable: false }), account('bank', 'Maybank', 'MYR', 4),
      account('old', 'Old card', 'MYR', 5, { archivedAt: now, openingBalanceSen: 0 }),
    ],
    // 预设分类在账本里永远是中文。
    categories: [
      category('expense-eat', 'expense', '吃', '🍜', 0, 'eat'), category('expense-transport', 'expense', '交通', '🚌', 1),
      category('expense-shopping', 'expense', '购物', '🛍️', 2), category('expense-bills', 'expense', '账单', '🧾', 3),
      category('expense-play', 'expense', '玩', '🎡', 4, 'play'), category('expense-medical', 'expense', '医疗', '💊', 5),
      category('expense-fee', 'expense', '手续费', '🏧', 6, 'fee'), category('expense-other', 'expense', '其他', '📦', 7),
      category('income-allowance', 'income', '零花钱', '👛', 100), category('income-salary', 'income', '工资', '💼', 101),
      category('income-bonus', 'income', '奖金', '🎁', 102), category('income-other', 'income', '其他', '📦', 103),
    ],
    transactions: [
      record('eat', 'expense', 9000, 0, { categoryId: 'expense-eat', note: 'Nasi lemak' }),
      record('shirt', 'expense', 12000, 1, { categoryId: 'expense-shopping' }),
      record('back', 'refund', 3000, 0, { originalTransactionId: 'shirt' }),
      record('trip', 'expense', 45000, 2, { categoryId: 'expense-play', isOuting: true, tripId: 'penang' }),
      record('taipei', 'expense', 32000, 2, { categoryId: 'expense-eat', accountId: 'ntd', currency: 'TWD', isOuting: true, tripId: 'penang' }),
      record('pay', 'income', 50000, 3, { categoryId: 'income-allowance' }),
      record('move', 'transfer', 10000, 3, { toAccountId: 'ntd', counterSen: 70000 }),
      record('fee', 'expense', 100, 3, { categoryId: 'expense-fee', parentTransferId: 'move' }),
      record('fix', 'adjustment', -500, 20, { accountId: 'tng' }),
      record('lent', 'lend', 5000, 12, { personId: 'ming' }),
      record('part', 'repay', 2000, 1, { originalTransactionId: 'lent' }),
      record('owe', 'borrow', 4000, 1, { personId: 'ming' }),
      record('lunch', 'expense', 1500, 1, { categoryId: 'expense-eat', accountId: null, personId: 'ming', note: 'Lunch' }),
      record('done', 'lend', 1000, 5, { personId: 'ming', forgivenAt: now }),
      record('split', 'lend', 2500, 0, { personId: 'ming', splitExpenseId: 'eat' }),
      record('gone', 'expense', 700, 1, { categoryId: 'expense-transport', deletedAt: now }),
      record('last', 'expense', 20000, 35, { categoryId: 'expense-bills' }),
    ],
    people: [{ id: 'ming', name: 'Ming', ...stamps }],
    trips: [{ id: 'penang', name: 'Penang trip', ...stamps }],
    budgetCycles: [
      { id: 'c1', currency: 'MYR', scope: 'eat', kind: 'week', startDay: 1, effectiveFrom: dayAgo(30) },
      { id: 'c2', currency: 'MYR', scope: 'play', kind: 'month', startDay: 1, effectiveFrom: dayAgo(30) },
    ],
    budgets: [
      { id: 'b1', currency: 'MYR', scope: 'eat', effectiveFrom: dayAgo(30), baseSen: 10000 },
      { id: 'b2', currency: 'MYR', scope: 'play', effectiveFrom: dayAgo(30), baseSen: 20000 },
    ],
    settings: {
      id: 'main', mainCurrency: 'MYR', lastExpenseAccountId: 'cash', lastIncomeAccountId: null, hideAmounts: false,
      openToEntry: false, lastBackupAt: null, backupSnoozedUntil: null, lastChangeAt: now,
    },
  }
  const checksum = createHash('sha256').update(JSON.stringify(data)).digest('hex')
  return JSON.stringify({ app: 'jizhang', format: 4, channel: 'production', exportedAt: now - 9 * DAY_MS, checksum, data })
}

/** 画面上（包括读屏软件会念的）没有中文，也没有超出屏幕或被切掉的字。`lang="zh…"` 的是故意留的。 */
async function checkEnglish(page: Page, where: string) {
  const found = await page.evaluate(() => {
    const texts: string[] = []
    const walk = (element: Element) => {
      if (element.getAttribute('lang')?.startsWith('zh') && element !== document.documentElement) return
      for (const name of ['aria-label', 'placeholder', 'title', 'alt', 'label']) texts.push(element.getAttribute(name) ?? '')
      for (const child of element.childNodes) {
        if (child instanceof Element) walk(child)
        else if (child.nodeType === Node.TEXT_NODE) texts.push(child.textContent ?? '')
      }
    }
    walk(document.body)
    const cut = [...document.querySelectorAll('button, .button, .nav-item, dt, dd, h1, h2, .bar-label, .budget-left, .card')]
      .filter((e) => e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 1).map((e) => `cut: ${e.textContent}`)
    const boxes = [...document.querySelectorAll('.total > *, .total strong, .add-item a')].map((e) => {
      const range = document.createRange()
      range.selectNodeContents(e)
      const { left, right, top, bottom, height } = e.matches('a') ? e.getBoundingClientRect() : range.getBoundingClientRect()
      const blank = e.matches('a') ? 0 : height * 0.15 // 文字上下的行高空白不算
      return { text: e.textContent, box: { left, right, top: top + blank, bottom: bottom - blank } }
    })
    const link = boxes.find(({ text }) => /account/i.test(text))
    if (link) {
      cut.push(...boxes.filter((b) => b !== link && b.box.left < link.box.right && b.box.right > link.box.left
        && b.box.top < link.box.bottom && b.box.bottom > link.box.top).map((b) => `covered: ${b.text}`))
    }
    return { texts, cut, wide: document.documentElement.scrollWidth - innerWidth }
  })
  expect.soft(found.texts.filter((text) => CHINESE.test(text)), where).toEqual([])
  expect.soft(found.cut, where).toEqual([])
  expect.soft(found.wide, where).toBeLessThanOrEqual(0)
}

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first().click()

async function openFull(page: Page) {
  await page.goto(TEST)
  await press(page, 'I have a backup file to restore')
  await checkEnglish(page, 'restore')
  await page.getByLabel('Choose a backup file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(fullLedger()) })
  await expect(page.getByText('This backup is from the main version')).toBeVisible()
  await checkEnglish(page, 'restore summary')
  await press(page, 'Restore this backup')
  await expect(page.getByLabel('Available to spend', { exact: true })).toBeVisible()
}

test.describe('手机是英文', () => {
  test.use({ locale: 'en-MY' })

  test('第一次打开就是英文，可以换成中文，账户名字跟着换', async ({ page }) => {
    await page.goto(TEST)
    await expect(page.getByRole('heading', { name: 'How much money do you have now?' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page).toHaveTitle('Jizhang (test)')
    await expect(page.getByLabel('Name of account 3')).toHaveValue('Cash')
    await checkEnglish(page, 'setup')
    await press(page, '中文')
    await expect(page.getByLabel('第 3 个账户的名称')).toHaveValue('现金')
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')

    // 填过的内容不能因为换语言被改掉。
    await page.getByLabel('现金余额', { exact: true }).fill('100.00')
    await press(page, 'English')
    await expect(page.getByLabel('Name of account 3')).toHaveValue('现金')
    await expect(page.getByLabel('现金 balance', { exact: true })).toHaveValue('100.00')
    await press(page, 'Start')
    await expect(page.getByLabel('Available to spend', { exact: true })).toContainText('RM100.00')
    await page.reload()
    await expect(page.getByRole('tab', { name: 'Expense' })).toBeVisible()
  })

  test('更新前就在记账的人，更新后还是中文', async ({ page }) => {
    await openFull(page)
    // 回到有这个功能之前的样子：有账本，但没有存过语言。
    await page.evaluate(() => localStorage.removeItem('jizhang-ledger-test-language'))
    await page.reload()
    await expect(page.getByLabel('可支配总额', { exact: true })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await page.reload()
    await expect(page.getByLabel('可支配总额', { exact: true })).toBeVisible()
  })

  test('每一页都是英文，没有漏出中文，窄的手机也放得下', async ({ page }, info) => {
    test.slow()
    if (info.project.name === '安卓手机') await page.setViewportSize({ width: 360, height: 740 })
    await openFull(page)
    const pages = [
      '', 'records', 'records/eat', 'records/back', 'records/move', 'records/fix', 'records/lent', 'records/part', 'records/lunch',
      'records/done', 'records/trip', 'records/taipei', 'records/none', 'records/eat/edit', 'records/pay/edit', 'records/move/edit',
      'records/back/edit', 'records/lent/edit', 'records/part/edit', 'records/shirt/refund', 'records/lent/repay', 'records/owe/repay',
      'debts', 'people', 'album', 'album?show=all', 'new', 'new?type=debt', 'accounts', 'accounts/new', 'accounts/cash', 'accounts/old',
      'accounts/cash/edit', 'accounts/tng/reconcile', 'accounts/none', 'budget', 'budget/eat', 'budget/play', 'budget/eat/edit',
      'budget/play/edit', 'stats', 'stats?currency=TWD', 'settings', 'currency', 'theme', 'categories', 'categories/new',
      'categories/new?kind=income', 'categories/expense-eat', 'categories/expense-transport', 'trips', 'trips/penang', 'backup', 'drive', 'trash',
    ]
    for (const path of pages) {
      await page.goto(`${TEST}#/${path}`)
      await expect(page.locator('main :is(h1, [role="tablist"])').first()).toBeVisible()
      await checkEnglish(page, path)
    }

    // 要点开才看得到的内容。
    const at = async (path: string) => page.goto(`${TEST}#/${path}`)
    await at('records')
    await press(page, 'Filter')
    await press(page, 'This month')
    await checkEnglish(page, 'filters')
    await at('stats')
    await page.getByText('Show numbers').click()
    await checkEnglish(page, 'trend numbers')
    await at('debts')
    await press(page, /^Show \d+ settled/)
    await checkEnglish(page, 'settled debts')
    await at('accounts')
    await press(page, 'Reorder')
    await checkEnglish(page, 'reorder')
    await at('currency')
    await press(page, 'NT$ Taiwan dollar')
    await checkEnglish(page, 'change currency')
    await at('budget/eat/edit')
    await press(page, 'Monthly')
    await checkEnglish(page, 'budget monthly')
    await press(page, 'Turn off this budget')
    await checkEnglish(page, 'budget off')
    await at('records/eat')
    await press(page, 'Delete')
    await checkEnglish(page, 'delete')
    await at('trash')
    await press(page, 'Delete forever')
    await checkEnglish(page, 'delete forever')
    await at('accounts/tng/reconcile')
    await page.getByLabel('Actual balance', { exact: true }).fill('10.00')
    await press(page, 'Check balance')
    await expect(page.getByRole('button', { name: 'Confirm adjustment' })).toBeVisible()
    await checkEnglish(page, 'reconcile')

    // 记一笔：各种选项、提醒和错误。
    await at('new')
    await press(page, 'Save')
    await expect(page.getByRole('alert')).toHaveText('Please enter an amount')
    await page.getByLabel('Amount', { exact: true }).fill('99999.00')
    await press(page, 'Save')
    await expect(page.getByRole('alert')).toHaveText('Please choose a category')
    await press(page, 'Food')
    await page.getByLabel('Includes friends’ shares').check()
    await checkEnglish(page, 'split')
    await page.getByLabel('Includes friends’ shares').uncheck()
    await press(page, 'Fun')
    await press(page, 'A friend paid')
    await checkEnglish(page, 'paid by a friend')
    await page.getByRole('tab', { name: 'Transfer' }).click()
    await press(page, /^Taipei cash/)
    await checkEnglish(page, 'transfer')
    await page.getByRole('tab', { name: 'Debt' }).click()
    await press(page, 'I owe')
    await checkEnglish(page, 'debt')
    await page.getByRole('tab', { name: 'Income' }).click()
    await checkEnglish(page, 'income')
    await page.getByRole('tab', { name: 'Expense' }).click()
    await page.getByLabel('Amount', { exact: true }).fill('8.00')
    await press(page, 'Food')
    await press(page, 'Cash')
    await press(page, 'Save')
    await expect(page.getByText(/^Saved\. Cash balance: RM/)).toBeVisible()
    await checkEnglish(page, 'saved')
  })

  test('五种风格都放得下英文', async ({ page }, info) => {
    test.slow()
    if (info.project.name === '安卓手机') await page.setViewportSize({ width: 360, height: 740 })
    await openFull(page)
    for (const theme of ['paper', 'lucky', 'wallet', 'sky', 'journal']) {
      await page.evaluate((id) => localStorage.setItem('jizhang-ledger-test-theme', id), theme)
      for (const path of ['', 'budget', 'stats', 'new', 'records', 'settings']) {
        await page.goto(`${TEST}#/${path}`)
        await page.reload()
        await expect(page.locator('main :is(h1, [role="tablist"])').first()).toBeVisible()
        await checkEnglish(page, `${theme}/${path}`)
        if (process.env.SHOTS && info.project.name === '安卓手机') await page.screenshot({ path: `${process.env.SHOTS}/${theme}-${path || 'home'}.png`, fullPage: true })
      }
    }
  })
})

test('在设置里换语言：重新打开还在，自己打的名字和金额都不变，正式版不受影响', async ({ page, context }) => {
  await setUp(page)
  await page.goto(`${TEST}#/settings`)
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto(`${TEST}#/`)
  await expect(page.getByLabel('Available to spend', { exact: true })).toContainText('RM210.00')
  await expect(page.getByRole('link', { name: /现金.*100\.00/ })).toBeVisible()

  const production = await context.newPage()
  await production.goto('/jizhang/')
  await expect(production.getByRole('button', { name: '开始记账' })).toBeVisible()

  await page.goto(`${TEST}#/settings`)
  await page.getByRole('button', { name: '中文' }).click()
  await expect(page.getByRole('heading', { name: '设置', exact: true })).toBeVisible()
})
