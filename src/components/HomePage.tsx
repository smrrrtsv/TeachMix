import { FormatCard } from './FormatCard'
import { formats, type Format } from './formats'
import { Icon, type IconName } from './Icon'
import type { Material } from '../materials/activity'
import { templates } from '../materials/templates'
import './HomePage.css'

const templateCount = templates.length
const templatePlural = new Intl.PluralRules('ru').select(templateCount)
const templateCountLabel = templatePlural === 'one'
  ? 'готовый шаблон'
  : templatePlural === 'few' ? 'готовых шаблона' : 'готовых шаблонов'

type HomePageProps = {
  search: string
  materials: Material[]
  onCreate: () => void
  onFormat: (type: Format['id']) => void
  onTemplates: () => void
  onMaterials: () => void
  onOpenMaterial: (material: Material) => void
}

const materialIcons: Record<Material['type'], IconName> = {
  worksheet: 'files',
  cards: 'grid',
  quiz: 'book',
  interactive: 'sparkle',
}

export function HomePage({ search, materials, onCreate, onFormat, onTemplates, onMaterials, onOpenMaterial }: HomePageProps) {
  const query = search.trim().toLowerCase()
  const visibleFormats = formats.filter((format) => `${format.title} ${format.description}`.toLowerCase().includes(query))

  return (
    <main className="home-page">
      <section className="home-hero" aria-label="TeachMix">
        <h1 className="home-hero-title">
          <img
            className="home-hero-image"
            src={`${import.meta.env.BASE_URL}images/teachmix/teachmix-hero.webp`}
            width={1672}
            height={941}
            alt="TeachMix. Миксуй идеи. Создавай уроки. Объёмная композиция из книг, учебного листа и карточек."
          />
        </h1>
        <button type="button" className="primary-button home-create" onClick={onCreate}>
          <Icon name="plus" /> Создать материал
        </button>
      </section>

      <section aria-labelledby="formats-title">
        <h2 id="formats-title" className="home-heading">Выберите формат</h2>
        {visibleFormats.length ? (
          <div className="format-grid">
            {visibleFormats.map((format) => (
              <FormatCard key={format.id} format={format} onSelect={() => onFormat(format.id)} />
            ))}
          </div>
        ) : <p className="home-search-empty" role="status">Форматы по запросу «{search}» не найдены.</p>}
      </section>

      <div className="home-collections">
        <section className="recent-section" aria-labelledby="recent-title">
          <div className="home-recent-heading">
            <h2 id="recent-title" className="home-heading">Мои последние материалы</h2>
            <button type="button" className="text-button" onClick={onMaterials}>Все материалы <Icon name="arrow" /></button>
          </div>
          {materials.length ? (
            <ul className="home-recent-list">
              {materials.slice(0, 3).map((material) => {
                const format = formats.find(({ id }) => id === material.type)
                const updated = new Date(material.updatedAt)
                const details = [
                  material.subject,
                  format?.title,
                  Number.isFinite(updated.getTime()) ? updated.toLocaleDateString('ru-RU') : '',
                ].filter(Boolean).join(' · ')
                return (
                  <li key={material.id}>
                    <button type="button" className="home-recent-item" onClick={() => onOpenMaterial(material)}>
                      <span className={`home-material-icon ${material.type}`}>
                        <Icon name={materialIcons[material.type] ?? 'files'} />
                      </span>
                      <span className="home-material-copy">
                        <strong>{material.title || 'Без названия'}</strong>
                        {details && <small>{details}</small>}
                      </span>
                      <Icon name="chevron" />
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="empty-state">
              <span className="home-material-icon" aria-hidden="true"><Icon name="files" /></span>
              <div>
                <h3>Здесь появятся ваши материалы</h3>
                <p>Создайте первый учебный материал, чтобы вернуться к нему с главной.</p>
                <button type="button" className="text-button" onClick={onCreate}>Создать первый материал <Icon name="arrow" /></button>
              </div>
            </div>
          )}
        </section>

        <section className="templates-card" aria-labelledby="templates-title">
          <div className="home-template-heading">
            <h2 id="templates-title" className="home-heading">Шаблоны для лёгкого старта</h2>
            <span className="home-template-icon" aria-hidden="true"><Icon name="sparkle" /></span>
          </div>
          <p>Выберите готовую основу и адаптируйте её к своему уроку.</p>
          <button type="button" className="text-button" onClick={onTemplates}>Открыть шаблоны <Icon name="arrow" /></button>
          <span className="home-template-count">{templateCount} {templateCountLabel}</span>
        </section>
      </div>

      <footer className="home-footer">
        <span><Icon name="leaf" /> Создано для тех, кто вдохновляет</span>
        <span>TeachMix</span>
      </footer>
    </main>
  )
}
