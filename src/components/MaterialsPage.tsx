import { useEffect, useRef, useState } from 'react'
import { names, normalize, type Material } from '../materials/activity'
import { createMaterial } from '../materials/cloud'
import { assertCoverAccount, cleanUnusedCovers, type CoverUrls } from '../materials/covers'
import { duplicate, templates } from '../materials/templates'
import { copyMaterial, listLibrary, manageLibrary, publicationIssue, readPublication, toggleFavorite, type Publication } from '../materials/library'
import { CoverDialog } from './CoverDialog'
import { MaterialActions, type MaterialAction } from './MaterialActions'
import { MaterialCover } from './MaterialCover'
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
  covers: ReadonlyMap<string, string>
  coverUrls: CoverUrls
  search: string
  onSearchChange: (value: string) => void
  onCreate: () => void
  onOpen: (doc: Material) => void
  onCopy: (doc: Material, path?: string | null) => void
  onCover: (id: string, previous: string | null, blob: Blob | null) => Promise<void>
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
const publicAuthor = (author: string) => author.trim() && !author.includes('@') ? author : 'Преподаватель'
const emptyLibrary = { publications: new Map<string, Publication>(), favorites: new Set<string>() }
const catalogPlural = new Intl.PluralRules('ru')

export function MaterialsPage({ section, owner, materials, covers, coverUrls, search, onSearchChange, onCreate, onOpen, onCopy, onCover, onRename, onDelete }: Props) {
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
  const [coverEdit, setCoverEdit] = useState<{ doc: Material; path: string | null }>()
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
    if (!isTemplate) return copySaved(doc.id)
    const copy = duplicate(doc, true)
    await createMaterial(owner, copy)
    onCopy(copy)
  }

  async function copySaved(id: string, revision?: string) {
    await assertCoverAccount(owner)
    const { content, cover_path } = await copyMaterial(id, revision)
    onCopy(content, cover_path)
  }

  async function confirmAction(doc: Material, action: Action, title: string) {
    if (action === 'rename') {
      if (!title) return setError('Введите название.')
      await onRename({ ...doc, title, updatedAt: new Date().toISOString() })
      setNotice('Название изменено.')
    } else if (action === 'delete') {
      await onDelete(doc.id)
      setLibrary(current => {
        const publications = new Map(current.publications)
        const favorites = new Set(current.favorites)
        publications.delete(doc.id)
        favorites.delete(doc.id)
        return { publications, favorites }
      })
      setNotice('Материал удалён.')
    } else {
      const publication = publications.get(doc.id)
      await manageLibrary(doc, action, publication?.revision)
      if (publication?.cover_path) coverUrls.invalidate(publication.cover_path)
      if (action !== 'publish') void cleanUnusedCovers(owner).catch(() => {})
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
    && [item.title, item.subject, item.publication && publicAuthor(item.publication.author)].some(value => normalize(value ?? '').includes(query)))
  if (sort === 'title') filtered.sort((a,b) => a.title.localeCompare(b.title, 'ru', { numeric: true }))
  else if (!isTemplate) {
    const time = (item: Item) => Date.parse(sort === 'created' && item.doc ? item.doc.createdAt : item.date)
    filtered.sort((a,b) => time(b) - time(a))
  }

  const unavailable = loading || failed
  const hasFilters = Boolean(query || subject || format)
  const canShowItems = !unavailable || section === 'materials'
  const count = filtered.length
  const plural = catalogPlural.select(count)
  const countLabel = isTemplate
    ? plural === 'one' ? 'шаблон' : plural === 'few' ? 'шаблона' : 'шаблонов'
    : plural === 'one' ? 'материал' : plural === 'few' ? 'материала' : 'материалов'
  const empty = hasFilters ? ['Ничего не найдено', 'Измените запрос или сбросьте фильтры.'] : {
    materials: ['У вас пока нет материалов', 'Создайте первый учебный материал.'],
    library: ['Публикаций пока нет', 'Здесь появятся материалы, которыми поделятся преподаватели.'],
    favorites: ['В избранном пока пусто', 'Отмечайте материалы звёздочкой, чтобы быстро находить их здесь.'],
    templates: ['Шаблонов пока нет', 'Здесь появятся готовые основы для ваших материалов.'],
  }[section]

  function reset() { setSubject(''); setFormat(''); setSort('date'); onSearchChange('') }
  function ask(doc: Material, action: Action) {
    setNotice('')
    const issue = action === 'publish' || action === 'update' ? publicationIssue(doc) : ''
    setError(issue)
    if (!issue) setPending({ doc, action })
  }

  return <main className="materials-page library">
    <header className="materials-heading">
      <div><h1>{titles[section]}</h1><p>{descriptions[section]}</p></div>
      {section === 'materials' && <button className="primary-button" disabled={busy} onClick={onCreate}><Icon name="plus"/> Создать материал</button>}
    </header>
    <div className="library-filters" role="group" aria-label="Поиск и фильтры">
      <label className="search-box catalog-search">
        <Icon name="search"/>
        <input type="search" aria-label="Поиск материалов" value={search} onChange={event => onSearchChange(event.target.value)}
          placeholder={section === 'library' || section === 'favorites' ? 'Название, предмет, автор…' : 'Название или предмет…'}/>
      </label>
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
      <div className="catalog-filter-actions">
        <button className="text-button catalog-reset" disabled={!search && !subject && !format && sort === 'date'} onClick={reset}>Сбросить</button>
        {!isTemplate && <button className="secondary-button catalog-refresh" disabled={busy || loading} onClick={refresh}
          aria-label="Обновить список" title="Обновить список"><Icon name="refresh"/></button>}
      </div>
    </div>
    {canShowItems && <p className="catalog-results" role="status">{count} {countLabel}</p>}
    {loading && <div className="catalog-state" role="status"><Icon name="clock"/>Загружаем библиотеку…</div>}
    {failed && !loading && <div className="catalog-state" role="alert">
      <Icon name="alert"/><div><h2>Не удалось загрузить библиотеку</h2><p>Проверьте подключение и повторите попытку.</p></div>
      <button className="secondary-button" disabled={busy} onClick={refresh}>Повторить</button>
    </div>}
    {error && !pending && !preview && <p role="alert">{error}</p>}
    {notice && <p className="materials-success" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Закрыть"><Icon name="close"/></button></p>}
    {canShowItems && (count ? <div className="materials-grid">
      {filtered.map(({ id, type, title, subject, doc, publication: p, date: stamp }) => {
        const favorite = favorites.has(id)
        const published = publications.has(id)
        const label = title || 'Без названия'
        const primaryAction = isTemplate ? 'Использовать' : p ? 'Просмотреть' : 'Открыть'
        const status = unavailable ? 'Статус недоступен' : published ? 'Опубликован' : 'Черновик'
        const meta = [subject, doc?.topic, doc?.audience].filter(Boolean).join(' · ')
        const author = p && publicAuthor(p.author)
        const open = () => {
          if (p) void run(async () => setPreview({ doc: await readPublication(p), publication: p }))
          else if (doc && isTemplate) void run(() => createCopy(doc))
          else if (doc) onOpen(doc)
        }
        const menu: MaterialAction[] = [{ label: 'Создать копию', select: () => void run(async () => {
          if (p) { await readPublication(p); await copySaved(p.material_id, p.revision) }
          else if (doc) await createCopy(doc)
        }) }]
        if (doc && !isTemplate) {
          const ownAction = (action: Action): MaterialAction => ({
            label: actions[action], select: () => ask(doc, action), danger: action === 'delete',
          })
          menu.unshift(ownAction('rename'), { label: 'Изменить обложку', select: () => {
            setNotice('')
            setCoverEdit({ doc, path: covers.get(id) ?? null })
          } })
          if (!unavailable) {
            menu.push(ownAction(published ? 'update' : 'publish'))
            if (published) menu.push(ownAction('withdraw'))
          }
          menu.push(ownAction('delete'))
        }
        return <article key={id} className="material-card">
          <div className="catalog-art">
            <MaterialCover type={type} path={isTemplate ? null : p ? p.cover_path : covers.get(id)} urls={coverUrls}/>
            {!isTemplate && <button type="button" className="library-star" disabled={busy || unavailable} aria-pressed={favorite}
              aria-label={`Избранное — ${label}`} title={favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
              onClick={() => void run(async () => {
                await toggleFavorite(owner, id, owned.has(id), favorite)
                setLibrary(current => {
                  const next = new Set(current.favorites)
                  if (favorite) next.delete(id)
                  else next.add(id)
                  return { ...current, favorites: next }
                })
              })}><Icon name="star"/></button>}
          </div>
          <div className="catalog-content">
            <span className="material-card-type">{names[type]}</span>
            <h2 className="catalog-title" title={label}>{label}</h2>
            {meta && <p className="material-card-meta catalog-subject" title={meta}>{meta}</p>}
            {!isTemplate && <div className="catalog-details">
              {p ? <span className="material-card-meta" title={author || undefined}>{author}</span> :
                <span className="catalog-status" data-published={!unavailable && published}>{status}</span>}
              <time dateTime={stamp} title={p ? 'Дата публикации' : 'Дата изменения'}>{date(stamp)}</time>
            </div>}
            <div className="catalog-footer">
              <button type="button" className="secondary-button catalog-open" disabled={busy} onClick={open}
                aria-label={`${primaryAction} «${label}»`}>
                {primaryAction}<Icon name="arrow"/>
              </button>
              {!isTemplate && <MaterialActions title={label} disabled={busy} actions={menu}/>}
            </div>
          </div>
        </article>
      })}
    </div> : !unavailable && <div className="catalog-state">
      <Icon name={hasFilters ? 'search' : section === 'favorites' ? 'star' : 'files'}/>
      <div><h2>{empty[0]}</h2><p>{empty[1]}</p></div>
      {hasFilters ? <button className="secondary-button" onClick={reset}>Сбросить фильтры</button> :
        section === 'materials' && <button className="secondary-button" disabled={busy} onClick={onCreate}>Создать материал</button>}
    </div>)}
    {preview && <LibraryPreview doc={preview.doc} busy={busy} error={error}
      onClose={() => { setPreview(undefined); setError('') }}
      onCopy={() => void run(() => copySaved(preview.publication.material_id, preview.publication.revision))}/>}
    {coverEdit && <CoverDialog doc={coverEdit.doc} path={coverEdit.path} urls={coverUrls}
      onClose={() => setCoverEdit(undefined)} onSave={async blob => {
        await onCover(coverEdit.doc.id, coverEdit.path, blob)
        setNotice(blob ? 'Обложка сохранена.' : 'Стандартная обложка восстановлена.')
      }}/>}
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
