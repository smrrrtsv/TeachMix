import { CardFace } from '../components/CardFace'
import type { CardSet, Flashcard, SideName } from '../materials/cards'
import type { StickerAsset } from '../materials/stickers'
import { cardGeometry } from './cardLayout'
import type { CardPrintOptions } from './printCardSet'
import './cardSheets.css'

const { width, height, gap, columns, rows } = cardGeometry
const perSheet = columns * rows
const sheetWidth = columns * width + (columns - 1) * gap
const sheetHeight = rows * height + (rows - 1) * gap

function slotFor(index: number, side: SideName, options: CardPrintOptions) {
  const row = Math.floor(index / columns)
  const column = index % columns
  if (side === 'front' || options.sides !== 'both') return { row, column }
  // Reflect the slots across the flip axis in portrait, including unfilled slots.
  return options.flip === 'long' ? { row, column: columns - 1 - column } : { row: rows - 1 - row, column }
}

function TrimMarks({ slots }: { slots: { row: number; column: number }[] }) {
  const lines: [number, number, number, number][] = []
  for (const { row, column } of slots) {
    const x = column * (width + gap)
    const y = row * (height + gap)
    for (const edge of [y, y + height]) {
      if (column > 0) lines.push([x - 3, edge, x - .5, edge])
      if (column < columns - 1) lines.push([x + width + .5, edge, x + width + 3, edge])
    }
    for (const edge of [x, x + width]) {
      if (row > 0) lines.push([edge, y - 3, edge, y - .5])
      if (row < rows - 1) lines.push([edge, y + height + .5, edge, y + height + 3])
    }
  }
  return <svg className="card-trim-marks" viewBox={`0 0 ${sheetWidth} ${sheetHeight}`} aria-hidden="true">
    {lines.map(([x1, y1, x2, y2], index) => <line key={index} x1={x1} y1={y1} x2={x2} y2={y2}/>)}
  </svg>
}

export function CardSheets({ doc, stickers, options, sides }: {
  doc: CardSet; stickers: StickerAsset[]; options: CardPrintOptions; sides: SideName[]
}) {
  const pages = []
  for (let start = 0; start < doc.items.length; start += perSheet) {
    const cards: Flashcard[] = doc.items.slice(start, start + perSheet)
    for (const side of sides) {
      const slots = cards.map((_, index) => slotFor(index, side, options))
      pages.push(<section className="card-print-sheet" key={`${start}:${side}`} style={{
        width: `${sheetWidth}mm`, height: `${sheetHeight}mm`,
        gridTemplateColumns: `repeat(${columns}, ${width}mm)`,
        gridTemplateRows: `repeat(${rows}, ${height}mm)`,
        gap: `${gap}mm`,
      }}>
        {cards.map((card, index) => <div key={card.id} style={{
          gridColumn: slots[index].column + 1, gridRow: slots[index].row + 1,
        }}>
          <CardFace side={card[side]} appearance={doc.appearance} stickers={stickers} paper/>
        </div>)}
        {options.cutLines && <TrimMarks slots={slots}/>}
      </section>)
    }
  }
  return <div className="card-print-pages">{pages}</div>
}
