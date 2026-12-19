import { FormulaEditor, FormulaText, FormulaView, TextWithFormulas } from './Formula'
import { useHistory } from './useHistory'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './Icon'
import type { CSSProperties } from 'react'
import { createBlock, createId, labelForBlock, questionKinds, shuffleMatchingRightColumn, type BlockKind, type MaterialBlock, type MatchPair, type WorksheetMaterial } from '../materials/types'
import { loadStickerCatalog, type StickerAsset, type StickerCatalog } from '../materials/stickers'
import { resolveWorksheetTheme, worksheetThemeCssVariables } from '../materials/themes'
import type { WorksheetThemeId, WorksheetThemeOverrides } from '../materials/types'
import { DecorationArt, DecorationLibrary } from './DecorationLibrary'
import { decorationColors } from './DecorationCatalog'
import { ThemeSettings } from './ThemeSettings'
import './Editor.css'
import './EditorRefinements.css'
import './PdfExport.css'

const contentBlocks: { kind: BlockKind; label: string; icon: 'files' | 'book' | 'grid' | 'sparkle' | 'plus' }[] = [
  { kind: 'heading', label: 'Заголовок', icon: 'book' }, { kind: 'text', label: 'Текстовый блок', icon: 'files' },
  { kind: 'formula', label: labelForBlock('formula'), icon: 'plus' },
  { kind: 'image', label: 'Изображение', icon: 'grid' }, { kind: 'decoration', label: 'Украшения', icon: 'sparkle' }, { kind: 'divider', label: 'Разделитель', icon: 'plus' },
]

type SaveState = 'saved' | 'dirty' | 'saving' | 'error'

export function EditorScreen({ initialMaterial, onPersist, onExit }: { initialMaterial: WorksheetMaterial; onPersist: (material: WorksheetMaterial) => Promise<void>; onExit: () => void }) {
  const { id, createdAt, updatedAt, schemaVersion, ...content } = initialMaterial
  const history = useHistory(content)
  const material = useMemo(() => ({
    ...history.value, id, createdAt, updatedAt, schemaVersion,
  }), [history.value, id, createdAt, updatedAt, schemaVersion])
  const focusSession = useRef(0)
  const typingGroup = useRef<number | null>(null)
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null)
  const [activePageId, setActivePageId] = useState(initialMaterial.pages[0]?.id ?? '')
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [saveMessage, setSaveMessage] = useState('')
  const [preview, setPreview] = useState(false)
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'preparing' | 'success' | 'error'>('idle')
  const [pdfMessage, setPdfMessage] = useState('')
  const [decorationPicker, setDecorationPicker] = useState<{ targetBlockId: string | null } | null>(null)
  const [decorationNotice, setDecorationNotice] = useState('')
  const [stickerCatalog, setStickerCatalog] = useState<StickerCatalog | null>(null)
  const [stickerCatalogError, setStickerCatalogError] = useState('')
  const [stickerCatalogRetry, setStickerCatalogRetry] = useState(0)
  const [isLoadingStickerCatalog, setIsLoadingStickerCatalog] = useState(true)
  const fileInput = useRef<HTMLInputElement>(null)
  const saveVersion = useRef(0)
  const activePage = material.pages.find((page) => page.id === activePageId) ?? material.pages[0]
  const pageId = activePage?.id
  const selectedBlock = activePage?.blocks.find((block) => block.id === selectedBlockId) ?? null
  const worksheetColors = useMemo(() => resolveWorksheetTheme(material.theme, material.themeOverrides), [material.theme, material.themeOverrides])
  const worksheetStyle = useMemo(() => worksheetThemeCssVariables(worksheetColors) as CSSProperties, [worksheetColors])
  const printablePages = material.pages.filter((page) => page.blocks.length > 0)
  const unresolvedStickers = material.pages.flatMap((page) => page.blocks).some((block) => block.stickerId && !stickerCatalog?.stickers.some((sticker) => sticker.id === block.stickerId))

  const save = useCallback(async (target: WorksheetMaterial) => {
    const request = ++saveVersion.current
    setSaveState('saving')
    try {
      await onPersist({ ...target, updatedAt: new Date().toISOString() })
      if (request !== saveVersion.current) return false
      setSaveState('saved')
      setSaveMessage('')
      return true
    } catch {
      if (request === saveVersion.current) {
        setSaveState('error')
        setSaveMessage('Не удалось сохранить лист в облаке. Проверьте соединение и нажмите «Сохранить» ещё раз.')
      }
      return false
    }
  }, [onPersist])

  useLayoutEffect(() => {
    if (saveState !== 'dirty') return
    const timer = window.setTimeout(() => { void save(material) }, 700)
    return () => window.clearTimeout(timer)
  }, [material, saveState, save])

  useEffect(() => {
    const controller = new AbortController()
    void loadStickerCatalog(controller.signal).then((catalog) => {
      setStickerCatalog(catalog)
      setIsLoadingStickerCatalog(false)
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return
      setStickerCatalogError(error instanceof Error ? error.message : 'Не удалось загрузить каталог украшений.')
      setIsLoadingStickerCatalog(false)
    })
    return () => controller.abort()
  }, [stickerCatalogRetry])

  const markChanged = () => {
    // ????? ??????????? ??????? ??? ?? ???????????? ??????? ????????.
    saveVersion.current += 1
    setSaveMessage('')
    setSaveState('dirty')
  }
  const updateMaterial = (updater: (value: typeof content) => typeof content, typing = false) => {
    history.update(updater, typing ? focusSession.current : typingGroup.current)
    markChanged()
  }
  const navigateHistory = (redo: boolean) => {
    if (redo ? !history.canRedo : !history.canUndo) return
    if (redo) history.redo()
    else history.undo()
    markChanged()
  }

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.altKey || decorationPicker) return
    if (!event.ctrlKey && !event.metaKey) return
    const target = event.target
    if (target instanceof HTMLElement && (target.isContentEditable ||
      target.matches('math-field, textarea, input:not([type]), input[type="text"], input[type="search"], input[type="number"]'))) return
    const z = event.code === 'KeyZ' || event.key.toLowerCase() === 'z'
    const y = event.ctrlKey && !event.shiftKey && (event.code === 'KeyY' || event.key.toLowerCase() === 'y')
    if (!z && !y) return
    event.preventDefault()
    navigateHistory(y || event.shiftKey)
  })

  useEffect(() => {
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  const updateBlock = (blockId: string, updater: (block: MaterialBlock) => MaterialBlock, typing = false) => updateMaterial((current) => ({
    ...current, pages: current.pages.map((page) => page.id === pageId ? { ...page, blocks: page.blocks.map((block) => block.id === blockId ? updater(block) : block) } : page),
  }), typing)
  const addBlock = (kind: BlockKind, original?: MaterialBlock) => {
    if (kind === 'decoration') {
      setDecorationNotice('')
      setDecorationPicker({ targetBlockId: null })
      return
    }
    const block = original ? { ...original, id: createId() } : createBlock(kind)
    updateMaterial((current) => ({ ...current, pages: current.pages.map((page) => page.id === pageId ? { ...page, blocks: [...page.blocks, block] } : page) }))
    setSelectedBlockId(block.id)
  }
  const removeBlock = (blockId: string) => {
    updateMaterial((current) => ({ ...current, pages: current.pages.map((page) => page.id === pageId ? { ...page, blocks: withDecorationLayers(page.blocks.filter((item) => item.id !== blockId)) } : page) }))
    if (selectedBlockId === blockId) setSelectedBlockId(null)
  }
  const chooseDecoration = (asset: StickerAsset) => {
    const targetBlockId = decorationPicker?.targetBlockId
    if (targetBlockId) {
      updateBlock(targetBlockId, (block) => ({ ...block, content: '', decorationId: undefined, stickerId: asset.id, decorationColor: undefined, decorationRotation: block.decorationRotation ?? 0 }))
      setSelectedBlockId(targetBlockId)
    } else {
      const block = createBlock('decoration')
      const existingCount = activePage?.blocks.filter((item) => item.kind === 'decoration').length ?? 0
      block.content = ''
      block.decorationId = undefined
      block.stickerId = asset.id
      block.decorationX = existingCount % 2 === 0 ? 78 : 22
      block.decorationY = 16 + Math.floor(existingCount / 2) * 12
      block.decorationRotation = 0
      block.decorationLayer = existingCount + 1
      updateMaterial((current) => ({ ...current, pages: current.pages.map((page) => page.id === pageId ? { ...page, blocks: [...page.blocks, block] } : page) }))
      setSelectedBlockId(block.id)
    }
    setDecorationPicker(null)
    setDecorationNotice(`«${asset.title_ru}» добавлено на страницу`)
  }
  const moveBlock = (blockId: string, direction: -1 | 1) => updateMaterial((current) => ({ ...current, pages: current.pages.map((page) => {
    if (page.id !== pageId) return page
    const from = page.blocks.findIndex((block) => block.id === blockId)
    const to = from + direction
    if (to < 0 || to >= page.blocks.length) return page
    const blocks = [...page.blocks]; [blocks[from], blocks[to]] = [blocks[to], blocks[from]]
    return { ...page, blocks: withDecorationLayers(blocks) }
  }) }))
  const addPage = () => {
    const page = { id: createId(), blocks: [] }
    updateMaterial((current) => ({ ...current, pages: [...current.pages, page] }))
    setActivePageId(page.id); setSelectedBlockId(null)
  }
  const exit = async () => { if (await save(material)) onExit() }

  const exportPdf = async () => {
    if (pdfStatus === 'preparing' || printablePages.length === 0 || unresolvedStickers) return
    setPdfStatus('preparing')
    setPdfMessage('Подготовка PDF…')
    try {
      const { exportWorksheetPdf } = await import('../pdf/exportWorksheetPdf')
      const filename = await exportWorksheetPdf(material, stickerCatalog?.stickers ?? [], setPdfMessage)
      setPdfStatus('success')
      setPdfMessage(`PDF успешно создан! Файл «${filename}» скачан.`)
    } catch (error) {
      setPdfStatus('error')
      console.error('[Worksheet Studio PDF] Export failed.', error)
      const technicalMessage = error instanceof Error ? error.message : String(error)
      setPdfMessage(error instanceof Error && error.name === 'PdfExportError'
        ? error.message
        : /unsupported number:\s*NaN/i.test(technicalMessage)
          ? 'В материале обнаружены некорректные числовые настройки украшения. Проверьте его размер, поворот и положение, затем повторите экспорт.'
          : 'Не удалось создать PDF. Проверьте изображения и настройки элементов, затем повторите экспорт.')
    }
  }

  useEffect(() => {
    if (pdfStatus !== 'success') return
    const timer = window.setTimeout(() => { setPdfStatus('idle'); setPdfMessage('') }, 6500)
    return () => window.clearTimeout(timer)
  }, [pdfStatus])

  const toolbarStatus = saveState === 'saving' ? 'Сохраняем…' : saveState === 'dirty' ? 'Есть изменения' : saveState === 'error' ? 'Ошибка сохранения' : 'Все изменения сохранены'

  return (
    <>
    <div className="editor-shell"
      onFocusCapture={() => { focusSession.current += 1 }}
      onChangeCapture={({ target }) => {
        const text = target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === 'text')
        typingGroup.current = text ? focusSession.current : null
      }}
      onChange={() => { typingGroup.current = null }}
    >
      <header className="editor-toolbar">
        <button className="editor-back" onClick={() => void exit()} aria-label="Сохранить и выйти"><Icon name="arrow"/></button>
        <div className="editor-document-title"><span>WORKSHEET STUDIO</span><input aria-label="Название материала" value={material.title} maxLength={100} onChange={(event) => { const title = event.target.value; updateMaterial((current) => ({ ...current, title })) }}/></div>
        <span className={`save-status ${saveState}`} role="status"><i/>{toolbarStatus}</span>
        <div className="editor-toolbar-actions">
          <button type="button" className="editor-secondary history-button" title="???????? ???????? (Ctrl/? + Z)" aria-label="???????? ????????" disabled={!history.canUndo} onClick={() => navigateHistory(false)}><Icon name="arrow" style={{ transform: 'rotate(180deg)' }}/></button>
          <button type="button" className="editor-secondary history-button" title="????????? ???????? (Ctrl/? + Shift + Z, Ctrl + Y)" aria-label="????????? ????????" disabled={!history.canRedo} onClick={() => navigateHistory(true)}><Icon name="arrow"/></button>
          <button className="editor-secondary" onClick={() => setPreview((value) => !value)}><Icon name="grid"/>{preview ? 'К редактору' : 'Просмотр'}</button><button className="editor-secondary editor-pdf" type="button" onClick={() => void exportPdf()} disabled={pdfStatus === 'preparing' || printablePages.length === 0 || unresolvedStickers} title={printablePages.length === 0 ? 'Сначала добавьте содержимое на страницу' : unresolvedStickers ? (isLoadingStickerCatalog ? 'Загружается каталог стикеров' : 'Не все стикеры удалось загрузить') : undefined}><Icon name="files"/>{pdfStatus === 'preparing' ? 'Создаём PDF…' : 'Экспорт PDF'}</button><button className="editor-save" onClick={() => void save(material)} disabled={saveState === 'saving'}><Icon name="files"/>Сохранить</button><button className="editor-exit" onClick={() => void exit()}>Выйти</button></div>
      </header>
      {saveMessage && <div className="editor-error" role="alert">{saveMessage}</div>}
      {pdfStatus === 'error' && <div className="editor-error" role="alert">{pdfMessage}</div>}
      {pdfStatus === 'success' && <div className="editor-success" role="status" aria-live="polite"><span>{pdfMessage}</span></div>}
      {unresolvedStickers && !isLoadingStickerCatalog && stickerCatalogError && <div className="editor-error" role="alert">Экспорт временно недоступен: не удалось загрузить стикеры, используемые в материале. {stickerCatalogError}</div>}
      {decorationNotice && <div className="editor-success" role="status" aria-live="polite"><span>{decorationNotice}</span><button type="button" onClick={() => setDecorationNotice('')} aria-label="Скрыть уведомление"><Icon name="close"/></button></div>}
      {preview ? <PreviewCanvas material={material} stickers={stickerCatalog?.stickers ?? []} worksheetStyle={worksheetStyle}/> : (
      <div className="editor-layout">
          <aside className="editor-catalog" aria-label="Каталог элементов">
            <div className="panel-heading"><span className="section-kicker">КОНСТРУКТОР</span><h2>Добавить на лист</h2><p>Нажмите на элемент, чтобы добавить его на страницу.</p></div>
            <span className="catalog-label">ОСНОВНЫЕ БЛОКИ</span><div className="catalog-list">{contentBlocks.map((item) => <button key={item.kind} className="catalog-item" onClick={() => addBlock(item.kind)}><span className="catalog-item-icon"><Icon name={item.icon}/></span><span>{item.label}</span><Icon name="plus"/></button>)}</div>
            <span className="catalog-label tasks-label">ЗАДАНИЯ</span><div className="catalog-list">{questionKinds.map((task, index) => <button key={task.kind} className="catalog-item" onClick={() => addBlock(task.kind)}><span className={`task-number task-number-${index % 4}`}>{String(index + 1).padStart(2, '0')}</span><span>{task.label}</span><Icon name="plus"/></button>)}</div>
            <p className="catalog-hint"><Icon name="sparkle"/> Блоки можно переставлять стрелками на листе.</p>
          </aside>

          <main className="editor-workspace">
            <div className="canvas-toolbar"><div><span className="section-kicker">РАБОЧАЯ ОБЛАСТЬ</span><strong>{material.subject || 'Без предмета'}{material.topic ? ` · ${material.topic}` : ''}</strong></div><div className="page-switcher" role="tablist" aria-label="Страницы рабочего листа">{material.pages.map((page, index) => <button key={page.id} role="tab" aria-selected={page.id === activePageId} className={page.id === pageId ? 'selected' : ''} onClick={() => { setActivePageId(page.id); setSelectedBlockId(null) }}>Стр. {index + 1}</button>)}<button className="add-page-button" onClick={addPage} aria-label="Добавить страницу"><Icon name="plus"/></button></div></div>
            <div className="paper-stage"><article className={`worksheet-paper ${material.page.orientation}`} style={worksheetStyle} onClick={(event) => { if (event.target === event.currentTarget) setSelectedBlockId(null) }} aria-label={`Страница ${material.page.format}, ${material.page.orientation === 'portrait' ? 'книжная' : 'альбомная'}`}>
              {activePage?.blocks.length ? activePage.blocks.map((block, index) => <CanvasBlock key={block.id} block={block} index={index} selected={selectedBlockId === block.id} preview={false} stickers={stickerCatalog?.stickers ?? []} onSelect={() => setSelectedBlockId(block.id)} onMove={(direction) => moveBlock(block.id, direction)} onDelete={() => removeBlock(block.id)}/>) : <div className="paper-empty"><div className="paper-empty-icon"><Icon name="plus"/></div><h2>Ваш лист начинается здесь</h2><p>Добавьте заголовок или задание из каталога, чтобы собрать материал.</p><span>Формат A4 · {material.page.orientation === 'portrait' ? 'книжная ориентация' : 'альбомная ориентация'}</span></div>}
              <span className="paper-page-number">{material.pages.findIndex((page) => page.id === pageId) + 1}</span>
            </article></div>
            <div className="workspace-footer"><span><Icon name="book"/> A4 · {material.page.orientation === 'portrait' ? 'Книжная' : 'Альбомная'} · {material.audience || 'Класс не указан'}</span><span>{activePage?.blocks.length ?? 0} блоков на странице</span></div>
          </main>

          <aside className="editor-inspector" aria-label="Параметры выбранного элемента">
            <div className="inspector-top"><span className="section-kicker">НАСТРОЙКИ</span><h2>{selectedBlock ? labelForBlock(selectedBlock.kind) : 'Страница и урок'}</h2></div>
            {selectedBlock ? <BlockInspector key={selectedBlock.id} block={selectedBlock} onDuplicate={() => addBlock(selectedBlock.kind, selectedBlock)} stickers={stickerCatalog?.stickers ?? []} onChange={(next, typing) => updateBlock(selectedBlock.id, () => next, typing)} onChooseImage={() => fileInput.current?.click()} onOpenDecorationLibrary={() => { setDecorationNotice(''); setDecorationPicker({ targetBlockId: selectedBlock.id }) }} onRemove={() => removeBlock(selectedBlock.id)}/> : <PageInspector material={material} onChange={(updates) => updateMaterial((current) => ({ ...current, ...updates }))} onThemeChange={(theme, overrides) => updateMaterial((current) => ({ ...current, theme, themeOverrides: Object.keys(overrides).length ? overrides : undefined }))}/>}
            <input ref={fileInput} className="visually-hidden" type="file" accept="image/*" aria-label="Выбрать изображение с устройства" onChange={(event) => {
              const file = event.target.files?.[0]
              if (!file || !selectedBlock) return
              const reader = new FileReader()
              reader.onload = () => updateBlock(selectedBlock.id, (current) => ({ ...current, imageDataUrl: String(reader.result ?? '') }))
              reader.onerror = () => setSaveMessage('Не удалось прочитать изображение. Попробуйте выбрать другой файл.')
              reader.readAsDataURL(file); event.currentTarget.value = ''
            }}/>
          </aside>
        </div>
      )}
      {decorationPicker && <DecorationLibrary onClose={() => setDecorationPicker(null)} onAdd={chooseDecoration} categories={stickerCatalog?.categories ?? []} stickers={stickerCatalog?.stickers ?? []} loading={isLoadingStickerCatalog} error={stickerCatalogError} onRetry={() => { setIsLoadingStickerCatalog(true); setStickerCatalogError(''); setStickerCatalogRetry((value) => value + 1) }}/>}
    </div>
    {pdfStatus === 'preparing' && <PdfExportLoadingOverlay title={material.title.trim() || 'Рабочий лист'} status={pdfMessage}/>}
    </>
  )
}

function PdfExportLoadingOverlay({ title, status }: { title: string; status: string }) {
  return <div className="pdf-export-backdrop">
    <section className="pdf-export-dialog" role="dialog" aria-modal="true" aria-labelledby="pdf-export-title" aria-describedby="pdf-export-description" aria-busy="true">
      <span className="pdf-export-icon"><Icon name="pdf"/></span>
      <span className="section-kicker">PDF · WORKSHEET STUDIO</span>
      <h2 id="pdf-export-title">Подготавливаем ваш рабочий лист</h2>
      <p id="pdf-export-description">Пожалуйста, подождите. Формируем PDF-файл для печати.</p>
      <div className="pdf-export-progress" role="progressbar" aria-label="Идёт подготовка PDF"><span/></div>
      <span className="pdf-export-status" role="status" aria-live="polite">{status}</span>
      <strong className="pdf-export-document-title">{title}</strong>
    </section>
  </div>
}

function PageInspector({ material, onChange, onThemeChange }: { material: WorksheetMaterial; onChange: (updates: Partial<WorksheetMaterial>) => void; onThemeChange: (theme: WorksheetThemeId, overrides: WorksheetThemeOverrides) => void }) {
  return <div className="inspector-content"><label className="field-label">Предмет<input value={material.subject} onChange={(event) => onChange({ subject: event.target.value })} placeholder="Например, математика"/></label><label className="field-label">Тема<input value={material.topic} onChange={(event) => onChange({ topic: event.target.value })} placeholder="Тема урока"/></label><label className="field-label">Класс или возраст<input value={material.audience} onChange={(event) => onChange({ audience: event.target.value })} placeholder="Например, 5 класс"/></label><label className="field-label">Формат бумаги<select value="A4" disabled><option>A4</option></select></label><span className="field-label">Ориентация страницы</span><div className="orientation-options inspector-orientation"><button className={`orientation-option${material.page.orientation === 'portrait' ? ' selected' : ''}`} onClick={() => onChange({ page: { ...material.page, orientation: 'portrait' } })}><span className="page-orientation portrait-icon"/>Книжная</button><button className={`orientation-option${material.page.orientation === 'landscape' ? ' selected' : ''}`} onClick={() => onChange({ page: { ...material.page, orientation: 'landscape' } })}><span className="page-orientation landscape-icon"/>Альбомная</button></div><ThemeSettings themeId={material.theme} overrides={material.themeOverrides} onChange={onThemeChange}/><div className="inspector-tip"><Icon name="sparkle"/><span>Выберите блок на листе, чтобы настроить его содержимое.</span></div></div>
}

function BlockInspector({ onDuplicate, block, stickers, onChange, onChooseImage, onOpenDecorationLibrary, onRemove }: { block: MaterialBlock; stickers: StickerAsset[]; onDuplicate: () => void; onChange: (block: MaterialBlock, typing?: boolean) => void; onChooseImage: () => void; onOpenDecorationLibrary: () => void; onRemove: () => void }) {
  const set = (updates: Partial<MaterialBlock>, typing = false) => onChange({ ...block, ...updates }, typing)
  const isQuestion = questionKinds.some((question) => question.kind === block.kind)
  return <div className="inspector-content">
    <label className="field-label">Название элемента<input value={block.title} maxLength={120} onChange={(event) => set({ title: event.target.value })}/></label>
    {block.kind === 'formula' && <>
      <FormulaEditor value={block.content} onChange={content => set({ content }, true)}/>
      <button type="button" className="add-option-button" onClick={onDuplicate}>Дублировать блок</button>
    </>}
    {(block.kind === 'text' || isQuestion) && <TextWithFormulas block={block} question={isQuestion} onChange={set}/>}
    {block.kind === 'heading' && <label className="field-label">Текст заголовка<textarea rows={5} value={block.content} onChange={event => set({ content: event.target.value })}/></label>}
    {block.kind === 'image' && <div className="image-settings">{block.imageDataUrl ? <img src={block.imageDataUrl} alt="Предпросмотр изображения для рабочего листа"/> : <span>Изображение хранится в облаке вместе с листом.</span>}<button className="secondary-button" onClick={onChooseImage}>Выбрать файл</button></div>}
    {(block.kind === 'single-choice' || block.kind === 'multiple-choice') && <ChoiceSettings block={block} onChange={set}/>}
    {(block.kind === 'fill-blanks' || block.kind === 'short-answer') && <label className="field-label">{block.kind === 'fill-blanks' ? 'Ответы по порядку' : 'Ожидаемые ответы'}<textarea rows={3} value={(block.expectedAnswers ?? []).join('\n')} onChange={(event) => set({ expectedAnswers: event.target.value.split('\n') })}/><small>Каждый ответ укажите с новой строки.</small></label>}
    {block.kind === 'matching' && <MatchingSettings pairs={block.pairs ?? []} onChange={(pairs) => set({ pairs })}/>}
    {block.kind === 'sequence' && <SequenceSettings items={block.sequenceItems ?? []} onChange={(sequenceItems) => set({ sequenceItems })}/>}
    {block.kind === 'decoration' && <DecorationSettings block={block} sticker={stickers.find((item) => item.id === block.stickerId)} onChange={set} onOpenLibrary={onOpenDecorationLibrary} onRemove={onRemove}/>}
    {block.kind === 'drag-drop' && <label className="field-label">Объекты и группы<textarea rows={6} value={(block.dragItems ?? []).join('\n')} onChange={(event) => set({ dragItems: event.target.value.split('\n') })}/><small>Опишите объект и группу назначения в каждой строке.</small></label>}
    {isQuestion && <div className="question-kind-note">Тип задания: <strong>{questionKinds.find((question) => question.kind === block.kind)?.label}</strong></div>}
    <div className="inspector-tip"><Icon name="sparkle"/><span>Изменения сохраняются автоматически в облаке.</span></div>
  </div>
}

function ChoiceSettings({ block, onChange }: { block: MaterialBlock; onChange: (updates: Partial<MaterialBlock>) => void }) {
  const options = block.options ?? []
  const multiple = block.kind === 'multiple-choice'
  const toggleCorrect = (id: string, checked: boolean) => {
    const ids = block.correctOptionIds ?? []
    onChange({ correctOptionIds: checked ? (multiple ? [...ids, id] : [id]) : ids.filter((item) => item !== id) })
  }
  return <div className="choice-settings"><span className="field-label">Варианты ответа</span>{options.map((option, index) => <div className="choice-editor" key={option.id}><input type={multiple ? 'checkbox' : 'radio'} name={`correct-${block.id}`} aria-label={`Отметить вариант ${index + 1} правильным`} checked={(block.correctOptionIds ?? []).includes(option.id)} onChange={(event) => toggleCorrect(option.id, event.target.checked)}/><input aria-label={`Текст варианта ${index + 1}`} value={option.text} onChange={(event) => onChange({ options: options.map((item) => item.id === option.id ? { ...item, text: event.target.value } : item) })}/><button onClick={() => onChange({ options: options.filter((item) => item.id !== option.id), correctOptionIds: (block.correctOptionIds ?? []).filter((id) => id !== option.id) })} aria-label={`Удалить вариант ${index + 1}`}><Icon name="close"/></button></div>)}<button className="add-option-button" onClick={() => onChange({ options: [...options, { id: createId(), text: `Вариант ответа ${options.length + 1}` }] })}><Icon name="plus"/>Добавить вариант</button><small>Отметьте один или несколько правильных ответов.</small></div>
}

function MatchingSettings({ pairs, onChange }: { pairs: MatchPair[]; onChange: (pairs: MatchPair[]) => void }) {
  const updatePair = (pairId: string, updates: Partial<MatchPair>) => onChange(pairs.map((pair) => pair.id === pairId ? { ...pair, ...updates } : pair))
  return <div className="matching-settings">
    <span className="field-label">Пары для сопоставления</span>
    <p className="matching-help">Заполните обе стороны каждой пары. На листе варианты справа будут перемешаны.</p>
    <div className="matching-editor-list">{pairs.map((pair, index) => <div className="matching-editor-pair" key={pair.id}>
      <span className="matching-editor-index">Пара {index + 1}</span>
      <label className="field-label">Элемент<input aria-label={`Элемент пары ${index + 1}`} value={pair.left} onChange={(event) => updatePair(pair.id, { left: event.target.value })}/></label>
      <label className="field-label">Правильное соответствие<input aria-label={`Соответствие пары ${index + 1}`} value={pair.right} onChange={(event) => updatePair(pair.id, { right: event.target.value })}/></label>
      <button type="button" className="remove-matching-pair" aria-label={`Удалить пару ${index + 1}`} onClick={() => onChange(pairs.filter((item) => item.id !== pair.id))}><Icon name="close"/>Удалить пару</button>
    </div>)}</div>
    <button type="button" className="add-matching-pair" onClick={() => onChange([...pairs, { id: createId(), left: '', right: '' }])}><Icon name="plus"/>Добавить пару</button>
  </div>
}

function DecorationSettings({ block, sticker, onChange, onOpenLibrary, onRemove }: { block: MaterialBlock; sticker?: StickerAsset; onChange: (updates: Partial<MaterialBlock>) => void; onOpenLibrary: () => void; onRemove: () => void }) {
  const selectedColor = block.decorationColor ?? decorationColors[0].value
  const legacySymbol = !block.decorationId && block.content
  return <div className="decoration-settings">
    <p className="decoration-description">Добавьте декоративные элементы, чтобы сделать страницу выразительнее</p>
    <div className="decoration-current">{block.stickerId ? sticker ? <img className="decoration-sticker-preview" src={sticker.url} alt={sticker.title_ru}/> : <span className="legacy-decoration-preview">Стикер из каталога</span> : block.decorationId ? <span style={{ color: selectedColor }}><DecorationArt id={block.decorationId} size={48}/></span> : <span className="legacy-decoration-preview">{legacySymbol || 'Выберите украшение'}</span>}<button type="button" className="secondary-button" onClick={onOpenLibrary}>{block.decorationId || block.stickerId ? 'Заменить украшение' : 'Открыть библиотеку'}</button></div>
    <label className="decoration-control-label">Размер <output>{block.decorationSize ?? 56} px</output><input type="range" min="24" max="160" step="4" value={block.decorationSize ?? 56} onChange={(event) => onChange({ decorationSize: Number(event.target.value) })}/></label>
    {!block.stickerId && <fieldset className="decoration-color-field"><legend>Цвет</legend><div className="decoration-color-options">{decorationColors.map((color) => <button key={color.value} type="button" className={selectedColor === color.value ? 'selected' : ''} style={{ backgroundColor: color.value }} aria-label={color.label} aria-pressed={selectedColor === color.value} onClick={() => onChange({ decorationColor: color.value })}/>)}</div></fieldset>}
    <label className="decoration-control-label">Поворот <output>{block.decorationRotation ?? 0}°</output><input type="range" min="0" max="360" step="5" value={block.decorationRotation ?? 0} onChange={(event) => onChange({ decorationRotation: Number(event.target.value) })}/></label>
    <label className="decoration-control-label">Положение по горизонтали <output>{block.decorationX ?? 50}%</output><input type="range" min="4" max="96" step="1" value={block.decorationX ?? 50} onChange={(event) => onChange({ decorationX: Number(event.target.value) })}/></label>
    <label className="decoration-control-label">Положение по вертикали <output>{block.decorationY ?? 16}%</output><input type="range" min="4" max="96" step="1" value={block.decorationY ?? 16} onChange={(event) => onChange({ decorationY: Number(event.target.value) })}/></label>
    <button type="button" className="remove-decoration-button" onClick={onRemove}><Icon name="close"/>Удалить украшение</button>
  </div>
}

function SequenceSettings({ items, onChange }: { items: string[]; onChange: (items: string[]) => void }) {
  const updateItem = (index: number, value: string) => onChange(items.map((item, itemIndex) => itemIndex === index ? value : item))
  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= items.length) return
    const next = [...items]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }
  const removeItem = (index: number) => onChange(items.filter((_, itemIndex) => itemIndex !== index))

  return <div className="sequence-settings">
    <span className="field-label">Правильный порядок шагов</span>
    <p className="sequence-help">Порядок здесь и есть правильный ответ. Используйте стрелки, чтобы переставить шаг.</p>
    <ol className="sequence-editor-list">{items.map((item, index) => <li className="sequence-editor-row" key={index}>
      <span className="sequence-editor-number">{String(index + 1).padStart(2, '0')}</span>
      <textarea rows={2} aria-label={`Шаг ${index + 1}`} value={item} placeholder="Опишите шаг…" onChange={(event) => updateItem(index, event.target.value)}/>
      <div className="sequence-row-actions">
        <button type="button" aria-label={`Переместить шаг ${index + 1} вверх`} disabled={index === 0} onClick={() => moveItem(index, -1)}>в†‘</button>
        <button type="button" aria-label={`Переместить шаг ${index + 1} вниз`} disabled={index === items.length - 1} onClick={() => moveItem(index, 1)}>↓</button>
        <button type="button" aria-label={`Удалить шаг ${index + 1}`} onClick={() => removeItem(index)}><Icon name="close"/></button>
      </div>
    </li>)}</ol>
    <button type="button" className="add-sequence-step" onClick={() => onChange([...items, ''])}><Icon name="plus"/>Добавить шаг</button>
  </div>
}

function withDecorationLayers(blocks: MaterialBlock[]) {
  let layer = 0
  return blocks.map((block) => {
    if (block.kind !== 'decoration') return block
    layer += 1
    return { ...block, decorationLayer: layer }
  })
}

function CanvasBlock({ block, index, selected, preview, stickers, onSelect, onMove, onDelete }: { block: MaterialBlock; index: number; selected: boolean; preview: boolean; stickers: StickerAsset[]; onSelect: () => void; onMove: (direction: -1 | 1) => void; onDelete?: () => void }) {
  const isPlacedDecoration = block.kind === 'decoration' && Boolean(block.decorationId || block.stickerId)
  const sticker = block.stickerId ? stickers.find((item) => item.id === block.stickerId) : undefined
  const decorationStyle = isPlacedDecoration ? { position: 'absolute' as const, left: `${block.decorationX ?? 50}%`, top: `${block.decorationY ?? 16}%`, width: `${block.decorationSize ?? 56}px`, height: `${block.decorationSize ?? 56}px`, padding: 0, margin: 0, zIndex: selected ? 1000 : block.decorationLayer ?? index + 1, transform: `translate(-50%, -50%) rotate(${block.decorationRotation ?? 0}deg)` } : undefined
  const rightColumn = block.kind === 'matching' ? shuffleMatchingRightColumn(block.id, block.pairs ?? []) : []
  return <section className={`canvas-block kind-${block.kind}${isPlacedDecoration ? ' placed-decoration' : ''}${selected ? ' selected' : ''}${preview ? ' preview-block' : ''}`} style={decorationStyle} onClick={onSelect} aria-label={block.title}>
    {!preview && <div className="block-controls"><button onClick={(event) => { event.stopPropagation(); onMove(-1) }} aria-label="Переместить блок вверх" disabled={index === 0}>↑</button><span>{block.title || labelForBlock(block.kind)}</span><button onClick={(event) => { event.stopPropagation(); onMove(1) }} aria-label="Переместить блок вниз">↓</button>{onDelete && <button onClick={(event) => { event.stopPropagation(); onDelete() }} aria-label="Удалить блок"><Icon name="close"/></button>}</div>}
    {block.kind === 'formula' ? <div className="canvas-formula">{block.content ? <FormulaView latex={block.content}/> : !preview && labelForBlock('formula')}</div> : block.kind === 'divider' ? <hr/> : block.kind === 'image' ? block.imageDataUrl ? <img className="canvas-image" src={block.imageDataUrl} alt={block.title || 'Иллюстрация'}/> : <div className="canvas-image-placeholder"><Icon name="grid"/><span>{block.title}</span><small>Изображение ещё не добавлено</small></div> : <>
      <div className="canvas-block-title">{block.kind === 'heading' ? <h2>{block.content || 'Заголовок раздела'}</h2> : block.kind === 'decoration' ? block.stickerId ? sticker ? <span className="canvas-sticker-art"><img src={sticker.url} alt={sticker.title_ru}/></span> : <span className="canvas-sticker-missing">{block.title}</span> : block.decorationId ? <span className="canvas-decoration-art" style={{ color: block.decorationColor ?? 'var(--ws-decoration)' }}><DecorationArt id={block.decorationId} size={block.decorationSize ?? 56}/></span> : <span className="canvas-decoration">{block.content}</span> : null}</div>
      {block.kind !== 'heading' && block.kind !== 'decoration' && block.kind !== 'text' && <p className="canvas-question"><FormulaText block={block}/></p>}
      {block.kind === 'text' && <p className="canvas-text"><FormulaText block={block}/></p>}
      {(block.kind === 'single-choice' || block.kind === 'multiple-choice') && <div className="canvas-options">{(block.options ?? []).map((option) => <span key={option.id}><i/>{option.text}</span>)}</div>}
      {block.kind === 'fill-blanks' && <div className="answer-lines"><span/><span/></div>}
      {block.kind === 'matching' && <MatchingPreview block={block} rightColumn={rightColumn}/>}
      {block.kind === 'sequence' && <ol className="sequence-preview">{(block.sequenceItems ?? []).map((item, itemIndex) => <li key={itemIndex}><span className="sequence-preview-number">{String(itemIndex + 1).padStart(2, '0')}</span><span className="sequence-preview-text">{item || 'Шаг без описания'}</span><Icon name="arrow"/></li>)}</ol>}
      {block.kind === 'short-answer' && <div className="answer-line"/>}
      {block.kind === 'drag-drop' && <div className="drag-preview">{(block.dragItems ?? []).map((item) => <span key={item}>{item}</span>)}</div>}
      {block.kind === 'long-answer' && <div className="long-answer-lines"><i/><i/><i/></div>}
    </>}
  </section>
}

function MatchingPreview({ block, rightColumn }: { block: MaterialBlock; rightColumn: MatchPair[] }) {
  const pairs = block.pairs ?? []
  return <div className="matching-exercise">
    <h3>{block.title || 'Сопоставление'}</h3>
    <p>{block.content || 'Соедините линиями элементы слева и соответствующие варианты справа.'}</p>
    <div className="matching-columns">
      <section className="matching-column matching-left"><h4>Элементы</h4>{pairs.map((pair, index) => <div className="matching-card" key={pair.id}><span className="matching-marker matching-number">{index + 1}</span><span>{pair.left || 'Элемент без названия'}</span></div>)}</section>
      <section className="matching-column matching-right"><h4>Варианты ответа</h4>{rightColumn.map((pair, index) => <div className="matching-card" key={pair.id}><span className="matching-marker matching-letter">{matchingLetter(index)}</span><span>{pair.right || 'Вариант без названия'}</span></div>)}</section>
    </div>
  </div>
}

function matchingLetter(index: number) {
  let value = index + 1
  let result = ''
  while (value > 0) {
    value -= 1
    result = String.fromCharCode(65 + value % 26) + result
    value = Math.floor(value / 26)
  }
  return result
}

function PreviewCanvas({ material, stickers, worksheetStyle }: { material: WorksheetMaterial; stickers: StickerAsset[]; worksheetStyle: CSSProperties }) {
  const pages = useMemo(() => {
    const populatedPages = material.pages.filter((page) => page.blocks.length > 0)
    return populatedPages.length > 0 ? populatedPages : material.pages.slice(0, 1)
  }, [material.pages])
  return <main className="preview-screen"><div className="preview-top"><div><span className="section-kicker">ПРЕДПРОСМОТР</span><h1>{material.title}</h1></div></div><div className="preview-pages">{pages.map((page, index) => <article key={page.id} className={`worksheet-paper preview-paper ${material.page.orientation}`} style={worksheetStyle}><h2 className="preview-title">{material.title}</h2>{(material.subject || material.topic || material.audience) && <p className="preview-meta">{[material.subject, material.topic, material.audience].filter(Boolean).join(' · ')}</p>}{page.blocks.map((block, blockIndex) => <CanvasBlock key={block.id} block={block} index={blockIndex} selected={false} preview stickers={stickers} onSelect={() => undefined} onMove={() => undefined}/>)}<span className="paper-page-number">{index + 1}</span></article>)}</div></main>
}
