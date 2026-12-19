import { card, createActivity, entry, task, type Material, type Task } from './activity'
import { createBlock, createId, type MaterialBlock, type WorksheetMaterial } from './types'

const rich = (content: string) => ({ content })
const heading = (content: string) => ({ ...createBlock('heading'), content })
const text = (content: string) => ({ ...createBlock('text'), content })
const lines = (rows: number) => ({ ...createBlock('lined-field'), rows })
const grid = () => ({ ...createBlock('grid-field'), rows: 7 })
const formula = (content: string) => ({ ...createBlock('formula'), content })

function sheet(title: string, subject: string, topic: string, blocks: MaterialBlock[]): WorksheetMaterial {
  const now = new Date().toISOString()
  return {
    id: createId(), title, subject, topic, audience: '', type: 'worksheet', schemaVersion: 1,
    createdAt: now, updatedAt: now, theme: 'pink-sky',
    page: { format: 'A4', orientation: 'portrait' },
    pages: [{ id: createId(), blocks: [heading(topic), ...blocks] }],
  }
}

function deck(title: string, subject: string, topic: string, pairs: [string, string][]): Material {
  return {
    ...createActivity('cards'), type: 'cards', title, subject, topic,
    items: pairs.map(([a, b]) => ({ ...card(), front: rich(a), back: rich(b) })),
  }
}

const questions: Task[] = [
  { ...task(), front: rich('Какое число делится на 5 без остатка?'),
    options: ['12', '25', '32'].map(rich), correct: [1], explanation: 'Последняя цифра должна быть 0 или 5.' },
  { ...task(), kind: 'multiple', front: rich('Отметьте все делители числа 12.'),
    options: ['2', '5', '6', '9'].map(rich), correct: [0, 2], points: 2, explanation: '12 = 2 × 6.' },
  { ...task(), kind: 'short', front: rich('Сколько чётных чисел от 1 до 10 включительно? Запишите цифрой.'),
    correct: '5', explanation: 'Это 2, 4, 6, 8 и 10.' },
]
const entries = (...values: string[]) => values.map(content => ({ ...entry(), content }))
const [gap] = entries('')
const rows = entries('7', '12', '19', '26')
const targets = entries('Чётные', 'Нечётные')

export const templates: Material[] = [
  sheet('Классический рабочий лист', 'Русский язык', 'Однокоренные слова', [
    text('1. Выпишите однокоренные слова из ряда «лес, лестница, лесник, лесной». Выделите корень.'), lines(3),
    text('2. Составьте предложение с двумя словами из вашего списка.'), lines(4),
  ]),
  sheet('Математический лист', 'Математика', 'Действия с дробями', [
    text('1. Приведите дроби к общему знаменателю и найдите сумму.'), formula('\\frac{2}{3}+\\frac{1}{4}'), grid(),
    text('2. Решите уравнение и проверьте ответ подстановкой.'), formula('x-\\frac{1}{6}=\\frac{1}{2}'), grid(),
  ]),
  sheet('Теоретический лист', 'Биология', 'Фотосинтез', [
    text('На свету зелёные растения образуют из воды и углекислого газа органические вещества. При этом выделяется кислород. Свет улавливает зелёный пигмент хлорофилл.'),
    text('1. Какие вещества нужны растению для фотосинтеза?'), lines(2),
    text('2. Что изменится, если накрыть лист непрозрачной бумагой? Объясните роль света.'), lines(4),
  ]),
  sheet('Самостоятельная работа', 'Геометрия', 'Площадь и периметр', [
    text('1. Начертите прямоугольник со сторонами 6 и 4 клетки. Найдите его площадь и периметр в единицах сетки.'), grid(),
    text('2. У квадрата такой же периметр. Определите его сторону и сравните площади фигур.'), grid(),
  ]),
  deck('Карточки терминов', 'География', 'Рельеф суши', [
    ['Рельеф', 'Совокупность неровностей земной поверхности.'],
    ['Низменность', 'Равнина высотой до 200 м над уровнем моря.'],
    ['Водораздел', 'Граница между бассейнами соседних рек.'],
  ]),
  deck('Словарные карточки', 'Английский язык', 'В городе', [
    ['library', 'библиотека'], ['bridge', 'мост'], ['square', 'площадь'], ['crossroads', 'перекрёсток'],
  ]),
  { ...createActivity('quiz'), type: 'quiz', title: 'Проверочный тест', subject: 'Математика',
    topic: 'Делимость чисел', items: questions, allowSkip: true },
  { ...createActivity('interactive'), type: 'interactive', title: 'Интерактивный тренажёр',
    subject: 'Математика', topic: 'Натуральные числа', mode: 'learning', minutes: 7,
    items: [
      ...structuredClone(questions),
      { ...task(), kind: 'matching', front: rich('Соедините выражения с результатами.'),
        rows: entries('3 × 4', '6 × 5', '8 × 2'), targets: entries('12', '30', '16') },
      { ...task(), kind: 'sequence', front: rich('Расположите числа по возрастанию.'), rows: entries('9', '19', '91', '109') },
      { ...task(), kind: 'classification', front: rich('Распределите числа по группам.'), rows, targets,
        solutions: Object.fromEntries(rows.map(r => [r.id, targets[Number(r.content) % 2].id])) },
      { ...task(), kind: 'gaps', front: rich('Чтобы получить 42, нужно умножить 6 на [].'),
        rows: [gap], solutions: { [gap.id]: '7\nсемь' }, hint: rich('Разделите 42 на 6.') },
    ] },
]

export function duplicate(source: Material, template = false): Material {
  const now = new Date().toISOString()
  return { ...structuredClone(source), id: crypto.randomUUID(), createdAt: now, updatedAt: now,
    title: template ? source.title : source.title + ' (копия)' }
}
