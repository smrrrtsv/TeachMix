import { names } from '../materials/activity'
import { useEffect, useRef, useState } from 'react'
import type { Material } from '../materials/activity'
import { Icon } from './Icon'

export function MaterialsPage({ materials, onCreate, onOpen, onCopy, onDelete }: { materials: Material[]; onCreate: () => void; onOpen: (material: Material) => void; onCopy: (doc: Material) => void; onDelete: (materialId: string) => Promise<void> }) {
  const [pendingDelete, setPendingDelete] = useState<Material | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [notice, setNotice] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const materialTitle = pendingDelete?.title || 'Без названия'

  useEffect(() => {
    if (!pendingDelete) return
    cancelRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDeleting) setPendingDelete(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [pendingDelete, isDeleting])

  const confirmDelete = async () => {
    if (!pendingDelete) return
    const target = pendingDelete
    setIsDeleting(true)
    setDeleteError('')
    try {
      await onDelete(target.id)
      setPendingDelete(null)
      setNotice(`Материал «${target.title || 'Без названия'}» удалён.`)
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Не удалось удалить материал. Попробуйте ещё раз.')
    } finally {
      setIsDeleting(false)
    }
  }

  return <main className="materials-page">
    <div className="materials-heading"><div><span className="section-kicker">ВАША КОЛЛЕКЦИЯ</span><h1>Мои материалы</h1><p>Материалы хранятся в вашем аккаунте.</p></div><button className="primary-button" onClick={onCreate}><Icon name="plus"/> Создать материал</button></div>
    {notice && <p className="materials-success" role="status" aria-live="polite"><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="Скрыть уведомление"><Icon name="close"/></button></p>}
    {materials.length ? <div className="materials-grid">{materials.map((material) => <article key={material.id} className="material-card">
      <button type="button" className="material-card-open" onClick={() => onOpen(material)} aria-label={`Открыть материал: ${material.title || 'Без названия'}`}>
        <span className="material-card-art"><Icon name="files"/></span>
        <span className="material-card-type">{names[material.type]}</span>
        <strong>{material.title || 'Без названия'}</strong>
        <span className="material-card-meta">{[material.subject, material.topic, material.audience].filter(Boolean).join(' · ') || 'Предмет и тема не указаны'}</span>
        <span className="material-card-footer">{material.type === 'worksheet' ? material.pages.length + ' стр.' : 'Элементов ' + material.items.length} · изменён {new Date(material.updatedAt).toLocaleDateString('ru-RU')}<Icon name="arrow"/></span>
      </button>
      <button className="material-delete-button" style={{right:52,width:70}} onClick={() => onCopy(material)}>Копия</button>
      <button type="button" className="material-delete-button" aria-label={`Удалить материал: ${material.title || 'Без названия'}`} title="Удалить материал" onClick={() => { setNotice(''); setDeleteError(''); setPendingDelete(material) }}><Icon name="trash"/></button>
    </article>)}</div> : <div className="materials-empty"><div className="materials-empty-icon"><Icon name="files"/></div><h2>Пока здесь пусто</h2><p>Создайте материал — он сохранится в аккаунте, и вы сможете вернуться к нему в любой момент.</p><button className="secondary-button" onClick={onCreate}><Icon name="plus"/> Создать первый материал</button></div>}
    {pendingDelete && <div className="delete-confirmation-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !isDeleting) setPendingDelete(null) }}>
      <section className="delete-confirmation-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-material-title" aria-describedby="delete-material-description">
        <span className="delete-confirmation-icon"><Icon name="trash"/></span>
        <h2 id="delete-material-title">Удалить материал?</h2>
        <p className="delete-material-name">{materialTitle}</p>
        <p id="delete-material-description">Материал будет удалён из аккаунта вместе со ссылкой. Автоматически восстановить его будет невозможно.</p>
        {deleteError && <p className="delete-material-error" role="alert">{deleteError}</p>}
        <div className="delete-confirmation-actions"><button ref={cancelRef} type="button" className="delete-cancel-button" disabled={isDeleting} onClick={() => setPendingDelete(null)}>Отмена</button><button type="button" className="delete-confirm-button" disabled={isDeleting} onClick={() => void confirmDelete()}>{isDeleting ? 'Удаляем…' : 'Удалить'}</button></div>
      </section>
    </div>}
  </main>
}
