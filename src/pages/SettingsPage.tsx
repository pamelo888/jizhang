import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { updatePreferences } from '../actions/settings'
import { channel } from '../channel'
import { Icon } from '../components/Icon'
import { Page } from '../components/Page'
import { Switch } from '../components/Switch'
import { clearAll, db } from '../db/db'
import { CURRENCIES } from '../domain/currency'
import { useTheme } from '../themes/useTheme'
import { useLedger } from '../ui/LedgerContext'

type Status = 'checking' | 'ready' | 'unavailable'

const LINKS = [['/accounts', '账户'], ['/categories', '分类'], ['/debts', '欠款清单'], ['/people', '朋友'], ['/trips', '出行名称'], ['/trash', '回收站'], ['/backup', '备份与恢复'], ['/drive', '自动备份']] as const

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

export function SettingsPage() {
  const offline = useOfflineStatus()
  const { settings } = useLedger()
  const theme = useTheme()

  return (
    <Page title="设置" back="/">
      <div className="panel">
        {LINKS.map(([to, label]) => (
          <Link key={to} className="row" to={to}><span className="row-text">{label}</span><Icon name="chevron" /></Link>
        ))}
      </div>
      <div className="panel">
        <Link className="row" to="/currency"><span className="row-text">主要货币</span><small>{CURRENCIES[settings.mainCurrency].label}</small><Icon name="chevron" /></Link>
        <Link className="row" to="/theme"><span className="row-text">更换风格</span><small>{theme.name}</small><Icon name="chevron" /></Link>
        <Switch label="打开 App 直接记一笔" checked={settings.openToEntry}
          onChange={(openToEntry) => void updatePreferences(db, { openToEntry })} />
      </div>
      <dl className="status-list">
        <div>
          <dt>离线使用</dt>
          <dd data-status={offline}>
            {{ checking: '正在准备…', ready: '已准备好，断网也能打开', unavailable: '这个浏览器不支持' }[offline]}
          </dd>
        </div>
        <div><dt>版本</dt><dd>{__APP_VERSION__}</dd></div>
      </dl>
      {channel === 'test' && <ClearTestData />}
    </Page>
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
