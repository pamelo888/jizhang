import { Link } from 'react-router'
import { Icon } from '../components/Icon'

// 阶段 0 的空页面，之后各阶段逐一换成真正的页面。

function EmptyPage({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <>
      <header className="page-header">
        <h1>{title}</h1>
        {action}
      </header>
      <p className="empty">{text}</p>
    </>
  )
}

export const HomePage = () => (
  <EmptyPage
    title="记账"
    text="账户和可支配总额会显示在这里，下一阶段开放。"
    action={<Link className="icon-button" to="/settings" aria-label="设置"><Icon name="settings" /></Link>}
  />
)
export const RecordsPage = () => <EmptyPage title="明细" text="还没有记录。下一阶段就能记下第一笔。" />
export const EntryPage = () => <EmptyPage title="记一笔" text="支出和收入在下一阶段开放。" />
export const BudgetPage = () => <EmptyPage title="预算" text="「吃」和「玩」的预算会在阶段 6 开放。" />
export const StatsPage = () => <EmptyPage title="统计" text="每月收支和分类占比会在阶段 5 开放。" />
