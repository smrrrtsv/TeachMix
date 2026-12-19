import { useState } from 'react'

const limit = 50
const typingPause = 800

export function useHistory<T>(initial: T) {
  const [history, setHistory] = useState({
    states: [initial], index: 0, group: null as number | null, time: 0,
  })

  function update(updater: (value: T) => T, group: number | null = null) {
    const time = Date.now()
    setHistory(previous => {
      const { states, index } = previous
      const next = updater(states[index])
      if (next === states[index]) return previous
      const merge = group !== null && group === previous.group && time - previous.time < typingPause
      const kept = states.slice(0, merge ? index : index + 1)
      const result = [...kept, next].slice(-limit)
      return { states: result, index: result.length - 1, group, time }
    })
  }

  function move(direction: -1 | 1) {
    setHistory(previous => {
      const index = previous.index + direction
      if (index < 0 || index >= previous.states.length) return previous
      return { ...previous, index, group: null }
    })
  }

  return {
    value: history.states[history.index],
    canUndo: history.index > 0,
    canRedo: history.index < history.states.length - 1,
    update, undo: () => move(-1), redo: () => move(1),
  }
}
