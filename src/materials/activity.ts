import type { MaterialMeta, WorksheetMaterial } from './types'
import { createCardSet, isCardSet, sideNames, type CardSet, type LegacyCard, type LegacyCardSet } from './cards'
export type Rich = { content: string; formulas?: Record<string, string> }
export type Answer = string | number[]
export type Entry = Rich & { id: string }
export type PracticeAnswer = Answer | string[]
export const trainerKinds = {
  matching: 'Установление соответствий',
  sequence: 'Восстановление последовательности',
  classification: 'Классификация',
  gaps: 'Заполнение пропусков',
}
export type Question = {
  id: string
  front: Rich
  kind: 'single' | 'multiple' | 'short' | keyof typeof trainerKinds
  hint?: Rich
  rows?: Entry[]
  targets?: Entry[]
  options: Rich[]
  points: number
}
export type Key = { correct: Answer; explanation: string }
// Category IDs or newline-separated alternatives, indexed by stable row ID.
export type Task = Question & Key & { solutions?: Record<string, string> }
type Questions<T> = { items: T[] } & ({ type: 'quiz'; allowSkip?: boolean } | { type: 'interactive'; mode?: 'learning' | 'challenge'; minutes?: number })
export type Activity = LegacyCardSet | (MaterialMeta & Questions<Task>)
export type Material = WorksheetMaterial | Activity | CardSet
export type Published = { title: string } & (
  { type: 'cards'; items: LegacyCard[] } | Questions<Question>
)
export const names = { worksheet: 'Рабочий лист', cards: 'Карточки', quiz: 'Тест', interactive: 'Тренажёр' }
export const kinds = { single: 'Один ответ', multiple: 'Несколько ответов', short: 'Краткий ответ' }
export const allKinds = { ...kinds, ...trainerKinds }
export const blank = () => ({ content: '' })
export const card = (): LegacyCard => ({ id: crypto.randomUUID(), front: blank(), back: blank() })
export const task = (): Task => ({
  id: crypto.randomUUID(),
  front: blank(),
  kind: 'single',
  points: 1,
  correct: [],
  explanation: '',
  options: [blank(), blank()],
})
export function createActivity(type: Activity['type']): Activity | CardSet {
  const now = new Date().toISOString()
  const meta = {
    id: crypto.randomUUID(),
    title: names[type],
    subject: '',
    topic: '',
    audience: '',
    schemaVersion: 1 as const,
    createdAt: now,
    updatedAt: now,
  }
  return type === 'cards' ? createCardSet(meta) : { ...meta, type, items: [task()] }
}
export function normalize(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}
export function select(kind: Question['kind'], answer: Answer, index: number) {
  if (kind === 'single' || typeof answer === 'string') return [index]
  return answer.includes(index) ? answer.filter((i) => i !== index) : [...answer, index]
}
export function grade(q: Task, a: Answer | null) {
  const c = q.correct
  const ok =
    typeof c === 'string'
      ? typeof a === 'string' && normalize(c) === normalize(a)
      : Array.isArray(a) && a.length === c.length && c.every((i) => a.includes(i))
  return { ok, skipped: a === null, correct: c, explanation: q.explanation }
}
export type Result = ReturnType<typeof grade>
export function score(items: Question[], results: Result[]) {
  const earned = items.reduce((n, q, i) => n + (results[i].ok ? q.points : 0), 0)
  const max = items.reduce((n, q) => n + q.points, 0)
  return { earned, max, percent: max ? Math.round(100 * earned / max) : 0 }
}
export const entry = (): Entry => ({ ...blank(), id: crypto.randomUUID() })

export function newFields(kind: Question['kind']): Partial<Task> {
  const grouped = kind === 'matching' || kind === 'classification'
  return {
    kind, correct: kind === 'short' ? '' : [],
    rows: grouped || kind === 'sequence' ? [entry(), entry()] : kind === 'gaps' ? [entry()] : undefined,
    targets: grouped ? [entry(), entry()] : undefined,
    solutions: kind === 'classification' || kind === 'gaps' ? {} : undefined,
  }
}

export function checkPractice(q: Task, answer: PracticeAnswer) {
  const rows = q.rows ?? []
  if (!(q.kind in trainerKinds)) return grade(q, answer as Answer).ok
  if (!Array.isArray(answer) || answer.length !== rows.length) return false
  return rows.every((row, i) => {
    const value = answer[i]
    if (typeof value !== 'string' || !normalize(value)) return false
    if (q.kind === 'sequence') return value === row.id
    if (q.kind === 'matching') return value === q.targets?.[i].id
    const solution = q.solutions?.[row.id] ?? ''
    if (q.kind === 'classification') return value === solution
    return solution.split('\n').some(s => normalize(s) === normalize(value))
  })
}

function visible(r: Rich) {
  return r.content.replace(/⟦ƒ\d+⟧/g, (k) => r.formulas?.[k] || '').trim()
}
function valid(r: Rich) {
  return visible(r) && [...r.content.matchAll(/⟦ƒ\d+⟧/g)].every(([k]) => r.formulas?.[k]?.trim())
}
function validateTrainer(q: Task) {
  if (q.hint?.content.trim() && !valid(q.hint)) return 'Заполните формулы в подсказке.'
  const { rows = [], targets = [], solutions = {}, kind } = q
  if (!(kind in trainerKinds)) return ''
  const entries = [...rows, ...targets]
  if (entries.some(r => !r.id) || new Set(entries.map(r => r.id)).size !== entries.length)
    return 'Проверьте идентификаторы элементов.'
  if (kind === 'gaps') {
    if (!rows.length || q.front.content.split('[]').length !== rows.length + 1)
      return 'Число меток [] в тексте должно совпадать с числом пропусков.'
    if (rows.some(r => !solutions[r.id]?.trim())) return 'Укажите ответы для каждого пропуска.'
    return ''
  }
  function distinct(list: Entry[]) {
    return list.every(valid) && new Set(list.map(visible)).size === list.length
  }
  if (rows.length < (kind === 'classification' ? 1 : 2) || !distinct(rows))
    return 'Заполните элементы без повторов.'
  if (kind === 'sequence') return ''
  if (targets.length < 2 || !distinct(targets)) return kind === 'matching'
    ? 'Заполните минимум два разных варианта справа.' : 'Заполните минимум две разные категории.'
  if (kind === 'matching' && targets.length !== rows.length) return 'Проверьте пары.'
  if (kind === 'classification' && rows.some(r => !targets.some(t => t.id === solutions[r.id])))
    return 'Выберите категорию для каждого элемента.'
  return ''
}

export function validate(doc: Activity | CardSet) {
  if (!doc.title.trim()) return 'Введите название.'
  if (!doc.items.length) return 'Добавьте хотя бы один элемент.'
  if (doc.type === 'cards' && isCardSet(doc)) {
    const incomplete = doc.items.findIndex(item =>
      sideNames.some(name => !item[name].blocks.some(valid)))
    return incomplete < 0 ? '' : '№ ' + (incomplete + 1) + '. Заполните обе стороны карточки.'
  }
  if (doc.type === 'interactive') {
    if (doc.mode !== undefined && doc.mode !== 'challenge' && doc.mode !== 'learning')
      return 'Выберите режим прохождения.'
    const minutes = doc.minutes ?? 5
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120)
      return 'Укажите целое время от 1 до 120 минут.'
  }
  for (const [i, q] of doc.items.entries()) {
    const prefix = '№ ' + (i + 1) + '. '
    if (!valid(q.front) || ('back' in q && !valid(q.back))) return prefix + 'Заполните текст и формулы.'
    if ('back' in q) continue
    if (!Number.isInteger(q.points) || q.points < 1 || q.points > 1000)
      return prefix + 'Укажите от 1 до 1000 целых баллов.'
    if (doc.type === 'interactive') {
      const problem = validateTrainer(q)
      if (problem) return prefix + problem
      if (q.kind in trainerKinds) continue
    } else if (q.kind in trainerKinds) return prefix + 'Тип доступен только в тренажёре.'
    if (q.kind === 'short') {
      if (typeof q.correct !== 'string' || !normalize(q.correct)) return prefix + 'Введите правильный ответ.'
    } else {
      if (
        q.options.length < 2 ||
        !q.options.every(valid) ||
        new Set(q.options.map(visible))
          .size !== q.options.length
      )
        return prefix + 'Заполните минимум два разных варианта.'
      const c = q.correct
      if (
        !Array.isArray(c) ||
        !c.length ||
        new Set(c).size !== c.length ||
        c.some((n) => !Number.isInteger(n) || !q.options[n]) ||
        (q.kind === 'single' && c.length !== 1)
      )
        return prefix + 'Отметьте правильный ответ.'
    }
  }
  return ''
}
