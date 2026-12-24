import { Navigate, Route, Routes } from 'react-router'
import { channel } from './channel'
import { Navigation } from './components/Navigation'
import { UpdateNotice } from './components/UpdateNotice'
import { BudgetPage, EntryPage, HomePage, RecordsPage, StatsPage } from './pages/placeholders'
import { SettingsPage } from './pages/SettingsPage'

export function App() {
  return (
    <div className="app">
      <Navigation />
      <div className="content">
        {channel === 'test' && <p className="test-banner">测试版 · 请不要记真账</p>}
        <UpdateNotice />
        <main>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/records" element={<RecordsPage />} />
            <Route path="/new" element={<EntryPage />} />
            <Route path="/budget" element={<BudgetPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
