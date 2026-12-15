import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DecorationArt } from '../components/DecorationLibrary'
import { shuffleMatchingRightColumn, type MaterialBlock, type MatchPair, type WorksheetMaterial } from '../materials/types'
import type { StickerAsset } from '../materials/stickers'

type PdfNode = string | { [key: string]: unknown }
type ImageResource = { data: string; svg?: string }
type PageMetrics = { width: number; height: number; screenWidth: number }
type PdfDiagnosticContext = { pageId: string; blockId?: string; blockKind?: string }

export class PdfExportError extends Error {
  readonly diagnostic: Record<string, unknown>

  constructor(message: string, diagnostic: Record<string, unknown>) {
    super(message)
    this.name = 'PdfExportError'
    this.diagnostic = diagnostic
  }
}

function safeNumber(
  value: unknown,
  fallback: number,
  field: string,
  context: PdfDiagnosticContext,
  validate: (number: number) => boolean = Number.isFinite,
) {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim() !== ''
      ? Number(value)
      : Number.NaN
  if (value === undefined || value === null) return fallback
  if (Number.isFinite(parsed) && validate(parsed)) return parsed

  console.warn('[Worksheet Studio PDF] Некорректное числовое поле; применено значение по умолчанию.', {
    field,
    value: typeof value === 'string' || typeof value === 'number' ? value : String(value),
    ...context,
    fallback,
  })
  return fallback
}

function assertPdfNumbers(value: unknown, context: PdfDiagnosticContext, path = 'document') {
  const reportInvalid = (field: string, invalidValue: unknown): never => {
    const diagnostic = { field, value: String(invalidValue), ...context }
    console.error('[Worksheet Studio PDF] Обнаружено некорректное число перед передачей в pdfmake.', diagnostic)
    throw new PdfExportError('Не удалось подготовить PDF из-за некорректных числовых настроек. Проверьте декор на указанной странице и повторите экспорт.', diagnostic)
  }
  if (typeof value === 'number' && !Number.isFinite(value)) reportInvalid(path, value)
  if (!value || typeof value !== 'object') return
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertPdfNumbers(item, context, `${path}[${index}]`))
    return
  }
  const vector = value as Record<string, unknown>
  const requiredVectorFields = vector.type === 'ellipse'
    ? ['x', 'y', 'r1', 'r2']
    : vector.type === 'rect'
      ? ['x', 'y', 'w', 'h']
      : vector.type === 'line'
        ? ['x1', 'y1', 'x2', 'y2']
        : []
  for (const field of requiredVectorFields) {
    if (typeof vector[field] !== 'number' || !Number.isFinite(vector[field])) {
      reportInvalid(`${path}.${field}`, vector[field])
    }
  }
  for (const [key, nested] of Object.entries(value)) {
    if (typeof nested === 'function') continue
    assertPdfNumbers(nested, context, `${path}.${key}`)
  }
}

const colors = {
  navy: '#172554',
  pink: '#F02F87',
  softPink: '#F9B8D7',
  pinkLine: '#F5D6E6',
  blue: '#65A9E8',
  blueWash: '#DCEEFF',
  blueLine: '#C8E1F7',
  muted: '#66708B',
  white: '#FFFFFF',
}

const mathSymbols: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', theta: 'θ', pi: 'π', sigma: 'σ',
  times: '×', cdot: '·', div: '÷', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
  pm: '±', infty: '∞', degree: '°', sqrt: '√', approx: '≈', mu: 'μ', omega: 'ω',
}

export async function exportWorksheetPdf(
  material: WorksheetMaterial,
  stickers: StickerAsset[],
  onProgress: (message: string) => void,
) {
  const pages = material.pages.filter((page) => page.blocks.length > 0)
  if (pages.length === 0) throw new Error('Добавьте содержимое на страницу перед экспортом PDF.')

  onProgress('Подготавливаем страницы…')
  const stickerById = new Map(stickers.map((sticker) => [sticker.id, sticker]))
  const resourceCache = new Map<string, Promise<ImageResource>>()
  const getResource = (key: string, load: () => Promise<ImageResource>) => {
    let resource = resourceCache.get(key)
    if (!resource) {
      resource = load()
      resourceCache.set(key, resource)
    }
    return resource
  }

  const metrics = material.page.orientation === 'portrait'
    ? { width: 595.28, height: 841.89, screenWidth: 650 }
    : { width: 841.89, height: 595.28, screenWidth: 920 }

  const pageNodes: PdfNode[] = []
  for (const [pageIndex, page] of pages.entries()) {
    const pageContext: PdfDiagnosticContext = { pageId: page.id }
    const nodes: PdfNode[] = []
    if (pageIndex > 0) nodes.push({ text: ' ', fontSize: 1, margin: [0, 0, 0, 0], pageBreak: 'before' })
    if (pageIndex === 0) nodes.push(...makePageHeading(material))

    const decorations = page.blocks
      .map((block, index) => ({ block, index }))
      .filter(({ block }) => block.kind === 'decoration' && Boolean(block.stickerId || block.decorationId))
      .sort((a, b) => {
        const aLayer = safeNumber(a.block.decorationLayer, a.index, 'decorationLayer', { ...pageContext, blockId: a.block.id, blockKind: a.block.kind })
        const bLayer = safeNumber(b.block.decorationLayer, b.index, 'decorationLayer', { ...pageContext, blockId: b.block.id, blockKind: b.block.kind })
        return aLayer - bLayer
      })
    for (const { block } of decorations) {
      const context = { ...pageContext, blockId: block.id, blockKind: block.kind }
      const decoration = await renderDecoration(block, stickerById, getResource, metrics, page.id)
      assertPdfNumbers(decoration, context)
      nodes.push(decoration)
    }

    for (const block of page.blocks) {
      if (block.kind === 'decoration') continue
      const blockNodes = await renderBlock(block, getResource, metrics)
      if (blockNodes.length > 0) {
        const context = { ...pageContext, blockId: block.id, blockKind: block.kind }
        assertPdfNumbers(blockNodes, context)
        nodes.push({ stack: blockNodes, unbreakable: true, margin: [0, 0, 0, 3] })
      }
    }

    pageNodes.push(...nodes)
  }

  onProgress('Формируем PDF…')
  await document.fonts.ready
  const [{ default: pdfMake }, { default: virtualFileSystem }] = await Promise.all([
    import('pdfmake/build/pdfmake.js'),
    import('pdfmake/build/vfs_fonts.js'),
  ])
  if (!virtualFileSystem['Roboto-Regular.ttf'] || !virtualFileSystem['Roboto-Medium.ttf']) {
    throw new Error('Не удалось загрузить встроенные шрифты PDF.')
  }
  pdfMake.addVirtualFileSystem(virtualFileSystem)

  const filename = `${safeFilename(material.title)}.pdf`
  const definition = {
    pageSize: 'A4',
    pageOrientation: material.page.orientation,
    pageMargins: [42, 48, 42, 44],
    info: {
      title: material.title || 'Рабочий лист',
      subject: [material.subject, material.topic, material.audience].filter(Boolean).join(' · '),
      creator: 'Worksheet Studio',
    },
    defaultStyle: { font: 'Roboto', fontSize: 10, color: colors.navy, lineHeight: 1.25 },
    styles: {
      documentTitle: { fontSize: 22, bold: true, color: colors.navy, margin: [0, 0, 0, 5] },
      documentMeta: { fontSize: 8, color: colors.muted, margin: [0, 0, 0, 17] },
      blockHeading: { fontSize: 15, bold: true, color: colors.navy, margin: [0, 4, 0, 9] },
      question: { fontSize: 10, bold: true, color: colors.navy, margin: [0, 5, 0, 6] },
      body: { fontSize: 10, color: colors.navy, margin: [0, 2, 0, 8] },
      hint: { fontSize: 8, color: colors.muted },
    },
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        { text: material.title || 'Worksheet Studio', alignment: 'left' },
        { text: `${currentPage} / ${pageCount}`, alignment: 'right' },
      ],
      fontSize: 8,
      color: colors.muted,
      margin: [42, 0, 42, 18],
    }),
    content: pageNodes,
  }

  onProgress('Подготавливаем файл к скачиванию…')
  assertPdfNumbers(definition, { pageId: pages[0].id })
  await pdfMake.createPdf(definition).download(filename)
  return filename
}

function makePageHeading(material: WorksheetMaterial): PdfNode[] {
  const nodes: PdfNode[] = [{ text: material.title || 'Рабочий лист', style: 'documentTitle' }]
  const metadata = [material.subject, material.topic, material.audience].filter(Boolean).join(' · ')
  if (metadata) nodes.push({ text: metadata, style: 'documentMeta' })
  else nodes.push({ text: '', fontSize: 1, margin: [0, 0, 0, 12] })
  return nodes
}

async function renderBlock(
  block: MaterialBlock,
  getResource: (key: string, load: () => Promise<ImageResource>) => Promise<ImageResource>,
  metrics: PageMetrics,
): Promise<PdfNode[]> {
  const paragraph = block.content ?? ''
  switch (block.kind) {
    case 'heading':
      return [{ text: mathText(block.content || block.title), style: 'blockHeading', margin: [0, 8, 0, 8] }]
    case 'text':
      return [{ text: mathText(paragraph), style: 'body', margin: [0, 2, 0, 10] }]
    case 'image':
      if (!block.imageDataUrl) return []
      {
        const resource = await getResource(`user:${block.imageDataUrl}`, async () => ({ data: block.imageDataUrl!, ...(svgFromDataUri(block.imageDataUrl!) ? { svg: svgFromDataUri(block.imageDataUrl!) } : {}) }))
        return [imageNode(resource, metrics)]
      }
    case 'divider':
      return [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: metrics.width - 84, y2: 0, lineWidth: 0.7, lineColor: colors.blueLine }], margin: [0, 8, 0, 12] }]
    case 'single-choice':
    case 'multiple-choice':
      return [
        questionText(paragraph),
        choiceOptions(block.options ?? [], block.kind === 'multiple-choice'),
      ]
    case 'fill-blanks':
      return [questionText(paragraph), answerLines(2, 22, metrics.width - 84)]
    case 'matching':
      return [renderMatching(block)]
    case 'sequence':
      return [renderSequence(block)]
    case 'short-answer':
      return [questionText(paragraph), answerLines(1, 22, metrics.width - 84)]
    case 'drag-drop':
      return [questionText(paragraph), renderDragDrop(block, metrics.width - 84)]
    case 'long-answer':
      return [questionText(paragraph), answerLines(3, 25, metrics.width - 84)]
    case 'decoration':
      return []
    default:
      return [{ text: mathText(paragraph || block.title), style: 'body' }]
  }

}

function imageNode(resource: ImageResource, pageMetrics: PageMetrics): PdfNode {
  return resource.svg
    ? { svg: resource.svg, fit: [pageMetrics.width - 84, 400], alignment: 'center', margin: [0, 4, 0, 12] }
    : { image: resource.data, fit: [pageMetrics.width - 84, 400], alignment: 'center', margin: [0, 4, 0, 12] }
}

function questionText(text: string): PdfNode {
  return { text: mathText(text), style: 'question', margin: [0, 5, 0, 7] }
}

function choiceOptions(options: NonNullable<MaterialBlock['options']>, multiple: boolean): PdfNode {
  if (options.length === 0) return { text: '' }
  const rows = options.map((option) => ({
    columns: [
      {
        canvas: [multiple
          ? { type: 'rect', x: 1, y: 1, w: 12, h: 12, lineWidth: 1.1, lineColor: colors.blue }
          : { type: 'ellipse', x: 7, y: 7, r1: 6, r2: 6, lineWidth: 1.1, lineColor: colors.blue }],
        width: 18,
      },
      { text: mathText(option.text), width: '*' },
    ],
    columnGap: 6,
    margin: [0, 3, 0, 3],
  }))
  return { stack: rows, margin: [2, 0, 0, 10] }
}

function answerLines(count: number, gap = 22, width = 510): PdfNode {
  return {
    stack: Array.from({ length: count }, () => ({
      canvas: [{ type: 'line', x1: 0, y1: 0, x2: width, y2: 0, lineWidth: 0.55, lineColor: colors.blueLine }],
      margin: [0, gap, 0, 0],
    })),
    margin: [0, 2, 0, 13],
  }
}

function renderMatching(block: MaterialBlock): PdfNode {
  const pairs = block.pairs ?? []
  const shuffled = shuffleMatchingRightColumn(block.id, pairs)
  const column = (heading: string, content: PdfNode[], color: string) => ({
    stack: [
      { text: heading, bold: true, fontSize: 9, color: colors.navy, margin: [0, 0, 0, 6] },
      ...content,
    ],
    width: '*',
    color,
  })
  const pairCards = (items: MatchPair[], side: 'left' | 'right') => items.map((pair, itemIndex) => ({
    table: {
      widths: [23, '*'],
      body: [[
        { text: side === 'left' ? String(itemIndex + 1) : letterFor(itemIndex), bold: true, alignment: 'center', color: side === 'left' ? colors.pink : colors.navy, fillColor: side === 'left' ? '#FCEAF3' : colors.blueWash },
        { text: mathText(side === 'left' ? pair.left || 'Элемент без названия' : pair.right || 'Вариант без названия'), color: colors.navy, fillColor: side === 'left' ? '#FFF7FB' : '#F6FAFF' },
      ]],
    },
    layout: {
      hLineWidth: () => 0.5,
      vLineWidth: () => 0.5,
      hLineColor: () => side === 'left' ? colors.pinkLine : colors.blueLine,
      vLineColor: () => side === 'left' ? colors.pinkLine : colors.blueLine,
      paddingLeft: () => 7,
      paddingRight: () => 7,
      paddingTop: () => 7,
      paddingBottom: () => 7,
    },
    margin: [0, 0, 0, 7],
  }))
  return {
    stack: [
      { text: mathText(block.title || 'Сопоставление'), bold: true, fontSize: 12, margin: [0, 10, 0, 3] },
      { text: mathText(block.content || 'Соедините элементы слева с подходящими вариантами справа.'), style: 'hint', margin: [0, 0, 0, 8] },
      {
        columns: [
          column('ЭЛЕМЕНТЫ', pairCards(pairs, 'left'), colors.pink),
          column('ВАРИАНТЫ ОТВЕТА', pairCards(shuffled, 'right'), colors.blue),
        ],
        columnGap: 54,
      },
    ],
    margin: [0, 0, 0, 12],
  }
}

function renderSequence(block: MaterialBlock): PdfNode {
  return {
    stack: [
      questionText(block.content),
      ...(block.sequenceItems ?? []).map((item, index) => ({
        table: { widths: [29, '*'], body: [[
          { text: String(index + 1).padStart(2, '0'), bold: true, alignment: 'center', color: colors.pink, fillColor: '#FCEAF3' },
          { text: mathText(item || 'Шаг без описания'), color: colors.navy, fillColor: '#FFF8FB' },
        ]] },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
          hLineColor: () => colors.pinkLine,
          vLineColor: () => colors.pinkLine,
          paddingLeft: () => 8,
          paddingRight: () => 8,
          paddingTop: () => 8,
          paddingBottom: () => 8,
        },
        margin: [0, 0, 0, 6],
      })),
    ],
    margin: [0, 0, 0, 10],
  }
}

function renderDragDrop(block: MaterialBlock, contentWidth: number): PdfNode {
  const entries = (block.dragItems ?? []).map((value) => {
    const parts = value.split(/\s*(?:→|->|=>)\s*/)
    return { object: parts[0]?.trim() ?? value, group: parts.length > 1 ? parts.slice(1).join(' ').trim() : '' }
  }).filter((entry) => entry.object)
  const groups = [...new Set(entries.map((entry) => entry.group).filter(Boolean))]
  const objectCards = entries.map((entry) => ({
    table: { widths: ['*'], body: [[{ text: mathText(entry.object), color: colors.navy, fillColor: '#FFF7FB' }]] },
    layout: { hLineColor: () => colors.pinkLine, vLineColor: () => colors.pinkLine, hLineWidth: () => 0.6, vLineWidth: () => 0.6, paddingLeft: () => 8, paddingRight: () => 8, paddingTop: () => 7, paddingBottom: () => 7 },
    margin: [0, 0, 0, 6],
  }))
  const destinations = groups.length > 0 ? groups : ['Группа 1']
  const groupAreas = destinations.map((group) => ({
    stack: [
      { text: mathText(group), bold: true, color: colors.navy, margin: [0, 0, 0, 5] },
      { canvas: [{ type: 'rect', x: 0, y: 0, w: (contentWidth - 18) / 2, h: 48, lineWidth: 0.7, dash: { length: 3 }, lineColor: colors.blue, color: '#F8FBFF' }] },
    ],
    margin: [0, 0, 0, 9],
  }))
  return {
    stack: [
      { text: 'Объекты', bold: true, fontSize: 9, color: colors.navy, margin: [0, 4, 0, 6] },
      { columns: [{ stack: objectCards, width: '*' }, { stack: groupAreas, width: '*' }], columnGap: 18 },
    ],
    margin: [0, 0, 0, 10],
  }
}

async function renderDecoration(
  block: MaterialBlock,
  stickers: Map<string, StickerAsset>,
  getResource: (key: string, load: () => Promise<ImageResource>) => Promise<ImageResource>,
  metrics: PageMetrics,
  pageId: string,
): Promise<PdfNode> {
  const context = { pageId, blockId: block.id, blockKind: block.kind }
  const sizePx = safeNumber(block.decorationSize, 56, 'decorationSize', context, (number) => number > 0 && number <= 2000)
  const rotation = safeNumber(block.decorationRotation, 0, 'decorationRotation', context, (number) => number >= 0 && number <= 360)
  const x = safeNumber(block.decorationX, 50, 'decorationX', context, (number) => number >= 0 && number <= 100)
  const y = safeNumber(block.decorationY, 16, 'decorationY', context, (number) => number >= 0 && number <= 100)
  const sizePt = Math.max(12, sizePx) * metrics.width / metrics.screenWidth
  const centerX = metrics.width * x / 100
  const centerY = metrics.height * y / 100
  let resource: ImageResource
  let width = sizePt
  let height = sizePt

  if (block.stickerId) {
    const sticker = stickers.get(block.stickerId)
    if (!sticker) throw new Error(`Не найден стикер «${block.title}». Проверьте локальный каталог украшений и повторите экспорт.`)
    resource = await getResource(`sticker:${sticker.id}`, () => fetchImageResource(sticker.url))
    if (rotation !== 0 && !resource.svg) {
      const rotated = await rotateRasterImage(resource.data, sizePt, rotation, context)
      resource = { data: rotated.data }
      width = rotated.width
      height = rotated.height
    }
  } else if (block.decorationId) {
    const markup = renderToStaticMarkup(createElement(DecorationArt, { id: block.decorationId, size: 64 }))
    const colored = markup.replaceAll('currentColor', block.decorationColor ?? colors.pink)
    const openingEnd = colored.indexOf('>')
    const closingStart = colored.lastIndexOf('</svg>')
    if (openingEnd < 0 || closingStart < 0) throw new Error('Не удалось подготовить SVG-украшение к PDF.')
    const svg = `${colored.slice(0, openingEnd).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"') }><g transform="rotate(${rotation} 32 32)">${colored.slice(openingEnd + 1, closingStart)}</g></svg>`
    resource = { data: '', svg }
  } else {
    return { text: '' }
  }

  const image = resource.svg
    ? { svg: resource.svg, fit: [sizePt, sizePt], absolutePosition: { x: centerX - sizePt / 2, y: centerY - sizePt / 2 } }
    : { image: resource.data, fit: [width, height], absolutePosition: { x: centerX - width / 2, y: centerY - height / 2 } }
  return image
}

async function fetchImageResource(url: string): Promise<ImageResource> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Не удалось загрузить изображение ${url} (${response.status}).`)
  const blob = await response.blob()
  const data = await blobToDataUri(blob)
  const svg = svgFromDataUri(data)
  return { data, ...(svg ? { svg } : {}) }
}

async function blobToDataUri(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`
}

function svgFromDataUri(data: string): string | undefined {
  const match = data.match(/^data:image\/svg\+xml(?:;charset=[^;,]+)?(;base64)?,(.*)$/i)
  if (!match) return undefined
  const source = match[1]
    ? new TextDecoder().decode(Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0)))
    : decodeURIComponent(match[2])
  return source.includes('<svg') ? source : undefined
}

async function rotateRasterImage(data: string, sizePt: number, degrees: number, diagnosticContext: PdfDiagnosticContext) {
  const image = new Image()
  image.src = data
  await image.decode()

  if (!Number.isFinite(image.naturalWidth) || image.naturalWidth <= 0) throw invalidImageDimension('image.naturalWidth', image.naturalWidth, diagnosticContext)
  if (!Number.isFinite(image.naturalHeight) || image.naturalHeight <= 0) throw invalidImageDimension('image.naturalHeight', image.naturalHeight, diagnosticContext)

  const pixelsPerPoint = 300 / 72
  const side = Math.max(1, Math.round(sizePt * pixelsPerPoint))
  const angle = degrees * Math.PI / 180
  const scaledWidth = Math.min(side / image.naturalWidth, side / image.naturalHeight) * image.naturalWidth
  const scaledHeight = Math.min(side / image.naturalWidth, side / image.naturalHeight) * image.naturalHeight
  const rotatedWidth = Math.ceil(Math.abs(scaledWidth * Math.cos(angle)) + Math.abs(scaledHeight * Math.sin(angle)))
  const rotatedHeight = Math.ceil(Math.abs(scaledWidth * Math.sin(angle)) + Math.abs(scaledHeight * Math.cos(angle)))
  if (!Number.isFinite(rotatedWidth) || rotatedWidth <= 0) throw invalidImageDimension('rotatedImage.width', rotatedWidth, diagnosticContext)
  if (!Number.isFinite(rotatedHeight) || rotatedHeight <= 0) throw invalidImageDimension('rotatedImage.height', rotatedHeight, diagnosticContext)
  const canvas = document.createElement('canvas')
  canvas.width = rotatedWidth
  canvas.height = rotatedHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Не удалось повернуть стикер для PDF.')
  context.translate(rotatedWidth / 2, rotatedHeight / 2)
  context.rotate(angle)
  context.drawImage(image, -scaledWidth / 2, -scaledHeight / 2, scaledWidth, scaledHeight)
  const rotatedData = canvas.toDataURL('image/png')
  return {
    data: rotatedData,
    width: rotatedWidth / pixelsPerPoint,
    height: rotatedHeight / pixelsPerPoint,
  }
}

function invalidImageDimension(field: string, value: number, context: PdfDiagnosticContext) {
  const diagnostic = { field, value: String(value), ...context }
  console.error('[Worksheet Studio PDF] Некорректный размер изображения перед передачей в pdfmake.', diagnostic)
  return new PdfExportError('Не удалось подготовить стикер для PDF из-за некорректных размеров изображения.', diagnostic)
}

function mathText(source: string) {
  const text = source
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\(?:frac|dfrac)\{([^{}]+)\}\{([^{}]+)\}/g, '($1)⁄($2)')
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/\\([a-z]+)/gi, (whole, command: string) => mathSymbols[command.toLowerCase()] ?? whole)
    .replace(/\$/g, '')
  const runs: PdfNode[] = []
  const expression = /([_^])(?:\{([^{}]+)\}|([\p{L}\d+\-=()]+))/gu
  let cursor = 0
  for (const match of text.matchAll(expression)) {
    const index = match.index ?? 0
    if (index > cursor) runs.push({ text: text.slice(cursor, index) })
    runs.push({ text: match[2] ?? match[3] ?? '', [match[1] === '^' ? 'sup' : 'sub']: true })
    cursor = index + match[0].length
  }
  if (cursor < text.length) runs.push({ text: text.slice(cursor) })
  return runs.length > 0 ? runs : [{ text: text || '' }]
}

function letterFor(index: number) {
  let number = index + 1
  let letter = ''
  while (number > 0) {
    number -= 1
    letter = String.fromCharCode(65 + number % 26) + letter
    number = Math.floor(number / 26)
  }
  return letter
}

function safeFilename(title: string) {
  const withoutInvalidPathChars = title.normalize('NFKC').replace(/[<>:"/\\|?*]/g, ' ')
  let normalized = Array.from(withoutInvalidPathChars, (character) => {
    const code = character.charCodeAt(0)
    return code < 32 || code === 127 ? ' ' : character
  }).join('').replace(/\s+/g, ' ').trim().replace(/[. ]+$/g, '')
  while (/\.pdf$/i.test(normalized)) normalized = normalized.slice(0, -4).trim().replace(/[. ]+$/g, '')
  normalized = normalized.replace(/[. ]+$/g, '').slice(0, 120).trim()
  if (!normalized) normalized = 'Рабочий лист'
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(normalized)) normalized = `worksheet-${normalized}`
  return normalized
}
