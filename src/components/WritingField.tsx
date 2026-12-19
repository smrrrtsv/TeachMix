import { useState } from 'react'
import type { MaterialBlock } from '../materials/types'

export function WritingField({ block }: { block: MaterialBlock }) {
  const grid = block.kind === 'grid-field'
  const spacing = Math.max(2, Math.min(30, block.spacingMm ?? (grid ? 5 : 8)))
  const rows = Math.max(1, Math.min(200, block.rows ?? 8))
  const step = spacing * 96 / 25.4
  const stroke = (block.lineWidthMm ?? 0.2) * 96 / 25.4
  // Each row is a separate printable vector drawing, so breaks fall between rows.
  const columns = grid ? Array.from({ length: Math.ceil(263 / spacing) }, (_, i) =>
    `M${stroke / 2 + i * step} 0v${step}`).join('') : ''
  return <>
    {!block.hideTitle && block.title && <p className="canvas-question">{block.title}</p>}
    {Array.from({ length: rows }, (_, i) => (
      <svg key={i} width="100%" style={grid ? { width: `round(down, 100%, ${spacing}mm)` } : undefined} height={spacing + 'mm'} stroke={block.lineColor ?? '#a6c5de'}
        strokeWidth={stroke} aria-hidden="true">
        {grid && <path d={columns} />}
        {grid && <line x2="100%" strokeWidth={i ? stroke : stroke * 2} />}
        {grid && <line x1="100%" x2="100%" y2="100%" strokeWidth={stroke * 2} />}
        <line x2="100%" y1="100%" y2="100%" strokeWidth={grid && i + 1 < rows ? stroke : stroke * 2} />
      </svg>
    ))}
  </>
}

function SizeInput({ value, min, max, step = 1, change }: {
  value: number; min: number; max: number; step?: number; change: (value: number) => void
}) {
  // Allow an empty field or the first digit of a two-digit size while typing.
  const [draft, setDraft] = useState<string>()
  return <input type="number" min={min} max={max} step={step} value={draft ?? value}
    onChange={e => {
      setDraft(e.target.value)
      if (e.target.validity.valid && e.target.value) change(e.target.valueAsNumber)
    }}
    onBlur={() => setDraft(undefined)} />
}

export function WritingSettings({ block, set }: {
  block: MaterialBlock
  set: (updates: Partial<MaterialBlock>) => void
}) {
  const grid = block.kind === 'grid-field'
  return <>
    <label><input type="checkbox" role="switch" checked={!!block.hideTitle}
      onChange={e => set({ hideTitle: e.target.checked })} /> Скрыть заголовок</label>
    <label className="field-label">Количество строк
      <SizeInput min={1} max={200} value={block.rows ?? 8} change={rows => set({ rows })} />
    </label>
    <label className="field-label">{grid ? 'Размер клетки' : 'Расстояние между линиями'}, мм
      <SizeInput min={2} max={30} step={0.5} value={block.spacingMm ?? (grid ? 5 : 8)}
        change={spacingMm => set({ spacingMm })} />
    </label>
    <label className="field-label">Цвет линий
      <input type="color" value={block.lineColor ?? '#a6c5de'}
        onChange={e => set({ lineColor: e.target.value })} />
    </label>
    <label className="field-label">Толщина линий, мм
      <select value={block.lineWidthMm ?? 0.2} onChange={e => set({ lineWidthMm: Number(e.target.value) })}>
        {[0.1, 0.15, 0.2, 0.3, 0.4, 0.5].map(n => <option value={n} key={n}>{n.toLocaleString('ru')}</option>)}
      </select>
    </label>
  </>
}
