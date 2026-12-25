import { RuleError } from '../actions/core'
import type { LedgerDB } from '../db/db'
import { DAY_MS } from '../domain/date'
import { t } from '../i18n/t'

export const MAX_PHOTOS = 3
/** 恢复备份后，用不到的照片先留 30 天，万一又要恢复回来。 */
const KEEP_UNUSED_MS = 30 * DAY_MS

/** 压缩好、还没存进数据库的照片。用 ArrayBuffer 存，各种浏览器都可靠。 */
export interface NewPhoto {
  id: string
  /** 大图，JPEG。 */
  data: ArrayBuffer
  /** 列表用的小图，JPEG。 */
  thumb: ArrayBuffer
}

export const photoFileName = (id: string) => `${id}.jpg`

/** 以下几个都要在账本的事务里调用，照片和记录才会一起成功或一起不写入。 */
export async function addPhotos(db: LedgerDB, photos: NewPhoto[], now: number): Promise<void> {
  await db.photos.bulkPut(photos.map(({ id, thumb }) => ({ id, thumb, createdAt: now, uploadedTo: '', unusedSince: null })))
  await db.photoFiles.bulkPut(photos.map(({ id, data }) => ({ id, data })))
}

export async function deletePhotos(db: LedgerDB, ids: string[]): Promise<void> {
  await db.photos.bulkDelete(ids)
  await db.photoFiles.bulkDelete(ids)
}

/** 每次打开 App 时，清掉已经 30 天没有记录使用的照片。 */
export async function sweepUnusedPhotos(db: LedgerDB, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.transactions, db.photos, db.photoFiles, async () => {
    const used = new Set((await db.transactions.toArray()).flatMap((t) => t.photoIds))
    const expired: string[] = []
    await db.photos.toCollection().modify((photo) => {
      const unusedSince = used.has(photo.id) ? null : photo.unusedSince ?? now
      if (unusedSince !== null && now - unusedSince >= KEEP_UNUSED_MS) expired.push(photo.id)
      // 返回 false 才不会写入；否则每次打开 App 都会重写全部小图。
      if (unusedSince === photo.unusedSince) return false
      photo.unusedSince = unusedSince
    })
    await deletePhotos(db, expired)
  })
}

/** 有记录用到、但这台设备上没有的照片。 */
export async function missingPhotoIds(db: LedgerDB): Promise<string[]> {
  const ids = (await db.transactions.toArray()).flatMap((t) => t.photoIds)
  const present = new Set(await db.photos.toCollection().primaryKeys())
  return ids.filter((id) => !present.has(id))
}

/** 把压缩包或单张照片里，记录缺少的照片补回来。`makeThumb` 打不开照片时要抛出错误。 */
export async function importPhotos(
  db: LedgerDB, files: File[], makeThumb: (data: ArrayBuffer) => Promise<ArrayBuffer>, now = Date.now(),
): Promise<{ added: number; missing: number }> {
  const missing = new Set(await missingPhotoIds(db))
  const wanted = (name: string) => {
    const id = /([0-9a-f-]{36})\.jpg$/.exec(name)?.[1]
    return id && missing.has(id) ? id : null
  }
  let added = 0
  const add = async (id: string, data: ArrayBuffer) => {
    let thumb: ArrayBuffer
    try {
      thumb = await makeThumb(data)
    } catch (error) {
      console.error(error)
      return
    }
    await db.transaction('rw', db.photos, db.photoFiles, () => addPhotos(db, [{ id, data, thumb }], now))
    missing.delete(id)
    added++
  }

  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) {
      const id = wanted(file.name)
      if (id) await add(id, await file.arrayBuffer())
      continue
    }
    const { BlobReader, BlobWriter, ZipReader } = await import('@zip.js/zip.js')
    const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false })
    try {
      // 一张一张读，照片再多也不会占满内存。
      for (const entry of await reader.getEntries()) {
        const id = wanted(entry.filename)
        if (!id || entry.directory) continue
        try {
          await add(id, await (await entry.getData(new BlobWriter(), { checkSignature: true })).arrayBuffer())
        } catch (error) {
          if (error instanceof Error && /quota/i.test(`${error.name} ${error.message}`)) throw error
          console.error(error)
        }
      }
    } catch (error) {
      if (error instanceof Error && /quota/i.test(`${error.name} ${error.message}`)) throw error
      console.error(error)
      throw new RuleError(t('这个压缩包打不开，可能没有下载完整'))
    } finally {
      await reader.close()
    }
  }
  return { added, missing: missing.size }
}

/** 把记录用到的照片打包。照片本来就压缩过，直接放进去。 */
export async function exportPhotos(db: LedgerDB): Promise<Blob> {
  const ids = (await db.transactions.toArray()).flatMap((t) => t.photoIds)
  const { BlobWriter, Uint8ArrayReader, ZipWriter } = await import('@zip.js/zip.js')
  const writer = new ZipWriter(new BlobWriter('application/zip'), { useWebWorkers: false, level: 0 })
  for (const id of ids) {
    const file = await db.photoFiles.get(id)
    if (file) await writer.add(photoFileName(id), new Uint8ArrayReader(new Uint8Array(file.data)))
  }
  return writer.close()
}
