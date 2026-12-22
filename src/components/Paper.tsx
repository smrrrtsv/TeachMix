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
  const refresh = useRef<(zoom: Props['editorZoom'], reportScale: Props['onScale']) => void>(null)
  const [count, setCount] = useState(1)
  const landscape = material.page.orientation === 'landscape'
  const isEditor = editorZoom !== undefined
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
    const stage = isEditor ? host.parentElement : null
    const widthSource = stage ?? host
    let availableWidth = -1
    let zoom: Props['editorZoom']
    let reportScale: Props['onScale']
    let reportedPercent: number | undefined
    let lastScale: number | undefined
    let lastPageCount: number | undefined

    function measureWidth() {
      const { paddingLeft, paddingRight } = getComputedStyle(widthSource)
      return Math.max(0, Math.floor(widthSource.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)))
    }

    function layout() {
      availableWidth = measureWidth()
      const size = getComputedStyle(frame)
      const width = parseFloat(size.width)
      const height = parseFloat(size.height)
      const gap = parseFloat(getComputedStyle(body).rowGap)
      const gutter = parseFloat(getComputedStyle(paper).getPropertyValue('--gap'))
      const pages = vertical ? Math.round((body.offsetHeight + gap) / (height + gutter))
        : Math.round((body.scrollWidth + gap) / (width + gutter))
      const pageCount = Math.max(1, pages)
      const paperWidth = vertical ? width : pageCount * (width + gutter) - gutter
      const fitScale = availableWidth / width
      const scale = typeof zoom === 'number' ? zoom / 100 : stage ? fitScale : Math.min(1, fitScale)
      if (pageCount !== lastPageCount) {
        lastPageCount = pageCount
        setCount(pageCount)
      }
      if (scale !== lastScale) {
        lastScale = scale
        paper.style.transform = `scale(${scale})`
      }
      if (stage) {
        const hostWidth = (zoom === 'fit' && (vertical || pageCount === 1)
          ? availableWidth : Math.ceil(paperWidth * scale)) + 'px'
        if (host.style.width !== hostWidth) host.style.width = hostWidth
        // Keep the first sheet centered independently of horizontal continuation pages.
        if (!vertical) {
          const margin = Math.max(0, (availableWidth - Math.ceil(width * scale)) / 2) + 'px'
          if (host.style.marginInlineStart !== margin) host.style.marginInlineStart = margin
        }
        const percent = Math.round(scale * 100)
        if (zoom === 'fit' && percent !== reportedPercent) {
          reportedPercent = percent
          reportScale?.(percent)
        }
      }
      const hostHeight = Math.ceil((vertical ? pageCount * (height + gutter) - gutter : height) * scale) + 'px'
      if (host.style.height !== hostHeight) host.style.height = hostHeight
    }
    function fitMath() {
      fitFormulas(body, decorationsBox.clientHeight)
      layout()
    }
    let pendingFrame = 0
    function scheduleLayout() {
      if (pendingFrame) return
      pendingFrame = requestAnimationFrame(() => {
        pendingFrame = 0
        layout()
      })
    }
    const observer = new ResizeObserver(entries => {
      // The stage and preview viewport only contribute their width to layout.
      if (entries.some(entry => entry.target !== widthSource) || measureWidth() !== availableWidth) scheduleLayout()
    })
    observer.observe(widthSource)
    observer.observe(body)
    const observedChildren = new Set<Element>()
    refresh.current = (nextZoom, nextReportScale) => {
      if (nextZoom !== zoom || nextReportScale !== reportScale) reportedPercent = undefined
      zoom = nextZoom
      reportScale = nextReportScale
      // Horizontal columns keep a fixed height even as blocks grow or shrink.
      if (!vertical) {
        for (const child of observedChildren) {
          if (child.parentElement === body) continue
          observer.unobserve(child)
          observedChildren.delete(child)
        }
        for (const child of body.children) {
          if (observedChildren.has(child)) continue
          observer.observe(child)
          observedChildren.add(child)
        }
      }
      cancelAnimationFrame(pendingFrame)
      pendingFrame = 0
      fitMath()
    }
    document.fonts.addEventListener('loadingdone', fitMath)
    body.addEventListener('load', scheduleLayout, true)
    return () => {
      refresh.current = null
      observer.disconnect()
      cancelAnimationFrame(pendingFrame)
      document.fonts.removeEventListener('loadingdone', fitMath)
      body.removeEventListener('load', scheduleLayout, true)
    }
  }, [isEditor])

  useLayoutEffect(() => {
    refresh.current?.(editorZoom, onScale)
  }, [children, material.title, meta, material.typography, landscape, editorZoom, onScale])

  return <div ref={viewport} className={`paper-viewport${isEditor ? ' editor-paper-viewport' : ''}`}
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
