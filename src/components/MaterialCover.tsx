import { useState } from 'react'
import type { Material } from '../materials/activity'
import { Icon } from './Icon'
import { standardCover } from './formats'

export function MaterialCover({ type }: { type: Material['type'] }) {
  const src = standardCover(type)
  const [failedSrc, setFailedSrc] = useState('')

  return <div className={`catalog-cover catalog-cover--${type}`} aria-hidden="true">
    {failedSrc === src ? <Icon name="files"/> :
      <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailedSrc(src)}/>}
  </div>
}
