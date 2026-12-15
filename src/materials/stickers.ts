export type StickerCategory = {
  id: string
  title_ru: string
}

export type StickerAsset = {
  id: string
  category: string
  file: string
  url: string
  title_ru: string
  format: string
  transparent_background: boolean
}

export type StickerCatalog = {
  categories: StickerCategory[]
  stickers: StickerAsset[]
}

export async function loadStickerCatalog(signal?: AbortSignal): Promise<StickerCatalog> {
  const response = await fetch('/stickers/stickers.json', { signal })
  if (!response.ok) throw new Error('Не удалось загрузить каталог стикеров.')

  const catalog = await response.json() as StickerCatalog
  if (!Array.isArray(catalog.categories) || !Array.isArray(catalog.stickers)) {
    throw new Error('Каталог стикеров имеет неверный формат.')
  }

  return catalog
}
