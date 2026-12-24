import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

interface FakeFile { name: string; text: string; trashed: boolean }
interface FakeFolder { name: string; files: FakeFile[]; folders: FakeFolder[] }

const iterate = <T>(items: T[]) => {
  let index = 0
  return { hasNext: () => index < items.length, next: () => items[index++]! }
}

/** 用假的 Google Drive 运行真正的备份脚本。 */
export function fakeDrive() {
  const root: FakeFolder = { name: '', files: [], folders: [] }
  /** 模拟 Drive 存坏了内容。 */
  const options = { damage: (text: string) => text }

  const fileApi = (file: FakeFile) => ({
    getName: () => file.name,
    isTrashed: () => file.trashed,
    setTrashed: (trashed: boolean) => { file.trashed = trashed },
    getSize: () => file.text.length,
    getBlob: () => ({ getDataAsString: () => file.text }),
  })
  const folderApi = (folder: FakeFolder): object => ({
    isTrashed: () => false,
    getFoldersByName: (name: string) => iterate(folder.folders.filter((f) => f.name === name).map(folderApi)),
    createFolder: (name: string) => {
      const created = { name, files: [], folders: [] }
      folder.folders.push(created)
      return folderApi(created)
    },
    getFiles: () => iterate(folder.files.map(fileApi)),
    getFilesByName: (name: string) => iterate(folder.files.filter((f) => f.name === name).map(fileApi)),
    createFile: (source: string | { name: string; text: string }, content = '') => {
      const { name, text } = typeof source === 'string' ? { name: source, text: content } : source
      const file = { name, text: options.damage(text), trashed: false }
      folder.files.push(file)
      return fileApi(file)
    },
  })

  const script: { doPost?: (e: unknown) => string } = {}
  runInNewContext(readFileSync('google-drive/Code.gs', 'utf8'), Object.assign(script, {
    DriveApp: { getRootFolder: () => folderApi(root) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: (text: string) => ({ setMimeType: () => text }) },
    Utilities: {
      DigestAlgorithm: {}, Charset: {},
      // Apps Script 的字节是 -128 到 127。
      base64Decode: (text: string) => [...Buffer.from(text, 'base64')],
      newBlob: (bytes: number[], _: string, name: string) => ({ name, text: Buffer.from(bytes).toString('latin1') }),
      computeDigest: (_: unknown, text: string) => [...new Int8Array(createHash('sha256').update(text).digest())],
    },
  }))

  return {
    options,
    post: (body: string) => script.doPost!({ postData: { contents: body } }),
    /** 没进垃圾桶的文件：`文件夹/文件夹/文件` → 内容。 */
    files: () => {
      const all = new Map<string, string>()
      const walk = (folder: FakeFolder, path: string) => {
        for (const file of folder.files) if (!file.trashed) all.set(path + file.name, file.text)
        for (const each of folder.folders) walk(each, `${path}${each.name}/`)
      }
      walk(root, '')
      return all
    },
  }
}
