import type { Section } from './Sidebar'
import { Icon } from './Icon'

export function AppHeader({ section, search, onSearchChange }: { section: Section; search: string; onSearchChange: (value: string) => void }) {
  const prompt = section === 'home' ? 'Найти формат…' : section === 'library' || section === 'favorites'
    ? 'Название, предмет, автор…' : 'Название или предмет…'
  return (
    <header className="topbar">
      <div className="breadcrumb"><span>Рабочее пространство</span><Icon name="chevron" /><strong>{{ home: 'Главная', materials: 'Мои материалы', favorites: 'Избранное', library: 'Общая библиотека', templates: 'Шаблоны', import: 'Импорт PDF', profile: 'Профиль' }[section]}</strong></div>
      <label className="search-box">
        <Icon name="search" />
        <input type="search" value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder={prompt} aria-label={prompt} />
        {section === 'home' && <kbd>⌘ K</kbd>}
      </label>
    </header>
  )
}
