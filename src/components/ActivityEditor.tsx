import { useEffect, useRef, useState } from 'react'
import { client } from '../lib/supabase'
import {
  blank,
  card,
  allKinds,
  kinds,
  trainerKinds,
  newFields,
  entry,
  type Entry,
  names,
  select,
  task,
  validate,
  type Activity,
  type Rich,
  type Task,
} from '../materials/activity'
import type { LegacyCard } from '../materials/cards'
import { printWorksheet } from '../pdf/printWorksheet'
import { TextWithFormulas } from './Formula'
import { ActivityPaper, Player } from './Player'
import { useHistory } from './useHistory'
import { Icon } from './Icon'
import { Modal } from './Modal'
import './ActivityEditor.css'

function Field({ value, label, change }: { value: Rich; label: string; change: (r: Rich) => void }) {
  return (
    <div>
      <TextWithFormulas
        block={value}
        label={label}
        question={false}
        onChange={(updates) => change({ ...value, ...updates })}
      />
    </div>
  )
}

function TrainerFields({ q, patch }: { q: Task; patch: (values: Partial<Task>) => void }) {
  const { rows = [], targets = [], solutions = {}, kind } = q
  const matching = kind === 'matching'
  const gaps = kind === 'gaps'
  const classification = kind === 'classification'
  function edit(list: Entry[], i: number, value: Rich) {
    return list.map((r, n) => n === i ? { ...r, ...value } : r)
  }
  function remove(i: number) {
    const next = { ...solutions }
    delete next[rows[i].id]
    patch({
      rows: rows.filter((_, n) => n !== i),
      targets: matching ? targets.filter((_, n) => n !== i) : q.targets,
      solutions: next,
    })
  }
  return <>
    {classification && <>
      {targets.map((t, i) => <div className="option-edit" key={t.id}>
        <Field label={'Категория ' + (i + 1)} value={t} change={v => patch({ targets: edit(targets, i, v) })} />
        <button disabled={targets.length <= 2} onClick={() => patch({
          targets: targets.filter(x => x !== t),
          solutions: Object.fromEntries(Object.entries(solutions).filter(([, id]) => id !== t.id)),
        })}>Убрать категорию</button>
      </div>)}
      <button onClick={() => patch({ targets: [...targets, entry()] })}>+ Категория</button>
    </>}
    {gaps && <small>В формулировке обозначьте каждый пропуск меткой []. Введите допустимые ответы по одному на строку в порядке пропусков. Регистр и лишние пробелы не учитываются.</small>}
    {kind === 'sequence' && <small>Задайте правильный порядок. Ученик увидит перемешанные элементы.</small>}
    {rows.map((r, i) => <div className="option-edit" key={r.id}>
      {!gaps && <div className={matching ? 'sides' : undefined}>
        <Field label={(matching ? 'Слева ' : 'Элемент ') + (i + 1)} value={r}
          change={v => patch({ rows: edit(rows, i, v) })} />
        {matching && <Field label={'Справа ' + (i + 1)} value={targets[i]}
          change={v => patch({ targets: edit(targets, i, v) })} />}
      </div>}
      {gaps && <label>Пропуск {i + 1} · Допустимые ответы
        <textarea value={solutions[r.id] ?? ''} onChange={e => patch({ solutions: { ...solutions, [r.id]: e.target.value } })} />
      </label>}
      <div className="act-row">
        {kind === 'sequence' && [-1, 1].map(by => <button key={by} disabled={!rows[i + by]} onClick={() => {
          const next = rows.slice()
          next.splice(i, 1)
          next.splice(i + by, 0, r)
          patch({ rows: next })
        }}>{by < 0 ? '↑ Выше' : '↓ Ниже'}</button>)}
        <button disabled={rows.length <= (gaps || classification ? 1 : 2)} onClick={() => remove(i)}>
          Убрать {matching ? 'пару' : gaps ? 'пропуск' : 'элемент'}
        </button>
      </div>
    </div>)}
    <button onClick={() => patch({
      rows: [...rows, entry()], targets: matching ? [...targets, entry()] : q.targets,
    })}>+ {matching ? 'Пара' : gaps ? 'Пропуск' : 'Элемент'}</button>
  </>
}

type TaskFields = { q: Task; patch: (values: Partial<Task>) => void }

function TaskContent({ q, patch }: TaskFields) {
  const correct = typeof q.correct === 'string' ? [] : q.correct
  return <>
    <Field label={q.kind === 'gaps' ? 'Текст с пропусками []' : 'Формулировка'} value={q.front}
      change={front => patch({ front })} />
    {q.kind in trainerKinds && q.kind !== 'gaps' && <TrainerFields q={q} patch={patch} />}
    {(q.kind === 'single' || q.kind === 'multiple') && <section className="activity-options">
      <h3>Варианты ответа</h3>
      {q.options.map((option, i) => <div className="option-edit activity-option" key={i}>
        <Field label={'Вариант ' + (i + 1)} value={option}
          change={value => patch({ options: q.options.map((old, n) => n === i ? value : old) })} />
        <button type="button" className="activity-icon" aria-label={'Убрать вариант ' + (i + 1)}
          title="Убрать вариант" disabled={q.options.length <= 2}
          onClick={() => patch({
            options: q.options.filter((_, n) => n !== i),
            correct: correct.filter(n => n !== i).map(n => n > i ? n - 1 : n),
          })}><Icon name="trash" /></button>
      </div>)}
      <button type="button" onClick={() => patch({ options: [...q.options, blank()] })}>
        <Icon name="plus" /> Вариант
      </button>
    </section>}
  </>
}

function TaskSettings({ q, patch, trainer }: TaskFields & { trainer: boolean }) {
  const correct = typeof q.correct === 'string' ? [] : q.correct
  return <>
    <label>
      {trainer ? 'Тип задания' : 'Тип вопроса'}
      <select value={q.kind} onChange={event => {
        const kind = event.target.value as Task['kind']
        patch(trainer ? newFields(kind) : { kind, correct: kind === 'short' ? '' : [] })
      }}>
        {Object.entries(trainer ? allKinds : kinds).map(([value, name]) =>
          <option key={value} value={value}>{name}</option>)}
      </select>
    </label>
    {(!trainer || !Number.isInteger(q.points) || q.points < 1 || q.points > 1000) && <label>
      Баллы
      <input type="number" min={1} max={1000} value={q.points || ''}
        onChange={event => patch({ points: Number(event.target.value) })} />
    </label>}
    <section className="activity-settings-section">
        <h3>{trainer ? 'Проверка ответа' : 'Правильные ответы'}</h3>
      {q.kind === 'short' && <label>
        Правильный ответ
        <input value={String(q.correct)} onChange={event => patch({ correct: event.target.value })} />
        <small>Регистр и лишние пробелы не учитываются. Выражения сравниваются как текст.</small>
      </label>}
      {(q.kind === 'single' || q.kind === 'multiple') && <div className="activity-answer-key">
        {q.options.map((option, i) => <label key={i}>
          <input type={q.kind === 'single' ? 'radio' : 'checkbox'} name={q.id}
            checked={correct.includes(i)} onChange={() => patch({ correct: select(q.kind, correct, i) })} />
          <span><strong>Вариант {i + 1}</strong>{option.content.trim() &&
            <span className="activity-answer-text">{activityText(option)}</span>}</span>
        </label>)}
      </div>}
      {q.kind === 'gaps' && <TrainerFields q={q} patch={patch} />}
        {q.kind === 'classification' && q.rows?.map((row, i) => <label key={row.id}>
          Элемент {i + 1}
          <span className="activity-answer-text" title={activityText(row)}>{activityText(row)}</span>
          <select value={q.solutions?.[row.id] ?? ''}
            onChange={event => patch({ solutions: { ...q.solutions, [row.id]: event.target.value } })}>
            <option value="">Выберите категорию</option>
            {q.targets?.map((target, n) => <option key={target.id} value={target.id}>
              {n + 1}. {activityText(target)}
            </option>)}
          </select>
        </label>)}
      {q.kind === 'matching' && <small>Одна строка в рабочей области задаёт одну правильную пару.</small>}
      {q.kind === 'sequence' && <small>Порядок элементов в рабочей области используется при проверке.</small>}
    </section>
    <section className="activity-settings-section">
      <h3>{trainer ? 'Обратная связь' : 'Разбор ответа'}</h3>
      {trainer && <Field label="Подсказка (необязательно)" value={q.hint ?? blank()} change={hint => patch({ hint })} />}
      <label>
        Пояснение (необязательно)
        <textarea value={q.explanation} onChange={event => patch({ explanation: event.target.value })} />
      </label>
    </section>
  </>
}

function activityText(value: Rich) {
  return value.content.replace(/⟦ƒ\d+⟧/g, key => value.formulas?.[key] ?? '').trim()
}

type Props = { initial: Activity; onPersist: (doc: Activity) => Promise<void>; onExit: () => void }
export function ActivityEditor({ initial, onPersist, onExit }: Props) {
  const history = useHistory(initial)
  const doc = history.value
  const [selectedId, setSelectedId] = useState(initial.items[0]?.id)
  const [publicationOpen, setPublicationOpen] = useState(false)
  const workspace = useRef<HTMLElement>(null)
  const inspector = useRef<HTMLElement>(null)
  const [includeKey, setIncludeKey] = useState(false)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved')
  const [link, setLink] = useState('')
  const [message, setMessage] = useState('')
  const version = useRef(0)
  const publicationChanged = useRef(false)
  const group = useRef(0)
  const issue = validate(doc)
  const url = new URL(location.pathname, location.origin)
  url.searchParams.set('activity', link)

  useEffect(() => {
    let active = true
    void client()
      .rpc('manage_activity', { doc_id: initial.id, operation: 'status' })
      .then(({ data, error }) => {
        if (!active || publicationChanged.current) return
        if (error) setMessage('Не удалось получить статус публикации. Проверьте миграцию и подключение.')
        else setLink(data || '')
      })
    return () => {
      active = false
    }
  }, [initial.id])

  function dirty() {
    version.current++
    setState('dirty')
    setMessage('')
  }
  function change(next: Activity) {
    dirty()
    const field = document.activeElement
    const typing = field?.matches('textarea,input:not([type=radio]):not([type=checkbox]),math-field')
    history.update(() => next, typing ? group.current : null)
  }
  function list(items: (LegacyCard | Task)[]) {
    // Structural edits always preserve the format of this document.
    change({ ...doc, items } as Activity)
  }
  function move(i: number, by: number) {
    const items: (LegacyCard | Task)[] = doc.items.slice()
    const item = items[i]
    items.splice(i, 1)
    items.splice(i + by, 0, item)
    list(items)
  }
  async function save() {
    const request = ++version.current
    const target = { ...doc, updatedAt: new Date().toISOString() }
    setState('saving')
    try {
      await onPersist(target)
      if (version.current !== request) return
      setState('saved')
      return target
    } catch {
      if (version.current === request) setState('error')
    }
  }
  useEffect(() => {
    if (state === 'saved') return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state])
  useEffect(() => {
    if (state !== 'dirty') return
    const timer = setTimeout(() => void save(), 700)
    return () => clearTimeout(timer)
  })
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try {
      await action()
    } catch {
      setMessage('Операция не выполнена. Проверьте соединение и актуальность документа.')
    } finally {
      setBusy(false)
    }
  }
  async function manage(operation: 'publish' | 'revoke') {
    const expected = operation === 'publish' ? await save() : null
    if (expected === undefined) return
    const { data, error } = await client().rpc('manage_activity', { doc_id: doc.id, operation, expected })
    if (error) throw error
    publicationChanged.current = true
    setLink(data || '')
    setMessage(data ? 'Опубликована текущая версия.' : 'Доступ отозван.')
  }
  const trainer = doc.type === 'interactive'
  const itemName = doc.type === 'cards' ? 'Карточка' : trainer ? 'Задание' : 'Вопрос'
  const addLabel = doc.type === 'cards' ? 'Добавить карточку' : trainer ? 'Добавить задание' : 'Добавить вопрос'
  const selectedIndex = Math.max(0, doc.items.findIndex(item => item.id === selectedId))
  const selected = doc.items[selectedIndex]
  const selectedTask = selected && 'kind' in selected ? selected : undefined

  useEffect(() => {
    workspace.current?.scrollTo(0, 0)
    inspector.current?.scrollTo(0, 0)
  }, [selected?.id])

  function add() {
    const item = doc.type === 'cards' ? card() : task()
    list([...doc.items, item])
    setSelectedId(item.id)
  }
  function duplicate(item: LegacyCard | Task, index: number) {
    const copy = { ...item, id: crypto.randomUUID() }
    list([...doc.items.slice(0, index + 1), copy, ...doc.items.slice(index + 1)])
    setSelectedId(copy.id)
  }
  function remove(item: LegacyCard | Task, index: number) {
    setSelectedId((doc.items[index + 1] ?? doc.items[index - 1])?.id)
    list(doc.items.filter(x => x !== item))
  }
  function patchTask(values: Partial<Task>) {
    if (!selectedTask) return
    list(doc.items.map(item => item === selectedTask ? { ...selectedTask, ...values } : item))
  }

  return (
    <main className="activity activity-editor" data-format={doc.type} onFocusCapture={() => group.current++}>
      <header className="activity-toolbar">
        <div className="activity-document">
          <button type="button" className="activity-icon activity-reverse" disabled={busy} title="Сохранить и выйти"
            aria-label="Сохранить и выйти" onClick={() => run(async () => {
              if (state === 'saved' || (await save())) onExit()
            })}><Icon name="arrow" /></button>
          <div>
            <span className="activity-format">{names[doc.type]}</span>
            <input aria-label="Название" placeholder="Название материала" value={doc.title} disabled={busy || preview}
              onChange={event => change({ ...doc, title: event.target.value })} />
          </div>
        </div>
        <span className="activity-save-state" data-state={state} role="status"><Icon name="cloud" />
          {{ saved: 'Сохранено', saving: 'Сохраняем…', dirty: 'Есть изменения', error: 'Ошибка сохранения' }[state]}
        </span>
        <div className="activity-toolbar-actions">
          {!preview && <>
            <div className="activity-history">
              <button type="button" className="activity-icon" title="Отменить" aria-label="Отменить"
                disabled={busy || !history.canUndo} onClick={() => { dirty(); history.undo() }}>
                <Icon name="arrow" className="activity-reverse" />
              </button>
              <button type="button" className="activity-icon" title="Вернуть" aria-label="Вернуть"
                disabled={busy || !history.canRedo} onClick={() => { dirty(); history.redo() }}>
                <Icon name="arrow" />
              </button>
            </div>
            <button type="button" disabled={busy || state === 'saving'} onClick={() => void save()}>
              <Icon name="save" /> Сохранить
            </button>
          </>}
          <button type="button" disabled={busy || (!preview && !!issue)} onClick={() => setPreview(!preview)}>
            <Icon name="eye" /> {preview ? 'К редактору' : 'Предпросмотр'}
          </button>
          <button type="button" disabled={busy || !doc.items.length || (includeKey && !!issue)}
            onClick={() => run(() => printWorksheet({ format: 'A4', orientation: 'portrait' }, doc.title,
              <ActivityPaper doc={doc} includeKey={includeKey} />, names[doc.type]))}>
            <Icon name="pdf" /> PDF
          </button>
          {!preview && <button type="button" className="accent" disabled={busy}
            onClick={() => setPublicationOpen(true)}>Публикация</button>}
        </div>
      </header>
      {((message && !publicationOpen) || issue) && <div className="activity-notices">
        {message && !publicationOpen && <p role="status">{message}</p>}
        {issue && <p role="alert"><Icon name="alert" /> {issue}</p>}
      </div>}
      {preview ? <div className="activity-preview"><Player doc={doc} /></div> : (
        <fieldset className="activity-layout" disabled={busy}>
          <aside className="activity-sidebar">
            {doc.type === 'interactive' && <section className="activity-mode">
              <h2>Прохождение</h2>
              <label>Режим прохождения
                <select value={doc.mode ?? 'learning'} onChange={event => change({
                  ...doc, mode: event.target.value === 'challenge' ? 'challenge' : 'learning',
                  minutes: doc.minutes && Number.isInteger(doc.minutes) && doc.minutes >= 1 && doc.minutes <= 120 ? doc.minutes : 5,
                })}>
                  <option value="learning">Обучение</option>
                  <option value="challenge">Испытание</option>
                </select>
              </label>
              {doc.mode === 'challenge' ? <label>Время, мин (1–120)
                <input type="number" min={1} max={120} value={(doc.minutes ?? 5) || ''}
                  onChange={event => change({ ...doc, minutes: Number(event.target.value) })} />
              </label> : <small>С подсказками и повторными попытками.</small>}
            </section>}
            <nav aria-label={trainer ? 'Маршрут тренажёра' : 'Список элементов'}>
              <div className="activity-sidebar-title">
                <h2>{trainer ? 'Маршрут' : doc.type === 'quiz' ? 'Вопросы' : 'Карточки'}</h2>
                <span>{doc.items.length}</span>
              </div>
              <button type="button" className="accent activity-add" onClick={add}><Icon name="plus" /> {addLabel}</button>
              <ol className="activity-item-list">
                {doc.items.map((item, index) => {
                  const active = selected === item
                  const title = activityText(item.front) || itemName + ' ' + (index + 1)
                  return <li key={item.id}>
                    <button type="button" aria-current={active ? 'step' : undefined}
                      title={title} onClick={() => setSelectedId(item.id)}>
                      <span className="activity-item-number">{index + 1}</span>
                      <span className="activity-item-title">
                        <strong>{title}</strong>
                        {'kind' in item && <span>{allKinds[item.kind]}</span>}
                      </span>
                    </button>
                  </li>
                })}
              </ol>
            </nav>
          </aside>

          <section className="activity-workspace" aria-label="Рабочая область" ref={workspace}>
            {selected ? <div className="activity-sheet" key={selected.id}>
              <header className="activity-sheet-header">
                <div>
                  <span className="activity-format">{trainer ? 'Шаг ' + (selectedIndex + 1) + ' из ' + doc.items.length :
                    selectedTask ? allKinds[selectedTask.kind] : names[doc.type]}</span>
                  <h1>{itemName} {selectedIndex + 1}</h1>
                </div>
                <div className="activity-item-actions" aria-label="Действия с выбранным элементом">
                  <button type="button" className="activity-icon" aria-label="Выше" title="Переместить выше"
                    disabled={!selectedIndex} onClick={() => move(selectedIndex, -1)}><Icon name="chevron" className="activity-up" /></button>
                  <button type="button" className="activity-icon" aria-label="Ниже" title="Переместить ниже"
                    disabled={selectedIndex === doc.items.length - 1}
                    onClick={() => move(selectedIndex, 1)}><Icon name="chevron" className="activity-down" /></button>
                  <button type="button" className="activity-icon" aria-label="Дублировать" title="Дублировать"
                    onClick={() => duplicate(selected, selectedIndex)}><Icon name="copy" /></button>
                  <button type="button" className="activity-icon" aria-label="Удалить" title="Удалить"
                    onClick={() => remove(selected, selectedIndex)}><Icon name="trash" /></button>
                </div>
              </header>
              {selectedTask && <TaskContent q={selectedTask} patch={patchTask} />}
              {'back' in selected && <div className="sides">
                {(['front', 'back'] as const).map(side => <Field key={side}
                  label={side === 'front' ? 'Лицевая сторона' : 'Обратная сторона'} value={selected[side]}
                  change={value => list(doc.items.map(item => item === selected ? { ...selected, [side]: value } : item))} />)}
              </div>}
            </div> : <div className="activity-sheet activity-empty">
              <h1>{addLabel}</h1>
            </div>}
          </section>

          <aside className="activity-inspector" aria-label="Настройки" ref={inspector}>
            {selectedTask && <section key={selectedTask.id}>
              <h2>{trainer ? 'Настройки задания' : 'Настройки вопроса'}</h2>
              <TaskSettings q={selectedTask} patch={patchTask} trainer={trainer} />
            </section>}
            <section className="activity-material-settings">
              <h2>{trainer ? 'Тренажёр' : doc.type === 'quiz' ? 'Тест целиком' : 'Материал'}</h2>
              <label>Предмет
                <input value={doc.subject} onChange={event => change({ ...doc, subject: event.target.value })} />
              </label>
              {doc.type === 'quiz' && <>
                <label className="activity-toggle">
                  <input type="checkbox" role="switch" checked={doc.allowSkip === true}
                    onChange={event => change({ ...doc, allowSkip: event.target.checked })} />
                  Разрешить пропуск вопросов
                </label>
                <label className="activity-toggle">
                  <input type="checkbox" checked={includeKey}
                    onChange={event => setIncludeKey(event.target.checked)} />
                  Лист с правильными ответами в PDF
                </label>
              </>}
            </section>
          </aside>
        </fieldset>
      )}
      {publicationOpen && <Modal className="activity-publication" titleId="activity-publication-title"
        closeLabel="Закрыть публикацию" dismissible={!busy} onClose={() => setPublicationOpen(false)}>
        <h2 id="activity-publication-title">Публикация по ссылке</h2>
        <p>Ученикам доступна последняя опубликованная версия. Изменения сохраняются в черновике.</p>
        {issue && <p role="alert">{issue}</p>}
        {message && <p role="status">{message}</p>}
        <button type="button" className="accent" disabled={busy || !!issue} onClick={() => run(() => manage('publish'))}>
          {link ? 'Обновить публикацию' : 'Опубликовать по ссылке'}
        </button>
        {link && <>
          <label>Ссылка на публикацию
            <input readOnly value={url.href} onFocus={event => event.target.select()} />
          </label>
          <div className="act-row">
            <button type="button" disabled={busy} onClick={() => run(async () => {
              await navigator.clipboard.writeText(url.href)
              setMessage('Ссылка скопирована.')
            })}>Скопировать ссылку</button>
            <a href={url.href} target="_blank" rel="noreferrer">Открыть как ученик ↗</a>
            <button type="button" disabled={busy} onClick={() => run(() => manage('revoke'))}>Отозвать доступ</button>
          </div>
        </>}
      </Modal>}
    </main>
  )
}
