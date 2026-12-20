import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

type Props = {
  className: string
  titleId: string
  descriptionId?: string
  closeLabel: string
  onClose: () => void
  dismissible?: boolean
  children: ReactNode
}

export function Modal({ className, titleId, descriptionId, closeLabel, onClose, dismissible = true, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return <dialog ref={ref} className={className} aria-labelledby={titleId}
    aria-describedby={descriptionId} onCancel={event => {
      if (dismissible) onClose()
      else event.preventDefault()
    }}
    onMouseDown={event => {
      if (!dismissible || event.target !== event.currentTarget) return
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose()
    }}>
    <button type="button" className="dialog-close" onClick={onClose} disabled={!dismissible} aria-label={closeLabel}><Icon name="close"/></button>
    {children}
  </dialog>
}
