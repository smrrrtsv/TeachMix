import { Modal } from './Modal'
import { Icon } from './Icon'
import { formats } from './formats'
import './FormatPicker.css'

export function FormatPicker({ onClose, onSelect }: { onClose: () => void; onSelect: (type: typeof formats[number]["id"]) => void }) {
  return (
    <Modal className="format-dialog" titleId="dialog-title" descriptionId="dialog-description" onClose={onClose} closeLabel="Закрыть выбор формата">
        <span className="dialog-icon"><Icon name="sparkle"/></span><span className="section-kicker">ПЕРВЫЙ ШАГ</span><h2 id="dialog-title">Что будем создавать?</h2><p id="dialog-description">Выберите формат, который подойдёт вашему уроку.</p>
        <div className="dialog-options">{formats.map((format) => {
          const icon = format.illustration === 'worksheet' ? 'files' : format.illustration === 'cards' ? 'grid' : format.illustration === 'quiz' ? 'book' : 'sparkle'
          return (
            <button key={format.id} type="button" className="dialog-option dialog-option-available" onClick={() => onSelect(format.id)}>
              <span className={`dialog-option-icon ${format.color}`}><Icon name={icon}/></span>
              <span className="dialog-option-copy"><strong>{format.title}</strong><small>{format.description}</small></span>
              <span className="choose-format-button">Создать<Icon name="arrow"/></span>
            </button>
          )
        })}</div>
      </Modal>
  )
}
