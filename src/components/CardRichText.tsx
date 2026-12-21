import { createElement, useLayoutEffect, useRef, useState, type ClipboardEvent, type ReactNode } from 'react'
import type { CardBlock } from '../materials/cards'
import { FormulaEditor, FormulaText } from './Formula'

const textTags = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'strike', 'div', 'p', 'br'])
const formats = [
  ['bold', 'Полужирный', 'Ж'],
  ['italic', 'Курсив', 'К'],
  ['underline', 'Подчёркнутый', 'Ч'],
  ['strikeThrough', 'Зачёркнутый', 'З'],
] as const

function safeText(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  for (const element of template.content.querySelectorAll('*')) {
    if (!textTags.has(element.localName) || element.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
      element.replaceWith(...element.childNodes)
    } else {
      for (const attr of Array.from(element.attributes)) element.removeAttribute(attr.name)
    }
  }
  return template
}

export function CardRichText({ block }: { block: CardBlock }) {
  if (!block.richHtml) return <FormulaText block={block}/>

  function render(node: Node, index: number): ReactNode {
    if (node.nodeType === Node.TEXT_NODE) {
      return <FormulaText key={index} block={{ content: node.textContent ?? '', formulas: block.formulas }}/>
    }
    if (!(node instanceof HTMLElement)) return null
    // Keep block-level tags out of the parent heading/paragraph.
    const tag = node.localName === 'div' || node.localName === 'p' ? 'span' : node.localName
    const props = { key: index, className: tag === 'span' ? 'card-text-line' : undefined }
    return tag === 'br' ? createElement(tag, props) : createElement(tag, props, Array.from(node.childNodes, render))
  }

  return Array.from(safeText(block.richHtml).content.childNodes, render)
}

export function CardRichTextEditor({ block, disabled, onChange }: {
  block: CardBlock
  disabled: boolean
  onChange: (updates: Partial<CardBlock>, typing?: boolean) => void
}) {
  const field = useRef<HTMLDivElement>(null)
  const displayed = useRef<{ content: string; richHtml?: string }>(undefined)
  const commandRunning = useRef(false)
  const [activeFormula, setActiveFormula] = useState('')
  const markers = [...new Set(block.content.match(/⟦ƒ\d+⟧/g))].filter(marker => block.formulas?.[marker] !== undefined)

  useLayoutEffect(() => {
    if (displayed.current?.content === block.content && displayed.current.richHtml === block.richHtml) return
    const element = field.current!
    if (block.richHtml) element.replaceChildren(safeText(block.richHtml).content)
    else element.textContent = block.content
    displayed.current = block
  }, [block])

  function update(typing: boolean, formulas = block.formulas) {
    const element = field.current!
    const content = element.innerText
    const richHtml = content ? safeText(element.innerHTML).innerHTML : undefined
    if (content === block.content && richHtml === block.richHtml && formulas === block.formulas) return
    displayed.current = { content, richHtml }
    onChange({ content, richHtml, formulas }, typing)
  }

  function apply(command: string, value?: string) {
    field.current?.focus()
    commandRunning.current = true
    try { return document.execCommand(command, false, value) }
    finally { commandRunning.current = false }
  }

  function insertFormula() {
    let number = 1
    while (block.content.includes(`⟦ƒ${number}⟧`) || block.formulas?.[`⟦ƒ${number}⟧`] !== undefined) number++
    const marker = `⟦ƒ${number}⟧`
    if (!apply('insertText', marker)) return
    update(false, { ...block.formulas, [marker]: '' })
    setActiveFormula(marker)
  }

  function paste(event: ClipboardEvent) {
    event.preventDefault()
    document.execCommand('insertText', false, event.clipboardData.getData('text/plain'))
  }

  return <div className="card-rich-editor">
    <div className="formula-tools card-text-tools" role="group" aria-label="Форматирование текста">
      {formats.map(([command, label, character]) => <button key={command} type="button" className={command}
        title={label} aria-label={label} onMouseDown={event => event.preventDefault()} onClick={() => {
          const before = field.current?.innerHTML
          apply(command)
          if (field.current?.innerHTML !== before) update(false)
        }}>{character}</button>)}
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={insertFormula}>+ Вставить формулу</button>
    </div>
    <div className="card-rich-field" ref={field} contentEditable={!disabled} role="textbox"
      aria-multiline="true" aria-label="Текст блока" onInput={() => { if (!commandRunning.current) update(true) }} onPaste={paste}
      onDrop={event => event.preventDefault()}/>
    {!!markers.length && <div className="formula-tools">
      {markers.map(marker => <button key={marker} type="button" aria-pressed={marker === activeFormula}
        aria-label={`Изменить формулу ${marker}`} onClick={() => setActiveFormula(marker === activeFormula ? '' : marker)}>{marker}</button>)}
    </div>}
    {markers.includes(activeFormula) && <FormulaEditor key={activeFormula} value={block.formulas![activeFormula]}
      onChange={latex => onChange({ formulas: { ...block.formulas, [activeFormula]: latex } }, true)}/>}
  </div>
}
