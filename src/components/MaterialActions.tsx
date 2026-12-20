import { useId, useRef } from 'react'
import { Icon } from './Icon'

export type MaterialAction = { label: string; select: () => void; danger?: boolean }

export function MaterialActions({ title, actions, disabled }: {
  title: string
  actions: MaterialAction[]
  disabled: boolean
}) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  return <>
    <button ref={trigger} type="button" className="secondary-button catalog-more" popoverTarget={id}
      disabled={disabled} aria-label={`Действия с материалом «${title}»`}>
      <Icon name="more"/>
    </button>
    <div className="catalog-actions" popover="auto" id={id} ref={panel} role="group"
      aria-label="Действия с материалом"
      onToggle={event => {
        if (event.currentTarget.matches(':popover-open')) event.currentTarget.querySelector('button')?.focus()
      }}>
      {actions.map(action => <button key={action.label} type="button" className={action.danger ? 'catalog-danger' : undefined}
        onClick={() => { panel.current?.hidePopover(); trigger.current?.focus(); action.select() }}>
        {action.danger && <Icon name="trash"/>}{action.label}
      </button>)}
    </div>
  </>
}
