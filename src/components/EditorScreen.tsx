import { HistoryButton } from './HistoryButton'
import { navigateTabs } from './tabNavigation'
import { printWorksheet } from '../pdf/printWorksheet'
import { FormulaEditor, FormulaText, FormulaView, TextWithFormulas } from './Formula'
import { useHistory } from './useHistory'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon'
import type { CSSProperties } from 'react'
import { createBlock, createId, labelForBlock, questionKinds, shuffleMatchingRightColumn, type BlockKind, type MaterialBlock, type MatchPair, type WorksheetMaterial } from '../materials/types'
import { loadStickerCatalog, type StickerAsset, type StickerCatalog } from '../materials/stickers'
import { resolveWorksheetTheme, worksheetThemeCssVariables } from '../materials/themes'
import { DecorationArt, DecorationLibrary } from './DecorationLibrary'
import { decorationColors } from './DecorationCatalog'
import { ThemeSettings } from './ThemeSettings'
import { TypographySettings } from './WorksheetTypography'
import './Editor.css'
import './EditorRefinements.css'
import './WorksheetEditor.css'
import './PdfExport.css'
import { Paper } from './Paper'
import { WritingField, WritingSettings } from './WritingField'

const contentBlocks: { kind: BlockKind; icon: IconName; label?: string }[] = [
  { kind: 'heading', icon: 'heading' },
  { kind: 'text', icon: 'text' },
  { kind: 'formula', icon: 'formula' },
  { kind: 'grid-field', icon: 'cells' },
  { kind: 'lined-field', icon: 'ruled' },
  { kind: 'image', icon: 'image' },
  { kind: 'decoration', icon: 'sparkle', label: 'Украшения' },
  { kind: 'divider', icon: 'divider' },
]

const taskBlocks = questionKinds.map((task) => ({ ...task, icon: task.kind }))

const inspectorTabs = [
  { id: 'page', label: 'Страница', icon: 'page' },
  { id: 'appearance', label: 'Оформление', icon: 'palette' },
] as const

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
  const [zoom, setZoom] = useState<number | 'fit'>('fit')
  const [fitPercent, setFitPercent] = useState(100)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [saveMessage, setSaveMessage] = useState('')
  const [preview, setPreview] = useState(false)
  const [inspectorTab, setInspectorTab] = useState<'page' | 'appearance'>('page')
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'preparing' | 'error'>('idle')
  const [pdfMessage, setPdfMessage] = useState('')
  const [decorationPicker, setDecorationPicker] = useState<{ targetBlockId: string | null } | null>(null)
  const [decorationNotice, setDecorationNotice] = useState('')
  const [stickerCatalog, setStickerCatalog] = useState<StickerCatalog | null>(null)
  const [stickerCatalogError, setStickerCatalogError] = useState('')
  const [stickerCatalogRetry, setStickerCatalogRetry] = useState(0)
  const [isLoadingStickerCatalog, setIsLoadingStickerCatalog] = useState(true)
  const fileInput = useRef<HTMLInputElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const saveVersion = useRef(0)
  const activePage = material.pages.find((page) => page.id === activePageId) ?? material.pages[0]
  const pageId = activePage?.id
  const selectedBlock = activePage?.blocks.find((block) => block.id === selectedBlockId) ?? null
  const pageIndex = activePage ? material.pages.indexOf(activePage) : -1
  const blockCount = activePage?.blocks.length ?? 0
  const percent = zoom === 'fit' ? fitPercent : zoom
  if (activePageId !== (pageId ?? '')) setActivePageId(pageId ?? '')
  if (selectedBlockId && !selectedBlock) setSelectedBlockId(null)
  const worksheetColors = useMemo(() => resolveWorksheetTheme(material.theme, material.themeOverrides), [material.theme, material.themeOverrides])
  const worksheetStyle = useMemo(() => worksheetThemeCssVariables(worksheetColors) as CSSProperties, [worksheetColors])
  function renderBlocks(decorations: boolean) {
    return activePage?.blocks.map((block, index) => isPlaced(block) === decorations
      ? <CanvasBlock key={block.id} block={block} index={index} selected={selectedBlockId === block.id} preview={false} stickers={stickerCatalog?.stickers ?? []} onSelect={() => setSelectedBlockId(block.id)}/>
      : null)
  }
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

  const updateBlock = (blockId: string, updater: (block: MaterialBlock) => MaterialBlock, typing = false) => updateMaterial((current) => ({
    ...current, pages: current.pages.map((page) => page.id === pageId ? { ...page, blocks: page.blocks.map((block) => block.id === blockId ? updater(block) : block) } : page),
  }), typing)
  const switchPage = (index: number) => {
    const page = material.pages[index]
    if (!page || page.id === pageId) return
    setActivePageId(page.id)
    setSelectedBlockId(null)
  }
  const stepZoom = (direction: -1 | 1) => {
    const rounded = direction === -1 ? Math.ceil(percent / 10) : Math.floor(percent / 10)
    setZoom(Math.max(50, Math.min(150, (rounded + direction) * 10)))
  }
  const addBlock = (kind: BlockKind) => {
    if (kind === 'decoration') {
      setDecorationNotice('')
      setDecorationPicker({ targetBlockId: null })
      return
    }
    const block = createBlock(kind)
    updateMaterial((current) => ({ ...current, pages: current.pages.map((page) => page.id === pageId ? { ...page, blocks: [...page.blocks, block] } : page) }))
    setSelectedBlockId(block.id)
  }
  const duplicateBlock = (original: MaterialBlock) => {
    const block = { ...structuredClone(original), id: createId() }
    updateMaterial((current) => ({ ...current, pages: current.pages.map((page) => {
      if (page.id !== pageId) return page
      const index = page.blocks.findIndex((item) => item.id === original.id)
      const blocks = page.blocks.toSpliced(index + 1, 0, block)
      return { ...page, blocks: isPlaced(block) ? withDecorationLayers(blocks) : blocks }
    }) }))
    setSelectedBlockId(block.id)
  }
  const removeBlock = (blockId: string) => {
    updateMaterial((current) => ({ ...current, pages: current.pages.map((page) => page.id === pageId ? { ...page, blocks: withDecorationLayers(page.blocks.filter((item) => item.id !== blockId)) } : page) }))
    if (selectedBlockId === blockId) setSelectedBlockId(null)
  }
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.altKey || decorationPicker) return
    if (event.key === 'Delete') {
      if (!selectedBlock || preview || pdfStatus === 'preparing' || event.repeat ||
        event.ctrlKey || event.metaKey || event.shiftKey || document.designMode === 'on' ||
        document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return
      const target = event.composedPath()[0]
      const stage = stageRef.current
      if (!(target instanceof HTMLElement) || target.isContentEditable ||
        (target !== document.body && target !== stage &&
          !(target.matches('.canvas-block') && stage?.contains(target)))) return
      event.preventDefault()
      removeBlock(selectedBlock.id)
      return
    }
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
  const selectedIndex = activePage?.blocks.findIndex((block) => block.id === selectedBlockId) ?? -1
  useLayoutEffect(() => {
    stageRef.current?.scrollTo(0, 0)
  }, [pageId])
  useLayoutEffect(() => {
    stageRef.current?.querySelector('.canvas-block.selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selectedBlockId, selectedIndex])
  const moveTarget = (direction: -1 | 1) => {
    if (!activePage || !selectedBlock) return -1
    for (let index = selectedIndex + direction; index >= 0 && index < blockCount; index += direction) {
      if (isPlaced(activePage.blocks[index]) === isPlaced(selectedBlock)) return index
    }
    return -1
  }
  const moveBlock = (direction: -1 | 1) => {
    const to = moveTarget(direction)
    if (to < 0 || !selectedBlock) return
    updateMaterial((current) => ({ ...current, pages: current.pages.map((page) => {
      if (page.id !== pageId) return page
      const blocks = [...page.blocks]
      blocks[selectedIndex] = blocks[to]
      blocks[to] = selectedBlock
      return { ...page, blocks: isPlaced(selectedBlock) ? withDecorationLayers(blocks) : blocks }
    }) }))
  }
  const addPage = () => {
    const page = { id: createId(), blocks: [] }
    updateMaterial((current) => ({ ...current, pages: [...current.pages, page] }))
    setActivePageId(page.id); setSelectedBlockId(null)
  }
  const exit = async () => { if (await save(material)) onExit() }

  const exportPdf = async () => {
    if (pdfStatus === 'preparing' || printablePages.length === 0 || unresolvedStickers) return
    setPdfStatus('preparing')
    try {
      await printWorksheet(material.page, material.title, (
        <PreviewCanvas material={material} stickers={stickerCatalog?.stickers ?? []} worksheetStyle={worksheetStyle}/>
      ), 'Новый рабочий лист', 17)
      setPdfStatus('idle')
    } catch (error) {
      console.error('[Worksheet Studio] Print failed', error)
      setPdfMessage('Не удалось подготовить лист к печати. Проверьте изображения и повторите попытку.')
      setPdfStatus('error')
    }
  }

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
        <DocumentTitle title={material.title} onChange={(title) => updateMaterial((current) => ({ ...current, title }))}/>
        <span className={`save-status ${saveState}`} role="status"><Icon name="cloud"/><i/>{toolbarStatus}</span>
        <div className="editor-toolbar-actions">
          <div className="editor-history" role="group" aria-label="История изменений">
            <HistoryButton disabled={!history.canUndo} onClick={() => navigateHistory(false)}/>
            <HistoryButton redo disabled={!history.canRedo} onClick={() => navigateHistory(true)}/>
          </div>
          <button className="editor-secondary" type="button" onClick={() => setPreview((value) => !value)}><Icon name="eye"/>{preview ? 'К редактору' : 'Просмотр'}</button>
          <button className="editor-secondary editor-pdf" type="button" onClick={() => void exportPdf()} disabled={pdfStatus === 'preparing' || printablePages.length === 0 || unresolvedStickers} title={printablePages.length === 0 ? 'Сначала добавьте содержимое на страницу' : unresolvedStickers ? (isLoadingStickerCatalog ? 'Загружается каталог стикеров' : 'Не все стикеры удалось загрузить') : 'В окне печати выберите «Сохранить как PDF» или принтер'}><Icon name="pdf"/>{pdfStatus === 'preparing' ? 'Подготовка…' : 'Экспорт PDF'}</button>
          <button className="editor-save" type="button" onClick={() => void save(material)} disabled={saveState === 'saving'}><Icon name="save"/>Сохранить</button>
          <button className="editor-exit" type="button" onClick={() => void exit()}>Выйти</button>
        </div>
      </header>
      {saveMessage && <div className="editor-error" role="alert">{saveMessage}</div>}
      {pdfStatus === 'error' && <div className="editor-error" role="alert">{pdfMessage}</div>}
      {unresolvedStickers && !isLoadingStickerCatalog && stickerCatalogError && <div className="editor-error" role="alert">Экспорт временно недоступен: не удалось загрузить стикеры, используемые в материале. {stickerCatalogError}</div>}
      {decorationNotice && <div className="editor-success" role="status" aria-live="polite"><span>{decorationNotice}</span><button type="button" onClick={() => setDecorationNotice('')} aria-label="Скрыть уведомление"><Icon name="close"/></button></div>}
      {preview ? <PreviewCanvas material={material} stickers={stickerCatalog?.stickers ?? []} worksheetStyle={worksheetStyle}/> : (
      <div className="editor-layout">
          <aside className="editor-catalog" aria-label="Каталог элементов">
            <h2 className="editor-panel-title">Добавить на лист</h2>
            <CatalogGroup id="basic-blocks" label="Основные блоки" items={contentBlocks} onAdd={addBlock}/>
            <CatalogGroup id="task-blocks" label="Задания" items={taskBlocks} onAdd={addBlock}/>
          </aside>

          <main className="editor-workspace">
            <div className="canvas-toolbar">
              <div><span className="section-kicker">РАБОЧАЯ ОБЛАСТЬ</span><strong>{material.subject || 'Без предмета'}{material.topic ? ` · ${material.topic}` : ''}</strong></div>
              <div className="page-switcher" role="group" aria-label="Страницы рабочего листа">
                <button className="previous-page" type="button" disabled={pageIndex <= 0} onClick={() => switchPage(pageIndex - 1)} aria-label="Предыдущая страница"><Icon name="chevron"/></button>
                <select aria-label="Текущая страница" value={pageIndex} disabled={pageIndex < 0} onChange={(event) => switchPage(Number(event.target.value))}>
                  {material.pages.map((page, index) => <option key={page.id} value={index}>Стр. {index + 1}</option>)}
                </select>
                <button type="button" disabled={pageIndex >= material.pages.length - 1} onClick={() => switchPage(pageIndex + 1)} aria-label="Следующая страница"><Icon name="chevron"/></button>
                <button className="add-page-button" type="button" onClick={addPage} aria-label="Добавить страницу"><Icon name="plus"/></button>
              </div>
            </div>
            <div ref={stageRef} className="paper-stage" role="region" aria-label={`Страница ${pageIndex + 1}`} tabIndex={0}
              onClick={(event) => { if (event.target === event.currentTarget) setSelectedBlockId(null) }}
              onKeyDown={(event) => { if (event.key === 'Escape') setSelectedBlockId(null) }}>
              <Paper key={pageId} material={material} pageNumber={pageIndex + 1} style={worksheetStyle} onClear={() => setSelectedBlockId(null)}
                editorZoom={zoom} onScale={setFitPercent}
                decorations={renderBlocks(true)}>
                {activePage?.blocks.length ? renderBlocks(false) : <div className="paper-empty"><div className="paper-empty-icon"><Icon name="plus"/></div><h2>Ваш лист начинается здесь</h2><p>Добавьте заголовок или задание из каталога, чтобы собрать материал.</p><span>Формат A4 · {material.page.orientation === 'portrait' ? 'книжная ориентация' : 'альбомная ориентация'}</span></div>}
              </Paper>
            </div>
            <div className="workspace-footer">
              <span><Icon name="page"/>A4 · {material.page.orientation === 'portrait' ? 'Книжная' : 'Альбомная'}</span>
              <span>Стр. {pageIndex + 1} из {material.pages.length}</span>
              <span>Блоков: <strong>{blockCount}</strong></span>
              <div className="worksheet-zoom" role="group" aria-label="Масштаб листа">
                <button type="button" disabled={percent <= 50} onClick={() => stepZoom(-1)} aria-label="Уменьшить масштаб"><Icon name="minus"/></button>
                <output aria-label="Текущий масштаб" aria-live="off">{percent}%</output>
                <button type="button" disabled={percent >= 150} onClick={() => stepZoom(1)} aria-label="Увеличить масштаб"><Icon name="plus"/></button>
                <button type="button" aria-pressed={zoom === 'fit'} onClick={() => setZoom('fit')}>По ширине</button>
              </div>
            </div>
          </main>

          <aside className="editor-inspector" aria-label="Настройки">
            <h2 className="editor-panel-title">{selectedBlock ? labelForBlock(selectedBlock.kind) : 'Настройки листа'}</h2>
            {selectedBlock ? <>
              <div className="block-actions" role="group" aria-label="Действия с выбранным блоком">
                <BlockAction icon="arrow" className="move-up" label="Переместить блок вверх" disabled={moveTarget(-1) < 0} onClick={() => moveBlock(-1)}/>
                <BlockAction icon="arrow" className="move-down" label="Переместить блок вниз" disabled={moveTarget(1) < 0} onClick={() => moveBlock(1)}/>
                <BlockAction icon="copy" label="Дублировать блок" onClick={() => duplicateBlock(selectedBlock)}/>
                <BlockAction icon="trash" label="Удалить блок" shortcut="Delete" onClick={() => removeBlock(selectedBlock.id)}/>
              </div>
              <BlockInspector key={selectedBlock.id} block={selectedBlock} stickers={stickerCatalog?.stickers ?? []} onChange={(next, typing) => updateBlock(selectedBlock.id, () => next, typing)} onChooseImage={() => fileInput.current?.click()} onOpenDecorationLibrary={() => { setDecorationNotice(''); setDecorationPicker({ targetBlockId: selectedBlock.id }) }}/>
            </> : <>
              <div className="inspector-tabs" role="tablist" aria-label="Настройки листа" onKeyDown={navigateTabs}>
                {inspectorTabs.map(({ id, label, icon }) => <button key={id}
                  type="button" role="tab" id={`inspector-tab-${id}`} aria-controls={`inspector-panel-${id}`}
                  aria-selected={inspectorTab === id} tabIndex={inspectorTab === id ? 0 : -1}
                  onClick={() => setInspectorTab(id)}><Icon name={icon}/>{label}</button>)}
              </div>
              <div role="tabpanel" id="inspector-panel-page" aria-labelledby="inspector-tab-page" hidden={inspectorTab !== 'page'}>
                <PageInspector material={material} onChange={(updates) => updateMaterial((current) => ({ ...current, ...updates }))}/>
              </div>
              <div role="tabpanel" id="inspector-panel-appearance" aria-labelledby="inspector-tab-appearance" hidden={inspectorTab !== 'appearance'}>
                <TypographySettings value={material.typography} onChange={(typography) => updateMaterial((current) => ({ ...current, typography }))}/>
                <ThemeSettings themeId={material.theme} overrides={material.themeOverrides} onChange={(theme, overrides) => updateMaterial((current) => ({ ...current, theme, themeOverrides: Object.keys(overrides).length ? overrides : undefined }))}/>
              </div>
            </>}
            <input ref={fileInput} hidden type="file" accept="image/*" aria-label="Выбрать изображение с устройства" onChange={(event) => {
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
    {pdfStatus === 'preparing' && <PdfExportLoadingOverlay title={material.title.trim() || 'Рабочий лист'} status="Загружаем шрифты и изображения…"/>}
    </>
  )
}

function DocumentTitle({ title, onChange }: { title: string; onChange: (title: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const measureRef = useRef<HTMLSpanElement>(null)
  const [truncated, setTruncated] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useLayoutEffect(() => {
    const input = inputRef.current!
    const measure = measureRef.current!
    const check = () => setTruncated(measure.getBoundingClientRect().width > input.clientWidth)
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(check)
    })
    observer.observe(input)
    observer.observe(measure)
    check()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  return <div className="editor-document-title" onMouseEnter={() => setDismissed(false)}>
    <span className="editor-wordmark">Teach<span>Mix</span></span>
    <input ref={inputRef} aria-label="Название материала" value={title} maxLength={100}
      aria-describedby={truncated && !dismissed ? 'editor-full-title' : undefined}
      onChange={(event) => onChange(event.target.value)} onFocus={() => setDismissed(false)}
      onKeyDown={(event) => { if (event.key === 'Escape') setDismissed(true) }}/>
    <span ref={measureRef} className="editor-title-measure" aria-hidden="true">{title}</span>
    {truncated && !dismissed && <span id="editor-full-title" className="editor-title-tooltip" role="tooltip">{title}</span>}
  </div>
}

function CatalogGroup({ id, label, items, onAdd }: { id: string; label: string; items: typeof contentBlocks; onAdd: (kind: BlockKind) => void }) {
  return <section className="catalog-group" aria-labelledby={id}>
    <h3 id={id} className="catalog-label">{label}</h3>
    <div className="catalog-list">{items.map((item) => <button key={item.kind} type="button" className="catalog-item" onClick={() => onAdd(item.kind)}>
      <span className="catalog-item-icon"><Icon name={item.icon}/></span>
      <span>{item.label ?? labelForBlock(item.kind)}</span>
    </button>)}</div>
  </section>
}

function PdfExportLoadingOverlay({ title, status }: { title: string; status: string }) {
  return <div className="pdf-export-backdrop">
    <section className="pdf-export-dialog" role="dialog" aria-modal="true" aria-labelledby="pdf-export-title" aria-describedby="pdf-export-description" aria-busy="true">
      <span className="pdf-export-icon"><Icon name="pdf"/></span>
      <span className="section-kicker">PDF · TeachMix</span>
      <h2 id="pdf-export-title">Подготавливаем ваш рабочий лист</h2>
      <p id="pdf-export-description">В окне печати выберите «Сохранить как PDF» или принтер.</p>
      <div className="pdf-export-progress" role="progressbar" aria-label="Идёт подготовка PDF"><span/></div>
      <span className="pdf-export-status" role="status" aria-live="polite">{status}</span>
      <strong className="pdf-export-document-title">{title}</strong>
    </section>
  </div>
}

function PageInspector({ material, onChange }: { material: WorksheetMaterial; onChange: (updates: Partial<WorksheetMaterial>) => void }) {
  return <div className="inspector-content">
    <section className="inspector-group" aria-labelledby="inspector-lesson">
      <h3 id="inspector-lesson">Урок</h3>
      <label className="field-label">Предмет<input value={material.subject} onChange={(event) => onChange({ subject: event.target.value })} placeholder="Например, математика"/></label>
      <label className="field-label">Тема<input value={material.topic} onChange={(event) => onChange({ topic: event.target.value })} placeholder="Тема урока"/></label>
      <label className="field-label">Класс или возраст<input value={material.audience} onChange={(event) => onChange({ audience: event.target.value })} placeholder="Например, 5 класс"/></label>
    </section>
    <section className="inspector-group" aria-labelledby="inspector-paper">
      <h3 id="inspector-paper">Бумага</h3>
      <div className="inspector-paper-format"><span>Формат</span><strong>A4</strong></div>
      <fieldset className="inspector-orientation-field">
        <legend className="field-label">Ориентация страницы</legend>
        <div className="orientation-options inspector-orientation">
          {([{ value: 'portrait', label: 'Книжная' }, { value: 'landscape', label: 'Альбомная' }] as const).map(({ value, label }) => <label key={value} className="orientation-option">
            <input type="radio" name="worksheet-orientation" value={value} checked={material.page.orientation === value}
              onChange={() => onChange({ page: { ...material.page, orientation: value } })}/>
            <span className={`page-orientation ${value}-icon`}/>{label}
          </label>)}
        </div>
      </fieldset>
    </section>
  </div>
}

function BlockAction({ icon, label, className, disabled, shortcut, onClick }: { icon: IconName; label: string; className?: string; disabled?: boolean; shortcut?: string; onClick: () => void }) {
  return <span className="block-action">
    <button type="button" className={className} aria-label={label} aria-keyshortcuts={shortcut} disabled={disabled} onClick={onClick}><Icon name={icon}/></button>
    <span className="worksheet-tooltip" aria-hidden="true">{label}{shortcut && ` (${shortcut})`}</span>
  </span>
}

function BlockInspector({ block, stickers, onChange, onChooseImage, onOpenDecorationLibrary }: { block: MaterialBlock; stickers: StickerAsset[]; onChange: (block: MaterialBlock, typing?: boolean) => void; onChooseImage: () => void; onOpenDecorationLibrary: () => void }) {
  const set = (updates: Partial<MaterialBlock>, typing = false) => onChange({ ...block, ...updates }, typing)
  const writing = block.kind === 'grid-field' || block.kind === 'lined-field'
  const isQuestion = questionKinds.some((question) => question.kind === block.kind)
  return <div className="inspector-content">
    <label className="field-label">{writing ? 'Заголовок' : 'Название элемента'}<input value={block.title} maxLength={120} onChange={(event) => set({ title: event.target.value })}/></label>
    {block.kind === 'formula' && <>
      <FormulaEditor value={block.content} onChange={content => set({ content }, true)}/>
    </>}
    {writing && <WritingSettings block={block} set={set}/>}
    {(block.kind === 'text' || block.kind === 'heading' || isQuestion) &&
      <TextWithFormulas block={block} question={isQuestion} label={block.kind === 'heading' ? 'Текст заголовка' : undefined} onChange={set}/>}
    {block.kind === 'image' && <div className="image-settings">{block.imageDataUrl ? <img src={block.imageDataUrl} alt="Предпросмотр изображения для рабочего листа"/> : <span>Изображение хранится в облаке вместе с листом.</span>}<button className="secondary-button" onClick={onChooseImage}>Выбрать файл</button></div>}
    {(block.kind === 'single-choice' || block.kind === 'multiple-choice') && <ChoiceSettings block={block} onChange={set}/>}
    {(block.kind === 'fill-blanks' || block.kind === 'short-answer') && <label className="field-label">{block.kind === 'fill-blanks' ? 'Ответы по порядку' : 'Ожидаемые ответы'}<textarea rows={3} value={(block.expectedAnswers ?? []).join('\n')} onChange={(event) => set({ expectedAnswers: event.target.value.split('\n') })}/><small>Каждый ответ укажите с новой строки.</small></label>}
    {block.kind === 'matching' && <MatchingSettings pairs={block.pairs ?? []} onChange={(pairs) => set({ pairs })}/>}
    {block.kind === 'sequence' && <SequenceSettings items={block.sequenceItems ?? []} onChange={(sequenceItems) => set({ sequenceItems })}/>}
    {block.kind === 'decoration' && <DecorationSettings block={block} sticker={stickers.find((item) => item.id === block.stickerId)} onChange={set} onOpenLibrary={onOpenDecorationLibrary}/>}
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

function DecorationSettings({ block, sticker, onChange, onOpenLibrary }: { block: MaterialBlock; sticker?: StickerAsset; onChange: (updates: Partial<MaterialBlock>) => void; onOpenLibrary: () => void }) {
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

function isPlaced(block: MaterialBlock) {
  return block.kind === 'decoration' && Boolean(block.decorationId || block.stickerId)
}

function CanvasBlock({ block, index, selected, preview, stickers, onSelect }: { block: MaterialBlock; index: number; selected: boolean; preview: boolean; stickers: StickerAsset[]; onSelect?: () => void }) {
  const isPlacedDecoration = isPlaced(block)
  const sticker = block.stickerId ? stickers.find((item) => item.id === block.stickerId) : undefined
  const inset = Math.ceil((block.decorationSize ?? 56) / Math.SQRT2)
  const decorationStyle = isPlacedDecoration ? { position: 'absolute' as const, left: `clamp(${inset}px, ${block.decorationX ?? 50}%, 100% - ${inset}px)`, top: `clamp(${inset}px, ${block.decorationY ?? 16}%, 100% - ${inset}px)`, width: `${block.decorationSize ?? 56}px`, height: `${block.decorationSize ?? 56}px`, padding: 0, margin: 0, zIndex: selected ? 1000 : block.decorationLayer ?? index + 1, transform: `translate(-50%, -50%) rotate(${block.decorationRotation ?? 0}deg)` } : undefined
  const rightColumn = block.kind === 'matching' ? shuffleMatchingRightColumn(block.id, block.pairs ?? []) : []
  return <section className={`canvas-block kind-${block.kind}${isPlacedDecoration ? ' placed-decoration' : ''}${selected ? ' selected' : ''}${preview ? ' preview-block' : ''}`} style={decorationStyle}
    onClick={onSelect} tabIndex={preview ? undefined : 0} aria-label={block.title || labelForBlock(block.kind)}
    onKeyDown={onSelect && ((event) => {
      if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
      event.preventDefault()
      onSelect()
    })}>
    {block.kind === 'grid-field' || block.kind === 'lined-field' ? <WritingField block={block}/> : block.kind === 'formula' ? <div className="canvas-formula">{block.content ? <FormulaView latex={block.content}/> : !preview && labelForBlock('formula')}</div> : block.kind === 'divider' ? <hr/> : block.kind === 'image' ? block.imageDataUrl ? <img className="canvas-image" src={block.imageDataUrl} alt={block.title || 'Иллюстрация'}/> : <div className="canvas-image-placeholder"><Icon name="grid"/><span>{block.title}</span><small>Изображение ещё не добавлено</small></div> : <>
      <div className="canvas-block-title">{block.kind === 'heading' ? <h2>{block.content ? <FormulaText block={block}/> : 'Заголовок раздела'}</h2> : block.kind === 'decoration' ? block.stickerId ? sticker ? <span className="canvas-sticker-art"><img src={sticker.url} alt={sticker.title_ru}/></span> : <span className="canvas-sticker-missing">{block.title}</span> : block.decorationId ? <span className="canvas-decoration-art" style={{ color: block.decorationColor ?? 'var(--ws-decoration)' }}><DecorationArt id={block.decorationId} size={block.decorationSize ?? 56}/></span> : <span className="canvas-decoration">{block.content}</span> : null}</div>
      {block.kind !== 'heading' && block.kind !== 'decoration' && block.kind !== 'text' && block.kind !== 'matching' && <p className="canvas-question"><FormulaText block={block}/></p>}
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
    <p className="canvas-question">{block.content ? <FormulaText block={block}/> : 'Соедините линиями элементы слева и соответствующие варианты справа.'}</p>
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

export function PreviewCanvas({ material, stickers, worksheetStyle }: { material: WorksheetMaterial; stickers: StickerAsset[]; worksheetStyle: CSSProperties }) {
  const pages = useMemo(() => {
    const populatedPages = material.pages.filter((page) => page.blocks.length > 0)
    return populatedPages.length > 0 ? populatedPages : material.pages.slice(0, 1)
  }, [material.pages])
  function render(block: MaterialBlock, index: number) {
    return <CanvasBlock key={block.id} block={block} index={index} selected={false} preview
      stickers={stickers}/>
  }
  return <main className="preview-screen"><div className="preview-top"><div><span className="section-kicker">ПРЕДПРОСМОТР</span><h1>{material.title}</h1></div><small>Для сохранения выберите «Экспорт PDF», затем «Сохранить как PDF».</small></div><div className="preview-pages">
    {pages.map(page => <Paper key={page.id} material={material} style={worksheetStyle}
      decorations={page.blocks.map((block, i) => isPlaced(block) ? render(block, i) : null)}>
      {page.blocks.map((block, i) => isPlaced(block) ? null : render(block, i))}
    </Paper>)}
  </div></main>
}
