import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { setUp, TEST } from './helpers'

/** 在浏览器里画一张大照片，并塞进一段假的拍摄地点资料。 */
async function takePhoto(page: Page, color: string, width = 3000, height = 2000): Promise<Buffer> {
  const base64 = await page.evaluate(async ([color, width, height]) => {
    const canvas = document.createElement('canvas')
    canvas.width = width as number
    canvas.height = height as number
    const context = canvas.getContext('2d')!
    context.fillStyle = color as string
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg').split(',')[1]!
  }, [color, width, height] as const)
  const jpeg = Buffer.from(base64, 'base64')
  const exif = Buffer.from('Exif\0\0GPS-3.1390,101.6869')
  const segment = Buffer.from([0xff, 0xe1, 0, exif.length + 2])
  return Buffer.concat([jpeg.subarray(0, 2), segment, exif, jpeg.subarray(2)])
}

const file = (buffer: Buffer, name = 'a.jpg', mimeType = 'image/jpeg') => ({ name, mimeType, buffer })

async function eat(page: Page, amount: string, note: string, photos: ReturnType<typeof file>[], category = '吃') {
  await page.goto(`${TEST}#/new`)
  await page.getByLabel('金额', { exact: true }).fill(amount)
  await page.getByRole('button', { name: category, exact: true }).click()
  await page.getByLabel('备注').fill(note)
  await page.getByLabel('相册').setInputFiles(photos)
  await expect(page.getByRole('img', { name: `第 ${photos.length} 张照片` })).toBeVisible()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: '记账' })).toBeVisible()
}

const download = async (page: Page, button: string) => {
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: button, exact: true }).click()
  const result = await waiting
  return { name: result.suggestedFilename(), buffer: await readFile(await result.path()) }
}

test.beforeEach(({ page }) => setUp(page))

test('你来验证：记吃加照片，明细有小图，点开看大图，相册里也有', async ({ page }) => {
  await eat(page, '8.00', '椰浆饭', [file(await takePhoto(page, 'red')), file(await takePhoto(page, 'blue'))])
  await page.getByRole('navigation').getByRole('link', { name: '明细' }).click()
  const row = page.getByRole('link', { name: /吃.*8\.00/ })
  await expect(row.getByRole('img', { name: '照片' })).toBeVisible()
  await expect(row).toContainText('2')
  await row.click()
  await page.getByRole('link', { name: '第 1 张照片' }).click()
  await expect(page.getByText('今天，椰浆饭 RM8.00')).toBeVisible()
  await expect(page.getByText('1 / 2')).toBeVisible()
  const size = await page.getByRole('img', { name: '第 1 张照片' }).evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])
  expect(size).toEqual([1600, 1067])
  await page.getByRole('link', { name: '下一张' }).click()
  await expect(page.getByText('2 / 2')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: '支出' })).toBeVisible()

  await eat(page, '80.00', '收据', [file(await takePhoto(page, 'green'))], '购物')
  await page.goto(`${TEST}#/records`)
  await page.getByRole('link', { name: '美食相册' }).click()
  await expect(page.getByRole('link', { name: '椰浆饭 RM8.00' })).toHaveCount(2)
  await expect(page.getByRole('link', { name: '收据' })).toHaveCount(0)
  await page.getByRole('button', { name: '全部照片' }).click()
  await page.getByRole('link', { name: '收据 RM80.00' }).click()
  await expect(page.getByText('今天，收据 RM80.00')).toBeVisible()
  await page.getByRole('button', { name: '关闭' }).click()
  await expect(page.getByRole('button', { name: '全部照片' })).toHaveAttribute('aria-pressed', 'true')
})

test('拍摄地点不会留下；最多 3 张；打不开的会说明；可以拿掉', async ({ page }) => {
  const photo = await takePhoto(page, 'red')
  expect(photo.includes('GPS-3.1390')).toBe(true)
  await page.goto(`${TEST}#/new`)
  await page.getByLabel('相册').setInputFiles([file(Buffer.from('不是照片'))])
  await expect(page.getByText('这张照片打不开，请换一张')).toBeVisible()
  await page.getByLabel('相册').setInputFiles([1, 2, 3, 4].map(() => file(photo)))
  await expect(page.getByText('每笔最多 3 张，只加了前 3 张')).toBeVisible()
  await expect(page.getByRole('img', { name: '第 3 张照片' })).toBeVisible()
  await expect(page.getByLabel('相册')).toHaveCount(0)
  await page.getByRole('button', { name: '拿掉第 1 张照片' }).click()
  await expect(page.getByLabel('拍照')).toBeAttached()

  await page.getByLabel('金额', { exact: true }).fill('8.00')
  await page.getByRole('button', { name: '吃', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: '记账' })).toBeVisible()
  const saved = await page.evaluate(() => new Promise<number[][]>((resolve) => {
    const open = indexedDB.open('jizhang-ledger-test')
    open.onsuccess = () => {
      const all = open.result.transaction('photoFiles').objectStore('photoFiles').getAll()
      all.onsuccess = () => { open.result.close(); resolve(all.result.map((f) => [...new Uint8Array(f.data)])) }
    }
  }))
  expect(saved).toHaveLength(2)
  for (const each of saved) expect(Buffer.from(each).includes('GPS')).toBe(false)
})

test('换手机：恢复账本后，从导出的压缩包找回照片', async ({ page, browser }) => {
  await eat(page, '8.00', '椰浆饭', [file(await takePhoto(page, 'red')), file(await takePhoto(page, 'blue'))])
  await page.goto(`${TEST}#/backup`)
  const ledger = await download(page, '导出备份')
  const photos = await download(page, '导出照片')
  expect(photos.name).toMatch(/^记账测试照片-.*\.zip$/)

  const phone = await browser.newContext({ baseURL: 'http://localhost:4173' })
  const fresh = await phone.newPage()
  await fresh.goto(TEST)
  await fresh.getByRole('button', { name: '我有备份文件，从备份恢复' }).click()
  await fresh.getByLabel('选择备份文件').setInputFiles(file(ledger.buffer, 'x.json', 'application/json'))
  await fresh.getByRole('button', { name: '恢复这份备份' }).click()
  await expect(fresh.getByRole('navigation')).toBeVisible()
  await fresh.goto(`${TEST}#/album`)
  await expect(fresh.getByRole('img', { name: '照片还没找回' })).toHaveCount(2)
  await fresh.goto(`${TEST}#/backup`)
  await expect(fresh.getByText('有 2 张照片不在这台设备上')).toBeVisible()
  await fresh.getByLabel('找回照片').setInputFiles(file(photos.buffer, photos.name, 'application/zip'))
  await expect(fresh.getByText('找回了 2 张照片，全部齐了')).toBeVisible()
  await fresh.goto(`${TEST}#/album`)
  await expect(fresh.getByRole('link', { name: '椰浆饭 RM8.00' })).toHaveCount(2)
  await expect(fresh.locator('.album img')).toHaveCount(2)
  await phone.close()
})

test('照片单独上传到 Drive', async ({ page }) => {
  const code = `https://script.google.com/macros/s/${'AKfycb'.padEnd(60, 'x')}/exec`
  const sent: { photo?: { name: string } }[] = []
  await page.route(code, (route) => {
    const request = JSON.parse(route.request().postData()!)
    sent.push(request)
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json',
      body: JSON.stringify({ ok: true, saved: request.photo?.name ?? `记账测试备份-${request.date}.json` }),
    })
  })
  await page.goto(`${TEST}#/drive`)
  await page.getByLabel('连接码').fill(code)
  await page.getByRole('button', { name: '连接并备份' }).click()
  await expect(page.getByText('全部已备份')).toBeVisible()
  await eat(page, '8.00', '椰浆饭', [file(await takePhoto(page, 'red'))])
  await page.goto(`${TEST}#/drive`)
  await expect(page.getByText('有新改动')).toBeVisible()
  await page.getByRole('button', { name: '现在备份' }).click()
  await expect(page.getByText('全部已备份')).toBeVisible()
  expect(sent.map((r) => Boolean(r.photo))).toEqual([false, false, true])
})
