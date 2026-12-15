import { Icon } from './Icon'

export function AppHeader({ search, onSearchChange }: { search: string; onSearchChange: (value: string) => void }) {
  return (
    <header className="topbar">
      <div className="breadcrumb"><span>Рабочее пространство</span><Icon name="chevron" /><strong>Главная</strong></div>
      <label className="search-box">
        <Icon name="search" />
        <input type="search" value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Найти формат…" aria-label="Найти формат материала" />
        <kbd>⌘ K</kbd>
      </label>
    </header>
  )
}
