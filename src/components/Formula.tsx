import { createElement, memo, useLayoutEffect, useRef, useState } from 'react'
import { MathfieldElement, convertLatexToMarkup } from 'mathlive'
import 'mathlive/fonts.css'
import 'mathlive/static.css'
import './Formula.css'
import type { MaterialBlock } from '../materials/types'

// Vite bundles the local fonts referenced by fonts.css.
MathfieldElement.fontsDirectory = null
MathfieldElement.soundsDirectory = null
MathfieldElement.strings = { ru: {
  'tooltip.toggle virtual keyboard': 'Виртуальная клавиатура',
  'tooltip.menu': 'Меню',
  'tooltip.undo': 'Отменить',
  'tooltip.redo': 'Повторить',
} }
MathfieldElement.locale = 'ru'

// Shared documents can come from another author. Keep only math layout markup.
function sharedMarkup(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  for (const element of template.content.querySelectorAll('*')) {
    if (!['span', 'svg', 'path', 'line', 'rect', 'g', 'br'].includes(element.localName)) {
      element.replaceWith(element.textContent ?? '')
      continue
    }
    for (const attr of Array.from(element.attributes)) {
      if (!/^(class|style|width|height|viewBox|preserveAspectRatio|d|fill|stroke|stroke-width|x[12]?|y[12]?|transform)$/.test(attr.name)
        || /url\s*\(|\\|\/\*|position\s*:\s*(fixed|sticky)/i.test(attr.value)) {
        element.removeAttribute(attr.name)
      }
    }
  }
  return template.innerHTML
}

export const FormulaView = memo(function FormulaView({ latex, inline = false }: { latex: string; inline?: boolean }) {
  if (!latex) return null
  let html: string
  try {
    html = convertLatexToMarkup(latex, { defaultMode: inline ? 'inline-math' : 'math' })
    if (new URLSearchParams(location.search).has('activity')) html = sharedMarkup(html)
  } catch {
    return 'Ошибка в формуле'
  }
  return <span className="formula-view" role="math" aria-label={latex} dangerouslySetInnerHTML={{ __html: html }}/>
})

type FormulaProps = { value: string; onChange: (value: string) => void }

export function FormulaEditor({ value, onChange }: FormulaProps) {
  const ref = useRef<MathfieldElement>(null)
  const [source, setSource] = useState(false)
  function insert(template: string) {
    ref.current?.focus()
    ref.current?.insert(template)
  }
  useLayoutEffect(() => {
    const field = ref.current
    if (field && field.value !== value) field.setValue(value, { silenceNotifications: true })
  }, [value])

  return <div className="formula-editor">
    <span>Формула</span>
    {createElement('math-field', {
      ref, 'aria-label': 'Математическое выражение',
      onInput: () => { if (ref.current) onChange(ref.current.value) },
    })}
    <div className="formula-tools">
      <button type="button" onClick={() => insert('\\frac{#?}{#?}')}>Дробь</button>
      <button type="button" onClick={() => insert('\\sqrt{#?}')}>Корень</button>
      <button type="button" onClick={() => insert('\\begin{cases}#?&=#?\\\\#?&=#?\\end{cases}')}>Система уравнений</button>
      <button type="button" aria-expanded={source} onClick={() => setSource(!source)}>LaTeX</button>
    </div>
    {source && <textarea aria-label="Код LaTeX" rows={3} spellCheck={false} value={value} onChange={event => onChange(event.target.value)}/>}
    <small>Введите выражение или нажмите значок клавиатуры в поле.</small>
  </div>
}

const marker = /⟦ƒ\d+⟧/g

export function FormulaText({ block }: { block: Pick<MaterialBlock, 'content' | 'formulas'> }) {
  if (!block.formulas) return block.content
  return block.content.split(/(⟦ƒ\d+⟧)/g).map((part, index) =>
    block.formulas?.[part] !== undefined && index % 2 === 1
      ? <FormulaView key={index} inline latex={block.formulas[part]}/>
      : part)
}

export function TextWithFormulas({ block, question, label, onChange }: {
  block: Pick<MaterialBlock, 'content' | 'formulas'>
  label?: string
  question: boolean
  onChange: (updates: Partial<MaterialBlock>, typing?: boolean) => void
}) {
  const text = useRef<HTMLTextAreaElement>(null)
  const [active, setActive] = useState('')
  const { content, formulas = {} } = block
  const keys = [...new Set(content.match(marker))].filter(key => formulas[key] !== undefined)

  function insert() {
    const field = text.current!
    let start = field.selectionStart
    let end = field.selectionEnd
    // Keep an existing marker intact when the selection crosses its boundary.
    for (const match of content.matchAll(marker)) {
      if (formulas[match[0]] === undefined) continue
      const after = match.index + match[0].length
      if (start > match.index && start < after) start = start === end ? after : match.index
      if (end > match.index && end < after) end = after
    }
    let number = 1
    while (content.includes('⟦ƒ' + number + '⟧') || formulas['⟦ƒ' + number + '⟧'] !== undefined) number++
    const key = '⟦ƒ' + number + '⟧'
    const next = content.slice(0, start) + key + content.slice(end)
    const retained = Object.fromEntries(keys.filter(token => next.includes(token)).map(token => [token, formulas[token]]))
    onChange({ content: next, formulas: { ...retained, [key]: '' } })
    setActive(key)
    requestAnimationFrame(() => text.current?.setSelectionRange(start + key.length, start + key.length))
  }

  return <>
    <label className="field-label">{label ?? (question ? 'Формулировка задания' : 'Текст')}
      <textarea ref={text} rows={question ? 4 : 5} value={content} onChange={event => onChange({ content: event.target.value })}/>
    </label>
    <div className="formula-tools">
      <button type="button" onClick={insert}>+ Вставить формулу</button>
      {keys.map(key => <button type="button" key={key} aria-label={'Изменить формулу ' + key} aria-pressed={active === key} onClick={() => setActive(key)}>{key}</button>)}
    </div>
    {keys.includes(active) && <div>
      <FormulaEditor key={active} value={formulas[active]} onChange={latex => onChange({ formulas: { ...formulas, [active]: latex } }, true)}/>
      <div className="formula-tools">
        <button type="button" onClick={() => { setActive(''); text.current?.focus() }}>Готово</button>
        <button type="button" onClick={() => {
          const remaining = { ...formulas }
          delete remaining[active]
          onChange({ content: content.replaceAll(active, ''), formulas: remaining })
        }}>Удалить формулу</button>
      </div>
    </div>}
  </>
}
