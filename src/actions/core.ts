import type { LedgerDB } from '../db/db'

/** 违反记账规则。message 直接显示给用户。 */
export class RuleError extends Error {
  override name = 'RuleError'
}

export function rule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message)
}

/** 所有会改动账本的操作都经过这里：要么全部成功，要么全部不写入。 */
export function ledgerWrite<T>(db: LedgerDB, now: number, work: () => Promise<T>): Promise<T> {
  return db.transaction('rw', db.tables, async () => {
    const result = await work()
    await db.settings.update('main', { lastChangeAt: now })
    return result
  })
}

export function cleanName(name: string, what: string): string {
  const trimmed = name.trim()
  rule(trimmed !== '', `请填写${what}名称`)
  rule([...trimmed].length <= 20, `${what}名称最多 20 个字`)
  return trimmed
}

/** 把出错原因变成用户看得懂的话。 */
export function explainError(error: unknown): string {
  if (error instanceof RuleError) return error.message
  const text = error instanceof Error ? `${error.name} ${error.message}` : ''
  if (/quota/i.test(text)) return '手机空间不足，没有保存。请清出一些空间再试；有加照片的话，也可以先拿掉照片'
  console.error(error)
  return '没有保存成功，请再试一次'
}
