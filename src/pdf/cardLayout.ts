export const cardGeometry = { width: 91, height: 87, gap: 8, margin: 10, columns: 2, rows: 3 }

export function fitCardFace(area: HTMLElement) {
  const height = area.clientHeight
  if (height <= 1) return
  const content = area.firstElementChild as HTMLElement
  content.style.zoom = '1'
  const formulas = [...content.querySelectorAll<HTMLElement>('.formula-view')]
  for (const formula of formulas) formula.style.zoom = ''
  const formulaWidths = formulas.map(formula => formula.offsetWidth + 2)

  function measure(zoom: number) {
    // Zoom reflows the blocks at full card width instead of shrinking a narrow text column.
    content.style.zoom = String(zoom)
    const width = content.clientWidth
    formulas.forEach((formula, index) => {
      formula.style.zoom = String(Math.min(1, width / formulaWidths[index]))
    })
    return content.scrollHeight * zoom
  }

  let zoom = 1
  let usedHeight = measure(zoom)
  if (usedHeight > height - 1) {
    let low = (height - 1) / usedHeight
    let high = 1
    for (let attempt = 0; attempt < 8; attempt++) {
      const midpoint = (low + high) / 2
      if (measure(midpoint) > height - 1) high = midpoint
      else low = midpoint
    }
    zoom = low
    usedHeight = measure(zoom)
  }

  const vertical = area.dataset.vertical === 'end' ? 1 : area.dataset.vertical === 'start' ? 0 : .5
  content.style.top = `${Math.max(0, height - usedHeight) * vertical / zoom}px`
}
