import type { Rich } from './activity'
import { createId, labelForBlock, type MaterialBlock, type MaterialMeta } from './types'

export const cardBlockKinds = ['heading', 'text', 'formula', 'image', 'decoration', 'divider'] as const
export type CardBlockKind = typeof cardBlockKinds[number]
export type CardBlock = MaterialBlock & { kind: CardBlockKind; richHtml?: string }
export type SideName = 'front' | 'back'
export type CardFont = 'Manrope' | 'Playfair Display' | 'Arial' | 'Georgia'
export type CardWeight = 'normal' | 'bold' | 'italic' | 'bold-italic'
export type CardAppearance = {
  theme?: string
  background?: string
  textColor?: string
  accentColor?: string
  borderWidth?: number
  radius?: number
  padding?: number
  verticalAlign?: 'start' | 'center' | 'end'
  imageSize?: 'full' | 'compact'
  headingFont?: CardFont
  bodyFont?: CardFont
  headingSize?: number
  bodySize?: number
  headingWeight?: CardWeight
  bodyWeight?: CardWeight
  textAlign?: 'left' | 'center' | 'right'
}
export type CardSide = { id: string; blocks: CardBlock[]; appearance: CardAppearance }
export type Flashcard = { id: string } & Record<SideName, CardSide>
export type CardSet = MaterialMeta & {
  type: 'cards'
  cardSchemaVersion: 1
  appearance: CardAppearance
  items: Flashcard[]
}

export type LegacyCard = { id: string } & Record<SideName, Rich>
export type LegacyCardSet = MaterialMeta & { type: 'cards'; items: LegacyCard[] }

export const sideLabels = { front: 'Лицевая сторона', back: 'Оборотная сторона' }
export const sideNames = ['front', 'back'] as const

function emptySide(): CardSide {
  return { id: createId(), blocks: [], appearance: {} }
}

export function createCard(): Flashcard {
  return { id: createId(), front: emptySide(), back: emptySide() }
}

export function createCardSet(meta: MaterialMeta): CardSet {
  return { ...meta, type: 'cards', cardSchemaVersion: 1, items: [createCard()], appearance: {} }
}

export function isCardSet(doc: CardSet | LegacyCardSet): doc is CardSet {
  return 'cardSchemaVersion' in doc
}

export function openCardSet(doc: CardSet | LegacyCardSet): CardSet {
  if (isCardSet(doc)) {
    // Load only the editable side data. The student text is derived when publishing.
    const editableSide = ({ id, blocks, appearance }: CardSide): CardSide => ({ id, blocks, appearance })
    return {
      ...doc,
      items: doc.items.map(item => ({ ...item, front: editableSide(item.front), back: editableSide(item.back) })),
    }
  }

  function migrateSide(card: LegacyCard, name: SideName): CardSide {
    const rich = card[name]
    // Keep IDs consistent even if the legacy set is reopened before its first save.
    const id = `${card.id}:${name}`
    const blocks: CardBlock[] = rich.content || Object.keys(rich.formulas ?? {}).length
      ? [{ ...rich, id: `${id}:text`, kind: 'text', title: labelForBlock('text') }]
      : []
    return { id, blocks, appearance: {} }
  }

  return {
    ...doc,
    cardSchemaVersion: 1,
    appearance: {},
    items: doc.items.map(item => ({
      id: item.id,
      front: migrateSide(item, 'front'),
      back: migrateSide(item, 'back'),
    })),
  }
}

export function duplicateCard(source: Flashcard): Flashcard {
  const copy = structuredClone(source)
  copy.id = createId()
  for (const name of sideNames) {
    const side = copy[name]
    side.id = createId()
    side.blocks = side.blocks.map(duplicateCardBlock)
  }
  return copy
}

export function duplicateCardBlock(source: CardBlock): CardBlock {
  return { ...structuredClone(source), id: createId() }
}

function studentSide(side: CardSide): Rich | string {
  const formulas: Record<string, string> = {}
  const paragraphs: string[] = []
  let formulaNumber = 0

  function addFormula(latex: string) {
    const marker = `⟦ƒ${++formulaNumber}⟧`
    formulas[marker] = latex
    return marker
  }

  for (const block of side.blocks) {
    if (block.kind === 'formula') {
      if (!block.content.trim()) return 'Заполните формулу.'
      paragraphs.push(addFormula(block.content))
      continue
    }
    if (block.kind !== 'text' && block.kind !== 'heading') continue

    const blockFormulas = block.formulas ?? {}
    for (const [marker] of block.content.matchAll(/⟦ƒ\d+⟧/g)) {
      if (!blockFormulas[marker]?.trim()) return 'Заполните все формулы в тексте.'
    }
    paragraphs.push(block.content.replace(/⟦ƒ\d+⟧/g, marker => addFormula(blockFormulas[marker])))
  }

  const content = paragraphs.join('\n\n')
  return content.trim() ? { content, formulas } : 'Добавьте текст или формулу.'
}

export function prepareCardPublication(doc: CardSet): CardSet | string {
  if (!doc.title.trim()) return 'Введите название набора.'
  if (!doc.items.length) return 'Добавьте хотя бы одну карточку.'

  const items = []
  for (const [index, item] of doc.items.entries()) {
    const front = studentSide(item.front)
    if (typeof front === 'string') return `Карточка ${index + 1}, лицевая сторона. ${front}`
    const back = studentSide(item.back)
    if (typeof back === 'string') return `Карточка ${index + 1}, оборотная сторона. ${back}`
    // The existing RPC reads content and formulas from each side of the stored draft.
    items.push({ ...item, front: { ...item.front, ...front }, back: { ...item.back, ...back } })
  }
  return { ...doc, items }
}
