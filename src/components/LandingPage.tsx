import { useEffect, useRef, useState } from 'react'
import type { Material } from '../materials/activity'
import { isCardSet } from '../materials/cards'
import { templates } from '../materials/templates'
import { FormulaText, FormulaView } from './Formula'
import { Icon, type IconName } from './Icon'
import { LibraryPreview } from './LibraryPreview'
import { formats, standardCover } from './formats'
import './LandingPage.css'

const formatShowcase = {
  worksheet: { icon: 'files', title: 'Рабочие листы', topic: 'Действия с дробями' },
  cards: { icon: 'copy', title: 'Карточки', topic: 'В городе' },
  quiz: { icon: 'multiple-choice', title: 'Тесты', topic: 'Делимость чисел' },
  interactive: { icon: 'matching', title: 'Тренажёры', topic: 'Натуральные числа' },
} satisfies Record<Material['type'], { icon: IconName; title: string; topic: string }>

const examples = formats.flatMap(({ id }) =>
  templates.filter(template => template.type === id && template.topic === formatShowcase[id].topic),
)

const worksheet = examples.find(material => material.type === 'worksheet')
const exampleFormula = worksheet?.pages[0]?.blocks.find(block => block.kind === 'formula')?.content

const features: { icon: IconName; title: string; description: string }[] = [
  { icon: 'palette', title: 'Оформление', description: 'Выбирайте темы, шрифты и цвета. Добавляйте изображения и стикеры.' },
  { icon: 'clock', title: 'Отмена и повтор', description: 'Отменяйте правки и возвращайте их, пока подбираете оформление.' },
  { icon: 'pdf', title: 'Экспорт в PDF', description: 'Готовьте листы и карточки к печати или отправляйте ученикам PDF.' },
  { icon: 'cloud', title: 'Сохранение в облаке', description: 'Храните материалы в аккаунте и открывайте их на другом устройстве.' },
]

function ExampleArtwork({ material }: { material: Material }) {
  if (material.type === 'worksheet') {
    const blocks = material.pages[0]?.blocks ?? []
    const formula = blocks.find(block => block.kind === 'formula')
    return <span className="landing-example-sheet">
      <small>{material.subject}</small>
      <strong>{material.topic}</strong>
      {formula && <span className="landing-sheet-formula"><FormulaView latex={formula.content}/></span>}
      <span className="landing-example-grid"/>
    </span>
  }

  if (material.type === 'cards') {
    const [front, back] = isCardSet(material)
      ? [material.items[0]?.front.blocks[0], material.items[0]?.back.blocks[0]]
      : [material.items[0]?.front, material.items[0]?.back]
    if (!front || !back) return null
    return <span className="landing-example-deck">
      <span className="landing-deck-front">
        <small>{material.subject}</small>
        <strong><FormulaText block={front}/></strong>
      </span>
      <span className="landing-deck-back"><FormulaText block={back}/></span>
    </span>
  }

  if (material.type === 'interactive') {
    const matching = material.items.find(task => task.kind === 'matching')
    if (!matching) return null
    return <span className="landing-example-matching">
      <small>{material.topic}</small>
      <strong><FormulaText block={matching.front}/></strong>
      <span className="landing-match-columns">
        <span>{matching.rows?.map(row => <span key={row.id}><FormulaText block={row}/></span>)}</span>
        <span>{matching.targets?.slice().reverse().map(target => <span key={target.id}><FormulaText block={target}/></span>)}</span>
      </span>
    </span>
  }

  const question = material.items[0]
  if (!question) return null
  return <span className="landing-example-question">
    <small>Вопрос 1 из {material.items.length}</small>
    <strong><FormulaText block={question.front}/></strong>
    <span className="landing-example-options">{question.options.map((option, index) => <span key={index}><FormulaText block={option}/></span>)}</span>
  </span>
}

export function LandingPage({ signedIn }: { signedIn: boolean }) {
  const landing = useRef<HTMLDivElement>(null)
  const [preview, setPreview] = useState<Material>()
  const primaryHref = signedIn ? '/studio' : '/register'

  useEffect(() => {
    if (!landing.current || !('IntersectionObserver' in window) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const observer = new IntersectionObserver(entries => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue
        target.classList.add('landing-revealed')
        observer.unobserve(target)
      }
    }, { rootMargin: '0px 0px 24px 0px' })

    landing.current.querySelectorAll('[data-landing-reveal]').forEach(element => {
      if (element.getBoundingClientRect().top >= window.innerHeight) observer.observe(element)
    })
    return () => observer.disconnect()
  }, [])

  return <div className="landing" id="top" ref={landing}>
    <header className="landing-header">
      <div className="landing-container landing-header-inner">
        <a className="brand-name landing-brand" href="/" aria-label="TeachMix — главная">Teach<span>Mix</span></a>
        <nav className="landing-nav" aria-label="Разделы главной страницы">
          <a href="#formats">Форматы</a>
          <a href="#examples">Примеры</a>
          <a href="#editor">Возможности</a>
        </nav>
        <a className="secondary-button" href={signedIn ? '/studio' : '/login'}>{signedIn ? 'В студию' : 'Войти'}</a>
      </div>
    </header>

    <main>
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-container landing-hero-inner">
          <div className="landing-hero-copy">
            <p className="landing-kicker">TeachMix <span>Студия учебных материалов</span></p>
            <h1 id="landing-title">Материалы для <span>ваших уроков</span></h1>
            <p className="landing-intro">Создавайте рабочие листы, карточки, тесты и тренажёры в одном редакторе. Печатайте материалы или делитесь заданиями по ссылке.</p>
            <div className="landing-actions">
              <a className="primary-button" href={primaryHref}>{signedIn ? 'Открыть студию' : 'Создать первый материал'} <Icon name="arrow"/></a>
              {!signedIn && <a className="secondary-button" href="/login">Войти</a>}
            </div>
          </div>
          <div className="landing-hero-visual">
            <div className="landing-hero-art">
              <img src={`${import.meta.env.BASE_URL}images/teachmix/teachmix-hero.webp`} width="1672" height="941" alt="" fetchPriority="high"/>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-formats" id="formats" aria-labelledby="landing-formats-title">
        <div className="landing-container landing-section">
          <h2 id="landing-formats-title" data-landing-reveal>Четыре формата для урока</h2>
          <ul className="landing-format-grid">
            {formats.map(format => {
              const { icon, title, topic } = formatShowcase[format.id]
              const example = examples.find(material => material.type === format.id)
              return <li className="landing-format" data-format={format.id} data-landing-reveal key={format.id}>
                <div className="landing-format-copy">
                  <Icon name={icon} className="landing-format-icon"/>
                  <h3>{title}</h3>
                  <p>{format.description}</p>
                  {example && <a href={`#example-${format.id}`} aria-label={`К примеру «${topic}»`}>{topic}<Icon name="arrow"/></a>}
                </div>
                <div className="landing-format-media">
                  <img src={standardCover(format.id)} alt="" loading="lazy" decoding="async"/>
                </div>
              </li>
            })}
          </ul>
        </div>
      </section>

      <section className="landing-gallery" id="examples" aria-labelledby="landing-examples-title">
        <div className="landing-container landing-section">
          <div className="landing-section-heading" data-landing-reveal>
            <h2 id="landing-examples-title">Галерея материалов</h2>
            <p>Откройте любой шаблон, чтобы посмотреть задания целиком.</p>
          </div>
          <ul className="landing-gallery-grid">
            {examples.map(material => <li key={material.id} data-format={material.type} id={`example-${material.type}`} data-landing-reveal>
              <button type="button" className="landing-example" onClick={() => setPreview(material)} aria-haspopup="dialog">
                <span className="landing-example-art" aria-hidden="true">
                  <ExampleArtwork material={material}/>
                </span>
                <span className="landing-example-caption">
                  <span><small>{material.title}</small><strong>{material.topic}</strong></span>
                  <span className="landing-example-open"><Icon name="arrow"/></span>
                </span>
              </button>
            </li>)}
          </ul>
        </div>
      </section>

      <section className="landing-container landing-section landing-features" id="editor" aria-labelledby="landing-editor-title">
        <h2 id="landing-editor-title" data-landing-reveal>Возможности редактора</h2>
        <div className="landing-editor-grid">
          {worksheet && <figure className="landing-editor-demo" data-landing-reveal>
            <img
              src={`${import.meta.env.BASE_URL}images/teachmix/editor-fractions.webp`}
              alt="Редактор рабочего листа TeachMix с заданиями на дроби, каталогом блоков и настройками формулы"
              width={1280}
              height={720}
              loading="lazy"
              decoding="async"
            />
            <figcaption>
              <span><small>{worksheet.title}</small><strong>{worksheet.topic}</strong></span>
              <button type="button" className="secondary-button landing-editor-open" aria-haspopup="dialog" onClick={() => setPreview(worksheet)}>
                Открыть лист <Icon name="arrow"/>
              </button>
            </figcaption>
          </figure>}
          <ul className="landing-editor-tools">
            {features.map(feature => <li key={feature.icon} className={`landing-feature landing-feature-${feature.icon}`} data-landing-reveal>
              <span className="landing-feature-icon"><Icon name={feature.icon}/></span>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </li>)}
          </ul>
          <div className="landing-formula-demo" data-landing-reveal>
            <span className="landing-feature-icon"><Icon name="formula"/></span>
            <div>
              <h3>Формулы в MathLive</h3>
              <p>Вводите дроби, корни и системы уравнений с математической клавиатуры или на LaTeX.</p>
            </div>
            {exampleFormula && <span className="landing-formula-sample"><FormulaView latex={exampleFormula}/></span>}
          </div>
        </div>
      </section>

      <section className="landing-cta" aria-labelledby="landing-cta-title">
        <div className="landing-container landing-cta-inner" data-landing-reveal>
          <div>
            <h2 id="landing-cta-title">Материал к следующему уроку</h2>
            <p>Возьмите готовый шаблон и адаптируйте его к своему уроку.</p>
          </div>
          <a className="secondary-button" href={primaryHref}>{signedIn ? 'В студию' : 'Начать бесплатно'} <Icon name="arrow"/></a>
        </div>
      </section>
    </main>

    <footer className="landing-container landing-footer">
      <a className="brand-name landing-brand" href="#top" aria-label="TeachMix — наверх">Teach<span>Mix</span></a>
      <span>Для учителей и репетиторов</span>
    </footer>
    {preview && <LibraryPreview target={{ template: preview }} onClose={() => setPreview(undefined)}/>}
  </div>
}
