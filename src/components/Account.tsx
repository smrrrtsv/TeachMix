import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { client } from '../lib/supabase'
import { Icon } from './Icon'
import { AuthShowcase } from './AuthShowcase'
import './Account.css'
import './Profile.css'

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

export function Login({ signup }: { signup: boolean }) {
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

  return <AuthLayout variant={signup ? 'register' : 'login'}>
    {pending ? <>
      <h1 id="auth-title">Проверьте почту</h1>
      <p>Для нового аккаунта подтвердите адрес по ссылке из письма, затем войдите.</p>
      <a className="primary-button" href="/login">Ко входу <Icon name="arrow"/></a>
    </> : <>
      <h1 id="auth-title">{signup ? 'Создайте свой аккаунт' : 'С возвращением!'}</h1>
      <p>{signup ? 'Создавайте и сохраняйте материалы для своих уроков в TeachMix.' : 'Рады снова видеть вас в TeachMix. Войдите, чтобы продолжить работу с материалами.'}</p>
      <form onSubmit={submit}>
        <label>Электронная почта<input name="email" type="email" autoComplete="email" required/></label>
        <label>Пароль<input key={String(signup)} name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 6 : undefined} required/></label>
        {!signup && <a className="account-link auth-forgot" href="/forgot-password">Забыли пароль?</a>}
        {message && <p role="alert">{message}</p>}
        <button className="primary-button" aria-busy={busy} disabled={busy}>{busy ? 'Подождите…' : signup ? 'Зарегистрироваться' : 'Войти'} <Icon name="arrow"/></button>
      </form>
      <div className="auth-switch">
        <span>{signup ? 'Уже есть аккаунт?' : 'Впервые в TeachMix?'}</span>
        <a className="account-link" href={signup ? '/login' : '/register'}>{signup ? 'Войти' : 'Создать аккаунт'}</a>
      </div>
    </>}
  </AuthLayout>
}

export function AuthLayout({ children, variant = 'login' }: { children: ReactNode; variant?: 'login' | 'register' }) {
  return <main className="account-shell auth-shell">
    <div className="auth-layout">
      <div className="auth-form-column">
        <a className="brand-name account-brand" href="/" aria-label="TeachMix — главная">Teach<span>Mix</span></a>
        <section className="account-card auth-card" aria-labelledby="auth-title">{children}</section>
      </div>
      <AuthShowcase variant={variant}/>
    </div>
  </main>
}

export function Profile({ user }: { user: User }) {
  const [profile, setProfile] = useState<{ display_name: string; subject: string } | null>(null)
  const [message, setMessage] = useState('')
  const [pendingAction, setPendingAction] = useState<'save' | 'logout' | null>(null)
  const savedMessage = 'Профиль сохранён.'
  const logoutError = 'Не удалось выйти. Проверьте соединение и повторите попытку.'
  const busy = pendingAction !== null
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
    setPendingAction('save')
    const { error } = await client().from('profiles').update(profile).eq('id', user.id).select('id').single()
    setMessage(error ? 'Не удалось сохранить профиль. Повторите попытку.' : savedMessage)
    setPendingAction(null)
  }

  async function logout() {
    setPendingAction('logout')
    try {
      const { error } = await client().auth.signOut({ scope: 'local' })
      if (error) throw error
    } catch { setMessage(logoutError) }
    finally { setPendingAction(null) }
  }

  const displayName = profile?.display_name.trim()
  const initials = displayName?.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('ru-RU')

  return <main className="profile-page" aria-labelledby="profile-title">
    <header className="profile-hero">
      <div>
        <h1 id="profile-title">Мой профиль</h1>
        <p>Здесь можно обновить имя и указать, какие предметы вы преподаёте.</p>
      </div>
      <div className="profile-identity">
        <span className="profile-avatar" aria-hidden="true">{initials || <Icon name="leaf"/>}</span>
        <div>
          <strong>{displayName || 'Ваш аккаунт'}</strong>
          <span>{user.email}</span>
        </div>
      </div>
    </header>

    <div className="profile-grid">
      <section className="profile-panel" aria-labelledby="profile-details-title">
        <h2 id="profile-details-title">Персональные данные</h2>
        <dl className="profile-email">
          <dt>Электронная почта для входа</dt>
          <dd>{user.email || 'Не указана'}</dd>
        </dl>
        {profile ? <form className="profile-form" onSubmit={save}>
          <div className="profile-fields">
            <label className="field-label">Имя
              <input autoComplete="name" disabled={busy} value={profile.display_name} maxLength={120} onChange={e => { setProfile({ ...profile, display_name: e.target.value }); setMessage('') }}/>
            </label>
            <label className="field-label">Предметная область
              <input disabled={busy} value={profile.subject} maxLength={120} onChange={e => { setProfile({ ...profile, subject: e.target.value }); setMessage('') }}/>
            </label>
          </div>
          <div className="profile-actions">
            <button type="submit" className="primary-button" aria-busy={pendingAction === 'save'} disabled={busy}>
              {pendingAction !== 'save' && <Icon name="save"/>}
              {pendingAction === 'save' ? 'Сохраняем…' : 'Сохранить'}
            </button>
          </div>
        </form> : !message && <p className="profile-loading loading-state" role="status">Загружаем профиль…</p>}
        {message && message !== logoutError && <p className="profile-feedback" role={message === savedMessage ? 'status' : 'alert'}>{message}</p>}
      </section>

      <section className="profile-panel profile-session" aria-labelledby="profile-session-title">
        <span className="profile-session-icon" aria-hidden="true"><Icon name="leaf"/></span>
        <h2 id="profile-session-title">Аккаунт</h2>
        <p>Если вы работаете на общем устройстве, завершите сеанс перед уходом.</p>
        <button type="button" className="secondary-button" aria-busy={pendingAction === 'logout'} disabled={busy} onClick={logout}>
          {pendingAction === 'logout' ? 'Выходим…' : 'Выйти из аккаунта'}
        </button>
        {message === logoutError && <p className="profile-feedback" role="alert">{message}</p>}
      </section>
    </div>
  </main>
}
