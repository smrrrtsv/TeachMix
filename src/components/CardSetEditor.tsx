import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import {
  cardBlockKinds, createCard, duplicateCard, openCardSet, prepareCardPublication, sideLabels, sideNames,
  type CardAppearance, type CardSet, type CardSide, type LegacyCardSet, type SideName,
} from '../materials/cards'
import type { Rich } from '../materials/activity'
import { createId, labelForBlock } from '../materials/types'
import { client } from '../lib/supabase'
import { FormulaText, FormulaView, TextWithFormulas } from './Formula'
import { HistoryButton } from './HistoryButton'
import { Icon } from './Icon'
import { useHistory } from './useHistory'
import './CardSetEditor.css'

type Props = {
  initial: CardSet | LegacyCardSet
  onPersist: (doc: CardSet) => Promise<void>
  onLibrary: () => void
  onExit: () => void
}

const saveLabels = {
  saved: 'Сохранено в облаке',
  dirty: 'Есть изменения',
  saving: 'Сохраняем…',
  error: 'Ошибка сохранения',
}

function SideContent({ side, appearance }: { side: CardSide; appearance: CardAppearance }) {
  const { background, textColor, accentColor } = { ...appearance, ...side.appearance }
  const style = { backgroundColor: background, color: textColor, '--card-accent': accentColor } as CSSProperties
  return <div className="card-side-content" style={style}>
    {side.blocks.length === 0 && <span className="card-side-empty">Пустая сторона</span>}
    {side.blocks.map(block => {
      switch (block.kind) {
        case 'heading': return <strong key={block.id}><FormulaText block={block}/></strong>
        case 'formula': return <p key={block.id}><FormulaView latex={block.content}/></p>
        case 'divider': return <hr key={block.id}/>
        case 'image': return block.imageDataUrl
          ? <img key={block.id} src={block.imageDataUrl} alt={block.title}/>
          : <p key={block.id}>{block.title}</p>
        case 'decoration': return <Icon key={block.id} name="sparkle" aria-label={block.title}/>
        default: return <p key={block.id}><FormulaText block={block}/></p>
      }
    })}
  </div>
}

export function CardSetGrid({ doc, selectedId, onSelect }: {
  doc: CardSet; selectedId?: string; onSelect?: (id: string) => void
}) {
  if (!doc.items.length) return <p className="card-set-empty">В наборе пока нет карточек.</p>
  return <ol className="card-set-grid" aria-label="Сетка карточек">
    {doc.items.map((item, index) => <li className="card-tile" key={item.id} data-selected={item.id === selectedId}>
      <header>
        <strong>Карточка {index + 1}</strong>
        {onSelect && <button className="card-tile-open" type="button" aria-label={`Открыть карточку ${index + 1}`}
          onClick={() => onSelect(item.id)}><Icon name="arrow"/></button>}
      </header>
      <div className="card-tile-sides">
        {sideNames.map(name => <div key={item[name].id}>
          <span>{name === 'front' ? 'Лицевая' : 'Оборотная'}</span>
          <SideContent side={item[name]} appearance={doc.appearance}/>
        </div>)}
      </div>
    </li>)}
  </ol>
}

export function CardSetEditor({ initial, onPersist, onLibrary, onExit }: Props) {
  const [initialDoc] = useState(() => openCardSet(initial))
  const history = useHistory(initialDoc)
  const doc = history.value
  const [selectedId, setSelectedId] = useState<string>()
  const [view, setView] = useState<'grid' | 'card'>('grid')
  const [preview, setPreview] = useState(false)
  const [side, setSide] = useState<SideName>('front')
  const [saveState, setSaveState] = useState<keyof typeof saveLabels>('saved')
  const [leaving, setLeaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const version = useRef(0)
  const typingGroup = useRef(0)
  const canvas = useRef<HTMLDivElement>(null)
  const selectedRow = useRef<HTMLLIElement>(null)
  const index = doc.items.findIndex(item => item.id === selectedId)
  const selected = doc.items[index]
  const currentSide = selected?.[side]
  const textBlock = currentSide?.blocks[0]
  const simpleSide = currentSide && (currentSide.blocks.length === 0 || (currentSide.blocks.length === 1 && textBlock?.kind === 'text'))
  const locked = leaving || publishing

  const save = useCallback(async (target: CardSet) => {
    const request = ++version.current
    const saved = { ...target, updatedAt: new Date().toISOString() }
    setSaveState('saving')
    try {
      await onPersist(saved)
      if (request !== version.current) return
      setSaveState('saved')
      return saved
    } catch {
      if (request === version.current) setSaveState('error')
    }
  }, [onPersist])

  useEffect(() => {
    if (saveState !== 'dirty') return
    const timer = window.setTimeout(() => void save(doc), 700)
    return () => window.clearTimeout(timer)
  }, [doc, save, saveState])

  useEffect(() => {
    if (saveState === 'saved') return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saveState])

  useEffect(() => { canvas.current?.scrollTo(0, 0) }, [view, selectedId, side, preview])
  useEffect(() => { selectedRow.current?.scrollIntoView({ block: 'nearest' }) }, [selectedId, index, preview])

  function markChanged() {
    version.current++
    setSaveState('dirty')
  }

  function replaceItems(items: CardSet['items']) {
    history.update(current => ({ ...current, items }))
    markChanged()
  }

  function editSide(updates: Partial<Rich>, typing: boolean) {
    if (!selected || !currentSide || !simpleSide || locked) return
    const block = textBlock ?? { id: createId(), kind: 'text' as const, title: labelForBlock('text'), content: '' }
    const nextSide = { ...currentSide, blocks: [{ ...block, ...updates }] }
    history.update(current => ({
      ...current,
      items: current.items.map(item => item.id === selected.id ? { ...item, [side]: nextSide } : item),
    }), typing ? typingGroup.current : null)
    markChanged()
  }

  function choose(id: string) {
    if (id !== selectedId) setSide('front')
    setSelectedId(id)
    setView('card')
  }

  function add() {
    const item = createCard()
    replaceItems([...doc.items, item])
    choose(item.id)
  }

  function duplicate(position: number) {
    const copy = duplicateCard(doc.items[position])
    replaceItems(doc.items.toSpliced(position + 1, 0, copy))
    choose(copy.id)
  }

  function move(position: number, direction: -1 | 1) {
    const items = [...doc.items]
    const destination = position + direction
    ;[items[position], items[destination]] = [items[destination], items[position]]
    replaceItems(items)
  }

  function remove(position: number) {
    if (!window.confirm(`Удалить карточку ${position + 1}?`)) return
    const items = doc.items.toSpliced(position, 1)
    replaceItems(items)
    if (position === index) {
      const next = items[position] ?? items[position - 1]
      if (next) choose(next.id)
      else { setSelectedId(undefined); setView('grid') }
    }
  }

  function navigateHistory(redo: boolean) {
    if (locked || !(redo ? history.canRedo : history.canUndo)) return
    if (redo) history.redo()
    else history.undo()
    markChanged()
  }

  function handleKeys(event: KeyboardEvent) {
    if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.nativeEvent.isComposing) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, math-field, [contenteditable=true]')) return
    const z = event.code === 'KeyZ'
    const y = event.ctrlKey && !event.shiftKey && event.code === 'KeyY'
    if (!z && !y) return
    event.preventDefault()
    navigateHistory(y || event.shiftKey)
  }

  async function leave(destination: () => void) {
    if (saveState === 'saved') { destination(); return }
    setLeaving(true)
    if (await save(doc)) destination()
    else setLeaving(false)
  }

  async function publish() {
    const draft = prepareCardPublication(doc)
    if (typeof draft === 'string') throw new Error(draft)
    setPublishing(true)
    try {
      const expected = await save(draft)
      if (!expected) throw new Error('Сначала сохраните набор. Проверьте подключение и повторите публикацию.')
      const { data, error } = await client().rpc('manage_activity', {
        doc_id: doc.id, operation: 'publish', expected,
      })
      if (error || !data) throw new Error('Не удалось опубликовать набор. Проверьте подключение и повторите попытку.')
      return data as string
    } finally {
      setPublishing(false)
    }
  }

  const exitingDisabled = locked || saveState === 'saving'
  return <div className="editor-shell card-set-editor" onKeyDown={handleKeys}>
    <header className="editor-toolbar">
      <button type="button" className="editor-back" aria-label="Вернуться в общую библиотеку"
        disabled={exitingDisabled} onClick={() => void leave(onLibrary)}><Icon name="arrow"/></button>
      <div className="editor-document-title">
        <span className="editor-wordmark">Teach<span>Mix</span></span>
        <input aria-label="Название набора" value={doc.title} disabled={locked} placeholder="Название набора"
          onFocus={() => typingGroup.current++} onChange={event => {
            const title = event.target.value
            history.update(current => ({ ...current, title }), typingGroup.current)
            markChanged()
          }}/>
      </div>
      <span className={`save-status ${saveState}`} role="status"><Icon name="cloud"/>{saveLabels[saveState]}</span>
      <div className="editor-toolbar-actions">
        <div className="editor-history" role="group" aria-label="История изменений">
          <HistoryButton disabled={locked || !history.canUndo} onClick={() => navigateHistory(false)}/>
          <HistoryButton redo disabled={locked || !history.canRedo} onClick={() => navigateHistory(true)}/>
        </div>
        <button type="button" className="editor-secondary" disabled={locked} onClick={() => setPreview(!preview)}>
          <Icon name="eye"/>{preview ? 'К редактору' : 'Предпросмотр'}
        </button>
        <button type="button" className="editor-secondary" disabled title="Экспорт PDF пока недоступен"><Icon name="pdf"/>Экспорт PDF</button>
        <button type="button" className="editor-save" disabled={exitingDisabled} onClick={() => void save(doc)}><Icon name="save"/>Сохранить</button>
        <button type="button" className="editor-exit" disabled={exitingDisabled} onClick={() => void leave(onExit)}>Выйти</button>
      </div>
    </header>
    {saveState === 'error' && <p className="editor-error" role="alert">Не удалось сохранить набор. Проверьте подключение и повторите сохранение.</p>}
    <div className={`card-set-layout ${preview ? 'card-set-preview' : ''}`}>
      {!preview && <aside className="card-set-panel card-set-sidebar" aria-label="Карточки и элементы">
        <section>
          <div className="card-panel-heading">
            <h2>Карточки</h2>
            <span>{doc.items.length}</span>
          </div>
          <button type="button" className="editor-save card-add" disabled={locked} onClick={add}><Icon name="plus"/>Добавить карточку</button>
          <ol className="card-list">
            {doc.items.map((item, position) => <li key={item.id} data-selected={item.id === selectedId}
              ref={item.id === selectedId ? selectedRow : undefined}>
              <button type="button" className="card-list-select" aria-pressed={item.id === selectedId}
                onClick={() => choose(item.id)}>Карточка {position + 1}</button>
              <div className="card-list-actions">
                <button type="button" aria-label={`Переместить выше карточку ${position + 1}`} title="Выше" disabled={locked || !position}
                  onClick={() => move(position, -1)}><Icon name="chevron" className="card-move-up"/></button>
                <button type="button" aria-label={`Переместить ниже карточку ${position + 1}`} title="Ниже" disabled={locked || position === doc.items.length - 1}
                  onClick={() => move(position, 1)}><Icon name="chevron" className="card-move-down"/></button>
                <button type="button" aria-label={`Дублировать карточку ${position + 1}`} title="Дублировать" disabled={locked}
                  onClick={() => duplicate(position)}><Icon name="copy"/></button>
                <button type="button" aria-label={`Удалить карточку ${position + 1}`} title="Удалить" disabled={locked}
                  onClick={() => remove(position)}><Icon name="trash"/></button>
              </div>
            </li>)}
          </ol>
        </section>
        <section className="card-elements">
          <h2>Элементы</h2>
          <p>Текст и формулы можно ввести в поле выбранной стороны.</p>
          <div className="catalog-list">
            {cardBlockKinds.map(kind => <button key={kind} type="button" className="catalog-item" disabled>
              <span className="catalog-item-icon"><Icon name={kind === 'decoration' ? 'sparkle' : kind}/></span>
              <span>{kind === 'text' ? 'Текст' : labelForBlock(kind)}</span>
            </button>)}
          </div>
        </section>
      </aside>}
      <main className="card-set-workspace">
        <div className="card-workspace-bar">
          <h1>{preview ? (doc.title || 'Предпросмотр набора') : view === 'card' && selected ? `Карточка ${index + 1}` : 'Все карточки'}</h1>
          {!preview && view === 'card' && selected && <button type="button" className="editor-secondary" onClick={() => setView('grid')}><Icon name="grid"/>Все карточки</button>}
        </div>
        <div className="card-workspace-scroll" ref={canvas}>
          {!preview && view === 'card' && currentSide ? <div className="card-workbench">
            <div className="card-side-switch" role="group" aria-label="Сторона карточки">
              {sideNames.map(name => <button className="editor-secondary" type="button" key={name}
                aria-pressed={side === name} onClick={() => setSide(name)}>{sideLabels[name]}</button>)}
            </div>
            {simpleSide && <fieldset className="card-side-field" key={currentSide.id} disabled={locked}
              onFocusCapture={() => typingGroup.current++}>
              <TextWithFormulas block={textBlock ?? { content: '' }} label="Текст стороны" question={false}
                onChange={(updates, typing) => editSide(updates, typing === true || document.activeElement?.tagName === 'TEXTAREA')}/>
            </fieldset>}
            <section className="card-canvas" aria-label={sideLabels[side]}>
              <SideContent side={currentSide} appearance={doc.appearance}/>
            </section>
          </div> : <CardSetGrid doc={doc} selectedId={preview ? undefined : selectedId}
            onSelect={preview ? undefined : choose}/>}
        </div>
      </main>
      {!preview && <aside className="card-set-panel card-inspector" aria-label="Настройки карточек">
        <CardLink id={doc.id} publish={publish} disabled={exitingDisabled}/>
        <section><h2>Настройки карточки</h2><p>{selected ? `Карточка ${index + 1} из ${doc.items.length}` : 'Выберите карточку.'}</p></section>
        <section><h2>Настройки стороны</h2><p>{currentSide ? sideLabels[side] : 'Выберите сторону карточки.'}</p></section>
        <section><h2>Оформление</h2><p>Настройки оформления пока недоступны.</p></section>
      </aside>}
    </div>
  </div>
}

function CardLink({ id, publish, disabled }: { id: string; publish: () => Promise<string>; disabled: boolean }) {
  const [token, setToken] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [statusError, setStatusError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    const request = new AbortController()
    void client().rpc('manage_activity', { doc_id: id, operation: 'status' })
      .abortSignal(request.signal).then(result => {
        if (request.signal.aborted) return
        if (result.error) setStatusError(true)
        else setToken(result.data || '')
      })
    return () => request.abort()
  }, [id, retry])

  const url = new URL(location.pathname, location.origin)
  if (token) url.searchParams.set('activity', token)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Операцию не удалось выполнить. Повторите попытку.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="card-publication">
    <h2>Ссылка для учеников</h2>
    <p>По ссылке доступны текст и формулы. Заголовки отображаются как текст.</p>
    {statusError ? <>
      <p role="alert">Не удалось проверить статус ссылки.</p>
      <button className="editor-secondary" type="button" onClick={() => { setStatusError(false); setRetry(retry + 1) }}>Повторить проверку</button>
    </> : <button className="editor-secondary" type="button" disabled={disabled || busy || token === undefined}
      onClick={() => void run(async () => {
        setToken(await publish())
        setMessage(token ? 'Публикация обновлена.' : 'Ссылка создана.')
      })}>{token ? 'Обновить публикацию' : 'Опубликовать по ссылке'}</button>}
    {token && <>
      <a href={url.href} target="_blank" rel="noreferrer">Открыть ссылку</a>
      <button className="editor-secondary" type="button" disabled={busy} onClick={() => void run(async () => {
        await navigator.clipboard.writeText(url.href)
        setMessage('Ссылка скопирована.')
      })}>Скопировать ссылку</button>
      <button className="editor-secondary" type="button" disabled={busy} onClick={() => {
        if (!window.confirm('Отозвать доступ по ссылке?')) return
        void run(async () => {
          const { error } = await client().rpc('manage_activity', { doc_id: id, operation: 'revoke' })
          if (error) throw new Error('Не удалось отозвать доступ. Повторите попытку.')
          setToken('')
          setMessage('Доступ отозван.')
        })
      }}>Отозвать доступ</button>
    </>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}
