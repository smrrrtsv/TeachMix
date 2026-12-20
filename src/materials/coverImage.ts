import { coverHeight, coverLimit, coverWidth } from './covers'

const invalidImage = 'Изображение повреждено или не поддерживается.'

function jpegSize(view: DataView): [number, number] {
  const end = view.byteLength
  if (view.getUint16(end - 2) !== 0xffd9) throw new Error(invalidImage)
  for (let offset = 2; offset + 4 < end;) {
    if (view.getUint8(offset++) !== 0xff) break
    while (offset < end && view.getUint8(offset) === 0xff) offset++
    if (offset + 3 >= end) break
    const marker = view.getUint8(offset++)
    if (marker === 0xda || marker === 0xd9) break
    const length = view.getUint16(offset)
    if (length < 2 || offset + length > end) break
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 8)
      return [view.getUint16(offset + 5), view.getUint16(offset + 3)]
    offset += length
  }
  throw new Error(invalidImage)
}

function pngSize(view: DataView): [number, number] {
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) throw new Error(invalidImage)
  for (let offset = 8; offset + 12 <= view.byteLength;) {
    const length = view.getUint32(offset)
    const type = view.getUint32(offset + 4)
    if (length > view.byteLength - offset - 12) break
    if (type === 0x49454e44 && length === 0) return [view.getUint32(16), view.getUint32(20)]
    offset += length + 12
  }
  throw new Error(invalidImage)
}

function webpSize(view: DataView): [number, number] {
  const chunk = view.getUint32(12)
  const length = view.getUint32(16, true)
  if (view.getUint32(4, true) + 8 !== view.byteLength || length > view.byteLength - 20)
    throw new Error(invalidImage)
  if (chunk === 0x56503858 && length >= 10) { // VP8X
    const dimension = (offset: number) => 1 + view.getUint16(offset, true) + view.getUint8(offset + 2) * 65536
    return [dimension(24), dimension(27)]
  }
  if (chunk === 0x5650384c && length >= 5 && view.getUint8(20) === 0x2f) { // VP8L
    const bits = view.getUint32(21, true)
    return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)]
  }
  if (chunk === 0x56503820 && length >= 10 && view.getUint32(22) % 0x1000000 === 0x9d012a) { // VP8
    return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff]
  }
  throw new Error(invalidImage)
}

function checkDimensions(width: number, height: number) {
  if (!width || !height) throw new Error(invalidImage)
  if (width > 12000 || height > 12000 || width * height > 24_000_000)
    throw new Error('Слишком большое разрешение. Допустимо до 24 мегапикселей и до 12 000 пикселей по каждой стороне.')
}

export async function loadCoverImage(file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Размер файла должен быть не больше 10 МБ.')
  if (file.size < 30) throw new Error(invalidImage)
  const view = new DataView(await file.arrayBuffer())
  let mime: string
  let size: [number, number]
  if (view.getUint16(0) === 0xffd8) {
    mime = 'image/jpeg'
    size = jpegSize(view)
  } else if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    mime = 'image/png'
    size = pngSize(view)
  } else if (view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
    mime = 'image/webp'
    size = webpSize(view)
  } else throw new Error('Выберите изображение в формате JPG, PNG или WebP.')
  checkDimensions(...size)

  const image = new Image()
  const url = URL.createObjectURL(file.slice(0, file.size, mime))
  try {
    image.src = url
    await image.decode().catch(() => { throw new Error(invalidImage) })
    checkDimensions(image.naturalWidth, image.naturalHeight)
    return { image, url }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

export type Crop = { zoom: number; x: number; y: number }
export const initialCrop: Crop = { zoom: 1, x: 0.5, y: 0.5 }
export const clampPosition = (value: number) => Math.min(1, Math.max(0, value))

export function coverFrame(image: HTMLImageElement, crop: Crop) {
  const scale = Math.max(coverWidth / image.naturalWidth, coverHeight / image.naturalHeight) * crop.zoom
  const width = Math.max(coverWidth, image.naturalWidth * scale)
  const height = Math.max(coverHeight, image.naturalHeight * scale)
  return { width, height, x: (width - coverWidth) * crop.x, y: (height - coverHeight) * crop.y }
}

export function drawCover(canvas: HTMLCanvasElement, image: HTMLImageElement, crop: Crop) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Не удалось обработать изображение.')
  const { width, height, x, y } = coverFrame(image, crop)
  context.clearRect(0, 0, coverWidth, coverHeight)
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, -x, -y, width, height)
}

export async function renderCover(image: HTMLImageElement, crop: Crop) {
  const canvas = document.createElement('canvas')
  canvas.width = coverWidth
  canvas.height = coverHeight
  try {
    drawCover(canvas, image, crop)
    for (const quality of [0.86, 0.74, 0.6]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality))
      if (!blob?.size || blob.type !== 'image/webp') throw new Error('Браузер не смог сохранить изображение в WebP.')
      if (blob.size <= coverLimit) return blob
    }
    throw new Error('Не удалось уменьшить размер обложки. Выберите другое изображение.')
  } finally {
    canvas.width = canvas.height = 0
  }
}
