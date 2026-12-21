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
    {gaps && <small>В тексте выше обозначьте каждый пропуск меткой []. Введите допустимые ответы по одному на строку в порядке пропусков. Регистр и лишние пробелы не учитываются.</small>}
    {kind === 'sequence' && <small>Задайте правильный порядок. Ученик увидит перемешанные элементы.</small>}
    {rows.map((r, i) => <div className="option-edit" key={r.id}>
      <div className={matching ? 'sides' : undefined}>
        {!gaps && <Field label={(matching ? 'Слева ' : 'Элемент ') + (i + 1)} value={r}
          change={v => patch({ rows: edit(rows, i, v) })} />}
        {matching && <Field label={'Справа ' + (i + 1)} value={targets[i]}
          change={v => patch({ targets: edit(targets, i, v) })} />}
      </div>
      {classification && <label>Правильная категория
        <select value={solutions[r.id] ?? ''} onChange={e => patch({ solutions: { ...solutions, [r.id]: e.target.value } })}>
          <option value="">Выберите категорию</option>
          {targets.map((t, n) => <option key={t.id} value={t.id}>{n + 1}. {t.content.replace(/⟦ƒ\d+⟧/g, k => t.formulas?.[k] ?? '')}</option>)}
        </select>
      </label>}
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

function QuestionFields({ q, change, trainer }: { q: Task; change: (q: Task) => void; trainer: boolean }) {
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
              patch(trainer ? newFields(kind) : { kind, correct: kind === 'short' ? '' : [] })
            }}
          >
            {Object.entries(trainer ? allKinds : kinds).map(([v, name]) => (
              <option key={v} value={v}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {(!trainer || !Number.isInteger(q.points) || q.points < 1 || q.points > 1000) && <label>
          Баллы
          <input
            type="number"
            min={1}
            max={1000}
            value={q.points || ''}
            onChange={(e) => patch({ points: Number(e.target.value) })}
          />
        </label>}
      </div>
      <Field label={q.kind === 'gaps' ? 'Текст с пропусками []' : 'Формулировка'} value={q.front} change={(front) => patch({ front })} />
      {trainer && q.kind in trainerKinds ? <TrainerFields q={q} patch={patch} /> : q.kind === 'short' ? (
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
      {trainer && <Field label="Подсказка для обучения (необязательно)" value={q.hint ?? blank()} change={hint => patch({ hint })} />}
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
                printWorksheet({ format: 'A4', orientation: 'portrait' }, doc.title, <ActivityPaper doc={doc} includeKey={includeKey} />, names[doc.type]),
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
                <input type="checkbox" role="switch" checked={doc.allowSkip === true}
                  onChange={e => change({ ...doc, allowSkip: e.target.checked })} /> Разрешить пропуск вопросов
              </label>
            )}
            {doc.type === 'interactive' && <div className="act-row">
              <label>Режим прохождения
                <select value={doc.mode ?? 'learning'} onChange={e => change({
                  ...doc, mode: e.target.value === 'challenge' ? 'challenge' : 'learning',
                  minutes: doc.minutes && Number.isInteger(doc.minutes) && doc.minutes >= 1 && doc.minutes <= 120 ? doc.minutes : 5,
                })}>
                  <option value="learning">Обучение</option>
                  <option value="challenge">Испытание</option>
                </select>
              </label>
              {doc.mode === 'challenge' ? <label>Время на весь тренажёр (1–120 минут)
                <input type="number" min={1} max={120} value={(doc.minutes ?? 5) || ''}
                  onChange={e => change({ ...doc, minutes: Number(e.target.value) })} />
              </label> : <small>Без ограничений по времени и попыткам, с подсказками.</small>}
            </div>}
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
                <QuestionFields trainer={doc.type === 'interactive'} q={q} change={(next) => list(doc.items.map((x) => (x === q ? next : x)))} />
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
