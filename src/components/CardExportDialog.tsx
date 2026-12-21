import { useState } from 'react'
import type { CardSet } from '../materials/cards'
import type { StickerAsset } from '../materials/stickers'
import { printCardSet, type CardPrintOptions } from '../pdf/printCardSet'
import { Icon } from './Icon'
import { Modal } from './Modal'

export function CardExportDialog({ doc, stickers, options, onChange, onClose }: {
  doc: CardSet
  stickers?: StickerAsset[]
  options: CardPrintOptions
  onChange: (options: CardPrintOptions) => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function print() {
    setBusy(true)
    setError('')
    try {
      await printCardSet(doc, stickers, options)
    } catch (issue) {
      setError(issue instanceof Error && !/^[a-z]/i.test(issue.message)
        ? issue.message
        : 'Не удалось подготовить PDF. Проверьте изображения и повторите попытку.')
    } finally {
      setBusy(false)
    }
  }

  return <Modal className="card-export-dialog" titleId="card-export-title" descriptionId="card-export-description"
    closeLabel="Закрыть настройки экспорта" dismissible={!busy} onClose={onClose}>
    <h2 id="card-export-title">Экспорт PDF</h2>
    <p id="card-export-description">А4, книжная ориентация · 6 карточек на листе</p>
    <fieldset disabled={busy}>
      <label>Стороны
        <select value={options.sides} onChange={event => onChange({ ...options, sides: event.target.value as CardPrintOptions['sides'] })}>
          <option value="front">Только лицевые</option>
          <option value="back">Только оборотные</option>
          <option value="both">Обе стороны</option>
        </select>
      </label>
      {options.sides === 'both' && <label>Переворот листа
        <select value={options.flip} onChange={event => onChange({ ...options, flip: event.target.value as CardPrintOptions['flip'] })}>
          <option value="long">По длинной стороне</option>
          <option value="short">По короткой стороне</option>
        </select>
      </label>}
      <label className="card-cut-toggle">
        <input type="checkbox" checked={options.cutLines} onChange={event => onChange({ ...options, cutLines: event.target.checked })}/>
        Показать линии реза
      </label>
      <p>В окне печати выберите «Сохранить как PDF» или принтер. Для двусторонней печати задайте тот же переворот и масштаб 100 %.</p>
      {error && <p className="card-export-error" role="alert">{error}</p>}
      <button type="button" className="editor-save" onClick={() => void print()}>
        <Icon name="pdf"/>{busy ? 'Подготовка…' : 'Открыть окно печати'}
      </button>
    </fieldset>
  </Modal>
}
