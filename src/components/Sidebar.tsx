import { Icon, type IconName } from './Icon'

export type Section = 'home' | 'materials' | 'library' | 'favorites' | 'templates' | 'import' | 'profile'

const items: { id: Section; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Главная', icon: 'home' },
  { id: 'materials', label: 'Мои материалы', icon: 'files' },
  { id: 'library', label: 'Общая библиотека', icon: 'book' },
  { id: 'favorites', label: 'Избранное', icon: 'sparkle' },
  { id: 'templates', label: 'Шаблоны', icon: 'grid' },
  { id: 'profile', label: 'Профиль', icon: 'leaf' },
]

export function Sidebar({ activeSection, onNavigate }: { activeSection: Section; onNavigate: (section: Section) => void }) {
  return (
    <aside className="sidebar">
      <a className="brand" href="#home" onClick={(event) => { event.preventDefault(); onNavigate('home') }} aria-label="TeachMix — главная">
        <span className="brand-name">Teach<span>Mix</span></span>
      </a>
      <p className="nav-caption">РАБОЧЕЕ ПРОСТРАНСТВО</p>
      <nav className="side-nav" aria-label="Основная навигация">
        {items.map((item) => (
          <button key={item.id} className={`nav-item${activeSection === item.id ? ' is-active' : ''}`} onClick={() => onNavigate(item.id)} aria-current={activeSection === item.id ? 'page' : undefined}>
            <Icon name={item.icon} /><span>{item.label}</span>
          </button>
        ))}
      </nav>
    </aside>
  )
}
