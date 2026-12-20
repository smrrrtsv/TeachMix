import type { ReactNode } from 'react'
import type { Section } from './Sidebar'
import { Icon } from './Icon'

export function AppHeader({ section, children }: { section: Section; children?: ReactNode }) {
  return (
    <header className={section === 'home' ? 'topbar topbar-home' : 'topbar'}>
      <div className="breadcrumb"><span>Рабочее пространство</span><Icon name="chevron" /><strong>{{ home: 'Главная', materials: 'Мои материалы', favorites: 'Избранное', library: 'Общая библиотека', templates: 'Шаблоны', import: 'Импорт PDF', profile: 'Профиль' }[section]}</strong></div>
      {children}
    </header>
  )
}
