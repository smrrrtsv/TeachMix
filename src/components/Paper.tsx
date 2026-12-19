import { fitFormulas } from '../pdf/printWorksheet'
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { WorksheetMaterial } from '../materials/types'
import './Paper.css'

type Props = {
  material: WorksheetMaterial
  style: CSSProperties
  children: ReactNode
  decorations: ReactNode
  pageNumber?: number
  onClear?: () => void
}

export function Paper({ material, style, children, decorations, pageNumber, onClear }: Props) {
  const viewport = useRef<HTMLDivElement>(null)
  const flow = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(1)
  const landscape = material.page.orientation === 'landscape'
  const meta = [material.subject, material.topic, material.audience].filter(Boolean).join(' · ')

  useLayoutEffect(() => {
    const host = viewport.current!
    const body = flow.current!
    if (host.closest('.worksheet-print')) return
    const paper = body.parentElement!
    const decorationsBox = paper.querySelector<HTMLElement>('.paper-decorations')!
    const frame = paper.querySelector<HTMLElement>('.paper-frame')!
    const vertical = CSS.supports('column-wrap: wrap')
    function layout() {
      const size = getComputedStyle(frame)
      const width = parseFloat(size.width)
      const height = parseFloat(size.height)
      const scale = Math.min(1, host.clientWidth / width)
      paper.style.transform = `scale(${scale})`
      const gap = parseFloat(getComputedStyle(body).rowGap)
      const gutter = parseFloat(getComputedStyle(paper).getPropertyValue('--gap'))
      const pages = vertical ? Math.round((body.offsetHeight + gap) / (height + gutter))
        : Math.round((body.scrollWidth + gap) / (width + gutter))
      setCount(Math.max(1, pages))
      host.style.height = Math.ceil((vertical ? body.offsetHeight + gap - gutter : height) * scale) + 'px'
    }
    function fitMath() {
      fitFormulas(body, decorationsBox.clientHeight)
      layout()
    }
    fitMath()
    // layout writes the observed viewport height. Defer that write until the next frame.
    let pendingFrame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(pendingFrame)
      pendingFrame = requestAnimationFrame(layout)
    })
    observer.observe(host)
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
  }, [children, landscape])

  return <div ref={viewport} className="paper-viewport">
    <article className={`worksheet-paper paged-paper ${material.page.orientation}`} style={style}
      aria-label={landscape ? 'A4, альбомная' : 'A4, книжная'}
      onClick={e => { if (!(e.target as Element).closest('.canvas-block')) onClear?.() }}>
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
