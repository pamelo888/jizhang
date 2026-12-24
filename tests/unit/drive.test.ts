import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setUpAccounts } from '../../src/actions/accounts'
import { createEntry } from '../../src/actions/transactions'
import { createBackup, readBackup, restoreBackup } from '../../src/backup/backup'
import {
  backUpToDrive, connectDrive, driveFailureToShow, needsUpload, parseConnectionCode, shouldRemindSignIn,
} from '../../src/backup/drive'
import { clearAll, LedgerDB } from '../../src/db/db'
import { defaultSettings, presetCategories } from '../../src/db/presets'
import { fakeDrive } from './fakeDrive'

const NOW = Date.parse('2027-01-10T04:00:00Z')
const DAY = 86_400_000
const CODE = `https://script.google.com/macros/s/${'AKfycb'.padEnd(60, 'x')}/exec`

let db: LedgerDB
let drive: ReturnType<typeof fakeDrive>
const online = () => vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) =>
  new Response(drive.post(init.body as string))))

const link = async () => (await db.drive.get('drive'))!
const pending = async () => needsUpload((await db.drive.get('drive')) ?? null, (await db.settings.get('main'))!)
async function eat(id: string, now: number, note = '') {
  const tng = (await db.accounts.orderBy('sortOrder').first())!.id
  await createEntry(db, id, {
    type: 'expense', amountSen: 1250, date: '2027-01-10', accountId: tng, categoryId: 'expense-eat',
    isOuting: false, tripName: '', note,
  }, now)
}

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  drive = fakeDrive()
  online()
  db = new LedgerDB(`t-${Math.random()}`)
  await setUpAccounts(db, [{ name: 'TNG', openingBalanceSen: 6000 }], NOW)
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await db.delete()
})

describe('连接', () => {
  it('连接码只接受脚本发布后的网址', () => {
    expect(parseConnectionCode(` ${CODE}\n`)).toBe(CODE)
    expect(parseConnectionCode(CODE.replace('/s/', '/u/1/s/'))).toBe(CODE)
    expect(() => parseConnectionCode('')).toThrow('请贴上')
    expect(() => parseConnectionCode(CODE.replace('exec', 'dev'))).toThrow('/dev')
    for (const bad of [
      'http://script.google.com/macros/s/AKfycbxxxxxxxxxxxxxxxxxx/exec',
      'https://script.google.com.evil.test/macros/s/AKfycbxxxxxxxxxxxxxxxxxx/exec',
      'https://docs.google.com/document/d/abc', `${CODE}/x`,
    ]) expect(() => parseConnectionCode(bad)).toThrow('连接码不对')
  })

  it('第一份备份存好了才算连接成功', async () => {
    drive.options.damage = (text) => text.slice(1)
    await expect(connectDrive(db, 'test', CODE, NOW)).rejects.toThrow('不完整')
    expect(await db.drive.count()).toBe(0)
    expect(drive.files().size).toBe(0)

    drive.options.damage = (text) => text
    await connectDrive(db, 'test', CODE, NOW)
    expect([...drive.files().keys()]).toEqual([
      `记账测试备份/账本 ${(await link()).ledgerId}/记账测试备份-2027-01-10.json`])
    expect(await pending()).toBe(false)
  })
})

describe('自动备份', () => {
  beforeEach(() => connectDrive(db, 'production', CODE, NOW))

  it('Drive 里的文件能完整恢复，而且没有连接码', async () => {
    await eat('a', NOW + 1, '和阿明吃 "椰浆饭" 🍛')
    expect(await pending()).toBe(true)
    expect(await backUpToDrive(db, 'production', NOW + 2)).toBeNull()
    expect(await pending()).toBe(false)

    const [[path, text]] = [...drive.files()] as [[string, string]]
    expect(path).toMatch(/^记账备份\/账本 2027-01-10-[0-9a-f]{6}\/记账备份-2027-01-10\.json$/)
    expect(text).not.toContain('script.google.com')
    expect(text).not.toContain((await link()).ledgerId)
    const before = await db.transactions.toArray()
    await restoreBackup(db, await readBackup(text))
    expect(await db.transactions.toArray()).toEqual(before)
  })

  it('没有明确回复「已存好」，就不算备份成功', async () => {
    await eat('a', NOW + 1)
    const replies = [
      () => { throw new TypeError('Failed to fetch') },
      () => new Response('<html>登录</html>'),
      () => new Response('null'),
      () => new Response('{"ok":true}'),
      () => new Response('{"ok":true,"saved":"别的文件"}'),
      () => new Response('{"ok":false,"error":"空间不足"}'),
    ]
    for (const [index, reply] of replies.entries()) {
      vi.stubGlobal('fetch', vi.fn(async () => reply()))
      expect(await backUpToDrive(db, 'production', NOW + 10 + index)).toBeTruthy()
      expect(await pending()).toBe(true)
      expect((await link()).savedAt).toBe(NOW)
    }
    expect((await link()).failure).toEqual({ since: NOW + 10, at: NOW + 15, message: '没有存进 Drive：空间不足' })
    expect(driveFailureToShow(await link(), NOW + 10 + DAY)).toBeNull()
    expect(driveFailureToShow(await link(), NOW + 11 + DAY)).toContain('空间不足')

    online()
    expect(await backUpToDrive(db, 'production', NOW + 20)).toBeNull()
    expect((await link()).failure).toBeNull()
  })

  it('上传期间又记了一笔，之后还会再备份', async () => {
    await eat('a', NOW + 1)
    vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => {
      await eat('b', NOW + 2)
      return new Response(drive.post(init.body as string))
    }))
    expect(await backUpToDrive(db, 'production', NOW + 3)).toBeNull()
    expect(await pending()).toBe(true)
  })

  it('清空后的新账本、恢复的旧账本，都不会盖掉原来的备份', async () => {
    await clearAll(db, 'test')
    expect(await db.drive.count()).toBe(1)
    await setUpAccounts(db, [{ name: '现金', openingBalanceSen: 0 }], NOW + 1)
    expect(await pending()).toBe(true)
    await backUpToDrive(db, 'production', NOW + 2)
    expect(drive.files().size).toBe(2)

    await restoreBackup(db, await readBackup((await createBackup(db, 'production', NOW)).text))
    expect(await pending()).toBe(true)
    await backUpToDrive(db, 'production', NOW + 3)
    expect(drive.files().size).toBe(3)
  })

  it('上传期间换了账本，结果不会记到新账本上', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => {
      await clearAll(db, 'test')
      return new Response(drive.post(init.body as string))
    }))
    await backUpToDrive(db, 'production', NOW + 3)
    expect((await link()).savedChangeAt).toBeNull()
  })

  it('每半年提醒登录一次', async () => {
    expect(shouldRemindSignIn(await link(), NOW + 182 * DAY)).toBe(false)
    expect(shouldRemindSignIn(await link(), NOW + 183 * DAY)).toBe(true)
    expect(shouldRemindSignIn(null, NOW + 183 * DAY)).toBe(false)
  })
})

describe('Drive 里的脚本', () => {
  const post = async (date: string, edit = (request: Record<string, string>) => request) => {
    const { text } = await createBackup(db, 'production', NOW)
    return JSON.parse(drive.post(JSON.stringify(edit({ ledgerId: '2027-01-10-a1b2c3', date, file: text }))))
  }

  it('同一天只留一份；最近 30 天，加 12 个月每月最后一份', async () => {
    await post('2027-01-10')
    await post('2027-01-10')
    expect(drive.files().size).toBe(1)

    for (let day = 0; day < 500; day++) {
      await post(new Date(Date.parse('2027-01-10') + day * DAY).toISOString().slice(0, 10))
    }
    const dates = [...drive.files().keys()].map((path) => path.slice(-15, -5)).sort().reverse()
    expect(dates[0]).toBe('2028-05-23')
    expect(dates[29]).toBe('2028-04-24')
    expect(dates.slice(30)).toEqual([
      '2028-03-31', '2028-02-29', '2028-01-31', '2027-12-31', '2027-11-30', '2027-10-31',
      '2027-09-30', '2027-08-31', '2027-07-31', '2027-06-30'])
  }, 30_000)

  it('照片只存一次，不会被每天的清理移走', async () => {
    const photo = { name: '00000000-0000-4000-8000-000000000000.jpg', base64: Buffer.from('照片').toString('base64') }
    const send = (changes = {}) =>
      JSON.parse(drive.post(JSON.stringify({ ledgerId: '2027-01-10-a1b2c3', channel: 'production', photo, ...changes })))
    expect(send()).toEqual({ ok: true, saved: photo.name })
    expect(send()).toEqual({ ok: true, saved: photo.name })
    for (let day = 10; day < 32; day++) await post(`2027-01-${day}`)
    expect([...drive.files().keys()].filter((path) => path.includes('/照片/'))).toEqual([
      `记账备份/账本 2027-01-10-a1b2c3/照片/${photo.name}`])

    expect(send({ photo: { ...photo, name: '../x.jpg' } })).toMatchObject({ ok: false })
    expect(send({ channel: 'x' })).toMatchObject({ ok: false })
    drive.options.damage = (text) => text.slice(1)
    expect(send({ photo: { ...photo, name: photo.name.replace('0', '1') } })).toMatchObject({ ok: false })
  })

  it('拒绝不是备份、传坏了的内容和奇怪的名称', async () => {
    const bad = [
      (r: Record<string, string>) => ({ ...r, file: r.file!.replace('TNG', 'TNX') }),
      (r: Record<string, string>) => ({ ...r, file: '{"app":"x"}' }),
      (r: Record<string, string>) => ({ ...r, file: '你好' }),
      (r: Record<string, string>) => ({ ...r, ledgerId: '../别的' }),
      (r: Record<string, string>) => ({ ...r, date: '今天' }),
    ]
    for (const edit of bad) expect(await post('2027-01-10', edit)).toMatchObject({ ok: false })
    expect(drive.post('')).toContain('"ok":false')
    expect(drive.files().size).toBe(0)
  })
})

it('旧版 App 的账本升级后，一笔不少', async () => {
  const name = `t-${Math.random()}`
  const old = new Dexie(name)
  old.version(1).stores({
    accounts: 'id, &name, sortOrder', categories: 'id, &[kind+name], sortOrder',
    transactions: 'id, date, accountId, toAccountId, categoryId, tripId, personId, splitExpenseId, originalTransactionId, parentTransferId, deletedAt',
    people: 'id, &name', trips: 'id, &name', budgetCycles: 'id, &effectiveFrom',
    budgets: 'id, &[scope+effectiveFrom]', settings: 'id',
  })
  await old.table('categories').bulkAdd(presetCategories(NOW))
  await old.table('settings').add(defaultSettings)
  await old.table('accounts').bulkAdd(await db.accounts.toArray())
  await eat('a', NOW)
  await old.table('transactions').bulkAdd(await db.transactions.toArray())
  old.close()

  const upgraded = new LedgerDB(name)
  expect(await upgraded.transactions.toArray()).toEqual(await db.transactions.toArray())
  expect(await upgraded.accounts.count()).toBe(1)
  expect(await upgraded.categories.count()).toBe(presetCategories(NOW).length)
  expect(await upgraded.drive.count()).toBe(0)
  await upgraded.delete()
})
