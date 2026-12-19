import { createClient } from '@supabase/supabase-js'

function configure() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (!url || !key || !key.startsWith('sb_publishable_')) return null
  try {
    return createClient(url, key)
  } catch {
    return null
  }
}

export const supabase = configure()

export function client() {
  if (!supabase) throw new Error('Проверьте настройки Supabase.')
  return supabase
}
