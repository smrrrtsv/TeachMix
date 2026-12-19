import { useEffect, useState } from 'react'
import { client } from '../lib/supabase'
import {
  grade,
  kinds,
  names,
  score,
  select,
  type Activity,
  type Answer,
  type Published,
  type Question,
  type Result,
} from '../materials/activity'
import { FormulaText } from './Formula'
import './Activity.css'

type Snapshot = Published & { revision: string }
export function Student({ token }: { token: string }) {
  const [doc, setDoc] = useState<Snapshot | null>()
  useEffect(() => {
    let active = true
    void client()
      .rpc('read_activity', { link: token })
      .then(({ data }) => {
        if (active) setDoc(data)
      })
    return () => {
      active = false
    }
  }, [token])
  if (!doc)
    return (
      <main className="activity">
        <p role="status">
          {doc === undefined ? 'Загрузка…' : 'Материал недоступен. Проверьте ссылку и подключение.'}
        </p>
      </main>
    )
  async function submit(answers: (Answer | null)[], step?: number) {
    const { data, error } = await client().rpc('submit_activity', {
      link: token,
      version_id: doc?.revision,
      answers,
      step_index: step ?? null,
    })
    if (error || !data) throw Error()
    return data as Result[]
  }
  return (
    <main className="activity">
      <Player doc={doc} submit={submit} />
    </main>
  )
}

function Feedback({ q, result }: { q: Question; result: Result }) {
  return (
    <div className="feedback" role="status">
      <strong>
        {result.skipped ? 'Пропущено' : result.ok ? 'Верно' : 'Неверно'} · Баллы за вопрос: {result.ok ? q.points : 0} из {q.points}
      </strong>
      <p>
        Правильный ответ —{' '}
        {typeof result.correct === 'string'
          ? result.correct
          : result.correct.map((i) => (
              <span className="solution" key={i}>
                <FormulaText block={q.options[i]} />
              </span>
            ))}
      </p>
      {result.explanation && <p>{result.explanation}</p>}
    </div>
  )
}
type Props =
  | { doc: Activity; submit?: never }
  | { doc: Published; submit: (answers: (Answer | null)[], step?: number) => Promise<Result[]> }
export function Player(props: Props) {
  const { doc } = props
  const [index, go] = useState(0)
  const [back, flip] = useState(false)
  const [answers, setAnswers] = useState<Record<number, Answer>>({})
  const [results, setResults] = useState<Result[]>([])
  const [done, finish] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const total = doc.items.length
  const item = doc.items[index]
  const practice = doc.type === 'interactive'
  const allowSkip = doc.type === 'quiz' && doc.allowSkip === true
  const last = index === total - 1
  const checked = results[index]
  const answer = answers[index]
  const filled = (a: Answer) => Boolean(typeof a === 'string' ? a.trim() : a?.length)
  function enter(a: Answer) {
    setAnswers({ ...answers, [index]: a })
    setError('')
  }
  function move(i: number) {
    go(i)
    flip(false)
    setError('')
  }
  const reset = (
    <button
      className="accent"
      onClick={() => {
        move(0)
        setAnswers({})
        setResults([])
        finish(false)
      }}
    >
      Начать заново
    </button>
  )
  async function check() {
    if (doc.type === 'cards') return
    const submission = practice ? [answer] : doc.items.map((_, i) => filled(answers[i]) ? answers[i] : null)
    const missing = practice ? index : submission.indexOf(null)
    if (allowSkip && missing >= 0) {
      const count = submission.filter(a => a === null).length
      if (!window.confirm(`Пропущено вопросов: ${count}. За них вы получите 0 баллов. Завершить тест?`)) {
        move(missing)
        return
      }
    } else if (missing >= 0 && !filled(answers[missing])) {
      go(missing)
      setError('Сначала ответьте на это задание.')
      return
    }
    setBusy(true)
    setError('')
    try {
      let feedback: Result[]
      if (props.submit)
        feedback = await props.submit(
          submission,
          practice ? index : undefined,
        )
      else if (props.doc.type !== 'cards')
        feedback = practice
          ? [grade(props.doc.items[index], answer)]
          : props.doc.items.map((q, i) => grade(q, submission[i]))
      else return
      setResults(practice ? [...results, ...feedback] : feedback)
      if (!practice) finish(true)
    } catch {
      setError(
        'Не удалось проверить ответы. Проверьте соединение. Если публикация изменилась, откройте ссылку заново.',
      )
    } finally {
      setBusy(false)
    }
  }
  if (done && doc.type !== 'cards') {
    const summary = score(doc.items, results)
    return (
      <section className="panel">
        <div className="act-row">
          <h2>Результат · {doc.title}</h2>
          {reset}
        </div>
        <h1>
          Итоговый балл: {summary.earned} из {summary.max}
        </h1>
        <p>Набрано {summary.percent}% от максимального балла</p>
        {doc.items.map((q, i) => (
          <article key={q.id}>
            <h3>
              {i + 1}. <FormulaText block={q.front} />
            </h3>
            {!results[i].skipped && <div>
              Ваш ответ —{' '}
              {typeof answers[i] === 'string'
                ? answers[i]
                : (answers[i] as number[]).map((n) => (
                    <span key={n} className="solution">
                      <FormulaText block={q.options[n]} />
                    </span>
                  ))}
            </div>}
            <Feedback q={q} result={results[i]} />
          </article>
        ))}
      </section>
    )
  }
  return (
    <section className="panel">
      <span className="section-kicker">
        {names[doc.type]} · {index + 1} из {total}
      </span>
      <h1>{doc.title}</h1>
      <progress aria-label="Прогресс" value={index + 1} max={total} />
      {'back' in item ? (
        <button className="flip" onClick={() => flip(!back)}>
          <small>{back ? 'Обратная сторона' : 'Лицевая сторона'}</small>
          <span>
            <FormulaText block={back ? item.back : item.front} />
          </span>
          <small>Нажмите, чтобы перевернуть</small>
        </button>
      ) : (
        <>
          <p>
            {kinds[item.kind]} · Баллы за вопрос: {item.points}
          </p>
          <h2>
            <FormulaText block={item.front} />
          </h2>
          <fieldset disabled={busy || !!checked}>
            {item.kind === 'short' ? (
              <label>
                Ваш ответ
                <input
                  value={typeof answer === 'string' ? answer : ''}
                  onChange={(e) => enter(e.target.value)}
                />
              </label>
            ) : (
              item.options.map((o, i) => (
                <label className="choice" key={i}>
                  <input
                    type={item.kind === 'single' ? 'radio' : 'checkbox'}
                    name="answer"
                    checked={Array.isArray(answer) && answer.includes(i)}
                    onChange={() => enter(select(item.kind, answer ?? [], i))}
                  />
                  <span>
                    <FormulaText block={o} />
                  </span>
                </label>
              ))
            )}
          </fieldset>
          {checked && <Feedback result={checked} q={item} />}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="act-row">
        {!practice && (
          <button disabled={!index || busy} onClick={() => move(index - 1)}>
            Назад
          </button>
        )}
        {allowSkip && filled(answer) && (
          <button disabled={busy} onClick={() => enter(typeof answer === 'string' ? '' : [])}>
            Очистить ответ
          </button>
        )}
        {!last && (!practice || checked) && (
          <button disabled={busy} onClick={() => move(index + 1)}>
            {allowSkip && !filled(answer) ? 'Пропустить' : 'Далее'}
          </button>
        )}
        {doc.type === 'cards' ? (
          last && reset
        ) : practice && checked ? (
          last && (
            <button className="accent" onClick={() => finish(true)}>
              Итоги
            </button>
          )
        ) : (
          <button className="accent" disabled={busy} onClick={check}>
            {busy ? 'Проверяем…' : practice ? 'Проверить' : 'Завершить тест'}
          </button>
        )}
      </div>
    </section>
  )
}

export function ActivityPaper({ doc, includeKey = false }: { doc: Activity; includeKey?: boolean }) {
  return (
    <div className="worksheet-paper preview-paper activity-paper">
      <h1>{doc.title}</h1>
      {doc.items.map((q, i) => (
        <article key={q.id}>
          {'back' in q ? (
            <div className="print-pair">
              <div>
                <FormulaText block={q.front} />
              </div>
              <div>
                <FormulaText block={q.back} />
              </div>
            </div>
          ) : (
            <>
              <strong>
                {i + 1}. <FormulaText block={q.front} />
              </strong>
              <p>
                {kinds[q.kind]} · Баллы за вопрос: {q.points}
              </p>
              {q.kind === 'short'
                ? '_______________________________________'
                : q.options.map((o, n) => (
                    <p key={n}>
                      {q.kind === 'single' ? '○' : '□'} <FormulaText block={o} />
                    </p>
                  ))}
            </>
          )}
        </article>
      ))}
      {includeKey && doc.type === 'quiz' && (
        <section style={{ breakBefore: 'page' }}>
          <h1>Ключ к тесту</h1>
          <h2>{doc.title}</h2>
          <strong>Максимальный балл: {doc.items.reduce((sum, q) => sum + q.points, 0)}</strong>
          {doc.items.map((q, i) => (
            <article key={q.id}>
              <strong>Вопрос {i + 1} · Максимальный балл: {q.points}</strong>
              {typeof q.correct === 'string' ? <p>{q.correct}</p> : q.correct.map(n => (
                <p key={n}>Вариант {n + 1}. <FormulaText block={q.options[n]} /></p>
              ))}
              {q.explanation && <p>Пояснение: {q.explanation}</p>}
            </article>
          ))}
        </section>
      )}
    </div>
  )
}
