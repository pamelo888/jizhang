import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { rule } from '../actions/core'
import { backUpToDrive, connectDrive, countPhotosToUpload, disconnectDrive, needsUpload } from '../backup/drive'
import { channel } from '../channel'
import { FormError, Page } from '../components/Page'
import { db } from '../db/db'
import type { DriveLink } from '../db/types'
import { useLedger } from '../ui/LedgerContext'
import { timeLabel } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'

const GUIDE = 'https://github.com/pamelo888/jizhang/blob/main/google-drive/README.md'
const FOLDER = channel === 'test' ? '记账测试备份' : '记账备份'

export function DrivePage() {
  const { drive } = useLedger()
  return (
    <Page title="自动备份" back="/settings">
      {drive ? <Connected drive={drive} /> : <Connect />}
    </Page>
  )
}

function Connect() {
  const [code, setCode] = useState('')
  const { busy, error, run } = useAction({ mayBeSlow: true })
  const toast = useToast()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      rule(navigator.onLine, '现在没有网络，连上网再试')
      await connectDrive(db, channel, code)
      toast({ text: '已连接，第一份备份已存进 Google Drive' })
    })
  }

  return (
    <form className="backup-section" onSubmit={submit}>
      <p>连接后，每次记账都会自动存一份到你的 Google Drive。手机丢了，也能从那里找回账本。</p>
      <p className="muted">
        要先在电脑上设置一次备份用的 Google 账号，大约 10 分钟：
        <a href={GUIDE} target="_blank" rel="noreferrer">打开设置步骤</a>。做完会得到一个连接码。
      </p>
      <label className="field">连接码
        <input type="text" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="https://script.google.com/…" value={code} onChange={(event) => setCode(event.target.value)} />
      </label>
      <FormError text={error} />
      <button type="submit" className="primary wide" disabled={busy}>{busy ? '正在备份第一份…' : '连接并备份'}</button>
      <p className="muted">连接码只能用来存入备份，看不到也删不了账目，但还是不要传给别人。</p>
    </form>
  )
}

function Connected({ drive }: { drive: DriveLink }) {
  const { settings, accounts } = useLedger()
  const { busy, error, setError, run } = useAction({ mayBeSlow: true })
  const [leaving, setLeaving] = useState(false)
  const toast = useToast()
  const photosLeft = useLiveQuery(() => countPhotosToUpload(db, drive), [drive.ledgerId]) ?? 0
  const pending = needsUpload(drive, settings) && accounts.length > 0

  const backUpNow = () => void run(async () => {
    rule(navigator.onLine, '现在没有网络，连上网会自动备份')
    const failure = await backUpToDrive(db, channel)
    rule(failure === null, failure ?? '')
    toast({ text: '已存进 Google Drive' })
  })

  return (
    <section className="backup-section">
      <dl className="status-list">
        <div><dt>上次自动备份</dt><dd>{timeLabel(drive.savedAt)}</dd></div>
        <div>
          <dt>状态</dt>
          <dd data-status={drive.failure ? 'unavailable' : pending || photosLeft > 0 ? undefined : 'ready'}>
            {drive.failure ? '上次没有成功，会自动再试'
              : pending ? '有新改动，等一下会自动备份'
              : photosLeft > 0 ? `账本已备份，还有 ${photosLeft} 张照片要上传` : '全部已备份'}
          </dd>
        </div>
        <div><dt>存放位置</dt><dd>{FOLDER} / 账本 {drive.ledgerId}</dd></div>
      </dl>
      {drive.failure && !error && <p className="hint-box" role="note">{drive.failure.message}</p>}
      <FormError text={error} />
      <button type="button" className="primary wide" disabled={busy} onClick={backUpNow}>{busy ? '正在备份…' : '现在备份'}</button>
      <p className="muted">
        只有 App 打开时才能备份。每天保留一份，留最近 30 天，再加最近 12 个月每月最后一份。
      </p>
      <p className="muted">
        要找回账本：用备份的 Google 账号打开 <a href="https://drive.google.com" target="_blank" rel="noreferrer">Google Drive</a>，
        下载最新的文件，再到「备份与恢复」选择它。照片在同一个地方的「照片」文件夹，整个下载就行。
      </p>
      {leaving ? (
        <div className="hint-box backup-reminder">
          <p>断开后不再自动备份。已经存进 Drive 的备份会留着。</p>
          <div className="button-row">
            <button type="button" className="button-danger" onClick={() => { setError(null); void disconnectDrive(db) }}>确认断开</button>
            <button type="button" onClick={() => setLeaving(false)}>取消</button>
          </div>
        </div>
      ) : (
        <button type="button" className="plain" onClick={() => setLeaving(true)}>断开连接</button>
      )}
    </section>
  )
}
