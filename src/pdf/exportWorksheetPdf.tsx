import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DecorationArt } from '../components/DecorationLibrary'
import { shuffleMatchingRightColumn, type MaterialBlock, type MatchPair, type WorksheetMaterial } from '../materials/types'
import { resolveWorksheetTheme } from '../materials/themes'
import type { WorksheetThemeColors } from '../materials/types'
import type { StickerAsset } from '../materials/stickers'

type PdfNode = string | { [key: string]: unknown }
type ImageResource = { data: string; svg?: string }
type PageMetrics = { width: number; height: number; screenWidth: number }
type PdfDiagnosticContext = { pageId: string; blockId?: string; blockKind?: string }
type PdfColors = { navy: string; heading: string; pink: string; pinkLine: string; blue: string; blueWash: string; blueLine: string; muted: string; white: string; taskBackground: string; answerBackground: string; decoration: string }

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

function toPdfColors(theme: WorksheetThemeColors): PdfColors {
  return {
    navy: theme.text,
    heading: theme.heading,
    pink: theme.accent,
    pinkLine: theme.border,
    blue: theme.answerLine,
    blueWash: theme.answerBackground,
    blueLine: theme.divider,
    muted: theme.secondaryText,
    white: theme.pageBackground,
    taskBackground: theme.taskBackground,
    answerBackground: theme.answerBackground,
    decoration: theme.decoration,
  }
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
  const colors = toPdfColors(resolveWorksheetTheme(material.theme, material.themeOverrides))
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
    nodes.push(...makePageHeading(material))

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
      const decoration = await renderDecoration(block, stickerById, getResource, metrics, page.id, colors)
      assertPdfNumbers(decoration, context)
      nodes.push(decoration)
    }

    for (const block of page.blocks) {
      if (block.kind === 'decoration') continue
      const blockNodes = await renderBlock(block, getResource, metrics, colors)
      if (blockNodes.length > 0) {
        const context = { ...pageContext, blockId: block.id, blockKind: block.kind }
        assertPdfNumbers(blockNodes, context)
        nodes.push({ stack: blockNodes, unbreakable: true, margin: [0, 0, 0, 7] })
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
    pageMargins: [44, 39, 44, 46],
    info: {
      title: material.title || 'Рабочий лист',
      subject: [material.subject, material.topic, material.audience].filter(Boolean).join(' · '),
      creator: 'Worksheet Studio',
    },
    defaultStyle: { font: 'Roboto', fontSize: 10, color: colors.navy, lineHeight: 1.25 },
    styles: {
      documentTitle: { fontSize: 22, bold: true, color: colors.heading, margin: [0, 0, 0, 5] },
      documentMeta: { fontSize: 8, color: colors.muted, margin: [0, 0, 0, 17] },
      blockHeading: { fontSize: 15, bold: true, color: colors.heading, margin: [0, 4, 0, 9] },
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
      margin: [44, 0, 44, 18],
    }),
    background: { canvas: [{ type: 'rect', x: 0, y: 0, w: metrics.width, h: metrics.height, color: colors.white }] },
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
  colors: PdfColors,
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
      return [renderQuestionCard(block, metrics, colors)]
    case 'fill-blanks':
      return [renderQuestionCard(block, metrics, colors)]
    case 'matching':
      return [renderMatching(block, colors, metrics.width - 88, metrics.width / metrics.screenWidth)]
    case 'sequence':
      return [renderSequence(block, colors, metrics.width - 88, metrics.width / metrics.screenWidth)]
    case 'short-answer':
      return [renderQuestionCard(block, metrics, colors)]
    case 'drag-drop':
      return [renderQuestionCard(block, metrics, colors)]
    case 'long-answer':
      return [renderQuestionCard(block, metrics, colors)]
    case 'decoration':
      return []
    default:
      return [{ text: mathText(paragraph || block.title), style: 'body' }]
  }

}

function imageNode(resource: ImageResource, pageMetrics: PageMetrics): PdfNode {
  return resource.svg
    ? { svg: resource.svg, fit: [pageMetrics.width - 88, 284], alignment: 'center', margin: [0, 4, 0, 12] }
    : { image: resource.data, fit: [pageMetrics.width - 88, 284], alignment: 'center', margin: [0, 4, 0, 12] }
}

type WrappedText = { value: string; lines: string[]; height: number }
type VectorCard = { node: PdfNode; height: number }

function pdfPlainText(source: string) {
  const parsed = mathText(source)
  return Array.isArray(parsed)
    ? parsed.map((part) => typeof part === 'string' ? part : String(part.text ?? '')).join('')
    : String(parsed)
}

function wrapPdfText(source: string, width: number, fontSize: number, lineHeight: number): WrappedText {
  const plainText = pdfPlainText(source)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (context) context.font = `${fontSize * 4 / 3}px Roboto`
  const measure = (value: string) => context?.measureText(value).width ?? value.length * fontSize * 0.52
  const maxWidth = Math.max(1, width * 4 / 3 * 0.97)
  const lines = plainText.split('\n').flatMap((paragraph) => {
    if (!paragraph) return ['']
    const words = paragraph.split(/\s+/).filter(Boolean)
    const wrapped: string[] = []
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (!line || measure(candidate) <= maxWidth) {
        line = candidate
        continue
      }
      wrapped.push(line)
      line = ''
      let fragment = ''
      for (const character of word) {
        if (fragment && measure(fragment + character) > maxWidth) {
          wrapped.push(fragment)
          fragment = character
        } else fragment += character
      }
      line = fragment
    }
    if (line) wrapped.push(line)
    return wrapped.length > 0 ? wrapped : ['']
  })
  return { value: lines.join('\n'), lines, height: lines.length * fontSize * lineHeight }
}

function roundedShell(content: PdfNode[], width: number, contentHeight: number, scale: number, colors: PdfColors): PdfNode {
  const paddingX = 5 * scale
  const paddingY = 9 * scale
  const height = contentHeight + paddingY * 2
  return {
    stack: [
      { canvas: [{ type: 'rect', x: 0, y: 0, w: width, h: height, r: 7 * scale, lineWidth: 0.85, lineColor: colors.pinkLine, color: colors.taskBackground }] },
      { stack: content, margin: [-height + paddingY, paddingX, paddingX, paddingY] },
    ],
  }
}

function roundedLabelCard(
  width: number,
  label: string,
  source: string,
  colors: PdfColors,
  scale: number,
  side: 'pink' | 'blue',
  minHeightPx: number,
  sequenceRow = false,
): VectorCard {
  const paddingX = 8 * scale
  const paddingY = (sequenceRow ? 8 : 9) * scale
  const markerSize = (sequenceRow ? 27 : 23) * scale
  const gap = (sequenceRow ? 10 : 8) * scale
  const arrowWidth = sequenceRow ? 16 * scale : 0
  const fontSize = 10 * scale
  const lineHeight = sequenceRow ? 1.6 : 1.55
  const textWidth = Math.max(20, width - paddingX * 2 - markerSize - gap - arrowWidth - (arrowWidth ? gap : 0))
  const wrapped = wrapPdfText(source, textWidth, fontSize, lineHeight)
  const height = Math.max(minHeightPx * scale, paddingY * 2 + Math.max(markerSize, wrapped.height) + 1.5 * scale)
  const borderColor = side === 'pink' ? colors.pinkLine : colors.blueLine
  const markerFill = colors.answerBackground
  const markerTextColor = side === 'pink' ? colors.pink : colors.navy
  const vectors: Record<string, unknown>[] = [
    { type: 'rect', x: 0, y: 0, w: width, h: height, r: (sequenceRow ? 9 : 8) * scale, lineWidth: 0.85, lineColor: borderColor, color: colors.taskBackground },
    { type: 'rect', x: paddingX, y: paddingY, w: markerSize, h: markerSize, r: (sequenceRow ? 8 : 7) * scale, lineWidth: 0, color: markerFill },
  ]
  if (arrowWidth) {
    const x = width - paddingX - arrowWidth
    const y = paddingY + 6 * scale
    vectors.push(
      { type: 'line', x1: x + 1 * scale, y1: y + 6 * scale, x2: x + 11 * scale, y2: y + 6 * scale, lineWidth: 1.15, lineColor: colors.blue },
      { type: 'polyline', points: [{ x: x + 7 * scale, y: y + 2 * scale }, { x: x + 12 * scale, y: y + 6 * scale }, { x: x + 7 * scale, y: y + 10 * scale }], lineWidth: 1.15, lineColor: colors.blue },
    )
  }
  const labelFontSize = (sequenceRow ? 10 : 9) * scale
  const textColumnHeight = Math.max(wrapped.height + (sequenceRow ? 4 * scale : 0), labelFontSize * 1.25)
  const textTop = paddingY
  const textBottom = Math.max(0, height - textTop - textColumnHeight)
  const node: PdfNode = {
    stack: [
      { canvas: vectors },
      {
        columns: [
          { text: label, width: markerSize, alignment: 'center', bold: true, fontSize: labelFontSize, color: markerTextColor, margin: [0, Math.max(0, (markerSize - labelFontSize * 1.25) / 2), 0, 0] },
          { text: mathText(wrapped.value), width: '*', fontSize, lineHeight, color: colors.navy, margin: [0, sequenceRow ? 4 * scale : 0, 0, 0] },
        ],
        columnGap: gap,
        margin: [-height + textTop, paddingX, paddingX + arrowWidth + (arrowWidth ? gap : 0), textBottom],
      },
    ],
  }
  return { node, height }
}

function renderMatching(block: MaterialBlock, colors: PdfColors, pageContentWidth: number, scale: number): PdfNode {
  const pairs = block.pairs ?? []
  const shuffled = shuffleMatchingRightColumn(block.id, pairs)
  const width = pageContentWidth - 10 * scale
  const columnGap = Math.min(88 * scale, Math.max(24 * scale, width * 0.16))
  const columnWidth = (width - columnGap) / 2
  const fontTitle = 14 * scale
  const fontBody = 10 * scale
  const fontLabel = 9 * scale
  const title = wrapPdfText(block.title || '\u0421\u043e\u043f\u043e\u0441\u0442\u0430\u0432\u043b\u0435\u043d\u0438\u0435', width, fontTitle, 1.3)
  const instruction = wrapPdfText(block.content || '\u0421\u043e\u0435\u0434\u0438\u043d\u0438\u0442\u0435 \u043b\u0438\u043d\u0438\u044f\u043c\u0438 \u044d\u043b\u0435\u043c\u0435\u043d\u0442\u044b \u0441\u043b\u0435\u0432\u0430 \u0438 \u0441\u043e\u043e\u0442\u0432\u0435\u0442\u0441\u0442\u0432\u0443\u044e\u0449\u0438\u0435 \u0432\u0430\u0440\u0438\u0430\u043d\u0442\u044b \u0441\u043f\u0440\u0430\u0432\u0430.', width, fontBody, 1.55)
  const makeColumn = (heading: string, items: MatchPair[], side: 'left' | 'right') => {
    const cards = items.map((pair, index) => {
      const card = roundedLabelCard(columnWidth, side === 'left' ? String(index + 1) : letterFor(index), side === 'left' ? pair.left || '\u042d\u043b\u0435\u043c\u0435\u043d\u0442 \u0431\u0435\u0437 \u043d\u0430\u0437\u0432\u0430\u043d\u0438\u044f' : pair.right || '\u0412\u0430\u0440\u0438\u0430\u043d\u0442 \u0431\u0435\u0437 \u043d\u0430\u0437\u0432\u0430\u043d\u0438\u044f', colors, scale, side === 'left' ? 'pink' : 'blue', 48)
      return { ...card, node: { ...(card.node as Record<string, unknown>), margin: [0, 0, 0, index < items.length - 1 ? 9 * scale : 0] } as PdfNode }
    })
    const cardsHeight = cards.reduce((sum, card) => sum + card.height, 0) + Math.max(0, cards.length - 1) * 9 * scale
    const headingNode: PdfNode = { text: heading, bold: true, fontSize: fontLabel, lineHeight: 1.4, color: colors.navy, margin: [0, 0, 0, 1 * scale] }
    return {
      node: { stack: [headingNode, ...cards.map((card) => card.node)], width: '*', color: colors.navy } as PdfNode,
      height: fontLabel * 1.4 + 1 * scale + cardsHeight,
    }
  }
  const left = makeColumn('\u042d\u043b\u0435\u043c\u0435\u043d\u0442\u044b', pairs, 'left')
  const right = makeColumn('\u0412\u0430\u0440\u0438\u0430\u043d\u0442\u044b \u043e\u0442\u0432\u0435\u0442\u0430', shuffled, 'right')
  const titleNode: PdfNode = { text: mathText(title.value), bold: true, fontSize: fontTitle, lineHeight: 1.3, color: colors.heading, margin: [0, 6 * scale, 0, 4 * scale] }
  const instructionNode: PdfNode = { text: mathText(instruction.value), fontSize: fontBody, lineHeight: 1.55, color: colors.muted, margin: [0, 0, 0, 15 * scale] }
  const columnsNode: PdfNode = { columns: [left.node, right.node], columnGap, margin: [0, 0, 0, 0] }
  const contentHeight = 6 * scale + title.height + 4 * scale + instruction.height + 15 * scale + Math.max(left.height, right.height)
  return roundedShell([titleNode, instructionNode, columnsNode], pageContentWidth, contentHeight, scale, colors)
}

function renderSequence(block: MaterialBlock, colors: PdfColors, pageContentWidth: number, scale: number): PdfNode {
  const width = pageContentWidth - 10 * scale
  const rows = (block.sequenceItems ?? []).map((item, index) => roundedLabelCard(width, String(index + 1).padStart(2, '0'), item || '\u0428\u0430\u0433 \u0431\u0435\u0437 \u043e\u043f\u0438\u0441\u0430\u043d\u0438\u044f', colors, scale, index % 2 === 0 ? 'pink' : 'blue', 43, true))
  const prompt = block.content ? wrapPdfText(block.content, width, 10 * scale, 1.65) : { value: '', lines: [], height: 0 }
  const promptNode: PdfNode = { text: mathText(prompt.value), bold: true, fontSize: 10 * scale, lineHeight: 1.65, color: colors.navy }
  const rowsNode: PdfNode = { stack: rows.map((row, index) => ({ ...(row.node as Record<string, unknown>), margin: [0, 0, 0, index < rows.length - 1 ? 7 * scale : 0] })), margin: [0, 12 * scale, 0, 0] }
  const rowGap = 7 * scale
  const contentHeight = prompt.height + 12 * scale + rows.reduce((sum, row) => sum + row.height, 0) + Math.max(0, rows.length - 1) * rowGap
  return roundedShell([promptNode, rowsNode], pageContentWidth, contentHeight, scale, colors)
}

function renderQuestionCard(block: MaterialBlock, metrics: PageMetrics, colors: PdfColors): PdfNode {
  const scale = metrics.width / metrics.screenWidth
  const pageContentWidth = metrics.width - 88
  const width = pageContentWidth - 10 * scale
  const fontQuestion = 11 * scale
  const fontOption = 10 * scale
  const prompt = block.content ? wrapPdfText(block.content, width, fontQuestion, 1.65) : { value: '', lines: [], height: 0 }
  const content: PdfNode[] = []
  let contentHeight = prompt.height
  if (prompt.lines.length > 0) content.push({ text: mathText(prompt.value), bold: true, fontSize: fontQuestion, lineHeight: 1.65, color: colors.navy })

  if (block.kind === 'single-choice' || block.kind === 'multiple-choice') {
    const options = block.options ?? []
    const iconSize = 12 * scale
    const optionGap = 8 * scale
    const rows = options.map((option) => {
      const wrapped = wrapPdfText(option.text, width - iconSize - optionGap, fontOption, 1.45)
      const rowHeight = Math.max(iconSize, wrapped.height) + 6 * scale
      const vector = block.kind === 'multiple-choice'
        ? { type: 'rect', x: 1 * scale, y: 1 * scale, w: iconSize, h: iconSize, r: 2 * scale, lineWidth: 0.8, lineColor: colors.blue, color: colors.answerBackground }
        : { type: 'ellipse', x: iconSize / 2 + 1 * scale, y: iconSize / 2 + 1 * scale, r1: iconSize / 2, r2: iconSize / 2, lineWidth: 0.8, lineColor: colors.blue, color: colors.answerBackground }
      return {
        node: { columns: [{ canvas: [vector], width: iconSize + 2 * scale }, { text: mathText(wrapped.value), width: '*', fontSize: fontOption, lineHeight: 1.45, color: colors.muted }], columnGap: optionGap, margin: [2 * scale, 3 * scale, 0, 3 * scale] } as PdfNode,
        height: rowHeight,
      }
    })
    if (rows.length > 0) {
      content.push({ stack: rows.map((row) => row.node), margin: [0, 11 * scale, 0, 10 * scale] })
      contentHeight += 11 * scale + rows.reduce((sum, row) => sum + row.height, 0) + 10 * scale
    }
  } else if (block.kind === 'fill-blanks' || block.kind === 'short-answer' || block.kind === 'long-answer') {
    const count = block.kind === 'fill-blanks' ? 2 : block.kind === 'long-answer' ? 3 : 1
    const topGap = (block.kind === 'fill-blanks' ? 15 : block.kind === 'long-answer' ? 16 : 24) * scale
    const lineGap = (block.kind === 'long-answer' ? 18 : 14) * scale
    const lines = Array.from({ length: count }, (_, index) => ({
      canvas: [{ type: 'line', x1: 0, y1: 0, x2: width, y2: 0, lineWidth: 0.65, lineColor: colors.blue }],
      margin: [0, index === 0 ? topGap : lineGap, 0, 0],
    }))
    content.push({ stack: lines })
    contentHeight += topGap + count + lineGap * (count - 1)
  } else if (block.kind === 'drag-drop') {
    const items = block.dragItems ?? []
    const rows = items.map((item) => wrapPdfText(item, width, fontOption, 1.5))
    content.push({ stack: rows.map((row) => ({ text: mathText(row.value), fontSize: fontOption, lineHeight: 1.5, color: colors.muted, margin: [0, 0, 0, 7 * scale] })), margin: [0, 10 * scale, 0, 0] })
    contentHeight += 10 * scale + rows.reduce((sum, row) => sum + row.height + 7 * scale, 0)
  }

  return roundedShell(content, pageContentWidth, contentHeight, scale, colors)
}

async function renderDecoration(
  block: MaterialBlock,
  stickers: Map<string, StickerAsset>,
  getResource: (key: string, load: () => Promise<ImageResource>) => Promise<ImageResource>,
  metrics: PageMetrics,
  pageId: string,
  colors: PdfColors,
): Promise<PdfNode> {
  const context = { pageId, blockId: block.id, blockKind: block.kind }
  const sizePx = safeNumber(block.decorationSize, 56, 'decorationSize', context, (number) => number > 0 && number <= 2000)
  const rotation = safeNumber(block.decorationRotation, 0, 'decorationRotation', context, (number) => number >= 0 && number <= 360)
  const x = safeNumber(block.decorationX, 50, 'decorationX', context, (number) => number >= 0 && number <= 100)
  const y = safeNumber(block.decorationY, 16, 'decorationY', context, (number) => number >= 0 && number <= 100)
  const scale = metrics.width / metrics.screenWidth
  const sizePt = Math.max(12, sizePx) * scale
  const pageInsetX = 48 * scale
  const pageInsetTop = 43 * scale
  const pageInsetBottom = 50 * scale
  const centerX = pageInsetX + (metrics.width - pageInsetX * 2) * x / 100
  const centerY = pageInsetTop + (metrics.height - pageInsetTop - pageInsetBottom) * y / 100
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
    const colored = markup.replaceAll('currentColor', block.decorationColor ?? colors.decoration)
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
