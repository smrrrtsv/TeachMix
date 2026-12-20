import { useEffect, useState } from 'react'
import type { Material } from '../materials/activity'
import type { CoverUrls } from '../materials/covers'
import { Icon } from './Icon'
import { standardCover } from './formats'

export function MaterialCover({ type, path, urls, compact = false }: {
  type: Material['type']
  path?: string | null
  urls: CoverUrls
  compact?: boolean
}) {
  return <CoverImage key={path ?? ''} type={type} path={path} urls={urls} compact={compact}/>
}

function CoverImage({ type, path, urls, compact }: {
  type: Material['type']; path?: string | null; urls: CoverUrls; compact: boolean
}) {
  const [custom, setCustom] = useState('')
  const [failedStandard, setFailedStandard] = useState('')
  const [retry, setRetry] = useState('')

  useEffect(() => {
    if (!path) return
    let active = true
    void urls.get(path, retry).then(url => {
      if (active && url !== retry) setCustom(url)
    }).catch(() => {})
    return () => { active = false }
  }, [path, urls, retry])

  const standard = standardCover(type)
  return <span className={`catalog-cover catalog-cover--${type}${compact ? ' catalog-cover--compact' : ''}`} aria-hidden="true">
    {custom ? <img key={custom} src={custom} alt="" loading="lazy" decoding="async" onError={() => {
      setCustom('')
      if (!retry) setRetry(custom)
    }}/> : failedStandard === standard ? <Icon name="files"/> :
      <img src={standard} alt="" loading="lazy" decoding="async" onError={() => setFailedStandard(standard)}/>}
  </span>
}
