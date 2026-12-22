import { useState, type FormEvent } from 'react'
import { client } from '../lib/supabase'
import { AuthLayout } from './Account'
import { Icon } from './Icon'

const expiredLink = 'Ссылка для восстановления недействительна или истекла. Запросите новую.'
const networkError = 'Не удалось связаться с сервером. Проверьте соединение и повторите попытку.'

const messages: Record<string, string> = {
  over_email_send_rate_limit: 'Слишком много запросов на отправку письма. Повторите попытку позже.',
  over_request_rate_limit: 'Слишком много запросов. Повторите попытку позже.',
  email_address_invalid: 'Проверьте адрес электронной почты.',
  weak_password: 'Выберите более надёжный пароль. Используйте буквы, цифры и символы.',
  same_password: 'Новый пароль должен отличаться от предыдущего.',
  session_not_found: expiredLink,
  session_expired: expiredLink,
  otp_expired: expiredLink,
  bad_jwt: expiredLink,
  reauthentication_needed: expiredLink,
}

export function ForgotPassword() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email')).trim()
    setBusy(true)
    setMessage('')
    try {
      const redirectTo = new URL('/reset-password', location.origin).href
      const { error } = await client().auth.resetPasswordForEmail(email, { redirectTo })
      if (error && error.code !== 'user_not_found') {
        setMessage(messages[error.code ?? ''] ?? 'Не удалось отправить письмо. Повторите попытку позже.')
      } else {
        setSent(true)
      }
    } catch { setMessage(networkError) }
    finally { setBusy(false) }
  }

  return <AuthLayout>
    {sent ? <>
      <h1 id="auth-title">Проверьте почту</h1>
      <p role="status">Если для этого адреса есть аккаунт, на почту придёт ссылка для восстановления пароля. Проверьте также папку «Спам».</p>
    </> : <>
      <h1 id="auth-title">Сброс пароля</h1>
      <p>Укажите электронную почту, которую использовали при регистрации.</p>
      <form onSubmit={submit}>
        <label>Электронная почта<input name="email" type="email" autoComplete="email" required/></label>
        {message && <p role="alert">{message}</p>}
        <button className="primary-button" aria-busy={busy} disabled={busy}>{busy ? 'Отправляем…' : 'Отправить ссылку'} <Icon name="arrow"/></button>
      </form>
    </>}
    <div className="auth-switch"><a className="account-link" href="/login">Ко входу</a></div>
  </AuthLayout>
}

export function ResetPassword({ status }: { status: 'loading' | 'ready' | 'invalid' }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [updated, setUpdated] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status !== 'ready') return
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password'))
    if (password !== form.get('confirmation')) {
      setMessage('Пароли не совпадают.')
      return
    }

    setBusy(true)
    setMessage('')
    try {
      const { error } = await client().auth.updateUser({ password })
      if (error) setMessage(messages[error.code ?? ''] ?? 'Не удалось изменить пароль. Повторите попытку.')
      else setUpdated(true)
    } catch { setMessage(networkError) }
    finally { setBusy(false) }
  }

  async function returnToLogin() {
    setBusy(true)
    setMessage('')
    try {
      const { error } = await client().auth.signOut({ scope: 'local' })
      if (error) throw error
      location.replace('/login')
    } catch { setMessage('Не удалось завершить сеанс восстановления. Попробуйте ещё раз.') }
    finally { setBusy(false) }
  }

  return <AuthLayout>
    <h1 id="auth-title">{updated ? 'Пароль изменён' : 'Новый пароль'}</h1>
    {updated ? <>
      <p role="status">Теперь вы можете войти с новым паролем.</p>
      {message && <p role="alert">{message}</p>}
      <button type="button" className="primary-button" aria-busy={busy} disabled={busy} onClick={() => void returnToLogin()}>Ко входу <Icon name="arrow"/></button>
    </> : status === 'loading' ? <p role="status">Проверяем ссылку восстановления…</p> : status === 'invalid' ? <>
      <p role="alert">{expiredLink}</p>
      <a className="primary-button" href="/forgot-password">Запросить новую ссылку <Icon name="arrow"/></a>
    </> : <>
      <p>Введите новый пароль длиной не менее 6 символов и повторите его.</p>
      <form onSubmit={submit}>
        <label>Новый пароль<input name="password" type="password" autoComplete="new-password" minLength={6} required/></label>
        <label>Подтвердите пароль<input name="confirmation" type="password" autoComplete="new-password" minLength={6} required/></label>
        {message && <p role="alert">{message}</p>}
        <button className="primary-button" aria-busy={busy} disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить пароль'} <Icon name="arrow"/></button>
      </form>
    </>}
  </AuthLayout>
}
