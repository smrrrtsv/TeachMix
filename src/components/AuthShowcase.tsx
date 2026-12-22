import { isCardSet } from '../materials/cards'
import { templates } from '../materials/templates'
import { FormulaText, FormulaView } from './Formula'

const worksheet = templates.find(material => material.type === 'worksheet' && material.topic === 'Действия с дробями')
const formula = worksheet?.type === 'worksheet' && worksheet.pages[0]?.blocks.find(block => block.kind === 'formula')
const deck = templates.find(material => material.type === 'cards' && material.topic === 'В городе')
const [front, back] = deck?.type === 'cards' && isCardSet(deck)
  ? [deck.items[0]?.front.blocks[0], deck.items[0]?.back.blocks[0]]
  : []

export function AuthShowcase({ variant }: { variant: 'login' | 'register' }) {
  const registering = variant === 'register'

  return <figure className="auth-feature" data-variant={variant}>
    <figcaption>{registering ? 'Шаблоны для уроков' : 'Редактор TeachMix'}</figcaption>
    <div className="auth-specimens">
      <img
        className="auth-editor-frame"
        src={`${import.meta.env.BASE_URL}images/teachmix/editor-fractions.webp`}
        width={1280}
        height={720}
        alt="Рабочий лист «Действия с дробями» в редакторе TeachMix"
      />
      {worksheet && formula && <div className="auth-sample-sheet">
        <small>{worksheet.subject}</small>
        <strong>{worksheet.topic}</strong>
        <FormulaView latex={formula.content}/>
        <span className="auth-sample-grid" aria-hidden="true"/>
      </div>}
      {deck && front && <div className="auth-sample-deck">
        <small>{deck.subject}</small>
        <strong><FormulaText block={front}/></strong>
        {registering && back && <span><FormulaText block={back}/></span>}
      </div>}
    </div>
  </figure>
}
