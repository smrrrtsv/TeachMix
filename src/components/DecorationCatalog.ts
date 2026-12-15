import type { DecorationId } from '../materials/types'
export type DecorationAsset = { id: DecorationId; category: DecorationCategory; label: string }
export type DecorationCategory = 'Звёзды' | 'Сердца' | 'Цветы' | 'Облака' | 'Стикеры' | 'Блеск'

export const decorationAssets: DecorationAsset[] = [
  { id: 'star-four', category: 'Звёзды', label: 'Четырёхконечная звезда' },
  { id: 'star-eight', category: 'Звёзды', label: 'Восьмиконечная звезда' },
  { id: 'star-outline', category: 'Звёзды', label: 'Звезда-контур' },
  { id: 'star-soft', category: 'Звёзды', label: 'Мягкая звезда' },
  { id: 'heart-outline', category: 'Сердца', label: 'Контурное сердце' },
  { id: 'heart-double', category: 'Сердца', label: 'Два сердца' },
  { id: 'heart-filled', category: 'Сердца', label: 'Нежное сердце' },
  { id: 'heart-dotted', category: 'Сердца', label: 'Сердце с акцентом' },
  { id: 'heart-small', category: 'Сердца', label: 'Маленькие сердечки' },
  { id: 'flower-daisy', category: 'Цветы', label: 'Ромашка' },
  { id: 'flower-sun', category: 'Цветы', label: 'Цветок' },
  { id: 'flower-tulip', category: 'Цветы', label: 'Тюльпан' },
  { id: 'flower-branch', category: 'Цветы', label: 'Цветочная веточка' },
  { id: 'flower-bouquet', category: 'Цветы', label: 'Цветочная композиция' },
  { id: 'flower-ornament', category: 'Цветы', label: 'Цветочный орнамент' },
  { id: 'cloud-round', category: 'Облака', label: 'Облако' },
  { id: 'cloud-small', category: 'Облака', label: 'Облако с солнцем' },
  { id: 'cloud-rain', category: 'Облака', label: 'Облако с каплями' },
  { id: 'cloud-dream', category: 'Облака', label: 'Сонное облако' },
  { id: 'sticker-note', category: 'Стикеры', label: 'Стикер-записка' },
  { id: 'sticker-burst', category: 'Стикеры', label: 'Стикер-вспышка' },
  { id: 'sticker-label', category: 'Стикеры', label: 'Лента-ярлык' },
  { id: 'sticker-badge', category: 'Стикеры', label: 'Круглая наклейка' },
  { id: 'sparkle-cross', category: 'Блеск', label: 'Блик' },
  { id: 'sparkle-cluster', category: 'Блеск', label: 'Группа бликов' },
  { id: 'sparkle-diamond', category: 'Блеск', label: 'Искра-ромб' },
  { id: 'sparkle-twinkle', category: 'Блеск', label: 'Маленькие искры' },
]
export const decorationCategories: DecorationCategory[] = ['Звёзды', 'Сердца', 'Цветы', 'Облака', 'Стикеры', 'Блеск']
export const decorationColors = [
  { label: 'Розовый', value: '#F02F87' },
  { label: 'Нежно-розовый', value: '#F9B8D7' },
  { label: 'Голубой', value: '#65A9E8' },
  { label: 'Тёмно-синий', value: '#172554' },
]
