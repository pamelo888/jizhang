import 'fake-indexeddb/auto'
import { readFile } from 'node:fs/promises'
import { BlobReader, BlobWriter, ZipReader, ZipWriter } from '@zip.js/zip.js'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setUpAccounts } from '../../src/actions/accounts'
import { createEntry, purgeExpired, purgeTransaction, restoreTransaction, trashTransaction, updateEntry } from '../../src/actions/transactions'
import { createBackup, readBackup, restoreBackup } from '../../src/backup/backup'
import { backUpToDrive, connectDrive, countPhotosToUpload } from '../../src/backup/drive'
import { checkLedgerData } from '../../src/backup/schema'
import { clearAll, LedgerDB } from '../../src/db/db'
import { exportPhotos, importPhotos, missingPhotoIds, sweepUnusedPhotos, type NewPhoto } from '../../src/photos/photos'
import { fakeDrive } from './fakeDrive'

const NOW = Date.parse('2027-01-10T04:00:00Z')
const DAY = 86_400_000
const CODE = `https://script.google.com/macros/s/${'AKfycb'.padEnd(60, 'x')}/exec`

let db: LedgerDB
let entry: Parameters<typeof createEntry>[2]
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  db = new LedgerDB(`t-${Math.random()}`)
  await setUpAccounts(db, [{ name: 'TNG', openingBalanceSen: 6000 }], NOW)
  entry = {
    type: 'expense', amountSen: 800, date: '2027-01-10', accountId: (await db.accounts.toArray())[0]!.id,
    categoryId: 'expense-eat', isOuting: false, tripName: '', note: '椰浆饭',
  }
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await db.delete()
})

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer
const text = (data: ArrayBuffer) => new TextDecoder().decode(data)
const photo = (content: string): NewPhoto => ({ id: crypto.randomUUID(), data: bytes(content), thumb: bytes(`小${content}`) })
const withPhotos = (...photos: NewPhoto[]) => ({ ...entry, photoIds: photos.map((p) => p.id), newPhotos: photos })
const stored = async () => (await db.photoFiles.toArray()).map((f) => text(f.data)).sort()
const makeThumb = async (data: ArrayBuffer) => {
  if (text(data) === '坏') throw new Error('打不开')
  return bytes(`小${text(data)}`)
}

describe('记录和照片', () => {
  it('一起存；拿掉的照片会删除，留下的不变', async () => {
    const [a, b, c] = [photo('a'), photo('b'), photo('c')]
    await createEntry(db, 't', withPhotos(a, b), NOW)
    expect(await stored()).toEqual(['a', 'b'])
    await updateEntry(db, 't', { ...entry, photoIds: [b.id, c.id], newPhotos: [c] }, NOW)
    expect(await stored()).toEqual(['b', 'c'])
    expect((await db.transactions.get('t'))!.photoIds).toEqual([b.id, c.id])
    // 不提照片的修改，不会弄丢照片。
    await updateEntry(db, 't', { ...entry, amountSen: 900 }, NOW)
    expect((await db.transactions.get('t'))!.photoIds).toEqual([b.id, c.id])
  })

  it('最多 3 张，只有支出可以加，出错时一样都不写入', async () => {
    await expect(createEntry(db, 't', withPhotos(photo('1'), photo('2'), photo('3'), photo('4')), NOW)).rejects.toThrow('最多 3 张')
    await expect(createEntry(db, 't', { ...withPhotos(photo('1')), type: 'income', categoryId: 'income-other' }, NOW))
      .rejects.toThrow('只有支出')
    await expect(createEntry(db, 't', { ...entry, photoIds: [crypto.randomUUID()] }, NOW)).rejects.toThrow('没有准备好')

    const fail = () => { throw new DOMException('满了', 'QuotaExceededError') }
    db.photoFiles.hook('creating', fail)
    await expect(createEntry(db, 't', withPhotos(photo('1')), NOW)).rejects.toThrow()
    db.photoFiles.hook('creating').unsubscribe(fail)
    expect([await db.transactions.count(), await db.photos.count(), await db.photoFiles.count()]).toEqual([0, 0, 0])
  })

  it('进回收站时留着，永久清除时才删', async () => {
    await createEntry(db, 'a', withPhotos(photo('a')), NOW)
    await createEntry(db, 'b', withPhotos(photo('b')), NOW)
    await trashTransaction(db, 'a', NOW)
    await restoreTransaction(db, 'a', NOW)
    expect(await stored()).toEqual(['a', 'b'])
    await trashTransaction(db, 'a', NOW)
    await purgeTransaction(db, 'a', NOW)
    expect(await stored()).toEqual(['b'])
    await trashTransaction(db, 'b', NOW)
    await purgeExpired(db, NOW + 30 * DAY)
    expect([await db.photos.count(), await db.photoFiles.count()]).toEqual([0, 0])
  })
})

describe('备份、导出和找回', () => {
  it('恢复旧备份再恢复回来，照片还在；30 天没用到才清掉', async () => {
    const early = await readBackup((await createBackup(db, 'test', NOW)).text)
    await createEntry(db, 'a', withPhotos(photo('a')), NOW)
    const late = await readBackup((await createBackup(db, 'test', NOW)).text)

    await restoreBackup(db, early)
    await sweepUnusedPhotos(db, NOW)
    await sweepUnusedPhotos(db, NOW + 29 * DAY)
    await restoreBackup(db, late)
    expect(await missingPhotoIds(db)).toEqual([])

    await sweepUnusedPhotos(db, NOW + 40 * DAY)
    await restoreBackup(db, early)
    await sweepUnusedPhotos(db, NOW + 41 * DAY)
    await sweepUnusedPhotos(db, NOW + 70 * DAY)
    expect(await stored()).toEqual(['a'])
    await sweepUnusedPhotos(db, NOW + 71 * DAY)
    expect([await db.photos.count(), await db.photoFiles.count()]).toEqual([0, 0])
  })

  it('没有变化的照片，打开 App 时不会重写', async () => {
    await createEntry(db, 'a', withPhotos(photo('a')), NOW)
    const written = vi.fn()
    db.photos.hook('updating', written)
    db.photos.hook('creating', written)
    await sweepUnusedPhotos(db, NOW)
    expect(written).not.toHaveBeenCalled()
  })

  it('换手机：先恢复账本，再从压缩包找回照片，内容完全一致', async () => {
    const photos = [photo('a'), photo('b'), photo('c')]
    await createEntry(db, 'a', withPhotos(...photos), NOW)
    const backup = await readBackup((await createBackup(db, 'test', NOW)).text)
    const zip = await exportPhotos(db)
    expect((await new ZipReader(new BlobReader(zip)).getEntries()).map((e) => e.filename)).toEqual(photos.map((p) => `${p.id}.jpg`))

    await clearAll(db, 'test')
    expect(await db.photos.count()).toBe(0)
    await restoreBackup(db, backup)
    expect(await missingPhotoIds(db)).toHaveLength(3)
    expect(await importPhotos(db, [new File([zip], '照片.zip')], makeThumb)).toEqual({ added: 3, missing: 0 })
    for (const { id, data, thumb } of photos) {
      expect((await db.photoFiles.get(id))!.data).toEqual(data)
      expect((await db.photos.get(id))!.thumb).toEqual(thumb)
    }
  })

  it('接受 Drive 下载的压缩包和单张照片，略过不相关和打不开的', async () => {
    const photos = [photo('a'), photo('坏'), photo('c')]
    await createEntry(db, 'a', withPhotos(...photos), NOW)
    await db.photos.clear()
    await db.photoFiles.clear()
    // Drive 的压缩包：放在文件夹里，而且有压缩。
    const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false, level: 6 })
    for (const p of [photos[0]!, photos[1]!, photo('别人的')]) await writer.add(`照片/${p.id}.jpg`, new BlobReader(new Blob([p.data])))
    await writer.add('照片/说明.txt', new BlobReader(new Blob(['x'])))
    const zip = new File([await writer.close()], '照片-001.zip')

    expect(await importPhotos(db, [zip], makeThumb)).toEqual({ added: 1, missing: 2 })
    expect(await importPhotos(db, [new File([photos[2]!.data], `${photos[2]!.id}.jpg`)], makeThumb)).toEqual({ added: 1, missing: 1 })
    expect(await stored()).toEqual(['a', 'c'])
    await expect(importPhotos(db, [new File(['x'], 'x.zip')], makeThumb)).rejects.toThrow('打不开')
  })

  it('备份文件里不能有不合理的照片', async () => {
    await createEntry(db, 'a', withPhotos(photo('a')), NOW)
    await createEntry(db, 'b', entry, NOW)
    const { data } = await readBackup((await createBackup(db, 'test', NOW)).text)
    const [a, b] = ['a', 'b'].map((id) => data.transactions.find((t) => t.id === id)!) as [any, any]
    expect(() => checkLedgerData(data)).not.toThrow()
    b.photoIds = a.photoIds
    expect(() => checkLedgerData(data)).toThrow('照片重复')
    b.photoIds = ['../x']
    expect(() => checkLedgerData(data)).toThrow()
  })

  it('第 2 版格式的备份永远能恢复', async () => {
    await restoreBackup(db, await readBackup(await readFile('tests/fixtures/backup-format-2.json', 'utf8')))
    expect((await db.transactions.get('fun'))!.photoIds).toEqual(['00000000-0000-4000-8000-000000000001'])
    expect(await missingPhotoIds(db)).toHaveLength(1)
  })
})

describe('上传到 Drive', () => {
  let drive: ReturnType<typeof fakeDrive>
  let sent: Record<string, unknown>[]
  let failAfter = Infinity
  beforeEach(async () => {
    drive = fakeDrive()
    sent = []
    failAfter = Infinity
    vi.stubGlobal('fetch', vi.fn(async (_: string, init: RequestInit) => {
      if (sent.length >= failAfter) throw new TypeError('Failed to fetch')
      sent.push(JSON.parse(init.body as string))
      return new Response(drive.post(init.body as string))
    }))
    await connectDrive(db, 'production', CODE, NOW)
    sent = []
  })
  const left = async () => countPhotosToUpload(db, (await db.drive.get('drive'))!)
  const inDrive = () => [...drive.files()].filter(([path]) => path.includes('/照片/'))

  it('每张只传一次；断了下次接着传，账本不重传', async () => {
    await createEntry(db, 'a', withPhotos(photo('a'), photo('b'), photo('c')), NOW + 1)
    failAfter = 2
    expect(await backUpToDrive(db, 'production', NOW + 2)).toContain('连不上')
    expect((await db.drive.get('drive'))!.savedChangeAt).toBe(NOW + 1)
    expect(await left()).toBe(2)

    failAfter = Infinity
    sent = []
    expect(await backUpToDrive(db, 'production', NOW + 3)).toBeNull()
    expect(sent.map((r) => Object.keys(r).includes('photo'))).toEqual([true, true])
    expect(await left()).toBe(0)
    expect(inDrive().map(([, content]) => content).sort()).toEqual(['a', 'b', 'c'])
    expect(inDrive()[0]![0]).toMatch(/^记账备份\/账本 [^/]+\/照片\/[0-9a-f-]{36}\.jpg$/)
    expect((await db.drive.get('drive'))!.failure).toBeNull()

    sent = []
    await updateEntry(db, 'a', { ...entry, amountSen: 900 }, NOW + 4)
    await backUpToDrive(db, 'production', NOW + 5)
    expect(sent.map((r) => 'photo' in r)).toEqual([false])
  })

  it('大照片也能完整传到', async () => {
    const data = new Uint8Array(300_001).map((_, i) => i % 256)
    await createEntry(db, 'a', withPhotos({ ...photo('x'), data: data.buffer }), NOW + 1)
    expect(await backUpToDrive(db, 'production', NOW + 2)).toBeNull()
    const base64 = (sent[1]!.photo as { base64: string }).base64
    expect(Buffer.from(base64, 'base64').equals(Buffer.from(data))).toBe(true)
  })

  it('恢复后换了文件夹，照片会重新上传', async () => {
    await createEntry(db, 'a', withPhotos(photo('a')), NOW + 1)
    await backUpToDrive(db, 'production', NOW + 2)
    await restoreBackup(db, await readBackup((await createBackup(db, 'production', NOW)).text))
    expect(await left()).toBe(1)
    await backUpToDrive(db, 'production', NOW + 3)
    expect(inDrive()).toHaveLength(2)
  })
})

it('正式版 0.5.0 的账本升级后一笔不少，连接也还在', async () => {
  const name = `t-${Math.random()}`
  const old = new Dexie(name)
  const stores = {
    accounts: 'id, &name, sortOrder', categories: 'id, &[kind+name], sortOrder',
    transactions: 'id, date, accountId, toAccountId, categoryId, tripId, personId, splitExpenseId, originalTransactionId, parentTransferId, deletedAt',
    people: 'id, &name', trips: 'id, &name', budgetCycles: 'id, &effectiveFrom',
    budgets: 'id, &[scope+effectiveFrom]', settings: 'id',
  }
  old.version(1).stores(stores)
  old.version(2).stores({ drive: 'id' })
  const { data } = JSON.parse(await readFile('tests/fixtures/backup-format-1.json', 'utf8'))
  for (const table of ['accounts', 'categories', 'transactions', 'people', 'trips']) await old.table(table).bulkAdd(data[table])
  await old.table('settings').add(data.settings)
  await old.table('drive').add({ id: 'drive', url: CODE })
  old.close()

  const upgraded = new LedgerDB(name)
  expect(await upgraded.transactions.toArray()).toEqual(
    data.transactions.map((t: object) => ({ ...t, photoIds: [], currency: 'MYR', counterSen: null })).sort((a: any, b: any) => (a.id < b.id ? -1 : 1)))
  expect(await upgraded.accounts.count()).toBe(data.accounts.length)
  expect(await upgraded.settings.get('main')).toEqual({ ...data.settings, mainCurrency: 'MYR' })
  expect((await upgraded.drive.get('drive'))!.url).toBe(CODE)
  await expect(createBackup(upgraded, 'production')).resolves.toBeTruthy()
  await upgraded.delete()
})
