export function downloadFile(fileName: string, content: string | Blob, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  // 手机上开始下载可能要等一会儿，不能马上收回网址。
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** 请浏览器不要在空间不足时自动清掉账本。返回是否已经得到保证。 */
export async function keepStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist())
  } catch {
    return false
  }
}
