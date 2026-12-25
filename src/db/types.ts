import type { Currency } from '../domain/currency'

/**
 * 数据模型，对应 SPEC 5.4。
 * `…Sen` 是整数，单位是该货币的百分之一（RM 就是仙）；`date` 类是马来西亚日期 `YYYY-MM-DD`；`…At` 是 UTC 毫秒；没有值时用 null。
 * 余额、欠款剩余、预算结转都不存储，每次从记录算出。
 */

interface Timestamps {
  createdAt: number
  updatedAt: number
}

export interface Account extends Timestamps {
  id: string
  name: string
  /** 有记录后不能改。 */
  currency: Currency
  openingBalanceSen: number
  openingDate: string
  includeInDisposable: boolean
  archivedAt: number | null
  color: string
  icon: string
  sortOrder: number
}

export type CategoryKind = 'expense' | 'income'
export type SystemCategory = 'eat' | 'play' | 'fee'

export interface Category extends Timestamps {
  id: string
  kind: CategoryKind
  name: string
  /** 只有「吃」「玩」「手续费」有值：改名后仍能认出，也防止被停用。 */
  systemKey: SystemCategory | null
  archivedAt: number | null
  color: string
  icon: string
  sortOrder: number
}

export type TransactionType =
  | 'expense'
  | 'income'
  | 'transfer'
  | 'refund'
  | 'adjustment'
  | 'lend'
  | 'borrow'
  | 'repay'

export interface Transaction extends Timestamps {
  /** 打开表单时生成，防止重复保存。 */
  id: string
  type: TransactionType
  /** 只有 adjustment 可以为负；任何类型都不能为 0。 */
  amountSen: number
  /** `amountSen` 的货币。和账户一样；朋友帮我付的支出没有账户，所以每笔都存。 */
  currency: Currency
  /** 两边货币不同时，另一边的数字：转账是转入账户收到多少，还款是抵掉多少欠款。货币相同时为 null。 */
  counterSen: number | null
  date: string
  /** 转账时为转出账户；朋友帮我付的支出为 null。 */
  accountId: string | null
  toAccountId: string | null
  categoryId: string | null
  isOuting: boolean
  tripId: string | null
  personId: string | null
  splitExpenseId: string | null
  forgivenAt: number | null
  /** 退款：原支出；还款：原欠款。 */
  originalTransactionId: string | null
  /** 只有手续费支出：所属转账。 */
  parentTransferId: string | null
  note: string
  /** 只有支出可以有，最多 3 张。照片本身在 photos 和 photoFiles 表。 */
  photoIds: string[]
  /** 进入回收站的时间。 */
  deletedAt: number | null
}

export interface Person extends Timestamps {
  id: string
  name: string
}

export interface Trip extends Timestamps {
  id: string
  name: string
}

/** 「吃」和「玩」各有自己的周期。每种主要货币的设置分开保存。 */
export interface BudgetCycle {
  id: string
  currency: Currency
  scope: 'eat' | 'play'
  kind: 'week' | 'month'
  /** 每周：1～7（星期一至星期日）；每月：1～28。 */
  startDay: number
  effectiveFrom: string
}

export interface Budget {
  id: string
  currency: Currency
  scope: 'eat' | 'play'
  effectiveFrom: string
  /** null 表示从该期起关闭。 */
  baseSen: number | null
}

/**
 * 照片的小图。照片不进账本的备份文件，要单独导出或上传。
 * 大图放在另一张表，列表只要读小图。
 */
export interface Photo {
  id: string
  thumb: ArrayBuffer
  createdAt: number
  /** 已上传到 Drive 的哪一本账（ledgerId），空白表示还没上传。换了账本就会重新上传。 */
  uploadedTo: string
  /** 从什么时候起没有记录使用，只在恢复备份后才会发生。 */
  unusedSince: number | null
}

export interface PhotoFile {
  id: string
  data: ArrayBuffer
}

/** 自动备份到 Google Drive 的连接。只留在这台设备，不进备份文件。 */
export interface DriveLink {
  id: 'drive'
  /** 连接码。 */
  url: string
  /** 这本账在 Drive 里的文件夹编号。清空或恢复后换新的，不会盖掉旧账本的备份。 */
  ledgerId: string
  savedAt: number
  /** 已备份到哪一次改动，对应 Settings.lastChangeAt。null 表示这本账还没备份过。 */
  savedChangeAt: number | null
  failure: { since: number; at: number; message: string } | null
  signInRemindedAt: number
}

export interface Settings {
  id: 'main'
  /** 首页大字和预算使用的货币。 */
  mainCurrency: Currency
  lastExpenseAccountId: string | null
  lastIncomeAccountId: string | null
  hideAmounts: boolean
  openToEntry: boolean
  lastBackupAt: number | null
  backupSnoozedUntil: number | null
  lastChangeAt: number | null
}
