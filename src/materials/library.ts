import { client } from '../lib/supabase'
import { validate, type Material } from './activity'
import { assertCoverAccount } from './covers'

export type Publication = {
  material_id: string
  title: string
  subject: string
  topic: string | null
  audience: string | null
  format: Material['type']
  revision: string
  author: string
  published_at: string
  cover_path: string | null
}

export async function listLibrary(owner: string, signal: AbortSignal) {
  const publications = new Map<string, Publication>()
  const favorites = new Set<string>()
  await Promise.all([
    (async () => {
      for (let start = 0; ; ) {
        const { data, error } = await client().from('library_publications')
          .select('material_id,title,subject,topic:content->>topic,audience:content->>audience,format,revision,author,published_at,cover_path')
          .order('material_id').range(start, start + 499).abortSignal(signal)
        if (error) throw error
        if (!data.length) return
        for (const row of data) publications.set(row.material_id, row as Publication)
        start += data.length
      }
    })(),
    (async () => {
      for (let start = 0; ; ) {
        const { data, error } = await client().from('favorites').select('material_id')
          .eq('user_id', owner).order('material_id').range(start, start + 499).abortSignal(signal)
        if (error) throw error
        if (!data.length) return
        for (const row of data) favorites.add(row.material_id)
        start += data.length
      }
    })(),
  ])
  return { publications, favorites }
}

export const publicAuthor = (author: string) => author.trim() && !author.includes('@') ? author.trim() : 'Преподаватель'

export async function toggleFavorite(owner: string, id: string, own: boolean, remove: boolean) {
  const table = client().from('favorites')
  const { error } = remove
    ? await table.delete().eq('user_id', owner).eq('material_id', id)
    : await table.insert({ user_id: owner, material_id: id, publication_id: own ? null : id })
  if (error) throw error
}

export async function manageLibrary(doc: Material, operation: 'publish' | 'update' | 'withdraw', revision?: string) {
  const { error } = await client().rpc('manage_library', {
    doc_id: doc.id, operation, expected: revision ?? null, draft_time: doc.updatedAt ?? null,
  })
  if (error) throw error
}

export function publicationIssue(doc: Material) {
  if (!doc.title.trim()) return 'Введите название материала.'
  if (doc.type !== 'worksheet') return validate(doc)
  if (!doc.page || !doc.pages.some(p => p.blocks.length)) return 'Добавьте содержимое на лист.'
  for (const page of doc.pages) {
    for (const block of page.blocks) {
      if (block.imageDataUrl && !/^data:image\/[a-z0-9.+-]+;base64,/i.test(block.imageDataUrl))
        return 'Проверьте изображения в документе.'
    }
  }
  return ''
}

export async function readPublication(p: Publication) {
  const { data, error } = await client().from('library_publications').select('content')
    .eq('material_id', p.material_id).eq('revision', p.revision).single()
  if (error) throw error
  const doc = data.content as Material
  if (publicationIssue(doc)) throw new Error('Некорректный материал')
  return doc
}

export async function copyMaterial(owner: string, id: string, revision?: string) {
  await assertCoverAccount(owner)
  const { data, error } = await client().rpc('copy_material', { doc_id: id, publication_revision: revision ?? null })
  if (error) throw error
  return data as { content: Material; cover_path: string | null }
}
