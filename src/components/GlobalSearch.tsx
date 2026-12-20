import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { Material } from '../materials/activity'
import type { CoverUrls } from '../materials/covers'
import type { Publication } from '../materials/library'
import { matchSearch, normalizeSearch, searchEntries, searchGroups, type SearchTarget } from '../materials/search'
import type { LibraryStatus } from '../materials/useLibrary'
import { Icon } from './Icon'
import { MaterialCover } from './MaterialCover'
import './GlobalSearch.css'

const groups = Object.entries(searchGroups)
const batchSize = 6

type Props = {
  materials: Material[]
  covers: ReadonlyMap<string, string>
  coverUrls: CoverUrls
  publications: ReadonlyMap<string, Publication>
  favorites: ReadonlySet<string>
  libraryStatus: LibraryStatus
  materialsLoading: boolean
  materialsFailed: boolean
  onLoadLibrary: () => void
  onRetry: () => void
  onSelect: (target: SearchTarget) => void
}

export function GlobalSearch({ materials, covers, coverUrls, publications, favorites, libraryStatus,
  materialsLoading, materialsFailed, onLoadLibrary, onRetry, onSelect }: Props) {
  const [value, setValue] = useState('')
  const [open, setOpen] = useState(false)
  const [activeKey, setActiveKey] = useState('')
  const [limit, setLimit] = useState(batchSize)
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const panelId = useId()
  const query = normalizeSearch(value)
  const ready = !materialsLoading && !materialsFailed && libraryStatus === 'ready'
  const failed = !materialsLoading && libraryStatus !== 'loading' && (materialsFailed || libraryStatus === 'error')
  const entries = useMemo(() => searchEntries(materials, covers, publications, favorites),
    [materials, covers, publications, favorites])
  const matches = useMemo(() => ready ? matchSearch(entries, query) : [], [ready, entries, query])
  const visibleGroups = groups.map(([group, label]) => ({
    group, label, entries: matches.filter(entry => entry.target.group === group).slice(0, limit),
  })).filter(group => group.entries.length)
  const visible = visibleGroups.flatMap(group => group.entries)
  const active = visible.find(entry => entry.key === activeKey)
  const hasMore = matches.length > visible.length
  const listOpen = open && visible.length > 0
  const optionId = (key: string) => panelId + '-' + key

  useEffect(() => {
    if (!open || !query || libraryStatus !== 'idle') return
    const timer = window.setTimeout(onLoadLibrary, 275)
    return () => window.clearTimeout(timer)
  }, [open, query, libraryStatus, onLoadLibrary])

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey
        || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k'
        || document.querySelector('dialog:modal')) return
      event.preventDefault()
      input.current?.focus()
      input.current?.select()
      setOpen(true)
    }
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', shortcut)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', shortcut)
      document.removeEventListener('pointerdown', outside)
    }
  }, [])

  function change(text: string) {
    setValue(text)
    setLimit(batchSize)
    setActiveKey('')
    setOpen(true)
  }
  function choose(target: SearchTarget) {
    input.current?.focus()
    change('')
    setOpen(false)
    onSelect(target)
  }

  return <div className="global-search" role="search" aria-label="Глобальный поиск" ref={root}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.defaultPrevented || !open || event.key !== 'Escape') return
      event.preventDefault()
      input.current?.focus()
      setOpen(false)
      setActiveKey('')
    }}>
    <div className="search-box global-search-field">
      <Icon name="search"/>
      <input ref={input} role="combobox" aria-label="Найти материал" aria-keyshortcuts="Control+k Meta+k"
        aria-autocomplete="list" aria-expanded={listOpen} aria-controls={listOpen ? panelId : undefined}
        aria-activedescendant={listOpen && active ? optionId(active.key) : undefined}
        placeholder="Найти материал..." value={value}
        onFocus={() => { if (query) setOpen(true) }} onClick={() => setOpen(true)} onChange={event => change(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (!query) return
            event.preventDefault()
            setOpen(true)
            if (!visible.length) return
            const index = visible.findIndex(entry => entry.key === activeKey)
            const next = event.key === 'ArrowDown'
              ? (index + 1) % visible.length
              : (index <= 0 ? visible.length - 1 : index - 1)
            const key = visible[next].key
            setActiveKey(key)
            requestAnimationFrame(() => document.getElementById(optionId(key))?.scrollIntoView({ block: 'nearest' }))
          } else if (event.key === 'Enter' && listOpen && active) {
            event.preventDefault()
            choose(active.target)
          }
        }}/>
      {value ? <button className="global-search-clear" type="button" aria-label="Очистить запрос" onClick={() => {
        input.current?.focus()
        change('')
      }}><Icon name="close"/></button> : <kbd aria-hidden="true">Ctrl+K</kbd>}
    </div>
    {open && <div className="global-search-panel">
      {!query ? <p role="status">Введите название или другие сведения о материале.</p>
        : failed ? <div className="global-search-error">
          <p role="alert">Не удалось загрузить данные для поиска.</p>
          <button className="text-button" type="button" onClick={() => { input.current?.focus(); onRetry() }}>Повторить</button>
        </div>
        : !ready ? <p role="status">Загружаем данные для поиска…</p>
        : !matches.length ? <p role="status">Ничего не найдено.</p>
        : <>
          <div id={panelId} role="listbox" aria-label="Результаты поиска">
            {visibleGroups.map(group => <div key={group.group} role="group" aria-labelledby={panelId + group.group}>
              <div id={panelId + group.group} className="global-search-heading">{group.label}</div>
              {group.entries.map(entry => <div id={optionId(entry.key)} key={entry.key} role="option"
                aria-label={[entry.title, entry.details, entry.favorite && 'В избранном',
                  entry.target.group === 'own' ? 'Открыть редактор' : 'Предпросмотр'].filter(Boolean).join(', ')}
                aria-selected={active?.key === entry.key} className="global-search-option"
                onMouseDown={event => event.preventDefault()} onClick={() => choose(entry.target)}>
                <MaterialCover type={entry.type} path={entry.path} urls={coverUrls} compact/>
                <span className="global-search-details">
                  <strong title={entry.title}>{entry.title}</strong>
                  <small title={entry.details}>{entry.details}</small>
                </span>
                {entry.favorite && <span className="global-search-star" role="img" aria-label="В избранном" title="В избранном"><Icon name="star"/></span>}
                <Icon name="arrow"/>
              </div>)}
            </div>)}
          </div>
          {hasMore && <button className="text-button global-search-more" type="button" onClick={() => {
            input.current?.focus()
            setLimit(current => current + batchSize)
          }}>Показать ещё ({matches.length - visible.length})</button>}
        </>}
    </div>}
  </div>
}
