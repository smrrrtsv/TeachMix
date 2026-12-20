export type QuestionKind =
  | 'single-choice'
  | 'multiple-choice'
  | 'fill-blanks'
  | 'matching'
  | 'sequence'
  | 'short-answer'
  | 'drag-drop'
  | 'long-answer'

export const writingFields = [
  { kind: 'grid-field', label: 'Поле в клетку' },
  { kind: 'lined-field', label: 'Поле в линейку' },
] as const

export type BlockKind = typeof writingFields[number]['kind'] | 'heading' | 'text' | 'formula' | 'image' | 'decoration' | 'divider' | QuestionKind
export type PageOrientation = 'portrait' | 'landscape'

export type ChoiceOption = { id: string; text: string }
export type MatchPair = { id: string; left: string; right: string }
export type DecorationId = 'star-four' | 'star-eight' | 'star-outline' | 'star-soft' | 'heart-outline' | 'heart-double' | 'heart-filled' | 'heart-dotted' | 'heart-small' | 'flower-daisy' | 'flower-sun' | 'flower-tulip' | 'flower-branch' | 'flower-bouquet' | 'flower-ornament' | 'cloud-round' | 'cloud-small' | 'cloud-rain' | 'cloud-dream' | 'sticker-note' | 'sticker-burst' | 'sticker-label' | 'sticker-badge' | 'sparkle-cross' | 'sparkle-cluster' | 'sparkle-diamond' | 'sparkle-twinkle'

export type MaterialBlock = {
  id: string
  kind: BlockKind
  title: string
  content: string
  formulas?: Record<string, string>
  options?: ChoiceOption[]
  correctOptionIds?: string[]
  expectedAnswers?: string[]
  pairs?: MatchPair[]
  sequenceItems?: string[]
  dragItems?: string[]
  rows?: number
  spacingMm?: number
  lineColor?: string
  lineWidthMm?: number
  hideTitle?: boolean
  imageDataUrl?: string
  decorationId?: DecorationId
  stickerId?: string
  decorationSize?: number
  decorationColor?: string
  decorationX?: number
  decorationY?: number
  decorationRotation?: number
  decorationLayer?: number
}

export type WorksheetPage = { id: string; blocks: MaterialBlock[] }

export type WorksheetThemeId = 'pink-sky' | 'lavender' | 'nature' | 'peach' | 'minimal' | 'bright'
export type WorksheetThemeColors = {
  pageBackground: string
  text: string
  secondaryText: string
  heading: string
  taskBackground: string
  accent: string
  border: string
  divider: string
  answerBackground: string
  answerLine: string
  decoration: string
}
export type WorksheetThemeOverrides = Partial<WorksheetThemeColors>
export type WorksheetFont = 'manrope' | 'playfair' | 'arial' | 'georgia'
export type WorksheetTypography = Partial<Record<'heading' | 'body', WorksheetFont>>

export type MaterialMeta = {
  id: string
  title: string
  subject: string
  topic: string
  audience: string
  createdAt: string
  updatedAt: string
  schemaVersion: 1
}

export type WorksheetMaterial = MaterialMeta & {
  type: 'worksheet'
  page: { format: 'A4'; orientation: PageOrientation }
  theme: string
  themeOverrides?: WorksheetThemeOverrides
  typography?: WorksheetTypography
  pages: WorksheetPage[]
}

export const questionKinds: { kind: QuestionKind; label: string; description: string }[] = [
  { kind: 'single-choice', label: 'Один ответ', description: 'Выбор одного правильного варианта' },
  { kind: 'multiple-choice', label: 'Несколько ответов', description: 'Выбор нескольких вариантов' },
  { kind: 'fill-blanks', label: 'Заполнить пропуски', description: 'Вписать ответ в текст' },
  { kind: 'matching', label: 'Сопоставление', description: 'Соединить связанные элементы' },
  { kind: 'sequence', label: 'Последовательность', description: 'Расположить элементы по порядку' },
  { kind: 'short-answer', label: 'Краткий ответ', description: 'Ответить одним словом или фразой' },
  { kind: 'drag-drop', label: 'Перетаскивание', description: 'Распределить объекты по группам' },
  { kind: 'long-answer', label: 'Развёрнутый ответ', description: 'Подробно объяснить ход мысли' },
]

export function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `item-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function createBlock(kind: BlockKind): MaterialBlock {
  if (kind === 'grid-field' || kind === 'lined-field') {
    const grid = kind === 'grid-field'
    return { id: createId(), kind, content: '', title: grid ? 'Решение' : 'Ответ',
      rows: 8, spacingMm: grid ? 5 : 8, lineColor: '#a6c5de', lineWidthMm: 0.2 }
  }
  const task = questionKinds.find((item) => item.kind === kind)
  const base: MaterialBlock = { id: createId(), kind, title: task?.label ?? labelForBlock(kind), content: task ? 'Добавьте текст задания и поясните, что нужно сделать.' : defaultBlockText(kind) }
  if (kind === 'single-choice' || kind === 'multiple-choice') {
    const firstOption = { id: createId(), text: 'Вариант ответа 1' }
    base.options = [firstOption, { id: createId(), text: 'Вариант ответа 2' }]
    base.correctOptionIds = [firstOption.id]
  }
  if (kind === 'fill-blanks' || kind === 'short-answer') base.expectedAnswers = ['Правильный ответ']
  if (kind === 'matching') base.pairs = [{ id: createId(), left: 'Элемент 1', right: 'Пара 1' }, { id: createId(), left: 'Элемент 2', right: 'Пара 2' }]
  if (kind === 'decoration') Object.assign(base, { decorationId: 'sparkle-cluster', decorationSize: 56, decorationColor: '#F02F87', decorationX: 78, decorationY: 16 })
  if (kind === 'sequence') base.sequenceItems = ['Первый шаг', 'Второй шаг', 'Третий шаг']
  if (kind === 'drag-drop') base.dragItems = ['Объект 1 → Группа А', 'Объект 2 → Группа Б']
  return base
}

export function labelForBlock(kind: BlockKind) {
  const basicLabels: Partial<Record<BlockKind, string>> = { formula: 'Формула', heading: 'Заголовок', text: 'Текстовый блок', image: 'Изображение', decoration: 'Украшения', divider: 'Разделитель' }
  return writingFields.find(item => item.kind === kind)?.label ?? questionKinds.find((item) => item.kind === kind)?.label ?? basicLabels[kind] ?? 'Элемент'
}

export function shuffleMatchingRightColumn<T extends { id: string }>(blockId: string, pairs: T[]) {
  const shuffled = [...pairs]
  if (shuffled.length < 2) return shuffled

  const seedText = `${blockId}:${pairs.map((pair, index) => pair.id || String(index)).join('|')}`
  let seed = 2166136261
  for (const character of seedText) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const swapIndex = seed % index
    ;[shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]]
  }
  return shuffled
}

function defaultBlockText(kind: BlockKind) {
  return ({ formula: '', heading: 'Новый раздел', text: 'Введите текст для учеников…', image: 'Добавьте изображение с устройства', decoration: '', divider: '' } as Record<string, string>)[kind]
}
