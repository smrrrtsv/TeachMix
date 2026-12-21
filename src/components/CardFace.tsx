import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { CardAppearance, CardBlock, CardFont, CardSide, CardWeight } from '../materials/cards'
import type { StickerAsset } from '../materials/stickers'
import { resolveCardAppearance } from '../materials/cardAppearance'
import { cardGeometry, fitCardFace } from '../pdf/cardLayout'
import { CardRichText } from './CardRichText'
import { DecorationArt } from './DecorationLibrary'
import { FormulaText, FormulaView } from './Formula'
import { Icon } from './Icon'
import './CardFace.css'

const fontFamilies: Record<CardFont, string> = {
  Manrope: 'Manrope, Arial, sans-serif',
  'Playfair Display': '"Playfair Display", Georgia, serif',
  Arial: 'Arial, sans-serif',
  Georgia: 'Georgia, serif',
}

function fontWeight(weight: CardWeight) { return weight.startsWith('bold') ? 700 : 400 }
function fontStyle(weight: CardWeight) { return weight.endsWith('italic') ? 'italic' : 'normal' }

export function BlockContent({ block, stickers }: { block: CardBlock; stickers: StickerAsset[] }) {
  switch (block.kind) {
    case 'heading': return <div className="card-face-heading"><FormulaText block={block}/></div>
    case 'text': return <div><CardRichText block={block}/></div>
    case 'formula': return <p className="card-formula"><FormulaView latex={block.content}/></p>
    case 'divider': return <hr style={{ borderColor: block.lineColor, borderTopWidth: block.lineWidthMm === undefined ? undefined : `${block.lineWidthMm}mm` }}/>
    case 'image': return block.imageDataUrl ? <img src={block.imageDataUrl} alt={block.title}/> : <p>{block.title}</p>
    case 'decoration': {
      const sticker = stickers.find(asset => asset.id === block.stickerId)
      const width = block.decorationSize ?? 56
      if (sticker) return <img className="card-sticker" src={sticker.url} alt={sticker.title_ru} width={width}/>
      if (block.decorationId) return <span style={{ color: block.decorationColor }}><DecorationArt id={block.decorationId} size={width}/></span>
      return <span><Icon name="sparkle"/> {block.title}</span>
    }
  }
}

type Props = { side: CardSide; appearance: CardAppearance; stickers: StickerAsset[] }

export function CardFace({ side, appearance, stickers, paper = false }: Props & { paper?: boolean }) {
  const area = useRef<HTMLDivElement>(null)
  const face = useRef<HTMLElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const style = resolveCardAppearance(appearance, side.appearance)

  useLayoutEffect(() => {
    if (paper) return
    const element = area.current!
    const observer = new ResizeObserver(() => fitCardFace(element))
    observer.observe(element)
    observer.observe(element.firstElementChild!)
    const fontsChanged = () => fitCardFace(element)
    document.fonts.addEventListener('loadingdone', fontsChanged)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', fontsChanged)
    }
  }, [paper])

  useLayoutEffect(() => {
    if (paper) return
    fitCardFace(area.current!)
  })

  useLayoutEffect(() => {
    if (paper) return
    const wrapper = frame.current!
    const card = face.current!
    const resize = () => { card.style.scale = String(wrapper.clientWidth / parseFloat(getComputedStyle(card).width)) }
    // The card itself always uses the print dimensions. Only its on-screen frame scales.
    const observer = new ResizeObserver(resize)
    observer.observe(wrapper)
    resize()
    return () => observer.disconnect()
  }, [paper])

  const card = <article ref={face} className="card-face" data-image-size={style.imageSize} style={{
    width: `${cardGeometry.width}mm`,
    height: `${cardGeometry.height}mm`,
    backgroundColor: style.background,
    color: style.textColor,
    border: `${style.borderWidth}px solid ${style.accentColor}`,
    borderRadius: style.radius,
    padding: style.padding,
    textAlign: style.textAlign,
    fontFamily: fontFamilies[style.bodyFont],
    fontSize: style.bodySize,
    fontWeight: fontWeight(style.bodyWeight),
    fontStyle: fontStyle(style.bodyWeight),
    '--card-accent': style.accentColor,
    '--card-heading-family': fontFamilies[style.headingFont],
    '--card-heading-size': `${style.headingSize}px`,
    '--card-heading-weight': fontWeight(style.headingWeight),
    '--card-heading-style': fontStyle(style.headingWeight),
  } as CSSProperties}>
    <div ref={area} className="card-face-area" data-vertical={style.verticalAlign} data-align={style.textAlign}>
      <div className="card-face-flow">
        {!side.blocks.length && !paper && <span className="card-face-empty">Пустая сторона</span>}
        {side.blocks.map(block => <BlockContent key={block.id} block={block} stickers={stickers}/>)}
      </div>
    </div>
  </article>
  return paper ? card : <div className="card-face-frame" ref={frame} style={{
    aspectRatio: `${cardGeometry.width} / ${cardGeometry.height}`,
  }}>{card}</div>
}
