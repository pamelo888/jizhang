import type { TextKey } from '../i18n/t'
import type { Category, CategoryKind, Settings, SystemCategory } from './types'

type Preset = [key: string, name: TextKey, icon: string, color: string, systemKey?: SystemCategory]

const EXPENSE: Preset[] = [
  ['eat', '吃', '🍜', '#e07a3f', 'eat'],
  ['transport', '交通', '🚌', '#3f7fd0'],
  ['shopping', '购物', '🛍️', '#b0579b'],
  ['bills', '账单', '🧾', '#6b7280'],
  ['play', '玩', '🎡', '#7a5fd0', 'play'],
  ['medical', '医疗', '💊', '#cf4d5c'],
  ['fee', '手续费', '🏧', '#8a7a55', 'fee'],
  ['other', '其他', '📦', '#7d8791'],
]

const INCOME: Preset[] = [
  ['allowance', '零花钱', '👛', '#1f8a65'],
  ['salary', '工资', '💼', '#2f7f92'],
  ['bonus', '奖金', '🎁', '#c08a1e'],
  ['other', '其他', '📦', '#7d8791'],
]

/** 预设分类的编号和中文名字。账本里永远存中文名字，画面上才翻译。 */
export const PRESET_NAMES = new Map<string, TextKey>([
  ...EXPENSE.map(([key, name]): [string, TextKey] => [`expense-${key}`, name]),
  ...INCOME.map(([key, name]): [string, TextKey] => [`income-${key}`, name]),
])

export function presetCategories(now: number): Category[] {
  const build = (kind: CategoryKind, presets: Preset[], offset: number): Category[] =>
    presets.map(([key, name, icon, color, systemKey], index) => ({
      id: `${kind}-${key}`,
      kind,
      name,
      systemKey: systemKey ?? null,
      archivedAt: null,
      color,
      icon,
      sortOrder: offset + index,
      createdAt: now,
      updatedAt: now,
    }))
  return [...build('expense', EXPENSE, 0), ...build('income', INCOME, 100)]
}

export const defaultSettings: Settings = {
  id: 'main',
  mainCurrency: 'MYR',
  lastExpenseAccountId: null,
  lastIncomeAccountId: null,
  hideAmounts: false,
  openToEntry: true,
  lastBackupAt: null,
  backupSnoozedUntil: null,
  lastChangeAt: null,
}
