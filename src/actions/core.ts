import type { Transaction as DexieTransaction } from 'dexie'
import type { LedgerDB } from '../db/db'
import { t, type TextKey } from '../i18n/t'

/** 违反记账规则。message 直接显示给用户。 */
export class RuleError extends Error {
  override name = 'RuleError'
}

export function rule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message)
}

/** 写入平常不到 0.1 秒。这么久还没好，就当成卡住了。 */
export const WRITE_TIMEOUT_MS = { first: 4_000, second: 8_000, abort: 2_000 }

/** 写入停在哪一步，卡住时给开发的人看。 */
type WriteStage = Extract<TextKey, '打开账本' | '等待账本' | '写入' | '完成写入' | '取消写入'>
let stage: WriteStage = '打开账本'
export const writeStage = () => t(stage)

/**
 * 所有会改动账本的操作都经过这里：要么全部成功，要么全部不写入。
 * 卡住时先取消，确定没有写入后，重新连接账本再试一次，所以不会存成两笔。`work` 可能会执行两次。
 */
export async function ledgerWrite<T>(db: LedgerDB, now: number, work: () => Promise<T>): Promise<T> {
  const first = await tryWrite(db, now, work, WRITE_TIMEOUT_MS.first)
  if (first.done) return first.result
  // 换一条新的连接。画面上的资料会自动重新读取。
  db.close({ disableAutoOpen: false })
  const second = await tryWrite(db, now, work, WRITE_TIMEOUT_MS.second)
  if (second.done) return second.result
  throw new RuleError(t('没有存进去（停在「{stage}」）。请先截图，再把 App 完全关掉、重新打开后重记', { stage: t(second.stuckAt) }))
}

type Attempt<T> = { done: true; result: T } | { done: false; stuckAt: WriteStage }

async function tryWrite<T>(db: LedgerDB, now: number, work: () => Promise<T>, timeout: number): Promise<Attempt<T>> {
  let transaction: DexieTransaction | undefined
  let cancelled = false
  stage = '打开账本'
  const writing = db.transaction('rw', db.tables, async (tx) => {
    if (cancelled) tx.abort()
    transaction = tx
    stage = '等待账本'
    await db.settings.get('main')
    stage = '写入'
    const result = await work()
    await db.settings.update('main', { lastChangeAt: now })
    stage = '完成写入'
    return result
  }).then((result): Attempt<T> => ({ done: true, result }))

  const inTime = await Promise.race([writing, wait(timeout)])
  if (inTime) return inTime
  const stuckAt = stage
  stage = '取消写入'
  cancelled = true
  try {
    transaction?.abort()
  } catch {
    // 已经在完成写入，不能取消了，等它的结果。
  }
  // 要等到确定的结果：刚好存好了就算成功，确定取消了才可以重试。
  const settled = await Promise.race([
    writing.catch((error: unknown): Attempt<T> => {
      if (error instanceof RuleError) throw error
      return { done: false, stuckAt }
    }),
    // 还没打开账本就不会有写入；`cancelled` 让它晚一点打开时也不写。
    wait(WRITE_TIMEOUT_MS.abort).then((): Attempt<T> | null => (transaction ? null : { done: false, stuckAt })),
  ])
  if (settled) return settled
  throw new RuleError(t('不确定有没有存进去（停在「{stage}」）。请先截图，再把 App 完全关掉、重新打开，看看有没有这笔', { stage: t(stuckAt) }))
}

const wait = (ms: number) => new Promise<null>((resolve) => { setTimeout(() => resolve(null), ms) })

export function cleanName(name: string, what: string): string {
  const trimmed = name.trim()
  rule(trimmed !== '', t('请填写{what}名称', { what }))
  rule([...trimmed].length <= 20, t('{what}名称最多 20 个字', { what }))
  return trimmed
}

/** 把出错原因变成用户看得懂的话。 */
export function explainError(error: unknown): string {
  if (error instanceof RuleError) return error.message
  const text = error instanceof Error ? `${error.name} ${error.message}` : ''
  if (/quota/i.test(text)) return t('手机空间不足，没有保存。请清出一些空间再试；有加照片的话，也可以先拿掉照片')
  console.error(error)
  return t('没有保存成功，请再试一次')
}
