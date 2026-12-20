import { Icon } from './Icon'
import type { Format } from './formats'

export function Illustration({ type }: { type: Format['illustration'] }) {
  if (type === 'worksheet') return <div className="paper-art"><span className="paper-line wide"/><span className="paper-line"/><span className="paper-line short"/><div className="paper-check">✓</div><span className="paper-line"/></div>
  if (type === 'cards') return <div className="cards-art"><div className="mini-card back"/><div className="mini-card middle"><span/><span/></div><div className="mini-card front"><b>А</b><span/></div></div>
  if (type === 'quiz') return <div className="quiz-art"><span className="quiz-number">?</span><i>✓</i><i>✓</i><i/></div>
  return <div className="interactive-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit-core"><Icon name="sparkle"/></div><span className="orbit-dot dot-one"/><span className="orbit-dot dot-two"/></div>
}

const formatImages: Record<Format['id'], string> = {
  worksheet: 'format-worksheet.webp',
  cards: 'format-flashcards.webp',
  quiz: 'format-quiz.webp',
  interactive: 'format-trainer.webp',
}

export function FormatCard({ format, onSelect }: { format: Format; onSelect: (format: Format) => void }) {
  return (
    <button type="button" className="format-card" onClick={() => onSelect(format)}>
      <img className="format-image" src={`${import.meta.env.BASE_URL}images/teachmix/${formatImages[format.id]}`} alt="" />
      <span className="format-title">{format.title}</span>
      <span className="format-description">{format.description}</span>
    </button>
  )
}
