import 'fake-indexeddb/auto'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setUpAccounts } from '../../src/actions/accounts'
import { createEntry, trashTransaction } from '../../src/actions/transactions'
import { createRefund } from '../../src/actions/refunds'
import { createTransfer } from '../../src/actions/transfers'
import { createBackup, daysWithoutBackup, markBackedUp, readBackup, restoreBackup } from '../../src/backup/backup'
import { createCsv } from '../../src/backup/csv'
import { checkLedgerData, type LedgerData } from '../../src/backup/schema'
import { LedgerDB } from '../../src/db/db'

const NOW = Date.parse('2027-01-10T04:00:00Z')
const DAY = 86_400_000
const TODAY = '2027-01-10'

let db: LedgerDB
const extra: LedgerDB[] = []
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  db = new LedgerDB(`t-${Math.random()}`)
  await setUpAccounts(db, [{ name: 'TNG', openingBalanceSen: 6000 }, { name: '现金', openingBalanceSen: 10000 }], NOW)
  const [tng, cash] = (await db.accounts.orderBy('sortOrder').toArray()).map((a) => a.id) as [string, string]
  const entry = { type: 'expense' as const, amountSen: 1250, date: TODAY, accountId: tng, categoryId: 'expense-eat', isOuting: false, tripName: '', note: '' }
  await createEntry(db, 'eat', entry, NOW)
  await createEntry(db, 'fun', { ...entry, amountSen: 8000, accountId: cash, isOuting: true, tripName: '槟城旅行', note: '=1+1, "好料"' }, NOW + 1)
  await createRefund(db, 'back', 'fun', { amountSen: 3000, date: TODAY, accountId: tng, note: '' }, NOW + 2)
  await createTransfer(db, 'move', { amountSen: 1000, feeSen: 50, date: TODAY, accountId: tng, toAccountId: cash, note: '' }, NOW + 3)
  await createEntry(db, 'gone', { ...entry, note: '已删除的' }, NOW + 4)
  await trashTransaction(db, 'gone', NOW + 5)
})
afterEach(async () => {
  vi.restoreAllMocks()
  for (const each of [db, ...extra.splice(0)]) await each.delete()
})

const dump = async (target: LedgerDB) => {
  const tables: Record<string, unknown[]> = {}
  for (const table of target.tables) tables[table.name] = await table.toArray()
  return tables
}
const exported = async () => (await createBackup(db, 'test', NOW + DAY)).text
const change = async (edit: (file: any) => void) => {
  const file = JSON.parse(await exported())
  edit(file)
  return JSON.stringify(file)
}

describe('备份与恢复', () => {
  it('恢复到新手机后，包括回收站在内完全一致', async () => {
    const phone = new LedgerDB(`t-${Math.random()}`)
    extra.push(phone)
    await restoreBackup(phone, await readBackup(await exported()))
    const [before, after] = [await dump(db), await dump(phone)]
    expect({ ...after, settings: null }).toEqual({ ...before, settings: null })
    expect(await phone.settings.get('main')).toEqual({ ...(await db.settings.get('main')), lastBackupAt: NOW + DAY })
  })

  it('覆盖现有数据，不合并', async () => {
    const text = await exported()
    const before = await dump(db)
    await trashTransaction(db, 'eat', NOW)
    await db.people.add({ id: 'p', name: '阿明', createdAt: 0, updatedAt: 0 })
    await restoreBackup(db, await readBackup(text))
    expect({ ...(await dump(db)), settings: null }).toEqual({ ...before, settings: null })
  })

  it('恢复中途失败，原数据不变', async () => {
    const backup = await readBackup(await exported())
    await trashTransaction(db, 'eat', NOW)
    const before = await dump(db)
    const fail = () => { throw new Error('模拟空间不足') }
    db.trips.hook('creating', fail)
    await expect(restoreBackup(db, backup)).rejects.toThrow()
    db.trips.hook('creating').unsubscribe(fail)
    expect(await dump(db)).toEqual(before)
  })

  it('文件名分清测试版和正式版', async () => {
    expect((await createBackup(db, 'test', NOW)).fileName).toBe('记账测试备份-2027-01-10.json')
    expect((await createBackup(db, 'production', NOW)).fileName).toBe('记账备份-2027-01-10.json')
  })

  it('第 1 版格式的旧备份永远能恢复', async () => {
    const old = await readBackup(await readFile('tests/fixtures/backup-format-1.json', 'utf8'))
    await restoreBackup(db, old)
    expect(await db.transactions.count()).toBe(6)
    expect(await db.accounts.count()).toBe(2)
  })
})

describe('拒绝有问题的文件', () => {
  it('不是备份、没下载完整、较新的版本、被改过', async () => {
    const text = await exported()
    await expect(readBackup('')).rejects.toThrow('打不开')
    await expect(readBackup(text.slice(0, -20))).rejects.toThrow('打不开')
    for (const other of ['null', '[]', '3', '{"app":"other","format":1}']) await expect(readBackup(other)).rejects.toThrow('不是记账')
    await expect(readBackup(await change((f) => { f.format = 5 }))).rejects.toThrow('更新版本')
    await expect(readBackup(await change((f) => { f.data.transactions[0].amountSen += 1 }))).rejects.toThrow('损坏')
    await expect(readBackup(await change((f) => { delete f.data }))).rejects.toThrow('损坏')
    await expect(readBackup(await change((f) => { f.exportedAt = null }))).rejects.toThrow('损坏')
  })

  const find = (d: LedgerData, id: string) => d.transactions.find((t) => t.id === id)!
  it.each<[string, (d: LedgerData) => void]>([
    ['多出不认识的栏目', (d) => { Object.assign(d.accounts[0]!, { extra: 1 }) }],
    ['金额不是整数', (d) => { find(d, 'eat').amountSen = 12.5 }],
    ['金额为负', (d) => { find(d, 'eat').amountSen = -5 }],
    ['日期不存在', (d) => { find(d, 'eat').date = '2027-02-30' }],
    ['编号重复', (d) => { find(d, 'eat').id = 'fun' }],
    ['账户重名', (d) => { d.accounts[0]!.name = d.accounts[1]!.name }],
    ['没有账户', (d) => { d.accounts = [] }],
    ['少了「玩」分类', (d) => { d.categories = d.categories.filter((c) => c.systemKey !== 'play') }],
    ['账户不存在', (d) => { find(d, 'eat').accountId = 'x' }],
    ['支出用了收入分类', (d) => { find(d, 'eat').categoryId = 'income-other' }],
    ['转账多了分类', (d) => { find(d, 'move').categoryId = 'expense-eat' }],
    ['手续费没有跟着转账删除', (d) => { find(d, 'move').deletedAt = 1 }],
    ['退款超过原支出', (d) => { find(d, 'back').amountSen = 8001 }],
    ['退款的原支出被删除', (d) => { find(d, 'fun').deletedAt = 1 }],
    ['没开「出去玩」却有出行', (d) => { find(d, 'fun').isOuting = false }],
  ])('%s', async (_, damage) => {
    const { data } = await readBackup(await exported())
    expect(() => checkLedgerData(data)).not.toThrow()
    damage(data)
    expect(() => checkLedgerData(data)).toThrow()
  })
})

it('提醒：超过 7 天没备份而且有改动', async () => {
  const settings = { lastBackupAt: NOW, lastChangeAt: NOW + DAY, backupSnoozedUntil: null }
  expect(daysWithoutBackup(settings, 0, NOW + 7 * DAY)).toBeNull()
  expect(daysWithoutBackup(settings, 0, NOW + 7 * DAY + 1)).toBe(7)
  expect(daysWithoutBackup({ ...settings, lastChangeAt: NOW - 1 }, 0, NOW + 30 * DAY)).toBeNull()
  expect(daysWithoutBackup({ ...settings, backupSnoozedUntil: NOW + 12 * DAY }, 0, NOW + 9 * DAY)).toBeNull()
  expect(daysWithoutBackup({ ...settings, backupSnoozedUntil: NOW + 12 * DAY }, 0, NOW + 12 * DAY)).toBe(12)
  expect(daysWithoutBackup({ ...settings, lastBackupAt: null }, NOW, NOW + 8 * DAY)).toBe(8)
  await markBackedUp(db, NOW + DAY)
  expect(daysWithoutBackup((await db.settings.get('main'))!, 0, NOW + 60 * DAY)).toBeNull()
})

it('CSV：Excel 能读中文、不含回收站、退款跟随原分类、备注不会变成公式', async () => {
  const { data } = await readBackup(await exported())
  expect(createCsv(data)).toBe([
    '\uFEFF日期,类型,金额,货币,分类,账户,转入账户,出去玩,出行,朋友,备注,收到或抵掉的金额,收到或抵掉的货币',
    '2027-01-10,支出,12.50,马币,吃,TNG,,,,,,,',
    `2027-01-10,支出,80.00,马币,吃,现金,,是,槟城旅行,,"'=1+1, ""好料""",,`,
    '2027-01-10,退款,30.00,马币,吃,TNG,,是,槟城旅行,,,,',
    '2027-01-10,转账,10.00,马币,,TNG,现金,,,,,,',
    '2027-01-10,支出,0.50,马币,手续费,TNG,,,,,,,',
    '',
  ].join('\r\n'))
})
