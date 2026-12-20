import { standardCover, type Format } from './formats'

export function FormatCard({ format, onSelect }: { format: Format; onSelect: (format: Format) => void }) {
  return (
    <button type="button" className="format-card" onClick={() => onSelect(format)}>
      <img className="format-image" src={standardCover(format.id)} alt="" />
      <span className="format-title">{format.title}</span>
      <span className="format-description">{format.description}</span>
    </button>
  )
}
