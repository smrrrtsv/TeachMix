import { fitFormulas } from '../pdf/printWorksheet'
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { WorksheetMaterial } from '../materials/types'
import { getWorksheetFont } from '../materials/typography'
import './Paper.css'

type Props = {
  material: WorksheetMaterial
  style: CSSProperties
  children: ReactNode
  decorations: ReactNode
  pageNumber?: number
  onClear?: () => void
  editorZoom?: number | 'fit'
  onScale?: (percent: number) => void
}

export function Paper({ material, style, children, decorations, pageNumber, onClear, editorZoom, onScale }: Props) {
  const viewport = useRef<HTMLDivElement>(null)
  const flow = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(1)
  const landscape = material.page.orientation === 'landscape'
  const meta = [material.subject, material.topic, material.audience].filter(Boolean).join(' · ')
  const paperStyle = {
    ...style,
    '--ws-heading-font': getWorksheetFont(material.typography?.heading)?.family,
    '--ws-body-font': getWorksheetFont(material.typography?.body)?.family,
  } as CSSProperties

  useLayoutEffect(() => {
    const host = viewport.current!
    const body = flow.current!
    if (host.closest('.worksheet-print')) return
    const paper = body.parentElement!
    const decorationsBox = paper.querySelector<HTMLElement>('.paper-decorations')!
    const frame = paper.querySelector<HTMLElement>('.paper-frame')!
    const vertical = CSS.supports('column-wrap: wrap')
    const stage = editorZoom === undefined ? null : host.parentElement
    const stageStyle = stage && getComputedStyle(stage)
    let stageWidth = stage && stageStyle
      ? stage.clientWidth - parseFloat(stageStyle.paddingLeft) - parseFloat(stageStyle.paddingRight) - 0.5
      : 0
    function layout() {
      const size = getComputedStyle(frame)
      const width = parseFloat(size.width)
      const height = parseFloat(size.height)
      const gap = parseFloat(getComputedStyle(body).rowGap)
      const gutter = parseFloat(getComputedStyle(paper).getPropertyValue('--gap'))
      const pages = vertical ? Math.round((body.offsetHeight + gap) / (height + gutter))
        : Math.round((body.scrollWidth + gap) / (width + gutter))
      const pageCount = Math.max(1, pages)
      const paperWidth = vertical ? width : pageCount * (width + gutter) - gutter
      const fitScale = stage ? Math.max(0, stageWidth) / paperWidth : Math.min(1, host.clientWidth / width)
      const scale = typeof editorZoom === 'number' ? editorZoom / 100 : fitScale
      setCount(pageCount)
      paper.style.transform = `scale(${scale})`
      if (stage) {
        host.style.width = (editorZoom === 'fit' ? Math.floor(stageWidth) : Math.ceil(paperWidth * scale)) + 'px'
        if (editorZoom === 'fit') onScale?.(Math.round(scale * 100))
      }
      host.style.height = Math.ceil((vertical ? pageCount * (height + gutter) - gutter : height) * scale) + 'px'
    }
    function fitMath() {
      fitFormulas(body, decorationsBox.clientHeight)
      layout()
    }
    fitMath()
    // layout writes the observed viewport height. Defer that write until the next frame.
    let pendingFrame = 0
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === stage) stageWidth = Math.floor(entry.contentRect.width)
      }
      cancelAnimationFrame(pendingFrame)
      pendingFrame = requestAnimationFrame(layout)
    })
    observer.observe(stage ?? host)
    observer.observe(body)
    if (!vertical) for (const child of body.children) observer.observe(child)
    document.fonts.addEventListener('loadingdone', fitMath)
    body.addEventListener('load', layout, true)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(pendingFrame)
      document.fonts.removeEventListener('loadingdone', fitMath)
      body.removeEventListener('load', layout, true)
    }
  }, [children, landscape, editorZoom, onScale])

  return <div ref={viewport} className={`paper-viewport${editorZoom === undefined ? '' : ' editor-paper-viewport'}`}
    onClick={onClear && (event => { if (!(event.target as Element).closest('.canvas-block')) onClear() })}>
    <article className={`worksheet-paper paged-paper ${material.page.orientation}`} style={paperStyle}
      aria-label={landscape ? 'A4, альбомная' : 'A4, книжная'}>
      <div className="paper-frames" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => <div className="paper-frame" key={i}>
          <span className="paper-page-number">
            {pageNumber && (count === 1 ? pageNumber : `${pageNumber} · лист ${i + 1} из ${count}`)}
          </span>
        </div>)}
      </div>
      <div className="paper-decorations">{decorations}</div>
      <div ref={flow} className="paper-flow">
        <h2 className="preview-title">{material.title}</h2>
        {meta && <p className="preview-meta">{meta}</p>}
        {children}
      </div>
    </article>
  </div>
}
