import type { LedgerDB } from '../db/db'
import type { Account } from '../db/types'
import { CURRENCY_CODES, type Currency } from '../domain/currency'
import { checkRecordDate, todayInMalaysia } from '../domain/date'
import { accountBalances } from '../domain/ledger'
import { formatMoney, MAX_AMOUNT_SEN } from '../domain/money'
import { cleanName, ledgerWrite, rule } from './core'
import { t } from '../i18n/t'

export const ACCOUNT_COLORS = ['#1f6fb5', '#c98a00', '#2c7a55', '#7a5fd0', '#c2543f', '#2f7f92', '#6b7280']

export interface AccountInput {
  name: string
  openingBalanceSen: number
  openingDate: string
  includeInDisposable: boolean
  color: string
  /** 不填时，新账户用主要货币，旧账户不变。 */
  currency?: Currency
}

function checkOpening(input: Pick<AccountInput, 'openingBalanceSen' | 'openingDate'>, now: number) {
  rule(Number.isInteger(input.openingBalanceSen) && Math.abs(input.openingBalanceSen) <= MAX_AMOUNT_SEN, t('余额格式不对'))
  const date = checkRecordDate(input.openingDate, now)
  rule(date !== 'future', t('开始日期不能是未来'))
  rule(date === 'ok', t('请选择开始日期'))
}

async function checkNameFree(db: LedgerDB, name: string, ownId?: string) {
  const same = await db.accounts.where('name').equals(name).first()
  rule(!same || same.id === ownId, t(same?.archivedAt ? '已经有叫「{name}」的账户，已归档' : '已经有叫「{name}」的账户', { name }))
}

async function insert(db: LedgerDB, id: string, input: AccountInput, now: number) {
  const name = cleanName(input.name, t('账户@word'))
  checkOpening(input, now)
  await checkNameFree(db, name)
  const currency = input.currency ?? (await db.settings.get('main'))!.mainCurrency
  rule(CURRENCY_CODES.includes(currency), t('请选择货币'))
  const last = await db.accounts.orderBy('sortOrder').last()
  await db.accounts.add({
    id,
    name,
    currency,
    openingBalanceSen: input.openingBalanceSen,
    openingDate: input.openingDate,
    includeInDisposable: input.includeInDisposable,
    archivedAt: null,
    color: input.color,
    icon: '',
    sortOrder: (last?.sortOrder ?? -1) + 1,
    createdAt: now,
    updatedAt: now,
  })
}

export function createAccount(db: LedgerDB, id: string, input: AccountInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.accounts.get(id)) return
    await insert(db, id, input, now)
  })
}

/** 首次设置：选好主要货币，一次写入全部账户。 */
export function setUpAccounts(
  db: LedgerDB, inputs: Pick<AccountInput, 'name' | 'openingBalanceSen' | 'currency'>[], now = Date.now(),
  mainCurrency: Currency = 'MYR',
): Promise<void> {
  return ledgerWrite(db, now, async () => {
    rule(inputs.length > 0, t('至少要有一个账户'))
    // 另一个窗口已经设置过时，不重复建立。
    if ((await db.accounts.count()) > 0) return
    await db.settings.update('main', { mainCurrency })
    for (const [index, input] of inputs.entries()) {
      await insert(db, crypto.randomUUID(), {
        ...input,
        openingDate: todayInMalaysia(now),
        includeInDisposable: true,
        color: ACCOUNT_COLORS[index % ACCOUNT_COLORS.length]!,
      }, now)
    }
  })
}

/** 回收站里的记录也算，否则恢复后会找不到账户。 */
export async function accountHasRecords(db: LedgerDB, id: string): Promise<boolean> {
  const count = await db.transactions.where('accountId').equals(id).or('toAccountId').equals(id).count()
  return count > 0
}

export function updateAccount(db: LedgerDB, id: string, input: AccountInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const account = await db.accounts.get(id)
    rule(account, t('这个账户已经不存在'))
    const name = cleanName(input.name, t('账户@word'))
    await checkNameFree(db, name, id)
    const currency = input.currency ?? account.currency
    const openingChanged = currency !== account.currency ||
      input.openingBalanceSen !== account.openingBalanceSen || input.openingDate !== account.openingDate
    if (openingChanged) {
      rule(account.archivedAt === null, t('这个账户已归档，要先恢复才能改货币和余额'))
      checkOpening(input, now)
      rule(!(await accountHasRecords(db, id)), t('已经有记录的账户，不能改货币、初始余额和开始日期'))
    }
    const changes: Partial<Account> = {
      name,
      currency,
      openingBalanceSen: input.openingBalanceSen,
      openingDate: input.openingDate,
      includeInDisposable: input.includeInDisposable,
      color: input.color,
      updatedAt: now,
    }
    await db.accounts.update(id, changes)
  })
}

async function checkNotLast(db: LedgerDB, id: string) {
  const others = await db.accounts.filter((a) => a.id !== id && a.archivedAt === null).count()
  rule(others > 0, t('至少要保留一个账户'))
}

/** 余额为 0 才能归档，之后它的余额不会再变。 */
export function archiveAccount(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const account = await db.accounts.get(id)
    rule(account, t('这个账户已经不存在'))
    if (account.archivedAt !== null) return
    await checkNotLast(db, id)
    const balance = accountBalances([account], await db.transactions.toArray()).get(id)!
    rule(balance === 0, t('还有 {amount}，余额为 0 才能归档', { amount: formatMoney(balance, account.currency) }))
    await db.accounts.update(id, { archivedAt: now, updatedAt: now })
  })
}

export function restoreAccount(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    await db.accounts.update(id, { archivedAt: null, updatedAt: now })
  })
}

export function deleteAccount(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const account = await db.accounts.get(id)
    if (!account) return
    rule(!(await accountHasRecords(db, id)), t('这个账户有记录（包括回收站里的），不能删除'))
    await checkNotLast(db, id)
    await db.accounts.delete(id)
  })
}

/** 和相邻的使用中账户对调位置，跳过已归档的。按账本里最新的顺序算，所以连按几下也不会乱。 */
export function moveAccount(db: LedgerDB, id: string, direction: 'up' | 'down', now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const order = await db.accounts.orderBy('sortOrder').toArray()
    const from = order.findIndex((a) => a.id === id)
    const step = direction === 'up' ? -1 : 1
    let to = from + step
    while (order[to] && order[to].archivedAt !== null) to += step
    if (from === -1 || !order[to]) return
    ;[order[from], order[to]] = [order[to]!, order[from]!]
    for (const [sortOrder, account] of order.entries()) await db.accounts.update(account.id, { sortOrder })
  })
}
