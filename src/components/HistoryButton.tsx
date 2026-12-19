import { useId, useState } from 'react'
import { Icon } from './Icon'

type Props = { redo?: boolean; disabled: boolean; onClick: () => void }

export function HistoryButton({ redo = false, disabled, onClick }: Props) {
  const id = useId()
  const [dismissed, setDismissed] = useState(false)
  const label = redo ? 'Повторить действие' : 'Отменить действие'
  const shortcut = redo ? 'Ctrl/⌘ + Shift + Z, Ctrl + Y' : 'Ctrl/⌘ + Z'

  return <span className="history-control" onMouseEnter={() => setDismissed(false)}>
    <button type="button" className="editor-secondary history-button" aria-label={label}
      aria-describedby={id} disabled={disabled} onClick={onClick}
      onFocus={() => setDismissed(false)}
      onKeyDown={event => { if (event.key === 'Escape') setDismissed(true) }}>
      <Icon name="arrow" style={{ transform: redo ? undefined : 'rotate(180deg)' }}/>
    </button>
    <span role="tooltip" id={id} hidden={dismissed}>{label} ({shortcut})</span>
  </span>
}
