import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef } from 'react'
import { backUpToDrive, countPhotosToUpload, needsUpload } from '../backup/drive'
import { channel } from '../channel'
import { db } from '../db/db'
import { useLedger } from '../ui/LedgerContext'

const AFTER_OPEN_MS = 2_000
const AFTER_CHANGE_MS = 30_000
const AFTER_FAILURE_MS = 5 * 60_000

/** 同一时间只上传一次，开着几个标签页也一样。 */
function upload() {
  if (!navigator.onLine) return
  void navigator.locks.request(`${db.name}-drive`, { ifAvailable: true }, async (lock) => {
    if (!lock) return
    // 在背景时画面不会更新，所以要看账本里最新的状态，已经传好就不再传。
    const [link, settings] = await Promise.all([db.drive.get('drive'), db.settings.get('main')])
    if (!link || !settings || (!needsUpload(link, settings) && await countPhotosToUpload(db, link) === 0)) return
    await backUpToDrive(db, channel)
  }).catch(console.error)
}

/** 有改动就自动备份到 Drive：打开 App 时、改动约半分钟后、恢复网络时，以及离开 App 的那一刻。 */
export function AutoBackup() {
  const { drive, settings } = useLedger()
  const opening = useRef(true)
  const photosLeft = useLiveQuery(async () => (drive ? countPhotosToUpload(db, drive) : 0), [drive?.ledgerId]) ?? 0
  const pending = needsUpload(drive, settings) || photosLeft > 0
  const failedAt = drive?.failure?.at

  useEffect(() => {
    const delay = opening.current ? AFTER_OPEN_MS : failedAt ? AFTER_FAILURE_MS : AFTER_CHANGE_MS
    if (!pending) {
      opening.current = false
      return
    }
    const timer = setTimeout(() => { opening.current = false; upload() }, delay)
    window.addEventListener('online', upload)
    document.addEventListener('visibilitychange', upload)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('online', upload)
      document.removeEventListener('visibilitychange', upload)
    }
  }, [pending, settings.lastChangeAt, drive?.savedChangeAt, failedAt, photosLeft])

  return null
}
