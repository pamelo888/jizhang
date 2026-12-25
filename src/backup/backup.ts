import { RuleError } from '../actions/core'
import type { Channel } from '../channel'
import type { LedgerDB } from '../db/db'
import type { Settings } from '../db/types'
import { splitCycles } from '../domain/budget'
import { todayInMalaysia } from '../domain/date'
import { checkLedgerData, type LedgerData } from './schema'
import { t } from '../i18n/t'

/** 备份文件的格式版本。数据结构有变时加 1，并在 upgrade 里把旧格式转成新的。 */
export const BACKUP_FORMAT = 4
const DAY_MS = 24 * 60 * 60 * 1000

export interface Backup {
  channel: Channel
  exportedAt: number
  data: LedgerData
}

/** 第 1 版还没有照片；第 2 版以前，两个预算共用一个周期；第 3 版以前只有 RM。 */
function upgrade(format: number, data: unknown): unknown {
  let current = data as LedgerData
  if (format < 2) current = { ...current, transactions: current.transactions.map((t) => ({ ...t, photoIds: [] })) }
  if (format < 3) current = { ...current, budgetCycles: splitCycles(current.budgetCycles, current.budgets) }
  if (format < 4) {
    const inRinggit = <T extends object>(rows: T[]) => rows.map((row) => ({ ...row, currency: 'MYR' as const }))
    current = {
      ...current,
      accounts: inRinggit(current.accounts),
      transactions: inRinggit(current.transactions).map((t) => ({ ...t, counterSen: null })),
      budgetCycles: inRinggit(current.budgetCycles),
      budgets: inRinggit(current.budgets),
      settings: { ...current.settings, mainCurrency: 'MYR' },
    }
  }
  return current
}

async function checksum(data: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** 在同一个事务里读出整本账，保证彼此对得上。不含 Drive 的连接码。 */
function readAll(db: LedgerDB): Promise<LedgerData> {
  return db.transaction('r', db.tables, async () => ({
    accounts: await db.accounts.toArray(),
    categories: await db.categories.toArray(),
    transactions: await db.transactions.toArray(),
    people: await db.people.toArray(),
    trips: await db.trips.toArray(),
    budgetCycles: await db.budgetCycles.toArray(),
    budgets: await db.budgets.toArray(),
    settings: (await db.settings.get('main'))!,
  }))
}

export async function createBackup(
  db: LedgerDB, channel: Channel, now = Date.now(),
): Promise<{ fileName: string; text: string; changeAt: number | null }> {
  const data = await readAll(db)
  const text = JSON.stringify({
    app: 'jizhang', format: BACKUP_FORMAT, channel, exportedAt: now, checksum: await checksum(data), data,
  })
  // 导出前先用恢复时的规则检查一遍，不让用户拿到一份恢复不了的备份。
  await readBackup(text)
  return {
    fileName: t(channel === 'test' ? '记账测试备份-{date}.json' : '记账备份-{date}.json', { date: todayInMalaysia(now) }),
    text,
    changeAt: data.settings.lastChangeAt,
  }
}

export async function markBackedUp(db: LedgerDB, now: number): Promise<void> {
  await db.settings.update('main', { lastBackupAt: now, backupSnoozedUntil: null })
}

export async function snoozeBackup(db: LedgerDB, now = Date.now()): Promise<void> {
  await db.settings.update('main', { backupSnoozedUntil: now + 3 * DAY_MS })
}

/** 读取并逐项检查备份文件。只检查，不改动任何数据。 */
export async function readBackup(text: string): Promise<Backup> {
  let file: Record<string, unknown>
  try {
    file = JSON.parse(text)
  } catch {
    throw new RuleError(t('这个文件打不开，可能不是备份，或没有下载完整'))
  }
  if (typeof file !== 'object' || file === null || file.app !== 'jizhang' || typeof file.format !== 'number') {
    throw new RuleError(t('这不是记账 App 的备份文件'))
  }
  if (file.format > BACKUP_FORMAT) throw new RuleError(t('这份备份来自更新版本的 App，请先更新 App 再恢复'))

  const damaged = t('备份文件已损坏，不能恢复')
  if (file.checksum !== await checksum(file.data)) throw new RuleError(damaged)
  const { channel, exportedAt } = file
  if ((channel !== 'test' && channel !== 'production') || !Number.isInteger(exportedAt)) throw new RuleError(damaged)
  try {
    return { channel, exportedAt: exportedAt as number, data: checkLedgerData(upgrade(file.format, file.data)) }
  } catch (error) {
    console.error(error)
    throw new RuleError(damaged)
  }
}

/** 用备份替换整本账。中途失败会完整退回原状。 */
export async function restoreBackup(db: LedgerDB, backup: Backup): Promise<void> {
  const { settings, ...tables } = backup.data
  await db.transaction('rw', db.tables, async () => {
    await db.clearLedger()
    await db.accounts.bulkAdd(tables.accounts)
    await db.categories.bulkAdd(tables.categories)
    await db.transactions.bulkAdd(tables.transactions)
    await db.people.bulkAdd(tables.people)
    await db.trips.bulkAdd(tables.trips)
    await db.budgetCycles.bulkAdd(tables.budgetCycles)
    await db.budgets.bulkAdd(tables.budgets)
    await db.settings.add({ ...settings, lastBackupAt: backup.exportedAt, backupSnoozedUntil: null })
  })
}

/**
 * 需要提醒备份时，返回已经几天没备份，否则返回 null。
 * 条件：超过 7 天没备份，之后有改动，而且没有选「3 天后再提醒」。
 */
export function daysWithoutBackup(
  settings: Pick<Settings, 'lastBackupAt' | 'lastChangeAt' | 'backupSnoozedUntil'>, startedAt: number, now: number,
): number | null {
  const { lastBackupAt, lastChangeAt, backupSnoozedUntil } = settings
  if (lastChangeAt === null || lastChangeAt <= (lastBackupAt ?? 0)) return null
  if (backupSnoozedUntil !== null && now < backupSnoozedUntil) return null
  const elapsed = now - (lastBackupAt ?? startedAt)
  return elapsed > 7 * DAY_MS ? Math.floor(elapsed / DAY_MS) : null
}
