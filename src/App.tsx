import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { purgeExpired } from './actions/transactions'
import { channel } from './channel'
import { AutoBackup } from './components/AutoBackup'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Navigation } from './components/Navigation'
import { UpdateNotice } from './components/UpdateNotice'
import { db } from './db/db'
import { AccountEditPage } from './pages/AccountEditPage'
import { AccountPage } from './pages/AccountPage'
import { BackupPage } from './pages/BackupPage'
import { CategoriesPage, CategoryEditPage } from './pages/CategoriesPage'
import { BudgetEditPage } from './pages/BudgetEditPage'
import { BudgetPage, BudgetScopePage } from './pages/BudgetPage'
import { AlbumPage } from './pages/AlbumPage'
import { AccountsPage } from './pages/AccountsPage'
import { EditRecordPage, NewRecordPage, NewRefundPage, NewRepayPage } from './pages/entry/EntryPages'
import { CurrencyPage } from './pages/CurrencyPage'
import { DebtsPage } from './pages/DebtsPage'
import { DrivePage } from './pages/DrivePage'
import { HomePage } from './pages/HomePage'
import { PeoplePage } from './pages/PeoplePage'
import { PhotoPage } from './pages/PhotoPage'
import { ReconcilePage } from './pages/ReconcilePage'
import { RecordPage } from './pages/RecordPage'
import { RecordsPage } from './pages/RecordsPage'
import { SettingsPage } from './pages/SettingsPage'
import { SetupPage } from './pages/SetupPage'
import { StatsPage } from './pages/StatsPage'
import { ThemePage } from './pages/ThemePage'
import { TrashPage } from './pages/TrashPage'
import { TripPage } from './pages/TripPage'
import { TripsPage } from './pages/TripsPage'
import { LedgerProvider, useLedger } from './ui/LedgerContext'
import { sweepUnusedPhotos } from './photos/photos'
import { keepStorage } from './ui/files'
import { ToastProvider } from './ui/Toast'
import { useLanguage } from './i18n/language'
import { t } from './i18n/t'

/** 网页本来的标题。 */
const CHINESE_TITLE = document.title

export function App() {
  // 换语言时整个画面重画，正在填的内容不会丢。
  const language = useLanguage()
  useEffect(() => {
    document.documentElement.lang = language === 'en' ? 'en' : 'zh-CN'
    document.title = language === 'zh' ? CHINESE_TITLE : channel === 'test' ? t('记账 测试版') : t('记账')
  }, [language])
  useEffect(() => {
    purgeExpired(db).then(() => sweepUnusedPhotos(db)).catch(console.error)
  }, [])
  return (
    <>
      {channel === 'test' && <p className="test-banner">{t('测试版 · 请不要记真账')}</p>}
      <UpdateNotice />
      <ErrorBoundary>
        <LedgerProvider>
          <ToastProvider>
            <Shell />
          </ToastProvider>
        </LedgerProvider>
      </ErrorBoundary>
    </>
  )
}

function Shell() {
  const { accounts, settings } = useLedger()
  const { pathname } = useLocation()
  // 只在重新打开 App、而且停在首页时，直接进入记一笔；首次设置完成后先看首页。
  const [launchToEntry, setLaunchToEntry] = useState(
    () => accounts.length > 0 && settings.openToEntry && pathname === '/')
  useEffect(() => setLaunchToEntry(false), [])
  // 要用大括号：新版 Chrome 的 scrollTo 会返回 Promise，不能当成 effect 的清理函数。
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  // 开始有账目后，才请浏览器保留数据。
  const hasLedger = accounts.length > 0
  useEffect(() => { if (hasLedger) void keepStorage() }, [hasLedger])

  if (!hasLedger) return <main><SetupPage /></main>
  if (launchToEntry) return <Navigate to="/new" replace state={{ launched: true }} />

  const onForm = pathname === '/new' || /\/(edit|refund|repay|reconcile)$/.test(pathname)
  return (
    <div className={onForm ? 'app on-form' : 'app'}>
      <Navigation />
      <AutoBackup />
      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/records" element={<RecordsPage />} />
          <Route path="/records/:id" element={<RecordPage />} />
          <Route path="/records/:id/edit" element={<EditRecordPage />} />
          <Route path="/records/:id/refund" element={<NewRefundPage />} />
          <Route path="/records/:id/repay" element={<NewRepayPage />} />
          <Route path="/debts" element={<DebtsPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/records/:id/photos/:photoId" element={<PhotoPage />} />
          <Route path="/album" element={<AlbumPage />} />
          <Route path="/new" element={<NewRecordPage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/accounts/new" element={<AccountEditPage />} />
          <Route path="/accounts/:id" element={<AccountPage />} />
          <Route path="/accounts/:id/edit" element={<AccountEditPage />} />
          <Route path="/accounts/:id/reconcile" element={<ReconcilePage />} />
          <Route path="/budget" element={<BudgetPage />} />
          <Route path="/budget/:scope" element={<BudgetScopePage />} />
          <Route path="/budget/:scope/edit" element={<BudgetEditPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/currency" element={<CurrencyPage />} />
          <Route path="/theme" element={<ThemePage />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/categories/new" element={<CategoryEditPage />} />
          <Route path="/categories/:id" element={<CategoryEditPage />} />
          <Route path="/trips" element={<TripsPage />} />
          <Route path="/trips/:id" element={<TripPage />} />
          <Route path="/backup" element={<BackupPage />} />
          <Route path="/drive" element={<DrivePage />} />
          <Route path="/trash" element={<TrashPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
