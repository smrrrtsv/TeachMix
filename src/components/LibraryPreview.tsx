import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Material } from '../materials/activity'
import { readPublication, type Publication } from '../materials/library'
import { loadStickerCatalog, type StickerAsset } from '../materials/stickers'
import { resolveWorksheetTheme, worksheetThemeCssVariables } from '../materials/themes'
import { PreviewCanvas } from './EditorScreen'
import { ActivityPaper } from './Player'
import { CardSetGrid } from './CardSetEditor'
import { isCardSet } from '../materials/cards'

export type PreviewTarget = { template: Material } | { publication: Publication }

export function LibraryPreview({ target, onClose, onCopy }: {
  target: PreviewTarget
  onClose: () => void
  onCopy?: () => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [snapshot, setSnapshot] = useState<Material>()
  const [readError, setReadError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [stickers, setStickers] = useState<StickerAsset[]>([])
  const [warning, setWarning] = useState('')
  const doc = 'template' in target ? target.template : snapshot
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  useEffect(() => {
    if (!('publication' in target)) return
    let active = true
    void readPublication(target.publication).then(result => { if (active) setSnapshot(result) })
      .catch(() => { if (active) setReadError(true) })
    return () => { active = false }
  }, [target, retry])
  useEffect(() => {
    const controller = new AbortController()
    if (doc?.type === 'worksheet' && doc.pages.some(page => page.blocks.some(b => b.stickerId))) {
      void loadStickerCatalog(controller.signal).then(result => setStickers(result.stickers))
        .catch(() => { if (!controller.signal.aborted) setWarning('Не удалось загрузить стикеры.') })
    }
    return () => controller.abort()
  }, [doc])
  async function copy() {
    if (!onCopy) return
    setError('')
    setBusy(true)
    try { await onCopy() }
    catch { setError('Не удалось создать копию. Проверьте соединение и повторите попытку.') }
    finally { setBusy(false) }
  }
  const template = 'template' in target
  return <dialog className="library-preview" ref={dialog} aria-label={template ? 'Предпросмотр шаблона' : 'Предпросмотр публикации'}
    onCancel={e => { e.preventDefault(); if (!busy) onClose() }}>
    <header>
      <button className="secondary-button" disabled={busy} onClick={onClose}>Закрыть</button>
      {onCopy && <button className="primary-button" disabled={!doc || busy} onClick={() => void copy()}>{template ? 'Использовать' : 'Создать копию'}</button>}
    </header>
    {(error || warning) && <p role="alert">{error || warning}</p>}
    {!doc ? readError ? <>
      <p role="alert">Не удалось открыть публикацию. Возможно, она обновлена или снята с публикации.</p>
      <button className="secondary-button" onClick={() => { setReadError(false); setRetry(value => value + 1) }}>Повторить</button>
    </> : <p role="status">Загружаем публикацию…</p> : doc.type === 'worksheet'
      ? <PreviewCanvas material={doc} stickers={stickers}
          worksheetStyle={worksheetThemeCssVariables(resolveWorksheetTheme(doc.theme, doc.themeOverrides)) as CSSProperties}/>
      : doc.type === 'cards' && isCardSet(doc) ? <CardSetGrid doc={doc}/> : <ActivityPaper doc={doc}/>}
  </dialog>
}
