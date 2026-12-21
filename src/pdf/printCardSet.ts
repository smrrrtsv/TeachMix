import { createElement } from 'react'
import type { CardSet, SideName } from '../materials/cards'
import { loadStickerCatalog, type StickerAsset } from '../materials/stickers'
import { cardGeometry, fitCardFace } from './cardLayout'
import { CardSheets } from './cardSheets'
import { printSnapshot } from './printWorksheet'

export type CardPrintOptions = {
  sides: SideName | 'both'
  flip: 'long' | 'short'
  cutLines: boolean
}

export async function printCardSet(doc: CardSet, catalog: StickerAsset[] | undefined, options: CardPrintOptions) {
  if (!doc.items.length) throw new Error('???????? ???? ?? ???? ????????.')
  const sides: SideName[] = options.sides === 'both' ? ['front', 'back'] : [options.sides]
  const stickerIds = new Set(doc.items.flatMap(card => sides.flatMap(side => card[side].blocks.flatMap(
    block => block.stickerId ? [block.stickerId] : [],
  ))))
  const stickers = catalog ?? (stickerIds.size ? (await loadStickerCatalog()).stickers : [])
  for (const id of stickerIds) {
    if (!stickers.some(sticker => sticker.id === id)) throw new Error('?? ??????? ????????? ????????? ??? ??????.')
  }
  return printSnapshot({ format: 'A4', orientation: 'portrait' }, doc.title,
    createElement(CardSheets, { doc, stickers, options, sides }), '????? ????????', cardGeometry.margin, host => {
      for (const area of host.querySelectorAll<HTMLElement>('.card-face-area')) fitCardFace(area)
    })
}
