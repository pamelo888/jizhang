import type { Transaction } from '../db/types'
import type { Ledger } from './LedgerContext'
import { t } from '../i18n/t'

export interface Description {
  icon: string
  /** 分类的颜色，有些风格拿来当图标的底色。 */
  color?: string
  title: string
  /** 账户、出行、备注等，按重要性排列。 */
  details: string[]
  /** 金额前的正负号；转账对总体来说不增不减，没有正负号。 */
  sign: '+' | '-' | ''
  /** 点进去看哪一笔：手续费跟着转账。 */
  linkId: string
}

/** 一笔记录怎么显示。`accountId` 是从哪个账户的角度看，转账要靠它分辨转出或转入。 */
export function describe(tx: Transaction, ledger: Ledger, accountId?: string): Description {
  const { money, categoryById, accountById, tripById, personById, transactionById } = ledger
  const accountName = (id: string | null) => (id && accountById.get(id)?.name) || ''
  const personName = (id: string | null) => (id && personById.get(id)?.name) || t('朋友@one')
  const common = { linkId: tx.id }
  const account = accountName(tx.accountId)

  switch (tx.type) {
    case 'transfer':
      return {
        ...common, icon: '🔁', title: t('转账'), details: [`${account} → ${accountName(tx.toAccountId)}`, tx.counterSen === null ? ''
          : t('{sent} 换成 {received}', { sent: money(tx.amountSen, tx.currency), received: money(tx.counterSen, accountById.get(tx.toAccountId!)!.currency) }), tx.note],
        sign: accountId === undefined ? '' : accountId === tx.accountId ? '-' : '+',
      }
    case 'refund': {
      const category = categoryById.get(transactionById.get(tx.originalTransactionId!)?.categoryId ?? '')
      return {
        ...common, icon: category?.icon ?? '↩️', color: category?.color, title: `${t('退款')} · ${category?.name ?? ''}`, details: [account, tx.note], sign: '+',
      }
    }
    case 'lend':
      return { ...common, icon: '🤝', title: t('{person}欠我', { person: personName(tx.personId) }), details: [account, tx.note], sign: '-' }
    case 'borrow':
      return { ...common, icon: '🤝', title: t('我欠{person}', { person: personName(tx.personId) }), details: [account, tx.note], sign: '+' }
    case 'repay': {
      const debt = transactionById.get(tx.originalTransactionId!)
      const person = personName(debt?.personId ?? null)
      const owedToMe = debt?.type === 'lend'
      return {
        ...common, icon: '🤝', title: owedToMe ? t('{person}还我', { person }) : t('还给{person}', { person }),
        details: [account, tx.counterSen === null ? '' : t('抵掉 {amount}', { amount: money(tx.counterSen, debt!.currency) }), tx.note],
        sign: owedToMe ? '+' : '-',
      }
    }
    case 'adjustment':
      return { ...common, icon: '⚖️', title: t('余额调整'), details: [account, tx.note], sign: tx.amountSen < 0 ? '-' : '+' }
    default: {
      const category = categoryById.get(tx.categoryId!)
      const trip = tx.tripId ? tripById.get(tx.tripId)?.name : undefined
      const outing = trip ?? (tx.isOuting && category?.systemKey !== 'play' ? t('出去玩') : '')
      const payer = tx.personId ? t('{person}帮我付', { person: personName(tx.personId) }) : account
      const fee = tx.parentTransferId ? t('转账手续费') : ''
      return {
        icon: category?.icon ?? '', color: category?.color, title: category?.name ?? '', details: [payer, outing, fee, tx.note],
        sign: tx.type === 'income' ? '+' : '-', linkId: tx.parentTransferId ?? tx.id,
      }
    }
  }
}
