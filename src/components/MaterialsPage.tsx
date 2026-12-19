import { useEffect, useRef, useState } from 'react'
import { names, normalize, type Material } from '../materials/activity'
import { createMaterial } from '../materials/cloud'
import { duplicate, templates } from '../materials/templates'
import { copyPublication, listLibrary, manageLibrary, publicationIssue, readPublication, toggleFavorite, type Publication } from '../materials/library'
import { Illustration } from './FormatCard'
import { Icon } from './Icon'
import { LibraryPreview } from './LibraryPreview'
import './MaterialsPage.css'

const titles = { materials: 'Мои материалы', library: 'Общая библиотека', favorites: 'Избранное', templates: 'Шаблоны' }
const descriptions = {
  materials: 'Только вы видите черновики. Публикации обновляются вручную.',
  library: 'Просматривайте материалы преподавателей и сохраняйте свои копии.',
  favorites: 'Ваши материалы и сохранённые публикации других преподавателей.',
  templates: 'Выберите основу, чтобы открыть личную копию в редакторе.',
}
type Props = {
  section: keyof typeof titles
  owner: string
  materials: Material[]
  search: string
  onReset: () => void
  onCreate: () => void
  onOpen: (doc: Material) => void
  onCopy: (doc: Material) => void
  onRename: (doc: Material) => Promise<void>
  onDelete: (id: string) => Promise<void>
}
type Item = {
  id: string
  title: string
  subject: string
  type: Material['type']
  date: string
  doc?: Material
  publication?: Publication
}
const actions = { rename: 'Переименовать', publish: 'Опубликовать', update: 'Обновить публикацию', withdraw: 'Снять с публикации', delete: 'Удалить' }
type Action = keyof typeof actions
const date = (value: string) => new Date(value).toLocaleDateString('ru-RU')
const emptyLibrary = { publications: new Map<string, Publication>(), favorites: new Set<string>() }

export function MaterialsPage({ section, owner, materials, search, onReset, onCreate, onOpen, onCopy, onRename, onDelete }: Props) {
  const isTemplate = section === 'templates'
  const [library, setLibrary] = useState(emptyLibrary)
  const [loading, setLoading] = useState(!isTemplate)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [format, setFormat] = useState('')
  const [subject, setSubject] = useState('')
  const [sort, setSort] = useState('date')
  const [preview, setPreview] = useState<{ doc: Material; publication: Publication }>()
  const [pending, setPending] = useState<{ doc: Material; action: Action }>()
  const dialog = useRef<HTMLDialogElement>(null)
  const { publications, favorites } = library

  useEffect(() => {
    if (isTemplate) return
    let active = true
    void listLibrary(owner).then(data => {
      if (active) { setLibrary(data); setFailed(false) }
    }).catch(() => { if (active) setFailed(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [owner, retry, isTemplate])

  useEffect(() => {
    if (pending) dialog.current?.showModal()
  }, [pending])

  function refresh() {
    setLoading(true)
    setError('')
    setRetry(n => n + 1)
  }

  async function run(operation: () => Promise<void>) {
    setError('')
    setNotice('')
    setBusy(true)
    try { await operation() }
    catch { setError('Не удалось выполнить действие. Материал мог измениться. Проверьте соединение и перезагрузите страницу.') }
    finally { setBusy(false) }
  }

  async function createCopy(doc: Material) {
    const copy = duplicate(doc, isTemplate)
    await createMaterial(owner, copy)
    onCopy(copy)
  }

  async function confirmAction(doc: Material, action: Action, title: string) {
    if (action === 'rename') {
      if (!title) return setError('Введите название.')
      await onRename({ ...doc, title, updatedAt: new Date().toISOString() })
      setNotice('Название изменено.')
    } else if (action === 'delete') {
      await onDelete(doc.id)
      setNotice('Материал удалён.')
    } else {
      await manageLibrary(doc, action, publications.get(doc.id)?.revision)
      setNotice(action === 'withdraw' ? 'Публикация снята.' : 'Материал опубликован в общей библиотеке.')
      refresh()
    }
    setPending(undefined)
  }

  const owned = new Set(materials.map(doc => doc.id))
  const items: Item[] = []
  if (section !== 'library') {
    for (const doc of isTemplate ? templates : materials) {
      if (section === 'favorites' && !favorites.has(doc.id)) continue
      items.push({ id: doc.id, title: doc.title, type: doc.type, subject: doc.subject, date: doc.updatedAt, doc })
    }
  }
  if (section === 'library' || section === 'favorites') {
    for (const p of publications.values()) {
      if (section === 'favorites' && (owned.has(p.material_id) || !favorites.has(p.material_id))) continue
      items.push({ id: p.material_id, title: p.title, subject: p.subject, type: p.format, date: p.published_at, publication: p })
    }
  }

  const subjects = [...new Set(items.map(item => item.subject.trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b,'ru'))
  const query = normalize(search)
  const filtered = items.filter(item => (!format || item.type === format)
    && (!subject || item.subject.trim() === subject)
    && [item.title, item.subject, item.publication?.author].some(value => normalize(value ?? '').includes(query)))
  if (sort === 'title') filtered.sort((a,b) => a.title.localeCompare(b.title, 'ru', { numeric: true }))
  else if (!isTemplate) {
    const time = (item: Item) => Date.parse(sort === 'created' && item.doc ? item.doc.createdAt : item.date)
    filtered.sort((a,b) => time(b) - time(a))
  }

  const unavailable = loading || failed
  function reset() { setSubject(''); setFormat(''); setSort('date'); onReset() }
  function ask(doc: Material, action: Action) {
    setNotice('')
    const issue = action === 'publish' || action === 'update' ? publicationIssue(doc) : ''
    setError(issue)
    if (!issue) setPending({ doc, action })
  }

  return <main className="materials-page library">
    <div className="materials-heading">
      <div><span className="section-kicker">БИБЛИОТЕКА</span><h1>{titles[section]}</h1><p>{descriptions[section]}</p></div>
      <button className="primary-button" disabled={busy} onClick={onCreate}><Icon name="plus"/> Создать материал</button>
    </div>
    <div className="library-filters">
      <select aria-label="Формат" value={format} onChange={e => setFormat(e.target.value)}>
        <option value="">Все форматы</option>
        {Object.entries(names).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
      <select aria-label="Предмет" value={subject} onChange={e => setSubject(e.target.value)}>
        <option value="">Все предметы</option>
        {subjects.map(name => <option key={name}>{name}</option>)}
      </select>
      <select aria-label="Сортировка" value={sort} onChange={e => setSort(e.target.value)}>
        <option value="date">{{ materials: 'По дате изменения', favorites: 'Сначала новые', library: 'По дате публикации', templates: 'По умолчанию' }[section]}</option>
        {section === 'materials' && <option value="created">По дате создания</option>}
        <option value="title">По названию</option>
      </select>
      <button onClick={reset}>Сбросить</button>
      {!isTemplate && <button disabled={busy || loading} onClick={refresh}>Обновить список</button>}
    </div>
    {loading && <p className="loading-state" role="status">Загружаем библиотеку…</p>}
    {failed && !loading && <p role="alert">Не удалось загрузить публикации и избранное. Проверьте подключение и миграцию библиотеки.</p>}
    {error && !pending && !preview && <p role="alert">{error}</p>}
    {notice && <p className="materials-success" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Закрыть"><Icon name="close"/></button></p>}
    {(!unavailable || section === 'materials') && (filtered.length ? <div className="materials-grid">
      {filtered.map(({ id, type, title, subject, doc, publication: p, date: stamp }) => {
        const favorite = favorites.has(id)
        const published = publications.has(id)
        const label = title || 'Без названия'
        const open = () => {
          if (p) void run(async () => setPreview({ doc: await readPublication(p), publication: p }))
          else if (doc && isTemplate) void run(() => createCopy(doc))
          else if (doc) onOpen(doc)
        }
        return <article key={id} className="material-card">
          <button className="material-card-open" disabled={busy} onClick={open}>
            <span className={'format-art ' + type}><Illustration type={type}/></span>
            <span className="material-card-type">{names[type]}</span>
            <strong title={label}>{label}</strong>
            <span className="material-card-meta">{[subject || 'Без предмета', !isTemplate && doc?.topic, doc?.audience].filter(Boolean).join(' · ')}</span>
            {doc && !isTemplate && <span className="material-card-meta">
              {doc.type === 'worksheet' ? doc.pages.length + ' стр.' : 'Элементов: ' + doc.items.length}
            </span>}
            <span className="material-card-meta">{p ? p.author : isTemplate ? doc?.topic :
              unavailable ? 'Статус недоступен' : published ? 'Опубликован' : 'Приватный'}</span>
            <span className="material-card-footer">{isTemplate ? 'Использовать шаблон' :
              p ? 'Просмотр · публикация ' + date(stamp) : 'Открыть · изменён ' + date(stamp)}<Icon name="arrow"/></span>
          </button>
          {!isTemplate && <>
            <button className="library-star" disabled={busy || unavailable} aria-pressed={favorite}
              aria-label={(favorite ? 'Убрать из избранного: ' : 'В избранное: ') + label}
              onClick={() => void run(async () => {
                await toggleFavorite(owner, id, owned.has(id), favorite)
                const next = new Set(favorites)
                if (favorite) next.delete(id)
                else next.add(id)
                setLibrary({ publications, favorites: next })
              })}>{favorite ? '★' : '☆'}</button>
            <div className="library-actions">
              {p && <button disabled={busy} onClick={open}>Просмотреть</button>}
              <button disabled={busy} onClick={() => void run(async () => {
                if (p) { await readPublication(p); onCopy(await copyPublication(p)) }
                else if (doc) await createCopy(doc)
              })}>Создать копию</button>
              {doc && <>
                <button disabled={busy} onClick={() => ask(doc, 'rename')}>Переименовать</button>
                <button disabled={busy || unavailable} onClick={() => ask(doc, published ? 'update' : 'publish')}>
                  {published ? actions.update : actions.publish}
                </button>
                {published && <button disabled={busy || unavailable} onClick={() => ask(doc, 'withdraw')}>Снять с публикации</button>}
                <button disabled={busy} onClick={() => ask(doc, 'delete')} aria-label={'Удалить: ' + label}><Icon name="trash"/> Удалить</button>
              </>}
            </div>
          </>}
        </article>
      })}
    </div> : <div className="materials-empty">
      <div className="materials-empty-icon"><Icon name="files"/></div>
      <h2>{query || subject || format ? 'Ничего не найдено' : section === 'favorites' ? 'Отметьте материал звёздочкой' :
        section === 'library' ? 'Публикаций пока нет' : 'Пока здесь пусто'}</h2>
      {(query || subject || format) && <button className="secondary-button" onClick={reset}>Сбросить фильтры</button>}
    </div>)}
    {preview && <LibraryPreview doc={preview.doc} busy={busy} error={error}
      onClose={() => { setPreview(undefined); setError('') }}
      onCopy={() => void run(async () => onCopy(await copyPublication(preview.publication)))}/>}
    {pending && <dialog ref={dialog} className="delete-confirmation-dialog library-dialog" aria-labelledby="library-action-title"
      onCancel={event => { if (busy) event.preventDefault(); else { setPending(undefined); setError('') } }}>
      <form onSubmit={event => {
        event.preventDefault()
        const title = String(new FormData(event.currentTarget).get('title') ?? '').trim()
        void run(() => confirmAction(pending.doc, pending.action, title))
      }}>
        <h2 id="library-action-title">{actions[pending.action]}</h2>
        {pending.action === 'rename' ? <input autoFocus aria-label="Название" name="title" required defaultValue={pending.doc.title}/> :
          <p className="delete-material-name">{pending.doc.title || 'Без названия'}</p>}
        <p>{{
          delete: 'Материал, его публикация и ученическая ссылка будут удалены без возможности восстановления.',
          rename: 'Название в опубликованных версиях останется прежним.',
          withdraw: 'Копии других преподавателей и ученическая ссылка сохранятся.',
          publish: 'Преподаватели увидят ваше имя и смогут скопировать материал со всеми ответами. Ученическая ссылка не изменится.',
          update: 'Текущий черновик заменит снимок в библиотеке вместе с ответами. Ученическая ссылка не изменится.',
        }[pending.action]}</p>
        {error && <p role="alert">{error}</p>}
        <div className="delete-confirmation-actions">
          <button className="delete-cancel-button" type="button" disabled={busy} onClick={() => { setPending(undefined); setError('') }}>Отмена</button>
          <button className="delete-confirm-button" aria-busy={busy} disabled={busy}>{actions[pending.action]}</button>
        </div>
      </form>
    </dialog>}
  </main>
}
