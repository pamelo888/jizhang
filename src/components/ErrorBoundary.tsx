import { Component, type ErrorInfo, type ReactNode } from 'react'
import { explainError } from '../actions/core'
import { createBackup } from '../backup/backup'
import { channel } from '../channel'
import { db } from '../db/db'
import { downloadFile } from '../ui/files'

/** 画面出错时，不留下一片空白：说明账还在，可以重新打开，也可以先导出备份。 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean; message: string }> {
  override state = { failed: false, message: '' }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  exportBackup = async () => {
    try {
      const { fileName, text } = await createBackup(db, channel, Date.now())
      downloadFile(fileName, text, 'application/json')
      this.setState({ message: `已导出「${fileName}」，请到「下载」里确认` })
    } catch (error) {
      console.error(error)
      this.setState({ message: `没有导出成功：${explainError(error)}` })
    }
  }

  reopen = () => {
    location.hash = '#/'
    location.reload()
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="blocked" role="alert">
        <h1>画面出错了</h1>
        <p>已经保存的账还在这台设备里。请重新打开；如果一直这样，先导出备份，再截图告诉开发的人。</p>
        <div className="button-row">
          <button type="button" className="primary" onClick={this.reopen}>重新打开</button>
          <button type="button" onClick={() => void this.exportBackup()}>导出备份</button>
        </div>
        {this.state.message && <p>{this.state.message}</p>}
        <p className="muted">版本 {__APP_VERSION__}</p>
      </div>
    )
  }
}
