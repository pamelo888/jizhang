import type { LedgerDB } from '../db/db'
import { todayInMalaysia } from '../domain/date'
import { accountBalances } from '../domain/ledger'
import { MAX_AMOUNT_SEN } from '../domain/money'
import { ledgerWrite, rule } from './core'
import { checkAccountActive, NO_LINKS } from './transactions'
import { t } from '../i18n/t'

/**
 * 对账：把账户余额调整成实际余额，返回差额。差额为 0 时不生成记录。
 * 余额在写入时重新计算，所以别的窗口刚记的账也会算进去。
 */
export function reconcileAccount(
  db: LedgerDB, id: string, accountId: string, actualSen: number, now = Date.now(),
): Promise<number> {
  return ledgerWrite(db, now, async () => {
    const saved = await db.transactions.get(id)
    if (saved) return saved.amountSen
    rule(Number.isInteger(actualSen) && Math.abs(actualSen) <= MAX_AMOUNT_SEN, t('余额格式不对'))
    await checkAccountActive(db, accountId)
    const account = (await db.accounts.get(accountId))!
    const balance = accountBalances([account], await db.transactions.toArray()).get(accountId)!
    const difference = actualSen - balance
    if (difference === 0) return 0
    await db.transactions.add({
      ...NO_LINKS, id, type: 'adjustment', amountSen: difference, currency: account.currency, date: todayInMalaysia(now),
      accountId, note: '', createdAt: now, updatedAt: now,
    })
    return difference
  })
}
