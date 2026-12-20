import { useEffect, useId, useRef, useState } from 'react'
import type { Material } from '../materials/activity'
import { clampPosition, coverFrame, drawCover, initialCrop, loadCoverImage, renderCover } from '../materials/coverImage'
import { coverHeight, coverWidth, type CoverUrls } from '../materials/covers'
import { MaterialCover } from './MaterialCover'
import { Modal } from './Modal'
import './CoverDialog.css'

export function CoverDialog({ doc, path, urls, onClose, onSave }: {
  doc: Material
  path: string | null
  urls: CoverUrls
  onClose: () => void
  onSave: (blob: Blob | null) => Promise<void>
}) {
  const title = useId()
  const description = useId()
  const hint = useId()
  const input = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const request = useRef(0)
  const reading = useRef(false)
  const saving = useRef(false)
  const drag = useRef<{ pointer: number; x: number; y: number; startX: number; startY: number } | null>(null)
  const [source, setSource] = useState<Awaited<ReturnType<typeof loadCoverImage>>>()
  const [crop, setCrop] = useState(initialCrop)
  const [reset, setReset] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const frame = source && coverFrame(source.image, crop)

  useEffect(() => () => { request.current++ }, [])
  useEffect(() => () => { if (source) URL.revokeObjectURL(source.url) }, [source])
  useEffect(() => {
    if (!source || reset) return
    const paint = requestAnimationFrame(() => {
      if (!canvas.current) return
      try { drawCover(canvas.current, source.image, crop) }
      catch { setError('Не удалось показать изображение. Выберите другой файл.') }
    })
    return () => cancelAnimationFrame(paint)
  }, [source, reset, crop])

  async function pick(file?: File) {
    if (!file || saving.current || reading.current) return
    reading.current = true
    const version = ++request.current
    setError('')
    setLoading(true)
    try {
      const next = await loadCoverImage(file)
      if (request.current !== version) { URL.revokeObjectURL(next.url); return }
      setSource(next)
      setCrop(initialCrop)
      setReset(false)
    } catch (reason) {
      if (request.current === version)
        setError(reason instanceof Error && !(reason instanceof RangeError)
          ? reason.message : 'Не удалось прочитать изображение.')
    } finally {
      reading.current = false
      if (request.current === version) setLoading(false)
    }
  }

  function move(x: number, y: number) {
    setCrop(current => ({ ...current, x: clampPosition(x), y: clampPosition(y) }))
  }

  async function save() {
    if (saving.current || loading || (!source && !reset)) return
    saving.current = true
    setBusy(true)
    setError('')
    try {
      await onSave(source && !reset ? await renderCover(source.image, crop) : null)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сохранить обложку.')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  return <Modal className="cover-dialog" titleId={title} descriptionId={description}
    closeLabel="Закрыть" onClose={onClose} dismissible={!busy}>
    <h2 id={title}>Изменить обложку</h2>
    <p id={description} className="cover-document">{doc.title || 'Без названия'}</p>
    <div className="cover-drop" onDragOver={event => {
      event.preventDefault()
      event.dataTransfer.dropEffect = busy || loading ? 'none' : 'copy'
    }} onDrop={event => {
      event.preventDefault()
      void pick(event.dataTransfer.files[0])
    }}>
      {source && frame && !reset ? <canvas ref={canvas} width={coverWidth} height={coverHeight}
        tabIndex={0} aria-label="Область кадрирования" aria-describedby={hint}
        onKeyDown={event => {
          if (busy || loading || !event.key.startsWith('Arrow')) return
          event.preventDefault()
          const step = event.shiftKey ? 0.1 : 0.025
          move(
            crop.x + (event.key === 'ArrowLeft' ? step : event.key === 'ArrowRight' ? -step : 0),
            crop.y + (event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0),
          )
        }}
        onPointerDown={event => {
          if (busy || loading || !event.isPrimary || event.button !== 0) return
          event.currentTarget.focus()
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, startX: crop.x, startY: crop.y }
        }}
        onLostPointerCapture={() => { drag.current = null }}
        onPointerMove={event => {
          const start = drag.current
          if (!start || start.pointer !== event.pointerId) return
          const bounds = event.currentTarget.getBoundingClientRect()
          const dx = (event.clientX - start.x) * coverWidth / bounds.width
          const dy = (event.clientY - start.y) * coverHeight / bounds.height
          move(frame.width > coverWidth ? start.startX - dx / (frame.width - coverWidth) : start.startX,
            frame.height > coverHeight ? start.startY - dy / (frame.height - coverHeight) : start.startY)
        }}/> : <MaterialCover type={doc.type} path={reset ? null : path} urls={urls}/>}
    </div>
    <input ref={input} hidden type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
      aria-label="Файл обложки" onChange={event => {
        void pick(event.currentTarget.files?.[0])
        event.currentTarget.value = ''
      }}/>
    <p className="cover-hint" id={hint}>{source && !reset
      ? 'Перемещайте изображение мышью или клавишами со стрелками.'
      : 'Перетащите сюда JPG, PNG или WebP до 10 МБ.'}</p>
    {source && !reset && <label className="cover-zoom">Масштаб
      <input type="range" min="1" max="4" step="0.05" value={crop.zoom} disabled={busy || loading}
        onChange={event => setCrop({ ...crop, zoom: Number(event.target.value) })}/>
      <output>{Math.round(crop.zoom * 100)}%</output>
    </label>}
    <div className="cover-tools">
      <button type="button" className="secondary-button" disabled={busy || loading} onClick={() => input.current?.click()}>
        {source || path ? 'Выбрать другое изображение' : 'Выбрать изображение'}
      </button>
      {(path || source) && !reset && <button type="button" className="text-button" disabled={busy || loading}
        onClick={() => { setSource(undefined); setReset(Boolean(path)); setError('') }}>Вернуть стандартную обложку</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {(loading || busy) && <p role="status">{busy ? 'Сохраняем обложку…' : 'Готовим изображение…'}</p>}
    <div className="cover-footer">
      <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Отмена</button>
      <button type="button" className="primary-button" disabled={busy || loading || (!source && !reset)}
        onClick={() => void save()}>Сохранить обложку</button>
    </div>
  </Modal>
}
