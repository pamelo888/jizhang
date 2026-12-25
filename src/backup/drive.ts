import { rule, RuleError } from '../actions/core'
import type { Channel } from '../channel'
import { newLedgerId, type LedgerDB } from '../db/db'
import type { DriveLink, Settings } from '../db/types'
import { todayInMalaysia } from '../domain/date'
import { photoFileName } from '../photos/photos'
import { createBackup } from './backup'
import { t, translateKnown } from '../i18n/t'

const DAY_MS = 24 * 60 * 60 * 1000

/** 备份脚本在 Drive 里取的名字，和界面语言无关。改了会对不上脚本的回复。 */
export const DRIVE_FOLDERS: Record<Channel, string> = { production: '记账备份', test: '记账测试备份' }
const driveFileName = (channel: Channel, now: number) => `${DRIVE_FOLDERS[channel]}-${todayInMalaysia(now)}.json`

/** 连接码就是脚本发布后的网址。网址里有一长串猜不到的编号，而且只能用来存入。 */
export function parseConnectionCode(input: string): string {
  const text = input.trim()
  rule(text !== '', t('请贴上连接码'))
  const match = /^https:\/\/script\.google\.com\/macros\/(?:u\/\d+\/)?s\/([\w-]{20,})\/(exec|dev)(?:\?.*)?$/.exec(text)
  rule(match, t('连接码不对。它是一个网址，开头是 https://script.google.com/macros/s/，结尾是 /exec'))
  rule(match[2] === 'exec', t('这是测试用的网址，结尾是 /dev。请复制「部署」画面里结尾是 /exec 的那个'))
  return `https://script.google.com/macros/s/${match[1]}/exec`
}

/** 只有脚本明确回复「已存好」才算成功，其他情况一律抛出错误。 */
async function send(url: string, content: object, fileName: string): Promise<void> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      // 用 text/plain，浏览器就不会先发一次脚本回答不了的询问。
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(content),
      credentials: 'omit',
      signal: AbortSignal.timeout(60_000),
    })
  } catch (error) {
    console.error(error)
    throw new RuleError(t('连不上备份脚本。可能是网络问题，也可能是连接码或脚本的设置不对'))
  }
  let reply: { ok?: unknown; saved?: unknown; error?: unknown } | null
  try {
    reply = await response.json()
  } catch {
    throw new RuleError(t('备份脚本没有正常回复，可能要重新授权或重新部署'))
  }
  if (reply?.ok === true && reply.saved === fileName) return
  throw new RuleError(t('没有存进 Drive：{reason}', { reason: typeof reply?.error === 'string' ? translateKnown(reply.error) : t('脚本的回复不对') }))
}

/** 先真的备份一次，成功了才记住连接码。 */
export async function connectDrive(db: LedgerDB, channel: Channel, input: string, now = Date.now()): Promise<void> {
  const url = parseConnectionCode(input)
  const ledgerId = (await db.drive.get('drive'))?.ledgerId ?? newLedgerId(now)
  const { text, changeAt } = await createBackup(db, channel, now)
  await send(url, { ledgerId, date: todayInMalaysia(now), file: text }, driveFileName(channel, now))
  await db.drive.put({
    id: 'drive', url, ledgerId, savedAt: now, savedChangeAt: changeAt, failure: null, signInRemindedAt: now,
  })
}

export async function disconnectDrive(db: LedgerDB): Promise<void> {
  await db.drive.delete('drive')
}

/** 有没有还没备份的改动。 */
export function needsUpload(link: DriveLink | null, settings: Pick<Settings, 'lastChangeAt'>): link is DriveLink {
  return link !== null && link.savedChangeAt !== settings.lastChangeAt
}

const photosToUpload = (db: LedgerDB, link: DriveLink) => db.photos.where('uploadedTo').notEqual(link.ledgerId)

export function countPhotosToUpload(db: LedgerDB, link: DriveLink): Promise<number> {
  return photosToUpload(db, link).count()
}

/** 一张一张传，中断了下次接着传。换了连接或账本就停下。 */
async function uploadPhotos(db: LedgerDB, channel: Channel, link: DriveLink): Promise<void> {
  for (const id of await photosToUpload(db, link).primaryKeys()) {
    const current = await db.drive.get('drive')
    if (current?.url !== link.url || current.ledgerId !== link.ledgerId) return
    const file = await db.photoFiles.get(id)
    if (!file) continue // 刚好被删除
    const name = photoFileName(id)
    await send(link.url, { ledgerId: link.ledgerId, channel, photo: { name, base64: toBase64(file.data) } }, name)
    await db.photos.update(id, { uploadedTo: link.ledgerId })
  }
}

function toBase64(data: ArrayBuffer): string {
  let binary = ''
  const bytes = new Uint8Array(data)
  // 一次转太多会超出函数参数的上限。
  for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192))
  return btoa(binary)
}

/** 上传一次：先账本，再还没传过的照片。返回失败原因，成功时返回 null。 */
export async function backUpToDrive(db: LedgerDB, channel: Channel, now = Date.now()): Promise<string | null> {
  const link = await db.drive.get('drive')
  if (!link) return null
  // 上传期间可能断开了连接，或恢复了另一本账，这时结果不能记到新的连接上。
  const record = (changes: Partial<DriveLink>) => db.drive
    .where('id').equals('drive')
    .and((current) => current.url === link.url && current.ledgerId === link.ledgerId)
    .modify(changes)
  try {
    // 只剩照片没传时，不用再传一次账本。
    if (needsUpload(link, (await db.settings.get('main'))!) || await countPhotosToUpload(db, link) === 0) {
      const { text, changeAt } = await createBackup(db, channel, now)
      await send(link.url, { ledgerId: link.ledgerId, date: todayInMalaysia(now), file: text }, driveFileName(channel, now))
      await record({ savedAt: now, savedChangeAt: changeAt })
    }
    await uploadPhotos(db, channel, link)
    await record({ failure: null })
    return null
  } catch (error) {
    if (!(error instanceof RuleError)) console.error(error)
    const message = error instanceof RuleError ? error.message : t('备份时出错了')
    await record({ failure: { since: link.failure?.since ?? now, at: now, message } })
    return message
  }
}

/** 连续失败超过一天才在首页提醒，偶尔没信号不打扰。 */
export function driveFailureToShow(link: DriveLink | null, now: number): string | null {
  return link?.failure && now - link.failure.since > DAY_MS ? link.failure.message : null
}

/** Google 可能删除两年没使用的账号，所以每半年提醒登录一次。 */
export function shouldRemindSignIn(link: DriveLink | null, now: number): boolean {
  return link !== null && now - link.signInRemindedAt > 182 * DAY_MS
}

export async function markSignedIn(db: LedgerDB, now = Date.now()): Promise<void> {
  await db.drive.update('drive', { signInRemindedAt: now })
}
