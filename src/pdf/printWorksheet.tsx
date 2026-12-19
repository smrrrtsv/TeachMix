import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { ReactNode } from 'react'
import type { WorksheetMaterial } from '../materials/types'
import './printWorksheet.css'

export function fitFormulas(container: HTMLElement, availableHeight: number) {
  for (const formula of container.querySelectorAll<HTMLElement>('.formula-view')) {
    const width = formula.closest('p, div, article')!.clientWidth
    const scale = Math.min(1, (width - 2) / formula.offsetWidth, (availableHeight - 80) / formula.offsetHeight)
    if (scale > 0) formula.style.zoom = String(scale)
  }
}

export async function printWorksheet(page: WorksheetMaterial['page'], preview: ReactNode, marginMm = 12) {
  const host = document.createElement('div')
  host.className = 'worksheet-print'
  const landscape = page.orientation === 'landscape'
  host.style.width = (landscape ? 297 : 210) - 2 * marginMm + 'mm'
  document.body.append(host)
  const root = createRoot(host)

  try {
    // Mount a snapshot so the editor and its focus/history stay intact.
    flushSync(() => root.render(<>
      <style>{`@media print { @page { size: A4 ${page.orientation === 'landscape' ? 'landscape' : 'portrait'}; margin: ${marginMm}mm; } }`}</style>
      {preview}
    </>))

    // MathLive markup is synchronous. Layout triggers loading of its local fonts.
    const paper = host.querySelector<HTMLElement>('.worksheet-paper')!
    paper.getBoundingClientRect()
    host.style.setProperty('--ws-page-bg', getComputedStyle(paper).backgroundColor)
    await Promise.all([
      document.fonts.ready,
      ...Array.from(host.querySelectorAll('img'), image => image.decode()),
    ])

    fitFormulas(host, ((landscape ? 210 : 297) - 2 * marginMm) * 96 / 25.4)
    window.print()
  } finally {
    root.unmount()
    host.remove()
  }
}
