// 记账 App 的备份脚本。放在专门存备份的 Google 账号里，收到备份就存进这个账号的 Drive。
// 设置方法：https://github.com/pamelo888/jizhang/blob/main/google-drive/README.md
//
// 只能存入：这里没有任何读取或删除账目的入口，所以别人就算拿到连接码，也看不到账目。

var FOLDERS = { production: '记账备份', test: '记账测试备份' }
var KEEP_DAYS = 30
var KEEP_MONTHS = 12

function doPost(e) {
  try {
    var request = JSON.parse(e.postData.contents)
    return reply({ ok: true, saved: request.photo ? savePhoto(request) : save(request) })
  } catch (error) {
    return reply({ ok: false, error: String((error && error.message) || error) })
  }
}

/** 在浏览器打开网址时显示，用来确认部署成功。 */
function doGet() {
  return reply({ ok: true, app: 'jizhang-backup' })
}

function reply(content) {
  return ContentService.createTextOutput(JSON.stringify(content)).setMimeType(ContentService.MimeType.JSON)
}

function save(request) {
  var date = String(request.date)
  var text = String(request.file)
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('备份的格式不对')
  var backup = JSON.parse(text)
  if (backup.app !== 'jizhang' || !FOLDERS[backup.channel]) throw new Error('这不是记账 App 的备份')
  if (sha256(JSON.stringify(backup.data)) !== backup.checksum) throw new Error('备份在传送时损坏了')

  return withLock(function () {
    var folder = ledgerFolder(backup.channel, request.ledgerId)
    var name = FOLDERS[backup.channel] + '-' + date + '.json'
    var earlier = listFiles(folder)

    // 先存好新的，读回来确认一字不差，再把当天旧的移到垃圾桶。
    var file = folder.createFile(name, text, 'application/json')
    if (file.getBlob().getDataAsString('UTF-8') !== text) {
      file.setTrashed(true)
      throw new Error('存进 Drive 的内容不完整')
    }
    earlier.forEach(function (old) { if (old.getName() === name) old.setTrashed(true) })
    tidy(folder)
    return name
  })
}

/**
 * 存一张照片。照片不会改变，所以每张只传一次，不跟着每天的备份重传，也不会被清理。
 * App 还没有照片功能，先准备好，以后就不用重新设置脚本。
 */
function savePhoto(request) {
  var name = String(request.photo.name)
  if (!FOLDERS[request.channel] || !/^[0-9a-f-]{36}\.(jpg|webp)$/.test(name)) throw new Error('照片的格式不对')
  var bytes = Utilities.base64Decode(String(request.photo.base64))
  var type = /jpg$/.test(name) ? 'image/jpeg' : 'image/webp'

  return withLock(function () {
    var folder = child(ledgerFolder(request.channel, request.ledgerId), '照片')
    var existing = folder.getFilesByName(name)
    while (existing.hasNext()) if (!existing.next().isTrashed()) return name
    var file = folder.createFile(Utilities.newBlob(bytes, type, name))
    if (file.getSize() !== bytes.length) {
      file.setTrashed(true)
      throw new Error('存进 Drive 的照片不完整')
    }
    return name
  })
}

function withLock(work) {
  var lock = LockService.getScriptLock()
  lock.waitLock(30000)
  try {
    return work()
  } finally {
    lock.releaseLock()
  }
}

function ledgerFolder(channel, ledgerId) {
  if (!/^\d{4}-\d\d-\d\d-[0-9a-f]{6}$/.test(String(ledgerId))) throw new Error('账本编号不对')
  return child(child(DriveApp.getRootFolder(), FOLDERS[channel]), '账本 ' + ledgerId)
}

/** 留下最近 30 天，加上最近 12 个月每月最后一份。其他移到垃圾桶，不认识的文件不动。 */
function tidy(folder) {
  var dated = listFiles(folder)
    .map(function (file) {
      var match = /-(\d{4}-\d\d-\d\d)\.json$/.exec(file.getName())
      return match && { file: file, date: match[1] }
    })
    .filter(Boolean)
    .sort(function (a, b) { return a.date < b.date ? 1 : -1 })
  var months = {}
  dated.forEach(function (item, index) {
    var month = item.date.slice(0, 7)
    var lastOfMonth = !months[month] && Object.keys(months).length < KEEP_MONTHS
    months[month] = true
    if (index >= KEEP_DAYS && !lastOfMonth) item.file.setTrashed(true)
  })
}

function child(parent, name) {
  var found = parent.getFoldersByName(name)
  while (found.hasNext()) {
    var folder = found.next()
    if (!folder.isTrashed()) return folder
  }
  return parent.createFolder(name)
}

function listFiles(folder) {
  var files = []
  var iterator = folder.getFiles()
  while (iterator.hasNext()) {
    var file = iterator.next()
    if (!file.isTrashed()) files.push(file)
  }
  return files
}

function sha256(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function (byte) { return ('0' + (byte & 255).toString(16)).slice(-2) })
    .join('')
}
