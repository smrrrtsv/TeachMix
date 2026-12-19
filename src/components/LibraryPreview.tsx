import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Material } from '../materials/activity'
import { loadStickerCatalog, type StickerAsset } from '../materials/stickers'
import { resolveWorksheetTheme, worksheetThemeCssVariables } from '../materials/themes'
import { PreviewCanvas } from './EditorScreen'
import { ActivityPaper } from './Player'

export function LibraryPreview({ doc, onClose, onCopy, busy, error }: {
  doc: Material
  onClose: () => void
  onCopy: () => void
  busy: boolean
  error: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [stickers, setStickers] = useState<StickerAsset[]>([])
  const [warning, setWarning] = useState('')
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    const controller = new AbortController()
    if (doc.type === 'worksheet' && doc.pages.some(page => page.blocks.some(b => b.stickerId))) {
      void loadStickerCatalog(controller.signal).then(result => setStickers(result.stickers))
        .catch(() => { if (!controller.signal.aborted) setWarning('Не удалось загрузить стикеры.') })
    }
    return () => { controller.abort(); element.close() }
  }, [doc])
  return <dialog className="library-preview" ref={dialog} aria-label="Предпросмотр публикации"
    onCancel={e => { e.preventDefault(); if (!busy) onClose() }}>
    <header>
      <button className="secondary-button" disabled={busy} onClick={onClose}>Закрыть</button>
      <button className="primary-button" disabled={busy} onClick={onCopy}>Создать копию</button>
    </header>
    {(error || warning) && <p role="alert">{error || warning}</p>}
    {doc.type === 'worksheet'
      ? <PreviewCanvas material={doc} stickers={stickers}
          worksheetStyle={worksheetThemeCssVariables(resolveWorksheetTheme(doc.theme, doc.themeOverrides)) as CSSProperties}/>
      : <ActivityPaper doc={doc}/>}
  </dialog>
}
