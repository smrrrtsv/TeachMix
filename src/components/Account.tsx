import { useEffect, useState, type FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { client } from '../lib/supabase'

const messages: Record<string, string> = {
  invalid_credentials: 'Неверная почта или пароль.',
  email_not_confirmed: 'Подтвердите почту по ссылке из письма.',
  user_already_exists: 'Этот адрес уже зарегистрирован. Войдите в аккаунт.',
  weak_password: 'Выберите более длинный пароль с буквами, цифрами и символами.',
  over_email_send_rate_limit: 'Слишком много писем. Повторите попытку позже.',
  over_request_rate_limit: 'Слишком много запросов. Попробуйте позже.',
  signup_disabled: 'Регистрация сейчас отключена.',
  email_address_invalid: 'Проверьте адрес электронной почты.',
}

export function Login() {
  const [signup, setSignup] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const credentials = { email: String(form.get('email')).trim(), password: String(form.get('password')) }
    setBusy(true)
    setMessage('')
    try {
      const auth = client().auth
      const { data, error } = signup ? await auth.signUp(credentials) : await auth.signInWithPassword(credentials)
      if (error) setMessage(messages[error.code ?? ''] ?? 'Не удалось выполнить запрос. Проверьте данные и соединение.')
      else if (!data.session) setPending(true)
    } catch { setMessage('Нет связи с Supabase. Повторите попытку.') }
    finally { setBusy(false) }
  }

  return <main className="account-shell"><section className="account-card">
    <span className="brand-name">Teach<span>Mix</span></span>
    {pending ? <>
      <h1>Проверьте почту</h1>
      <p>Для нового аккаунта подтвердите адрес по ссылке из письма, затем войдите.</p>
      <button className="primary-button" onClick={() => { setPending(false); setSignup(false) }}>Ко входу</button>
    </> : <>
      <h1>{signup ? 'Регистрация' : 'Вход в студию'}</h1>
      <form onSubmit={submit}>
        <label>Электронная почта<input name="email" type="email" autoComplete="email" required/></label>
        <label>Пароль<input key={String(signup)} name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 6 : undefined} required/></label>
        {message && <p role="alert">{message}</p>}
        <button className="primary-button" aria-busy={busy} disabled={busy}>{busy ? 'Подождите…' : signup ? 'Зарегистрироваться' : 'Войти'}</button>
      </form>
      <button className="account-link" disabled={busy} onClick={() => { setSignup(!signup); setMessage('') }}>{signup ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт'}</button>
    </>}
  </section></main>
}

export function Profile({ user }: { user: User }) {
  const [profile, setProfile] = useState<{ display_name: string; subject: string } | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    void client().from('profiles').select('display_name,subject').eq('id', user.id).single().then(({ data, error }) => {
      if (!active) return
      if (error) setMessage('Не удалось загрузить профиль. Проверьте подключение и настройки базы.')
      else setProfile(data)
    })
    return () => { active = false }
  }, [user.id])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profile) return
    setBusy(true)
    const { error } = await client().from('profiles').update(profile).eq('id', user.id).select('id').single()
    setMessage(error ? 'Не удалось сохранить профиль. Повторите попытку.' : 'Профиль сохранён.')
    setBusy(false)
  }

  async function logout() {
    setBusy(true)
    try {
      const { error } = await client().auth.signOut({ scope: 'local' })
      if (error) throw error
    } catch { setMessage('Не удалось выйти. Проверьте соединение и повторите попытку.') }
    finally { setBusy(false) }
  }

  return <main className="account-card">
    <span className="section-kicker">МОЙ АККАУНТ</span>
    <h1>Профиль</h1><p>{user.email}</p>
    {profile ? <form onSubmit={save}>
      <label>Имя<input disabled={busy} value={profile.display_name} maxLength={120} onChange={e => { setProfile({ ...profile, display_name: e.target.value }); setMessage('') }}/></label>
      <label>Предмет<input disabled={busy} value={profile.subject} maxLength={120} onChange={e => { setProfile({ ...profile, subject: e.target.value }); setMessage('') }}/></label>
      <button className="primary-button" aria-busy={busy} disabled={busy}>Сохранить</button>
    </form> : !message && <p>Загружаем профиль…</p>}
    <p role="status">{message}</p>
    <button className="account-link" disabled={busy} onClick={logout}>Выйти из аккаунта</button>
  </main>
}
