import type { MaterialMeta, WorksheetMaterial } from './types'
export type Rich = { content: string; formulas?: Record<string, string> }
export type Card = { id: string; front: Rich; back: Rich }
export type Answer = string | number[]
export type Question = {
  id: string
  front: Rich
  kind: 'single' | 'multiple' | 'short'
  options: Rich[]
  points: number
}
export type Key = { correct: Answer; explanation: string }
export type Task = Question & Key
type Questions<T> = { items: T[] } & ({ type: 'quiz'; allowSkip?: boolean } | { type: 'interactive' })
export type Activity = MaterialMeta &
  ({ type: 'cards'; items: Card[] } | Questions<Task>)
export type Material = WorksheetMaterial | Activity
export type Published = { title: string } & (
  { type: 'cards'; items: Card[] } | Questions<Question>
)
export const names = { worksheet: 'Рабочий лист', cards: 'Карточки', quiz: 'Тест', interactive: 'Тренажёр' }
export const kinds = { single: 'Один ответ', multiple: 'Несколько ответов', short: 'Краткий ответ' }
export const blank = () => ({ content: '' })
export const card = (): Card => ({ id: crypto.randomUUID(), front: blank(), back: blank() })
export const task = (): Task => ({
  id: crypto.randomUUID(),
  front: blank(),
  kind: 'single',
  points: 1,
  correct: [],
  explanation: '',
  options: [blank(), blank()],
})
export function createActivity(type: Activity['type']): Activity {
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
  return type === 'cards' ? { ...meta, type, items: [card()] } : { ...meta, type, items: [task()] }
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
function visible(r: Rich) {
  return normalize(r.content.replace(/⟦ƒ\d+⟧/g, (k) => r.formulas?.[k] || ''))
}
function valid(r: Rich) {
  return visible(r) && [...r.content.matchAll(/⟦ƒ\d+⟧/g)].every(([k]) => r.formulas?.[k]?.trim())
}
export function validate(doc: Activity) {
  if (!doc.title.trim()) return 'Введите название.'
  if (!doc.items.length) return 'Добавьте хотя бы один элемент.'
  for (const [i, q] of doc.items.entries()) {
    const prefix = '№ ' + (i + 1) + '. '
    if (!valid(q.front) || ('back' in q && !valid(q.back))) return prefix + 'Заполните текст и формулы.'
    if ('back' in q) continue
    if (!Number.isInteger(q.points) || q.points < 1 || q.points > 1000)
      return prefix + 'Укажите от 1 до 1000 целых баллов.'
    if (q.kind === 'short') {
      if (typeof q.correct !== 'string' || !normalize(q.correct)) return prefix + 'Введите правильный ответ.'
    } else {
      if (
        q.options.length < 2 ||
        !q.options.every(valid) ||
        new Set(q.options.map((o) => o.content.replace(/⟦ƒ\d+⟧/g, (k) => o.formulas?.[k] || '').trim()))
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
