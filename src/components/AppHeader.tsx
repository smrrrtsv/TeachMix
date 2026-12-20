import type { Section } from './Sidebar'
import { Icon } from './Icon'

export function AppHeader({ section, search, onSearchChange }: { section: Section; search: string; onSearchChange: (value: string) => void }) {
  const prompt = section === 'home' ? 'Найти формат…' : 'Название или предмет…'
  const showSearch = section === 'home' || section === 'import' || section === 'profile'
  return (
    <header className={section === 'home' ? 'topbar topbar-home' : 'topbar'}>
      <div className="breadcrumb"><span>Рабочее пространство</span><Icon name="chevron" /><strong>{{ home: 'Главная', materials: 'Мои материалы', favorites: 'Избранное', library: 'Общая библиотека', templates: 'Шаблоны', import: 'Импорт PDF', profile: 'Профиль' }[section]}</strong></div>
      {showSearch && <label className="search-box">
        <Icon name="search" />
        <input type="search" value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder={prompt} aria-label={prompt} />
      </label>}
    </header>
  )
}
