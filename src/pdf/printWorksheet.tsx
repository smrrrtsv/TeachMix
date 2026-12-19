import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { ReactNode } from 'react'
import type { WorksheetMaterial } from '../materials/types'
import './printWorksheet.css'

export async function printWorksheet(page: WorksheetMaterial['page'], preview: ReactNode) {
  const host = document.createElement('div')
  host.className = 'worksheet-print'
  document.body.append(host)
  const root = createRoot(host)

  try {
    // Mount a snapshot so the editor and its focus/history stay intact.
    flushSync(() => root.render(<>
      <style>{`@media print { @page { size: A4 ${page.orientation === 'landscape' ? 'landscape' : 'portrait'}; margin: 12mm; } }`}</style>
      {preview}
    </>))

    // MathLive markup is synchronous. Layout triggers loading of its local fonts.
    const paper = host.querySelector<HTMLElement>('.worksheet-paper')!
    paper.getBoundingClientRect()
    const style = getComputedStyle(paper)
    host.style.setProperty('--ws-page-bg', style.backgroundColor)
    // Reserve room for page and block padding around tall expressions.
    const maxFormulaHeight = parseFloat(style.minHeight) - 80
    await Promise.all([
      document.fonts.ready,
      ...Array.from(host.querySelectorAll('img'), image => image.decode()),
    ])

    for (const formula of host.querySelectorAll<HTMLElement>('.formula-view')) {
      const width = formula.parentElement!.clientWidth
      const bounds = formula.getBoundingClientRect()
      const scale = Math.min((width - 2) / bounds.width, maxFormulaHeight / bounds.height)
      if (scale > 0 && scale < 1) formula.style.zoom = String(scale)
    }

    window.print()
  } finally {
    root.unmount()
    host.remove()
  }
}
