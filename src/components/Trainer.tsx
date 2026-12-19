import { Fragment, useEffect, useRef, useState } from 'react'
import {
  checkPractice, allKinds, select, trainerKinds,
  type Answer, type Entry, type PracticeAnswer, type Published, type Question, type Task,
} from '../materials/activity'
import { shuffleMatchingRightColumn } from '../materials/types'
import { FormulaText } from './Formula'

export function BasicAnswer({ q, answer, enter }: {
  q: Question; answer?: Answer; enter: (a: Answer) => void
}) {
  if (q.kind === 'short') return <label>Ваш ответ
    <input value={typeof answer === 'string' ? answer : ''} onChange={e => enter(e.target.value)} />
  </label>
  return q.options.map((o, i) => <label className="choice" key={i}>
    <input type={q.kind === 'single' ? 'radio' : 'checkbox'} name="answer"
      checked={Array.isArray(answer) && answer.includes(i)}
      onChange={() => enter(select(q.kind, answer ?? [], i))} />
    <span><FormulaText block={o} /></span>
  </label>)
}

function shuffled(seed: string, entries: Entry[]) {
  const list = shuffleMatchingRightColumn(seed, entries)
  if (list.length > 1 && list.every((r, i) => r === entries[i])) list.push(list.shift()!)
  return list
}

function Gaps({ q, values, update }: { q: Question; values?: string[]; update?: (i: number, v: string) => void }) {
  return <p className="trainer-gaps">{q.front.content.split('[]').map((content, i) =>
    <Fragment key={i}>
      {i > 0 && (update ? <input aria-label={'Пропуск ' + i} value={values?.[i - 1] ?? ''}
        onChange={e => update(i - 1, e.target.value)} /> : ' ______________ ')}
      <FormulaText block={{ content, formulas: q.front.formulas }} />
    </Fragment>)}</p>
}

export function TrainerPaper({ q }: { q: Task }) {
  const { rows = [], targets = [] } = q
  if (q.kind === 'gaps') return <Gaps q={q} />
  const list = (items: Entry[]) => items.map(r => <p key={r.id}><FormulaText block={r} /></p>)
  if (q.kind === 'matching') return <div className="print-pair">
    <div>{list(rows)}</div><div>{list(shuffled(q.id, targets))}</div>
  </div>
  return <>
    {q.kind === 'classification' && <p>Категории: {targets.map(t =>
      <span className="solution" key={t.id}><FormulaText block={t} /></span>)}</p>}
    {shuffled(q.id, rows).map(r => <p key={r.id}>
      {q.kind === 'sequence' ? '___  ' : '_______________  '}<FormulaText block={r} />
    </p>)}
  </>
}

function Assignment({ q, values, enter, targets }: {
  q: Question; values: string[]; enter: (a: string[]) => void; targets: Entry[]
}) {
  const [selected, choose] = useState<number | null>(null)
  const rows = q.rows ?? []
  function update(i: number, value: string) {
    enter(values.map((old, n) => n === i ? value : q.kind === 'matching' && old === value ? '' : old))
  }
  if (q.kind === 'gaps') return <Gaps q={q} values={values} update={update} />
  if (q.kind === 'sequence') return <>
    <small>Расположите элементы в правильном порядке.</small>
    {values.map((id, i) => <div className="act-row choice" key={id}>
      <strong>{i + 1}. <FormulaText block={rows.find(r => r.id === id)!} /></strong>
      {[-1, 1].map(by => <button key={by} disabled={!values[i + by]} onClick={() => {
        const next = values.slice()
        next.splice(i, 1)
        next.splice(i + by, 0, id)
        enter(next)
      }}>{by < 0 ? '↑ Выше' : '↓ Ниже'}</button>)}
    </div>)}
  </>
  return <>
    <small>Выберите элемент слева, затем {q.kind === 'matching' ? 'пару' : 'категорию'} справа. Повторите, чтобы изменить выбор.</small>
    <div className="sides trainer-columns">
      <div>{rows.map((r, i) => {
        const target = targets.find(t => t.id === values[i])
        return <button key={r.id} aria-pressed={selected === i} onClick={() => choose(i)}>
          <FormulaText block={r} />{target && <span> → <FormulaText block={target} /></span>}
        </button>
      })}</div>
      <div>{targets.map(t => <button key={t.id} disabled={selected === null} onClick={() => {
        if (selected !== null) update(selected, t.id)
        choose(null)
      }}><FormulaText block={t} /></button>)}</div>
    </div>
  </>
}

type Props = {
  doc: Extract<Published, { type: 'interactive' }>
  submit?: (answers: PracticeAnswer[], step: number) => Promise<{ ok: boolean; explanation?: string }[]>
}
type End = 'time' | 'lives' | 'complete'
export function Trainer(props: Props) {
  const [attempt, restart] = useState(0)
  return <Attempt key={attempt} {...props} reset={() => restart(attempt + 1)} />
}

function Attempt({ doc, submit, reset }: Props & { reset: () => void }) {
  const challenge = doc.mode === 'challenge'
  const [deadline, start] = useState(0)
  const [seconds, setSeconds] = useState((doc.minutes ?? 5) * 60)
  const [errors, setErrors] = useState(0)
  const [index, go] = useState(0)
  const [success, setSuccess] = useState(false)
  const [end, finish] = useState<End>()
  const total = doc.items.length
  const completed = index + Number(success)
  const timed = deadline > 0 && !end && completed < total
  useEffect(() => {
    if (!timed) return
    const timer = window.setInterval(() => {
      const remaining = Math.ceil((deadline - Date.now()) / 1000)
      if (remaining <= 0) finish('time')
      else setSeconds(remaining)
    }, 250)
    return () => window.clearInterval(timer)
  }, [deadline, timed])

  if (challenge && !deadline) return <section className="panel">
    <span className="section-kicker">Испытание</span>
    <h1>{doc.title}</h1>
    <p>Заданий: {total} · Время: {doc.minutes ?? 5} мин · 3 жизни</p>
    <p>Каждая неверная попытка отнимает одну жизнь. Подсказки недоступны.</p>
    <button className="accent" onClick={() => start(Date.now() + seconds * 1000)}>Начать</button>
  </section>
  const resetButton = <button onClick={reset}>Начать заново</button>
  if (end) return <section className="panel">
    <h1>{end === 'time' ? 'Время вышло' : end === 'lives' ? 'Жизни закончились' : 'Тренажёр пройден'}</h1>
    <h2>Выполнено заданий: {completed} из {total}</h2>
    <p>Успешно выполнено: {Math.round(completed / total * 100)}% · Ошибок: {errors}</p>
    {resetButton}
  </section>
  return <section className="panel">
    <div className="act-row">
      <strong>{challenge ? 'Испытание' : 'Обучение'} · Задание {index + 1} из {total}</strong>
      {challenge && <>
        <span className="trainer-lives" aria-label={'Осталось жизней: ' + (3 - errors)}>
          {[1, 2, 3].map(n => n <= 3 - errors ? '♥' : '♡').join(' ')}
        </span>
        <b role="timer">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</b>
      </>}
      {resetButton}
    </div>
    <h1>{doc.title}</h1>
    <p>Выполнено заданий: {completed} из {total}</p>
    <progress aria-label="Прогресс" value={completed} max={total} />
    <Step key={index} q={doc.items[index]} deadline={deadline} success={success}
      verify={async answer => submit ? (await submit([answer], index))[0] : {
        ok: checkPractice(doc.items[index] as Task, answer),
        explanation: (doc.items[index] as Task).explanation,
      }}
      expire={() => finish('time')}
      result={ok => {
        if (ok) setSuccess(true)
        else {
          setErrors(errors + 1)
          if (challenge && errors === 2) finish('lives')
        }
      }} />
    {success && <button className="accent" onClick={() => {
      if (completed === total) finish('complete')
      else if (deadline && Date.now() >= deadline) finish('time')
      else { go(index + 1); setSuccess(false) }
    }}>{completed === total ? 'Итоги' : 'Далее'}</button>}
  </section>
}

function Step({ q, deadline, success, verify, expire, result }: {
  q: Question; deadline: number; success: boolean
  verify: (answer: PracticeAnswer) => Promise<{ ok: boolean; explanation?: string }>
  expire: () => void; result: (ok: boolean) => void
}) {
  const [seed] = useState(() => crypto.randomUUID())
  const rows = q.rows ?? []
  const [answer, enter] = useState<PracticeAnswer>(() => {
    if (q.kind === 'sequence') return shuffled(seed, rows).map(r => r.id)
    if (q.kind in trainerKinds) return rows.map(() => '')
    return q.kind === 'short' ? '' : []
  })
  const [state, setState] = useState<'ready' | 'busy' | 'wrong' | 'error'>('ready')
  const [explanation, explain] = useState('')
  const [hint, showHint] = useState(false)
  const pending = useRef(false)
  useEffect(() => () => { pending.current = false }, [])
  const complete = typeof answer === 'string' ? !!answer.trim() :
    answer.length > 0 && answer.every(v => typeof v === 'number' || v.trim())
  async function check() {
    if (!complete || pending.current || success || state === 'wrong') return
    if (deadline && Date.now() >= deadline) return expire()
    pending.current = true
    setState('busy')
    try {
      const response = await verify(answer)
      if (!pending.current) return
      if (deadline && Date.now() >= deadline) return expire()
      if (response.ok) explain(response.explanation ?? '')
      setState(response.ok ? 'ready' : 'wrong')
      result(response.ok)
    } catch {
      if (pending.current) setState('error')
    } finally {
      pending.current = false
    }
  }
  return <>
    <p>{allKinds[q.kind]}</p>
    {q.kind !== 'gaps' && <h2><FormulaText block={q.front} /></h2>}
    <fieldset disabled={success || state === 'busy' || state === 'wrong'}>
      {q.kind in trainerKinds
        ? <Assignment q={q} values={answer as string[]} enter={enter}
            targets={q.kind === 'matching' ? shuffled(seed, q.targets ?? []) : q.targets ?? []} />
        : <BasicAnswer q={q} answer={answer as Answer} enter={enter} />}
    </fieldset>
    {!deadline && q.hint?.content.trim() && !success && <>
      <button aria-expanded={hint} onClick={() => showHint(!hint)}>{hint ? 'Скрыть подсказку' : 'Подсказка'}</button>
      {hint && <div className="feedback"><FormulaText block={q.hint} /></div>}
    </>}
    {state === 'error' && <p role="alert">Не удалось проверить ответ. Проверьте соединение или откройте ссылку заново.</p>}
    {success ? <div className="feedback" role="status">Верно!{explanation && <p>{explanation}</p>}</div>
      : state === 'wrong' ? <>
        <p role="alert">Неверно. {deadline ? 'Потеряна одна жизнь.' : 'Попробуйте ещё раз.'}</p>
        <button onClick={() => setState('ready')}>Повторить попытку</button>
      </> : <div className="act-row">
        <button className="accent" disabled={!complete || state === 'busy'} onClick={check}>
          {state === 'busy' ? 'Проверяем…' : 'Проверить'}
        </button>
      </div>}
  </>
}
