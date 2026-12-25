import type { TransactionType } from '../db/types'
import { t, type TextKey } from './t'

/** 记录类型的名字，也是筛选里的顺序。 */
export const TYPE_NAMES: Record<TransactionType, TextKey> = {
  expense: '支出', income: '收入', transfer: '转账', refund: '退款',
  lend: '朋友欠我', borrow: '我欠朋友', repay: '还款', adjustment: '余额调整',
}

export const typeName = (type: TransactionType) => t(TYPE_NAMES[type])
