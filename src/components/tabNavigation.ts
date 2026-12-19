import type { KeyboardEvent } from 'react'

export function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
  const current = tabs.indexOf(event.target as HTMLButtonElement)
  if (current < 0) return
  let next: number
  switch (event.key) {
    case 'Home': next = 0; break
    case 'End': next = tabs.length - 1; break
    case 'ArrowLeft': next = (current + tabs.length - 1) % tabs.length; break
    case 'ArrowRight': next = (current + 1) % tabs.length; break
    default: return
  }
  event.preventDefault()
  tabs[next].focus()
  tabs[next].click()
}
