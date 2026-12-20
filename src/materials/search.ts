import { names, type Material } from './activity'
import { publicAuthor, type Publication } from './library'
import { templates } from './templates'

export const searchGroups = {
  own: 'Мои материалы',
  publication: 'Общая библиотека',
  template: 'Шаблоны',
}

export type SearchTarget =
  | { group: 'own' | 'template'; doc: Material }
  | { group: 'publication'; publication: Publication }

type SearchEntry = {
  key: string
  target: SearchTarget
  title: string
  type: Material['type']
  details: string
  titleText: string
  searchText: string
  path?: string | null
  favorite: boolean
}

export function normalizeSearch(value: string) {
  return value.normalize('NFC').toLowerCase().trim().replace(/\s+/gu, ' ')
}

export function searchEntries(materials: Material[], covers: ReadonlyMap<string, string>,
  publications: ReadonlyMap<string, Publication>, favorites: ReadonlySet<string>) {
  const owned = new Set(materials.map(doc => doc.id))
  const targets: SearchTarget[] = [
    ...materials.map(doc => ({ group: 'own' as const, doc })),
    ...Array.from(publications.values(), publication => ({ group: 'publication' as const, publication })),
    ...templates.map(doc => ({ group: 'template' as const, doc })),
  ]
  return targets.map((target): SearchEntry => {
    const meta = target.group === 'publication' ? target.publication : target.doc
    const id = 'material_id' in meta ? meta.material_id : meta.id
    const type = 'format' in meta ? meta.format : meta.type
    const author = 'author' in meta ? publicAuthor(meta.author) : ''
    const title = meta.title.trim() || 'Без названия'
    const metadata = [names[type], meta.subject, meta.topic, meta.audience].filter(Boolean)
    return {
      key: target.group + '-' + id,
      target, title, type,
      details: [...metadata, owned.has(id) ? '' : author].filter(Boolean).join(' · '),
      titleText: normalizeSearch(title),
      searchText: normalizeSearch([title, ...metadata, author].join(' ')),
      path: 'cover_path' in meta ? meta.cover_path : target.group === 'own' ? covers.get(id) : null,
      favorite: target.group !== 'template' && favorites.has(id),
    }
  })
}

const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })

export function matchSearch(entries: SearchEntry[], query: string) {
  if (!query) return []
  const words = query.split(' ')
  const matches = []
  for (const entry of entries) {
    if (!words.every(word => entry.searchText.includes(word))) continue
    const title = entry.titleText
    const rank = title === query ? 0
      : title.startsWith(query) ? 1
      : words.every(word => title.includes(word)) ? 2 : 3
    matches.push({ entry, rank })
  }
  return matches.sort((a, b) => a.rank - b.rank
    || collator.compare(a.entry.title, b.entry.title)
    || a.entry.key.localeCompare(b.entry.key)).map(({ entry }) => entry)
}
