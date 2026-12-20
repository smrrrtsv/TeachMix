import { useCallback, useEffect, useState } from 'react'
import { listLibrary, type Publication } from './library'

const emptyLibrary = { publications: new Map<string, Publication>(), favorites: new Set<string>() }
export type LibraryStatus = 'idle' | 'loading' | 'ready' | 'error'

export function useLibrary(owner: string, needed: boolean) {
  const [data, setData] = useState(emptyLibrary)
  const [response, setResponse] = useState<{ version: number; status: 'ready' | 'error' }>()
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => {
    setVersion(value => value + 1)
  }, [])

  useEffect(() => {
    if (!needed) return
    const request = new AbortController()
    void listLibrary(owner, request.signal).then(data => {
      if (request.signal.aborted) return
      setData(data)
      setResponse({ version, status: 'ready' })
    }).catch(() => { if (!request.signal.aborted) setResponse({ version, status: 'error' }) })
    return () => request.abort()
  }, [owner, needed, version])

  const status: LibraryStatus = !needed ? 'idle' : response?.version === version ? response.status : 'loading'
  return { ...data, status, refresh, setData }
}
