import type { Transaction } from '../db/types'
import type { Ledger } from './LedgerContext'

export interface Description {
  icon: string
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
  const { categoryById, accountById, tripById, transactionById } = ledger
  const accountName = (id: string | null) => (id && accountById.get(id)?.name) || ''
  const common = { linkId: tx.id }
  const account = accountName(tx.accountId)

  switch (tx.type) {
    case 'transfer':
      return {
        ...common, icon: '🔁', title: '转账', details: [`${account} → ${accountName(tx.toAccountId)}`, tx.note],
        sign: accountId === undefined ? '' : accountId === tx.accountId ? '-' : '+',
      }
    case 'refund': {
      const category = categoryById.get(transactionById.get(tx.originalTransactionId!)?.categoryId ?? '')
      return {
        ...common, icon: category?.icon ?? '↩️', title: `退款 · ${category?.name ?? ''}`, details: [account, tx.note], sign: '+',
      }
    }
    case 'adjustment':
      return { ...common, icon: '⚖️', title: '余额调整', details: [account, tx.note], sign: tx.amountSen < 0 ? '-' : '+' }
    default: {
      const category = categoryById.get(tx.categoryId!)
      const trip = tx.tripId ? tripById.get(tx.tripId)?.name : undefined
      const outing = trip ?? (tx.isOuting && category?.systemKey !== 'play' ? '出去玩' : '')
      const fee = tx.parentTransferId ? '转账手续费' : ''
      return {
        icon: category?.icon ?? '', title: category?.name ?? '', details: [account, outing, fee, tx.note],
        sign: tx.type === 'income' ? '+' : '-', linkId: tx.parentTransferId ?? tx.id,
      }
    }
  }
}
