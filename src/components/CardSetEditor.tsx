import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  cardBlockKinds, createCard, duplicateCard, duplicateCardBlock, isCardSet, openCardSet, prepareCardPublication, sideLabels, sideNames,
  type CardAppearance, type CardBlock, type CardBlockKind, type CardSet, type LegacyCardSet, type SideName,
} from '../materials/cards'
import { readBlockImage } from '../materials/blockImage'
import { loadStickerCatalog, type StickerAsset, type StickerCatalog } from '../materials/stickers'
import { createId, labelForBlock } from '../materials/types'
import { client } from '../lib/supabase'
import type { CardPrintOptions } from '../pdf/printCardSet'
import { resolveCardAppearance } from '../materials/cardAppearance'
import { CardAppearancePanel } from './CardAppearancePanel'
import { CardExportDialog } from './CardExportDialog'
import { BlockContent, CardFace } from './CardFace'
import { CardRichTextEditor } from './CardRichText'
import { DecorationLibrary } from './DecorationLibrary'
import { FormulaEditor, TextWithFormulas } from './Formula'
import { HistoryButton } from './HistoryButton'
import { Icon } from './Icon'
import { useHistory } from './useHistory'
import './CardSetEditor.css'

type Props = {
  initial: CardSet | LegacyCardSet
  owner: string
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

function loadCardDraft(initial: Props['initial'], key: string) {
  try {
    const stored = sessionStorage.getItem(key)
    if (stored) {
      const doc = JSON.parse(stored) as CardSet
      if (doc.id === initial.id && isCardSet(doc) && Date.parse(doc.updatedAt) > Date.parse(initial.updatedAt)) {
        return { doc: openCardSet(doc), recovered: true }
      }
    }
  } catch {
    // The cloud copy is still available if the browser blocks session storage.
  }
  return { doc: openCardSet(initial), recovered: false }
}

function useCardStickers(needed: boolean) {
  const [catalog, setCatalog] = useState<StickerCatalog>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!needed || catalog || error) return
    const request = new AbortController()
    void loadStickerCatalog(request.signal).then(result => {
      if (!request.signal.aborted) setCatalog(result)
    }).catch(() => {
      if (!request.signal.aborted) setError('Не удалось загрузить каталог украшений.')
    })
    return () => request.abort()
  }, [needed, catalog, error])
  return { catalog, error, retry: () => setError('') }
}

function cardBlockLabel(kind: CardBlockKind) {
  return kind === 'text' ? 'Текст' : kind === 'decoration' ? 'Украшение' : labelForBlock(kind)
}

export function CardSetGrid({ doc, selectedId, onSelect, side, stickers }: {
  doc: CardSet; selectedId?: string; onSelect?: (id: string) => void; side?: SideName; stickers?: StickerAsset[]
}) {
  const { catalog } = useCardStickers(!stickers && doc.items.some(item => sideNames.some(name => item[name].blocks.some(block => !!block.stickerId))))
  if (!doc.items.length) return <p className="card-set-empty">В наборе пока нет карточек.</p>
  return <ol className="card-set-grid" aria-label="Сетка карточек">
    {doc.items.map((item, index) => <li className="card-tile" key={item.id} data-selected={item.id === selectedId}>
      <header>
        <strong>Карточка {index + 1}</strong>
        {onSelect && <button className="card-tile-open" type="button" aria-label={`Открыть карточку ${index + 1}`}
          onClick={() => onSelect(item.id)}><Icon name="arrow"/></button>}
      </header>
      <div className="card-tile-sides" data-single={!!side}>
        {(side ? [side] : sideNames).map(name => <div key={item[name].id}>
          {!side && <span>{name === 'front' ? 'Лицевая' : 'Оборотная'}</span>}
          <CardFace side={item[name]} appearance={doc.appearance} stickers={stickers ?? catalog?.stickers ?? []}/>
        </div>)}
      </div>
    </li>)}
  </ol>
}

export function CardSetEditor({ initial, owner, onPersist, onLibrary, onExit }: Props) {
  const draftKey = `card-draft:${owner}:${initial.id}`
  const [{ doc: initialDoc, recovered }] = useState(() => loadCardDraft(initial, draftKey))
  const history = useHistory(initialDoc)
  const doc = history.value
  const [selectedId, setSelectedId] = useState<string>()
  const [view, setView] = useState<'grid' | 'card'>('grid')
  const [preview, setPreview] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [printOptions, setPrintOptions] = useState<CardPrintOptions>({ sides: 'both', flip: 'long', cutLines: false })
  const [side, setSide] = useState<SideName>('front')
  const [saveState, setSaveState] = useState<keyof typeof saveLabels>(recovered ? 'dirty' : 'saved')
  const [leaving, setLeaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [selectedBlockId, setSelectedBlockId] = useState<string>()
  const [decorationPicker, setDecorationPicker] = useState<'add' | 'replace'>()
  const [readingImage, setReadingImage] = useState<string>()
  const [imageError, setImageError] = useState<{ blockId: string; message: string }>()
  const version = useRef(0)
  const revision = useRef(Date.parse(initialDoc.updatedAt) || 0)
  const typingGroup = useRef(0)
  const canvas = useRef<HTMLDivElement>(null)
  const selectedRow = useRef<HTMLLIElement>(null)
  const selectedBlockRow = useRef<HTMLLIElement>(null)
  const index = doc.items.findIndex(item => item.id === selectedId)
  const selected = doc.items[index]
  const currentSide = selected?.[side]
  const opposite = side === 'front' ? 'back' : 'front'
  const blockIndex = currentSide?.blocks.findIndex(block => block.id === selectedBlockId) ?? -1
  const selectedBlock = currentSide?.blocks[blockIndex]
  const { catalog, error: stickerError, retry: retryStickers } = useCardStickers(
    !!decorationPicker || doc.items.some(item => sideNames.some(name => item[name].blocks.some(block => !!block.stickerId))),
  )
  const stickers = catalog?.stickers ?? []
  const locked = leaving || publishing || !!readingImage

  const save = useCallback(async (target: CardSet) => {
    const request = ++version.current
    const saved = { ...target, updatedAt: new Date(revision.current || Date.now()).toISOString() }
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

  useLayoutEffect(() => {
    try {
      if (saveState === 'saved') sessionStorage.removeItem(draftKey)
      else sessionStorage.setItem(draftKey, JSON.stringify({ ...doc, updatedAt: new Date(revision.current).toISOString() }))
    } catch {
      // Cloud saving and the unsaved-changes warning remain active.
    }
  }, [doc, draftKey, saveState])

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
  useEffect(() => { selectedBlockRow.current?.scrollIntoView({ block: 'nearest' }) }, [selectedBlockId, blockIndex])

  function markChanged() {
    version.current++
    revision.current = Math.max(Date.now(), revision.current + 1)
    setSaveState('dirty')
  }

  function replaceItems(items: CardSet['items']) {
    history.update(current => ({ ...current, items }))
    markChanged()
  }

  function updateBlocks(change: (blocks: CardBlock[]) => CardBlock[], typing = false) {
    if (!selected || !currentSide) return
    history.update(current => ({
      ...current,
      items: current.items.map(item => item.id === selected.id
        ? { ...item, [side]: { ...item[side], blocks: change(item[side].blocks) } }
        : item),
    }), typing ? typingGroup.current : null)
    markChanged()
  }

  function updateAppearance(target: SideName, updates: CardAppearance, grouped = false) {
    if (!selected || locked || preview) return
    const previous = selected[target].appearance
    const resolved = resolveCardAppearance(doc.appearance, previous)
    if (Object.entries(updates).every(([key, value]) => resolved[key as keyof CardAppearance] === value)) return
    history.update(current => ({
      ...current,
      items: current.items.map(item => item.id === selected.id
        ? { ...item, [target]: { ...item[target], appearance: { ...item[target].appearance, ...updates } } }
        : item),
    }), grouped ? typingGroup.current : null)
    markChanged()
  }

  function addBlock(kind: CardBlockKind, updates?: Partial<CardBlock>) {
    const block = { title: cardBlockLabel(kind), content: '', ...updates, kind, id: createId() }
    updateBlocks(blocks => [...blocks, block])
    setSelectedBlockId(block.id)
  }

  function editBlock(block: CardBlock, updates: Partial<CardBlock>, typing = false) {
    if (Object.entries(updates).every(([key, value]) => block[key as keyof CardBlock] === value)) return
    updateBlocks(blocks => blocks.map(item => item.id === block.id ? { ...item, ...updates } : item), typing)
  }

  function moveBlock(direction: -1 | 1) {
    if (!selectedBlock) return
    updateBlocks(blocks => blocks.toSpliced(blockIndex, 1).toSpliced(blockIndex + direction, 0, selectedBlock))
  }

  function copyBlock() {
    if (!selectedBlock) return
    const copy = duplicateCardBlock(selectedBlock)
    updateBlocks(blocks => blocks.toSpliced(blockIndex + 1, 0, copy))
    setSelectedBlockId(copy.id)
  }

  function removeBlock() {
    if (!currentSide) return
    updateBlocks(blocks => blocks.toSpliced(blockIndex, 1))
    setSelectedBlockId((currentSide.blocks[blockIndex + 1] ?? currentSide.blocks[blockIndex - 1])?.id)
  }

  async function loadImage(block: CardBlock, file: File) {
    setImageError(undefined)
    setReadingImage(block.id)
    try {
      const imageDataUrl = await readBlockImage(file)
      const image = new Image()
      image.src = imageDataUrl
      await image.decode()
      editBlock(block, { imageDataUrl })
    } catch {
      setImageError({ blockId: block.id, message: 'Не удалось открыть изображение. Выберите другой файл.' })
    } finally {
      setReadingImage(undefined)
    }
  }

  function chooseSticker(asset: StickerAsset) {
    const updates = { stickerId: asset.id, title: asset.title_ru, content: '', decorationId: undefined }
    if (decorationPicker === 'replace' && selectedBlock?.kind === 'decoration') editBlock(selectedBlock, updates)
    else addBlock('decoration', updates)
    setDecorationPicker(undefined)
  }

  function choose(id: string) {
    if (id !== selectedId) {
      if (!preview) setSide('front')
      setSelectedBlockId(undefined)
    }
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
    if (locked || preview || exportOpen || !(redo ? history.canRedo : history.canUndo)) return
    if (redo) history.redo()
    else history.undo()
    markChanged()
  }

  function handleKeys(event: KeyboardEvent) {
    if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.nativeEvent.isComposing || decorationPicker) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, math-field')) return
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
        <input aria-label="Название набора" value={doc.title} disabled={locked} readOnly={preview} placeholder="Название набора"
          onFocus={() => typingGroup.current++} onChange={event => {
            const title = event.target.value
            history.update(current => ({ ...current, title }), typingGroup.current)
            markChanged()
          }}/>
      </div>
      <span className={`save-status ${saveState}`} role="status"><Icon name="cloud"/>{saveLabels[saveState]}</span>
      <div className="editor-toolbar-actions">
        <div className="editor-history" role="group" aria-label="История изменений">
          <HistoryButton disabled={locked || preview || !history.canUndo} onClick={() => navigateHistory(false)}/>
          <HistoryButton redo disabled={locked || preview || !history.canRedo} onClick={() => navigateHistory(true)}/>
        </div>
        <button type="button" className="editor-secondary" disabled={locked} onClick={() => setPreview(!preview)}>
          <Icon name="eye"/>{preview ? 'К редактору' : 'Предпросмотр'}
        </button>
        <button type="button" className="editor-secondary" disabled={locked || !doc.items.length}
          onClick={() => setExportOpen(true)}><Icon name="pdf"/>Экспорт PDF</button>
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
          <h2>Добавить блок</h2>
          {(view === 'grid' || !currentSide) && <p>Откройте карточку, чтобы добавить блоки.</p>}
          <div className="catalog-list">
            {cardBlockKinds.map(kind => <button key={kind} type="button" className="catalog-item"
              disabled={locked || view === 'grid' || !currentSide}
              onClick={() => kind === 'decoration' ? setDecorationPicker('add') : addBlock(kind)}>
              <span className="catalog-item-icon"><Icon name={kind === 'decoration' ? 'sparkle' : kind}/></span>
              <span>{cardBlockLabel(kind)}</span>
            </button>)}
          </div>
        </section>
      </aside>}
      <main className="card-set-workspace">
        <div className="card-workspace-bar">
          <h1>{view === 'card' && selected ? `Карточка ${index + 1}` : preview ? (doc.title || 'Предпросмотр набора') : 'Все карточки'}</h1>
          {(preview || (view === 'card' && selected)) && <div className="card-side-switch" role="group" aria-label="Сторона карточки">
            {sideNames.map(name => <button className="editor-secondary" type="button" key={name}
              disabled={locked} aria-pressed={side === name} onClick={() => {
                if (side === name) return
                setSide(name)
                setSelectedBlockId(undefined)
              }}>{sideLabels[name]}</button>)}
          </div>}
          {view === 'card' && selected && <div className="card-preview-nav">
            {preview && <>
              <button type="button" className="editor-secondary" aria-label="Предыдущая карточка" disabled={index === 0}
                onClick={() => choose(doc.items[index - 1].id)}><Icon name="chevron" className="card-nav-prev"/></button>
              <span>{index + 1} / {doc.items.length}</span>
              <button type="button" className="editor-secondary" aria-label="Следующая карточка" disabled={index === doc.items.length - 1}
                onClick={() => choose(doc.items[index + 1].id)}><Icon name="chevron"/></button>
            </>}
            <button type="button" className="editor-secondary" onClick={() => setView('grid')}><Icon name="grid"/>Все карточки</button>
          </div>}
        </div>
        <div className="card-workspace-scroll" ref={canvas}>
          {stickerError && <p className="card-sticker-error" role="alert">{stickerError}{' '}
            <button className="editor-secondary" type="button" onClick={retryStickers}>Повторить</button>
          </p>}
          {view === 'card' && currentSide ? <div className="card-workbench">
            <section className="card-canvas" aria-label={sideLabels[side]}>
              <CardFace side={currentSide} appearance={doc.appearance} stickers={stickers}/>
            </section>
            {!preview && !!currentSide.blocks.length && <ol className="card-block-list" aria-label={`Блоки · ${sideLabels[side]}`}>
              {currentSide.blocks.map((block, position) => {
                const active = position === blockIndex
                return <li key={block.id} data-selected={active} ref={active ? selectedBlockRow : undefined}>
                  <header className="card-block-header">
                    <button className="card-block-select" type="button" aria-expanded={active} onClick={() => setSelectedBlockId(block.id)}>
                      <Icon name={block.kind === 'decoration' ? 'sparkle' : block.kind}/>{cardBlockLabel(block.kind)}
                    </button>
                    {active && <div className="card-list-actions" role="group" aria-label="Действия с блоком">
                      <button type="button" aria-label="Переместить блок выше" title="Выше" disabled={locked || position === 0}
                        onClick={() => moveBlock(-1)}><Icon name="chevron" className="card-move-up"/></button>
                      <button type="button" aria-label="Переместить блок ниже" title="Ниже" disabled={locked || position === currentSide.blocks.length - 1}
                        onClick={() => moveBlock(1)}><Icon name="chevron" className="card-move-down"/></button>
                      <button type="button" aria-label="Дублировать блок" title="Дублировать" disabled={locked}
                        onClick={copyBlock}><Icon name="copy"/></button>
                      <button type="button" aria-label="Удалить блок" title="Удалить" disabled={locked}
                        onClick={removeBlock}><Icon name="trash"/></button>
                    </div>}
                  </header>
                  {active ? <fieldset className="card-block-field" disabled={locked} inert={leaving || publishing}
                    onFocusCapture={() => typingGroup.current++}>
                    <CardBlockEditor block={block} stickers={stickers} disabled={locked}
                      change={(updates, typing) => { if (!locked) editBlock(block, updates, typing) }}
                      chooseDecoration={() => setDecorationPicker('replace')}
                      loadImage={file => void loadImage(block, file)}/>
                    {readingImage === block.id && <p role="status">Загружаем изображение…</p>}
                    {imageError?.blockId === block.id && <p role="alert">{imageError.message}</p>}
                  </fieldset> : <div className="card-block-summary"><BlockContent block={block} stickers={stickers}/></div>}
                </li>
              })}
            </ol>}
          </div> : <CardSetGrid doc={doc} selectedId={preview ? undefined : selectedId}
            side={preview ? side : undefined} onSelect={choose} stickers={stickers}/>}
        </div>
      </main>
      <aside className="card-set-panel card-inspector" aria-label="Настройки карточек" hidden={preview}>
        {view === 'card' && currentSide && <CardAppearancePanel
          appearance={resolveCardAppearance(doc.appearance, currentSide.appearance)}
          disabled={locked} oppositeLabel={sideLabels[opposite]}
          beginEdit={() => { typingGroup.current++ }}
          update={(updates, grouped) => updateAppearance(side, updates, grouped)}
          copy={() => {
            const appearance = resolveCardAppearance(doc.appearance, currentSide.appearance)
            updateAppearance(opposite, { ...appearance, theme: appearance.theme ?? 'custom' })
          }}/>}
        <CardLink id={doc.id} publish={publish} disabled={exitingDisabled}/>
      </aside>
    </div>
    {exportOpen && <CardExportDialog doc={doc} stickers={catalog?.stickers} options={printOptions}
      onChange={setPrintOptions} onClose={() => setExportOpen(false)}/>}
    {decorationPicker && <DecorationLibrary onClose={() => setDecorationPicker(undefined)} onAdd={chooseSticker}
      categories={catalog?.categories ?? []} stickers={stickers} loading={!catalog && !stickerError}
      error={stickerError} onRetry={retryStickers} addLabel={decorationPicker === 'replace' ? 'Заменить украшение' : 'Добавить на карточку'}/>}
  </div>
}

function CardBlockEditor({ block, stickers, disabled, change, chooseDecoration, loadImage }: {
  block: CardBlock
  stickers: StickerAsset[]
  disabled: boolean
  change: (updates: Partial<CardBlock>, typing?: boolean) => void
  chooseDecoration: () => void
  loadImage: (file: File) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  switch (block.kind) {
    case 'heading': return <TextWithFormulas block={block} label="Текст заголовка" question={false}
      onChange={(updates, typing) => change({ content: updates.content ?? block.content, formulas: updates.formulas ?? block.formulas },
        typing === true || document.activeElement?.tagName === 'TEXTAREA')}/>
    case 'text': return <CardRichTextEditor block={block} disabled={disabled} onChange={change}/>
    case 'formula': return <FormulaEditor value={block.content} onChange={content => change({ content }, true)}/>
    case 'image': return <>
      {block.imageDataUrl && <BlockContent block={block} stickers={stickers}/>}
      <label className="field-label">Описание изображения
        <input type="text" value={block.title} onChange={event => change({ title: event.target.value }, true)}/>
      </label>
      <input ref={fileInput} hidden type="file" accept="image/*" onChange={event => {
        const file = event.target.files?.[0]
        event.currentTarget.value = ''
        if (file) loadImage(file)
      }}/>
      <button type="button" className="editor-secondary" onClick={() => fileInput.current?.click()}>
        {block.imageDataUrl ? 'Заменить изображение' : 'Выбрать изображение'}
      </button>
    </>
    case 'decoration': return <>
      <BlockContent block={block} stickers={stickers}/>
      <label className="field-label">Размер украшения
        <input type="range" min={24} max={144} step={4} value={block.decorationSize ?? 56}
          onChange={event => change({ decorationSize: event.target.valueAsNumber }, true)}/>
      </label>
      <button type="button" className="editor-secondary" onClick={chooseDecoration}>Заменить украшение</button>
    </>
    case 'divider': return <div className="card-divider-settings">
      <BlockContent block={block} stickers={stickers}/>
      <label className="field-label">Цвет линии
        <input type="color" value={block.lineColor ?? '#cdddf4'} onChange={event => change({ lineColor: event.target.value }, true)}/>
      </label>
      <label className="field-label">Толщина линии
        <select value={block.lineWidthMm ?? 0.26} onChange={event => change({ lineWidthMm: Number(event.target.value) })}>
          <option value={0.26}>Тонкая</option><option value={0.5}>Средняя</option><option value={1}>Толстая</option>
        </select>
      </label>
    </div>
  }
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
    <p>По ссылке доступны обычный текст, заголовки и формулы. Для публикации добавьте текст или формулу на каждую сторону.</p>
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
