import { useState } from 'react'
import { Icon } from './Icon'
import { createId, type PageOrientation, type WorksheetMaterial } from '../materials/types'
import { defaultWorksheetThemeId } from '../materials/themes'

export function CreateWizard({ onCancel, onCreate, error }: { onCancel: () => void; onCreate: (material: WorksheetMaterial) => Promise<void>; error: string }) {
  const [title, setTitle] = useState('Новый рабочий лист')
  const [subject, setSubject] = useState('')
  const [topic, setTopic] = useState('')
  const [audience, setAudience] = useState('')
  const [orientation, setOrientation] = useState<PageOrientation>('portrait')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSubmitting(true)
    const now = new Date().toISOString()
    const material: WorksheetMaterial = {
      id: createId(), title: title.trim(), type: 'worksheet', subject: subject.trim(), topic: topic.trim(), audience: audience.trim(),
      page: { format: 'A4', orientation }, theme: defaultWorksheetThemeId, pages: [{ id: createId(), blocks: [] }], createdAt: now, updatedAt: now, schemaVersion: 1,
    }
    try { await onCreate(material) } finally { setIsSubmitting(false) }
  }

  return (
    <div className="modal-backdrop wizard-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section className="wizard-dialog" role="dialog" aria-modal="true" aria-labelledby="wizard-title">
        <button className="dialog-close" onClick={onCancel} aria-label="Закрыть мастер создания"><Icon name="close"/></button>
        <div className="wizard-heading"><span className="wizard-step">ШАГ 1 ИЗ 1</span><span className="wizard-icon"><Icon name="files"/></span><h2 id="wizard-title">Новый рабочий лист</h2><p>Задайте основу — детали можно будет поменять в редакторе.</p></div>
        <form className="wizard-form" onSubmit={submit}>
          <label className="field-label">Название материала<input required maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Например, Дроби и части целого"/></label>
          <div className="wizard-fields-row"><label className="field-label">Предмет<input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Математика"/></label><label className="field-label">Класс или возраст<input value={audience} onChange={(event) => setAudience(event.target.value)} placeholder="5 класс"/></label></div>
          <label className="field-label">Тема<input value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Тема урока"/></label>
          <div className="field-label">Страница <span className="wizard-fixed-format">A4</span><div className="orientation-options" role="group" aria-label="Ориентация страницы">
            <button type="button" className={`orientation-option${orientation === 'portrait' ? ' selected' : ''}`} onClick={() => setOrientation('portrait')} aria-pressed={orientation === 'portrait'}><span className="page-orientation portrait-icon"/>Книжная</button>
            <button type="button" className={`orientation-option${orientation === 'landscape' ? ' selected' : ''}`} onClick={() => setOrientation('landscape')} aria-pressed={orientation === 'landscape'}><span className="page-orientation landscape-icon"/>Альбомная</button>
          </div></div>
          <div className="blank-page-note"><Icon name="sparkle"/><span><strong>Начнём с чистого листа</strong><small>Добавьте только те блоки, которые нужны вашему уроку.</small></span></div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="wizard-actions"><button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button type="submit" className="primary-button" disabled={isSubmitting || !title.trim()}>{isSubmitting ? 'Создаём…' : 'Создать и перейти'}<Icon name="arrow"/></button></div>
        </form>
      </section>
    </div>
  )
}
