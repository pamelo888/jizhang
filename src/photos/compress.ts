import { RuleError } from '../actions/core'
import type { NewPhoto } from './photos'
import { t } from '../i18n/t'

const LONG_SIDE = 1600
const THUMB_SIDE = 240
const TARGET_BYTES = 300_000

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('照片压缩失败'))), 'image/jpeg', quality)
  })

function draw(image: ImageBitmap, width: number, height: number, side?: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = side ?? width
  canvas.height = side ?? height
  const context = canvas.getContext('2d')!
  // 透明的图片转成 JPEG 时，底色用白色，不会变黑。
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)
  return canvas
}

/** 正方形小图，取中间的部分。 */
async function thumbOf(image: ImageBitmap): Promise<ArrayBuffer> {
  const scale = THUMB_SIDE / Math.min(image.width, image.height)
  return (await toJpeg(draw(image, image.width * scale, image.height * scale, THUMB_SIDE), 0.7)).arrayBuffer()
}

export async function makeThumb(data: ArrayBuffer): Promise<ArrayBuffer> {
  const image = await createImageBitmap(new Blob([data], { type: 'image/jpeg' }))
  try {
    return await thumbOf(image)
  } finally {
    image.close()
  }
}

/** 缩小并重新编码成约 0.2 MB。重新编码后，原图里的拍摄地点等资料不会留下。 */
export async function compressPhoto(file: File): Promise<NewPhoto> {
  let image: ImageBitmap
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch (error) {
    console.error(error)
    throw new RuleError(t('这张照片打不开，请换一张'))
  }
  try {
    const scale = Math.min(1, LONG_SIDE / Math.max(image.width, image.height))
    const canvas = draw(image, Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)))
    let blob = await toJpeg(canvas, 0.8)
    for (const quality of [0.65, 0.5]) if (blob.size > TARGET_BYTES) blob = await toJpeg(canvas, quality)
    return { id: crypto.randomUUID(), data: await blob.arrayBuffer(), thumb: await thumbOf(image) }
  } finally {
    image.close()
  }
}
