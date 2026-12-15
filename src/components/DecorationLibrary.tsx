import { useEffect, useRef, useState } from 'react'
import type { DecorationId } from '../materials/types'
import type { StickerAsset, StickerCategory } from '../materials/stickers'
import { Icon } from './Icon'

export function DecorationArt({ id, size = 48 }: { id: DecorationId; size?: number }) {
  const shared = { width: size, height: size, viewBox: '0 0 64 64', fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const }
  const drawing: Record<DecorationId, React.ReactNode> = {
    'star-four': <path d="M32 5 38 25 59 32 38 39 32 59 25 39 5 32 25 25Z" fill="currentColor" stroke="none"/>,
    'star-eight': <path d="m32 4 6 19 15-12-7 18 18 3-18 7 11 15-19-7-6 18-6-18-15 12 7-19-18-6 18-6-11-15 19 7Z" fill="currentColor" stroke="none"/>,
    'star-outline': <path d="m32 6 7 17 18 2-14 12 4 19-15-10-16 10 5-18L7 25l18-2Z" fill="currentColor" fillOpacity=".18"/>,
    'star-soft': <path d="M32 7c3 0 5 13 8 16s16 5 16 9-13 6-16 9-5 16-8 16-5-13-8-16-16-5-16-9 13-6 16-9 5-16 8-16Z" fill="currentColor" stroke="none"/>,
    'heart-outline': <path d="M32 55 9.5 33.5C-1 19 17 7 31.5 21 46 6 65 19 54 34Z"/>,
    'heart-double': <><path d="M28 52 10 35C1 23 14 12 27 24c8-8 20-5 23 3"/><path d="m36 50 14-13c8-9 0-19-9-16"/></>,
    'heart-filled': <path d="M32 55 10 34C-2 19 17 4 31 19 46 3 66 19 54 34Z" fill="currentColor" stroke="none"/>,
    'heart-dotted': <><path d="M32 54 10 34C0 20 18 7 32 21 46 7 64 20 54 34Z" fill="currentColor" fillOpacity=".18"/><path d="M32 54 10 34C0 20 18 7 32 21 46 7 64 20 54 34Z"/><circle cx="32" cy="38" r="2.5" fill="currentColor" stroke="none"/><circle cx="24" cy="31" r="2" fill="currentColor" stroke="none"/><circle cx="40" cy="31" r="2" fill="currentColor" stroke="none"/></>,
    'heart-small': <><path d="M21 34 8 22C2 14 12 7 20 15c7-8 18-1 12 7Z" fill="currentColor" stroke="none"/><path d="m47 56-13-12c-6-8 4-15 12-7 7-8 18-1 12 7Z" fill="currentColor" fillOpacity=".6" stroke="none"/><path d="m48 23-7-7c-3-5 3-9 7-4 4-5 10-1 7 4Z" fill="currentColor" fillOpacity=".32" stroke="none"/></>,
    'flower-daisy': <><g fill="currentColor" stroke="none"><ellipse cx="32" cy="13" rx="5.5" ry="10"/><ellipse cx="32" cy="51" rx="5.5" ry="10"/><ellipse cx="13" cy="32" rx="10" ry="5.5"/><ellipse cx="51" cy="32" rx="10" ry="5.5"/><ellipse cx="18.5" cy="18.5" rx="5.5" ry="9" transform="rotate(-45 18.5 18.5)"/><ellipse cx="45.5" cy="45.5" rx="5.5" ry="9" transform="rotate(-45 45.5 45.5)"/><ellipse cx="45.5" cy="18.5" rx="5.5" ry="9" transform="rotate(45 45.5 18.5)"/><ellipse cx="18.5" cy="45.5" rx="5.5" ry="9" transform="rotate(45 18.5 45.5)"/></g><circle cx="32" cy="32" r="8" fill="white"/><circle cx="32" cy="32" r="4" fill="currentColor" stroke="none"/></>,
    'flower-sun': <><g fill="currentColor" stroke="none"><circle cx="32" cy="14" r="8"/><circle cx="49" cy="26" r="8"/><circle cx="43" cy="46" r="8"/><circle cx="21" cy="46" r="8"/><circle cx="15" cy="26" r="8"/></g><circle cx="32" cy="32" r="8" fill="white"/><circle cx="32" cy="32" r="4" fill="currentColor" stroke="none"/></>,
    'flower-tulip': <><path d="M32 20c-4-9-15-9-16-1-1 7 7 16 16 19 9-3 17-12 16-19-1-8-12-8-16 1Z" fill="currentColor" fillOpacity=".28"/><path d="M32 37v20m0-9c-9-8-15-4-16-1 7 7 12 7 16 4m0-5c8-8 14-4 16-1-6 7-12 7-16 4"/></>,
    'flower-branch': <><path d="M18 53C28 42 36 30 46 12"/><path d="M28 42c-10-1-14-8-12-14 8 1 13 6 13 12m6-11c1-10 8-14 14-12-1 8-6 13-12 13"/><circle cx="47" cy="12" r="5" fill="currentColor" fillOpacity=".4"/></>,
    'flower-bouquet': <><path d="M31 55c0-11-2-18-8-26m9 26c2-13 9-21 17-28M31 55c-1-10 0-18 2-27"/><path d="M22 30c-9-1-12-8-9-14 8 0 13 5 13 11m20 3c9-1 12-8 9-14-8 0-13 5-13 11m-10 2c-7-4-7-12-1-16 7 4 8 10 4 16"/><circle cx="14" cy="15" r="6" fill="currentColor" fillOpacity=".38"/><circle cx="53" cy="15" r="6" fill="currentColor" fillOpacity=".38"/><circle cx="32" cy="16" r="7" fill="currentColor" fillOpacity=".65"/><path d="M23 55h19"/></>,
    'flower-ornament': <><path d="M32 10c6 7 6 13 0 19-6-6-6-12 0-19Zm0 25c6 7 6 13 0 19-6-6-6-12 0-19ZM10 32c7-6 13-6 19 0-6 6-12 6-19 0Zm25 0c7-6 13-6 19 0-6 6-12 6-19 0Z" fill="currentColor" fillOpacity=".28"/><circle cx="32" cy="32" r="6" fill="currentColor"/><path d="M15 15 20 20m24 24 5 5m0-34-5 5M20 44l-5 5"/></>,
    'cloud-round': <path d="M15 47h34a10 10 0 0 0 1-20 18 18 0 0 0-34-4 12 12 0 0 0-1 24Z"/>,
    'cloud-small': <><path d="M11 45h28a9 9 0 0 0 1-18 15 15 0 0 0-28-3 10 10 0 0 0-1 21Z"/><circle cx="49" cy="17" r="7" fill="currentColor" stroke="none"/><path d="M49 5v-2m0 28v-2m12-12h2M35 17h2m3-9-2-2m20 22-2-2m0-18 2-2"/></>,
    'cloud-rain': <><path d="M14 38h36a10 10 0 0 0 0-20 18 18 0 0 0-34-3 12 12 0 0 0-2 23Z" fill="currentColor" fillOpacity=".2"/><path d="m22 46-3 7m15-7-3 7m15-7-3 7"/></>,
    'cloud-dream': <><path d="M12 42h38a10 10 0 0 0 1-20 18 18 0 0 0-35-3 12 12 0 0 0-4 23Z" fill="currentColor" fillOpacity=".2"/><path d="m25 31 2 2-2 2m12-4 2 2-2 2m-8 4c3 2 7 2 10 0"/></>,
    'sticker-note': <><path d="M15 8h27l10 10v38H15Z" fill="white"/><path d="M42 8v11h10M22 30h22M22 37h18M22 44h12"/></>,
    'sticker-burst': <><path d="m32 4 7 10 12-5-1 13 12 5-9 9 5 12-13-1-6 12-8-10-12 5 1-13-12-5 9-9-5-12 13 1Z" fill="white"/><path d="m27 34 4 4 8-10"/></>,
    'sticker-label': <><path d="M10 15h44v30H10l10-15Z" fill="white"/><path d="M29 25h17M29 32h12M29 39h15"/></>,
    'sticker-badge': <><circle cx="32" cy="27" r="19" fill="white"/><path d="m21 43-3 15 14-8 14 8-3-15" fill="currentColor" fillOpacity=".28"/><path d="m32 15 3 8 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z"/></>,
    'sparkle-cross': <path d="M32 5 38 25 59 32 38 39 32 59 25 39 5 32 25 25Z" fill="currentColor" stroke="none"/>,
    'sparkle-cluster': <><path d="m29 7 4 14 15 5-15 5-4 15-5-15-14-5 14-5Z" fill="currentColor" stroke="none"/><path d="m49 39 2 7 8 3-8 2-2 8-3-8-7-2 7-3Z" fill="currentColor" stroke="none"/><circle cx="13" cy="14" r="3" fill="currentColor" stroke="none"/></>,
    'sparkle-diamond': <><path d="m32 7 7 18 18 7-18 7-7 18-7-18-18-7 18-7Z" fill="currentColor" fillOpacity=".3"/><path d="m32 18 5 9 9 5-9 5-5 9-5-9-9-5 9-5Z" fill="currentColor" stroke="none"/></>,
    'sparkle-twinkle': <><path d="m21 10 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="currentColor" stroke="none"/><path d="m45 29 4 11 11 4-11 4-4 11-4-11-11-4 11-4Z" fill="currentColor" fillOpacity=".65" stroke="none"/><circle cx="47" cy="12" r="3" fill="currentColor" stroke="none"/></>,
  }
  return <svg {...shared}>{drawing[id]}</svg>
}

export function DecorationLibrary({ onClose, onAdd, categories, stickers, loading, error, onRetry }: { onClose: () => void; onAdd: (asset: StickerAsset) => void; categories: StickerCategory[]; stickers: StickerAsset[]; loading: boolean; error: string; onRetry: () => void }) {
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const addStarted = useRef(false)
  const activeCategory = categories.find((category) => category.id === activeCategoryId) ?? categories[0]
  const selectedAsset = stickers.find((asset) => asset.id === selectedId) ?? null

  const addSelected = () => {
    if (!selectedAsset || addStarted.current) return
    addStarted.current = true
    onAdd(selectedAsset)
  }

  useEffect(() => {
    closeRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return <div className="modal-backdrop decoration-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="decoration-dialog" role="dialog" aria-modal="true" aria-labelledby="decoration-dialog-title">
      <button ref={closeRef} className="dialog-close" onClick={onClose} aria-label="Закрыть библиотеку украшений"><Icon name="close"/></button>
      <header className="decoration-dialog-header"><span className="section-kicker">БИБЛИОТЕКА ЭЛЕМЕНТОВ</span><h2 id="decoration-dialog-title">Выберите украшение</h2><p>Подберите деталь, которая добавит странице индивидуальности.</p></header>
      <div className="decoration-categories" role="tablist" aria-label="Категории украшений">{categories.map((category) => <button key={category.id} type="button" role="tab" aria-selected={activeCategory?.id === category.id} className={activeCategory?.id === category.id ? 'active' : ''} onClick={() => { setActiveCategoryId(category.id); setSelectedId(null) }}>{category.title_ru}</button>)}</div>
      <div className="decoration-library-scroll" aria-live="polite">{loading ? <p className="decoration-library-message">Загружаем украшения…</p> : error ? <div className="decoration-library-message decoration-library-error" role="alert"><p>{error}</p><button type="button" className="secondary-button" onClick={onRetry}>Повторить загрузку</button></div> : <div className="decoration-grid">{stickers.filter((asset) => asset.category === activeCategory?.id).map((asset, index) => <button key={asset.id} type="button" className={`decoration-choice decoration-choice-tone-${index % 5}${selectedId === asset.id ? ' selected' : ''}`} onClick={() => setSelectedId(asset.id)} aria-label={`Выбрать: ${asset.title_ru}`} aria-pressed={selectedId === asset.id}><span className="decoration-art-preview"><img src={asset.url} alt={asset.title_ru} loading="lazy"/></span><span className="decoration-choice-label">{asset.title_ru}</span><span className="decoration-choice-check" aria-hidden="true">✓</span></button>)}</div>}</div>
      <footer className="decoration-dialog-footer"><div className="decoration-library-feedback" role="status" aria-live="polite">{selectedAsset ? `Выбрано: ${selectedAsset.title_ru}` : 'Выберите украшение из коллекции'}</div><button type="button" className="decoration-add-button" disabled={!selectedAsset} onClick={addSelected}>Добавить на страницу<Icon name="plus"/></button></footer>
    </section>
  </div>
}
