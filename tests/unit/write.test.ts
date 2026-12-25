import 'fake-indexeddb/auto'
import { liveQuery } from 'dexie'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createAccount } from '../../src/actions/accounts'
import { ledgerWrite, rule, WRITE_TIMEOUT_MS } from '../../src/actions/core'
import { createEntry } from '../../src/actions/transactions'
import { LedgerDB } from '../../src/db/db'

const NOW = Date.parse('2027-01-10T04:00:00Z')
const entry = {
  type: 'expense' as const, amountSen: 550, date: '2027-01-10', accountId: 'tng', categoryId: 'expense-eat',
  isOuting: false, tripName: '', note: '',
}
const saved = { ...WRITE_TIMEOUT_MS }

let db: LedgerDB
beforeEach(async () => {
  db = new LedgerDB(`t-${Math.random()}`)
  await createAccount(db, 'tng', { name: 'TNG', openingBalanceSen: 6000, openingDate: '2027-01-01', includeInDisposable: true, color: '' }, NOW)
  Object.assign(WRITE_TIMEOUT_MS, { first: 100, second: 200, abort: 50 })
})
afterEach(async () => {
  Object.assign(WRITE_TIMEOUT_MS, saved)
  await db.delete()
})

/** 从另一个页面占住账本这么久。 */
async function hold(ms: number) {
  const other = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDB.open(db.name)
    request.onsuccess = () => resolve(request.result)
  })
  const store = other.transaction('transactions', 'readwrite').objectStore('transactions')
  const until = Date.now() + ms
  const next = () => { if (Date.now() < until) store.count().onsuccess = next; else other.close() }
  next()
}

it('被挡住时自动再试，放开后只存一笔，画面照常更新', async () => {
  const counts: number[] = []
  const watching = liveQuery(() => db.transactions.count()).subscribe((n) => counts.push(n))
  await vi.waitFor(() => expect(counts).toEqual([0]))
  await hold(200)
  await createEntry(db, 'a', entry, NOW)
  expect(await db.transactions.toArray()).toMatchObject([{ id: 'a', amountSen: 550 }])
  await vi.waitFor(() => expect(counts.at(-1)).toBe(1))
  await createEntry(db, 'b', entry, NOW)
  await vi.waitFor(() => expect(counts.at(-1)).toBe(2))
  watching.unsubscribe()
})

it('一直被挡住就说明没有存，之后也不会自己冒出来', async () => {
  await hold(600)
  await expect(createEntry(db, 'a', entry, NOW)).rejects.toThrow('没有存进去（停在「等待账本」）')
  await new Promise((resolve) => setTimeout(resolve, 500))
  expect(await db.transactions.count()).toBe(0)
  await createEntry(db, 'a', entry, NOW)
  expect(await db.transactions.count()).toBe(1)
})

it('写到一半卡住会取消重来，不留下一半', async () => {
  let runs = 0
  await ledgerWrite(db, NOW, async () => {
    await db.people.add({ id: `p${++runs}`, name: '小美', createdAt: NOW, updatedAt: NOW })
    if (runs === 1) for (const until = Date.now() + 400; Date.now() < until;) await db.people.count()
  })
  expect(runs).toBe(2)
  expect(await db.people.toArray()).toMatchObject([{ id: 'p2' }])
})

it('违反规则时直接说明，不会重试', async () => {
  const work = vi.fn(async () => { rule(false, '不行') })
  await expect(ledgerWrite(db, NOW, work)).rejects.toThrow('不行')
  expect(work).toHaveBeenCalledTimes(1)
})
