import type { Section } from './Sidebar'
import { Icon } from './Icon'

export function AppHeader({ section, search, onSearchChange }: { section: Section; search: string; onSearchChange: (value: string) => void }) {
  return (
    <header className="topbar">
      <div className="breadcrumb"><span>Рабочее пространство</span><Icon name="chevron" /><strong>{{ home: 'Главная', materials: 'Мои материалы', templates: 'Шаблоны', import: 'Импорт PDF', profile: 'Профиль' }[section]}</strong></div>
      <label className="search-box">
        <Icon name="search" />
        <input type="search" value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Найти формат…" aria-label="Найти формат материала" />
        <kbd>⌘ K</kbd>
      </label>
    </header>
  )
}
