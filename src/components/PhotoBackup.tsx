import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ChangeEvent } from 'react'
import { rule } from '../actions/core'
import { channel } from '../channel'
import { db } from '../db/db'
import { todayInMalaysia } from '../domain/date'
import { makeThumb } from '../photos/compress'
import { exportPhotos, importPhotos, missingPhotoIds } from '../photos/photos'
import { downloadFile } from '../ui/files'
import { useLedger } from '../ui/LedgerContext'
import { useAction } from '../ui/Toast'
import { FormError } from './Page'

/** 照片比账本大很多，所以单独导出和找回。 */
export function PhotoBackup() {
  const { allTransactions } = useLedger()
  const missing = useLiveQuery(async () => (await missingPhotoIds(db)).length)
  const [result, setResult] = useState<string | null>(null)
  const { busy, error, run } = useAction({ mayBeSlow: true })
  const total = allTransactions.reduce((sum, t) => sum + t.photoIds.length, 0)
  if (missing === undefined) return null
  if (total === 0) return <p className="muted">还没有照片。</p>

  const exportAll = () => void run(async () => {
    setResult(null)
    const name = `记账${channel === 'test' ? '测试' : ''}照片-${todayInMalaysia()}.zip`
    downloadFile(name, await exportPhotos(db), 'application/zip')
    setResult(`已导出「${name}」，请到「下载」里确认`)
  })

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (files.length === 0) return
    void run(async () => {
      setResult(null)
      const { added, missing: left } = await importPhotos(db, files, makeThumb)
      rule(added > 0, '这个文件里没有缺少的照片，请确认选对了文件')
      setResult(`找回了 ${added} 张照片${left > 0 ? `，还缺 ${left} 张` : '，全部齐了'}`)
    })
  }

  return (
    <>
      <p className="muted">
        照片不在账本的备份文件里，要另外导出，一共 {total} 张。已连接自动备份的话，照片也会存进 Google Drive。
      </p>
      {missing > 0 && (
        <div className="hint-box backup-reminder" role="note">
          <p>
            有 {missing} 张照片不在这台设备上，金额不受影响。请选择之前导出的照片压缩包，
            或从 Google Drive 下载的「照片」文件夹。
          </p>
          <label className={busy ? 'button wide file-button busy' : 'button wide file-button'}>
            {busy ? '正在找回…' : '找回照片'}
            <input type="file" multiple disabled={busy} onChange={choose} />
          </label>
        </div>
      )}
      <FormError text={error} />
      <p role="status">{result}</p>
      {missing < total && (
        <button type="button" className="wide" disabled={busy} onClick={exportAll}>{busy ? '请稍等…' : '导出照片'}</button>
      )}
    </>
  )
}
