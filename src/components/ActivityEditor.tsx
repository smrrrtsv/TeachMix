import { useEffect, useRef, useState } from 'react'
import { client } from '../lib/supabase'
import {
  blank,
  card,
  kinds,
  names,
  select,
  task,
  validate,
  type Activity,
  type Card,
  type Rich,
  type Task,
} from '../materials/activity'
import { printWorksheet } from '../pdf/printWorksheet'
import { TextWithFormulas } from './Formula'
import { ActivityPaper, Player } from './Player'
import { useHistory } from './useHistory'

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

function QuestionFields({ q, change }: { q: Task; change: (q: Task) => void }) {
  const correct = typeof q.correct === 'string' ? [] : q.correct
  function patch(values: Partial<Task>) {
    change({ ...q, ...values })
  }
  return (
    <>
      <div className="act-row">
        <label>
          Тип задания
          <select
            value={q.kind}
            onChange={(e) => {
              const kind = e.target.value as Task['kind']
              patch({ kind, correct: kind === 'short' ? '' : [] })
            }}
          >
            {Object.entries(kinds).map(([v, name]) => (
              <option key={v} value={v}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Баллы
          <input
            type="number"
            min={1}
            max={1000}
            value={q.points || ''}
            onChange={(e) => patch({ points: Number(e.target.value) })}
          />
        </label>
      </div>
      <Field label="Формулировка" value={q.front} change={(front) => patch({ front })} />
      {q.kind === 'short' ? (
        <label>
          Правильный ответ
          <input value={String(q.correct)} onChange={(e) => patch({ correct: e.target.value })} />
          <small>Регистр и лишние пробелы не учитываются. Выражения сравниваются как текст.</small>
        </label>
      ) : (
        <>
          {q.options.map((o, i) => (
            <div className="option-edit" key={i}>
              <div className="act-row">
                <label>
                  <input
                    type={q.kind === 'single' ? 'radio' : 'checkbox'}
                    name={q.id}
                    checked={correct.includes(i)}
                    onChange={() => patch({ correct: select(q.kind, correct, i) })}
                  />{' '}
                  Верный вариант
                </label>
                <button
                  disabled={q.options.length <= 2}
                  onClick={() =>
                    patch({
                      options: q.options.filter((_, n) => n !== i),
                      correct: correct.filter((n) => n !== i).map((n) => (n > i ? n - 1 : n)),
                    })
                  }
                >
                  Убрать вариант
                </button>
              </div>
              <Field
                label={'Вариант ' + (i + 1)}
                value={o}
                change={(v) => patch({ options: q.options.map((old, n) => (n === i ? v : old)) })}
              />
            </div>
          ))}
          <button onClick={() => patch({ options: [...q.options, blank()] })}>+ Вариант</button>
        </>
      )}
      <label>
        Пояснение (необязательно)
        <textarea value={q.explanation} onChange={(e) => patch({ explanation: e.target.value })} />
      </label>
    </>
  )
}

type Props = { initial: Activity; onPersist: (doc: Activity) => Promise<void>; onExit: () => void }
export function ActivityEditor({ initial, onPersist, onExit }: Props) {
  const history = useHistory(initial)
  const doc = history.value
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
  function list(items: (Card | Task)[]) {
    // Structural edits always preserve the format of this document.
    change({ ...doc, items } as Activity)
  }
  function move(i: number, by: number) {
    const items: (Card | Task)[] = doc.items.slice()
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
  return (
    <main className="activity" onFocusCapture={() => group.current++}>
      <div className="act-bar">
        <div className="act-row">
          <strong>{names[doc.type]}</strong>
          <span role="status">
            {
              {
                saved: 'Сохранено',
                saving: 'Сохраняем…',
                dirty: 'Есть изменения',
                error: 'Ошибка сохранения. Повторите попытку.',
              }[state]
            }
          </span>
          {!preview && (
            <>
              <button
                disabled={busy || !history.canUndo}
                onClick={() => {
                  dirty()
                  history.undo()
                }}
              >
                Отменить
              </button>
              <button
                disabled={busy || !history.canRedo}
                onClick={() => {
                  dirty()
                  history.redo()
                }}
              >
                Вернуть
              </button>
              <button disabled={busy || state === 'saving'} onClick={() => void save()}>
                Сохранить
              </button>
            </>
          )}
          <button disabled={busy || !!issue} onClick={() => setPreview(!preview)}>
            {preview ? 'К редактору' : 'Просмотр'}
          </button>
          {doc.type === 'quiz' && (
            <label style={{ flex: '0 1 235px', margin: 0 }}>
              <input type="checkbox" checked={includeKey} disabled={busy}
                onChange={e => setIncludeKey(e.target.checked)} /> Добавить лист с правильными ответами
            </label>
          )}
          <button
            disabled={busy || !doc.items.length || (includeKey && !!issue)}
            onClick={() =>
              run(() =>
                printWorksheet({ format: 'A4', orientation: 'portrait' }, <ActivityPaper doc={doc} includeKey={includeKey} />),
              )
            }
          >
            Печать / PDF
          </button>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                if (state === 'saved' || (await save())) onExit()
              })
            }
          >
            Выйти
          </button>
        </div>
        {message && <p role="status">{message}</p>}
      </div>
      {preview ? (
        <Player doc={doc} />
      ) : (
        <fieldset disabled={busy}>
          <section className="panel">
            <div className="act-row">
              <label>
                Название
                <input value={doc.title} onChange={(e) => change({ ...doc, title: e.target.value })} />
              </label>
              <label>
                Предмет
                <input value={doc.subject} onChange={(e) => change({ ...doc, subject: e.target.value })} />
              </label>
            </div>
            {doc.type === 'quiz' && (
              <label>
                <input type="checkbox" checked={doc.allowSkip === true}
                  onChange={e => change({ ...doc, allowSkip: e.target.checked })} /> Разрешить пропуск вопросов
              </label>
            )}
            {issue && <p role="alert">{issue}</p>}
            <div className="act-row">
              <button className="accent" disabled={!!issue} onClick={() => run(() => manage('publish'))}>
                {link ? 'Обновить публикацию' : 'Опубликовать по ссылке'}
              </button>
              {link && (
                <>
                  <button
                    onClick={() =>
                      run(async () => {
                        await navigator.clipboard.writeText(url.href)
                        setMessage('Ссылка скопирована.')
                      })
                    }
                  >
                    Скопировать ссылку
                  </button>
                  <a href={url.href} target="_blank" rel="noreferrer">
                    Открыть как ученик ↗
                  </a>
                  <button onClick={() => run(() => manage('revoke'))}>Отозвать доступ</button>
                </>
              )}
            </div>
            {link && (
              <input
                aria-label="Ссылка на публикацию"
                readOnly
                value={url.href}
                onFocus={(e) => e.target.select()}
              />
            )}
            <small>
              Ученикам доступна только последняя опубликованная версия. Изменения сохраняются в черновике.
            </small>
          </section>
          {doc.items.map((q, i) => (
            <section className="panel" key={q.id}>
              <div className="act-row">
                <strong>
                  {doc.type === 'cards' ? 'Карточка' : 'Задание'} {i + 1}
                </strong>
                <button aria-label="Выше" disabled={!i} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button aria-label="Ниже" disabled={i === doc.items.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </button>
                <button
                  onClick={() =>
                    list([
                      ...doc.items.slice(0, i + 1),
                      { ...q, id: crypto.randomUUID() },
                      ...doc.items.slice(i + 1),
                    ])
                  }
                >
                  Дублировать
                </button>
                <button onClick={() => list(doc.items.filter((x) => x !== q))}>Удалить</button>
              </div>
              {'back' in q ? (
                <div className="sides">
                  {(['front', 'back'] as const).map((side) => (
                    <Field
                      key={side}
                      label={side === 'front' ? 'Лицевая сторона' : 'Обратная сторона'}
                      value={q[side]}
                      change={(value) => list(doc.items.map((x) => (x === q ? { ...q, [side]: value } : x)))}
                    />
                  ))}
                </div>
              ) : (
                <QuestionFields q={q} change={(next) => list(doc.items.map((x) => (x === q ? next : x)))} />
              )}
            </section>
          ))}
          <button
            className="accent"
            onClick={() => list([...doc.items, doc.type === 'cards' ? card() : task()])}
          >
            + Добавить {doc.type === 'cards' ? 'карточку' : 'задание'}
          </button>
        </fieldset>
      )}
    </main>
  )
}
