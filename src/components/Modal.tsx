import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

type Props = {
  className: string
  titleId: string
  descriptionId?: string
  closeLabel: string
  onClose: () => void
  children: ReactNode
}

export function Modal({ className, titleId, descriptionId, closeLabel, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return <dialog ref={ref} className={className} aria-labelledby={titleId}
    aria-describedby={descriptionId} onCancel={onClose}
    onMouseDown={event => {
      if (event.target !== event.currentTarget) return
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose()
    }}>
    <button type="button" className="dialog-close" onClick={onClose} aria-label={closeLabel}><Icon name="close"/></button>
    {children}
  </dialog>
}
