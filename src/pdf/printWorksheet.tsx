import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { ReactNode } from 'react'
import type { WorksheetMaterial } from '../materials/types'
import './printWorksheet.css'

export function fitFormulas(container: HTMLElement, availableHeight: number) {
  for (const formula of container.querySelectorAll<HTMLElement>('.formula-view')) {
    const width = formula.closest('p, h2, div, article')!.clientWidth
    const naturalWidth = formula.offsetWidth
    const naturalHeight = formula.offsetHeight
    const scale = Math.min(1, (width - 2) / naturalWidth, (availableHeight - 80) / naturalHeight)
    const previousScale = Number(formula.style.zoom || 1)
    const sizeChange = Math.abs(scale - previousScale) * Math.max(naturalWidth, naturalHeight)
    // Zoom can change rounded layout measurements by a fraction of a rendered pixel.
    if (scale > 0 && scale !== previousScale && (scale === 1 || sizeChange > 1)) formula.style.zoom = String(scale)
  }
}

function pdfTitle(title: string, fallback: string) {
  const clean = title.replace(/[<>:"/\\|?*]|\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ').trim().replace(/\.pdf$/i, '')
  const stem = [...clean].slice(0, 100).join('').replace(/[. ]+$/, '')
  if (!stem) return fallback
  return /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(stem) ? '_' + stem : stem
}

export async function printWorksheet(page: WorksheetMaterial['page'], title: string, preview: ReactNode, fallbackTitle: string, marginMm = 12) {
  const landscape = page.orientation === 'landscape'
  return printSnapshot(page, title, preview, fallbackTitle, marginMm, host => {
    const paper = host.querySelector<HTMLElement>('.worksheet-paper')!
    host.style.setProperty('--ws-page-bg', getComputedStyle(paper).backgroundColor)
    fitFormulas(host, ((landscape ? 210 : 297) - 2 * marginMm) * 96 / 25.4)
  })
}

export async function printSnapshot(
  page: WorksheetMaterial['page'], title: string, preview: ReactNode, fallbackTitle: string, marginMm: number,
  prepare: (host: HTMLElement) => void,
) {
  const host = document.createElement('div')
  host.className = 'worksheet-print'
  const landscape = page.orientation === 'landscape'
  host.style.width = (landscape ? 297 : 210) - 2 * marginMm + 'mm'
  document.body.append(host)
  const root = createRoot(host)

  try {
    // Mount a snapshot so the editor and its focus/history stay intact.
    // Empty margin boxes suppress Chromium's generated headers and footers
    // while keeping the page margins on automatic continuation pages.
    flushSync(() => root.render(<>
      <style>{`@media print { @page {
        size: A4 ${landscape ? 'landscape' : 'portrait'};
        margin: ${marginMm}mm;
        @top-center { content: ""; }
        @bottom-center { content: ""; }
      } }`}</style>
      {preview}
    </>))

    // MathLive markup is synchronous. Layout triggers loading of its local fonts.
    host.getBoundingClientRect()
    await Promise.all([
      document.fonts.ready,
      ...Array.from(host.querySelectorAll('img'), image => image.decode()),
    ])

    prepare(host)
    // Keep the title and snapshot alive until the dialog is closed, including cancel.
    const originalTitle = document.title
    const printEvents = new AbortController()
    try {
      const closed = new Promise<void>(resolve => {
        window.addEventListener('afterprint', () => resolve(), { once: true, signal: printEvents.signal })
      })
      document.title = pdfTitle(title, fallbackTitle)
      window.print()
      await closed
    } finally {
      printEvents.abort()
      document.title = originalTitle
    }
  } finally {
    root.unmount()
    host.remove()
  }
}
