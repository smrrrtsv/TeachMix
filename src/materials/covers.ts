import { client } from '../lib/supabase'

const bucket = 'material-covers'
const lifetime = 120
export const coverWidth = 800
export const coverHeight = 400
export const coverLimit = 512 * 1024

export async function assertCoverAccount(owner: string) {
  const { data, error } = await client().auth.getSession()
  if (error || data.session?.user.id !== owner) throw new Error('Аккаунт изменился. Откройте материал снова.')
}

export async function saveCover(owner: string, id: string, previous: string | null, blob: Blob | null) {
  await assertCoverAccount(owner)
  let path: string | null = null
  if (blob) {
    const reservation = await client().rpc('reserve_cover')
    if (reservation.error || typeof reservation.data !== 'string')
      throw new Error('Не удалось подготовить загрузку обложки.')
    path = reservation.data
    await assertCoverAccount(owner)
    const result = await client().storage.from(bucket).upload(path, blob, {
      contentType: 'image/webp', cacheControl: String(lifetime), upsert: false,
    })
    if (result.error) throw new Error('Не удалось загрузить обложку. Проверьте соединение и повторите попытку.')
  }
  await assertCoverAccount(owner)
  const { error } = await client().rpc('set_material_cover', {
    doc_id: id, expected_path: previous, new_path: path,
  })
  if (error) {
    // A response can be lost after the database commits the change.
    await assertCoverAccount(owner)
    const current = await client().from('materials').select('cover_path').eq('id', id).single()
    if (current.error || current.data.cover_path !== path)
      throw new Error(error.message === 'cover changed'
        ? 'Обложка уже изменилась в другом окне. Обновите страницу.'
        : 'Не удалось подтвердить сохранение. Проверьте соединение и обновите страницу.')
  }
  await assertCoverAccount(owner)
  return path
}

export async function cleanUnusedCovers(owner: string) {
  await assertCoverAccount(owner)
  const { data, error } = await client().rpc('retire_unused_covers')
  if (error || !data?.length) return
  await assertCoverAccount(owner)
  await client().storage.from(bucket).remove(data)
}

export class CoverUrls {
  private entries = new Map<string, { expires: number; url: Promise<string> }>()
  private owner: string

  constructor(owner: string) { this.owner = owner }

  get(path: string, failedUrl?: string): Promise<string> {
    const entry = this.entries.get(path)
    if (entry && entry.expires > Date.now()) {
      if (!failedUrl) return entry.url
      return entry.url.then(url => {
        if (url !== failedUrl) return url
        if (this.entries.get(path) === entry) this.entries.delete(path)
        return this.get(path)
      })
    }
    if (this.entries.size >= 300) {
      const oldest = this.entries.keys().next().value
      if (oldest) this.entries.delete(oldest)
    }
    const url = assertCoverAccount(this.owner).then(async () => {
      const { data, error } = await client().storage.from(bucket).createSignedUrl(path, lifetime)
      if (error || !data?.signedUrl) throw error ?? new Error('Обложка недоступна.')
      await assertCoverAccount(this.owner)
      return data.signedUrl
    }).catch(error => {
      if (this.entries.get(path)?.url === url) this.entries.delete(path)
      throw error
    })
    this.entries.set(path, { expires: Date.now() + (lifetime - 15) * 1000, url })
    return url
  }

  invalidate(path: string) {
    this.entries.delete(path)
  }
}
