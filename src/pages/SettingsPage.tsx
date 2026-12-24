import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { channel } from '../channel'
import { clearAll, db } from '../db/db'

type Status = 'checking' | 'ready' | 'unavailable'

function useOfflineStatus(): Status {
  const [status, setStatus] = useState<Status>('serviceWorker' in navigator ? 'checking' : 'unavailable')
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    let active = true
    // ready 在离线文件全部下载完、开始生效后才完成。
    void navigator.serviceWorker.ready.then(() => { if (active) setStatus('ready') })
    return () => { active = false }
  }, [])
  return status
}

function useStorageStatus(): Status {
  const status = useLiveQuery(
    () => db.settings.get('main').then((s): Status => (s ? 'ready' : 'unavailable'), (): Status => 'unavailable'),
  )
  return status ?? 'checking'
}

export function SettingsPage() {
  const offline = useOfflineStatus()
  const storage = useStorageStatus()

  return (
    <>
      <header className="page-header"><h1>设置</h1></header>
      <dl className="status-list">
        <div>
          <dt>离线使用</dt>
          <dd data-status={offline}>
            {{ checking: '正在准备…', ready: '已准备好，断网也能打开', unavailable: '这个浏览器不支持' }[offline]}
          </dd>
        </div>
        <div>
          <dt>本机存储</dt>
          <dd data-status={storage}>
            {{ checking: '正在检查…', ready: '正常', unavailable: '无法保存数据，请不要用无痕模式' }[storage]}
          </dd>
        </div>
        <div><dt>版本</dt><dd>{__APP_VERSION__}</dd></div>
      </dl>
      {channel === 'test' && <ClearTestData />}
    </>
  )
}

function ClearTestData() {
  const [step, setStep] = useState<'idle' | 'confirm' | 'done' | 'failed'>('idle')

  const clear = () => clearAll(db, channel).then(() => setStep('done'), () => setStep('failed'))

  return (
    <section className="danger">
      <h2>清空测试数据</h2>
      <p>只清空测试版，正式版的账不受影响。</p>
      {step === 'confirm' ? (
        <div className="button-row">
          <button type="button" className="button-danger" onClick={() => void clear()}>确认清空</button>
          <button type="button" onClick={() => setStep('idle')}>取消</button>
        </div>
      ) : (
        <button type="button" onClick={() => setStep('confirm')}>一键清空</button>
      )}
      <p role="status">{step === 'done' && '已清空'}{step === 'failed' && '没有清空成功，请重试'}</p>
    </section>
  )
}
