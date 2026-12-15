import { useMemo, useState } from 'react'
import { FormatCard } from './FormatCard'
import { formats, type Format } from './formats'
import { Icon } from './Icon'
import type { WorksheetMaterial } from '../materials/types'

export function HomePage({ search, materials, onCreate, onCreateWorksheet, onTemplates, onOpenMaterial }: { search: string; materials: WorksheetMaterial[]; onCreate: () => void; onCreateWorksheet: () => void; onTemplates: () => void; onOpenMaterial: (material: WorksheetMaterial) => void }) {
  const [notice, setNotice] = useState('')
  const visibleFormats = useMemo(() => formats.filter((format) => `${format.title} ${format.description}`.toLowerCase().includes(search.trim().toLowerCase())), [search])
  const selectFormat = (format: Format) => { if (format.id === 'worksheet') onCreateWorksheet(); else setNotice('Этот формат появится на следующем этапе разработки.') }

  return (
    <main className="page-content">
      <section className="welcome-panel" aria-labelledby="welcome-title">
        <div className="welcome-copy">
          <span className="eyebrow"><Icon name="sparkle"/> ВАШЕ ТВОРЧЕСКОЕ ПРОСТРАНСТВО</span>
          <h1 id="welcome-title">Создавайте учебные<br className="desktop-break"/> материалы <em>с удовольствием</em></h1>
          <p>Всё необходимое для разработки красивых и интерактивных заданий в одном месте</p>
          <button className="primary-button" onClick={onCreate}><Icon name="plus"/> Создать материал</button>
        </div>
        <div className="welcome-illustration" aria-hidden="true">
          <div className="hero-halo"/><span className="hero-sparkle spark-a">✳</span><span className="hero-sparkle spark-b">✦</span>
          <div className="hero-sheet"><span className="hero-sheet-heading"/><span className="hero-sheet-line line-a"/><span className="hero-sheet-line line-b"/><span className="hero-sheet-line line-c"/><div className="hero-answer">✓</div><span className="hero-sheet-line line-d"/><div className="hero-flower">✿</div></div>
          <div className="floating-note"><span>✦</span> идеи для урока</div><div className="floating-pencil"/>
        </div>
        <span className="hero-decoration deco-one"/><span className="hero-decoration deco-two"/>
      </section>

      <section className="formats-section" aria-labelledby="formats-title">
        <div className="section-heading"><div><span className="section-kicker">С ЧЕГО НАЧНЁМ?</span><h2 id="formats-title">Выберите формат</h2></div><span className="section-aside">Четыре способа увлечь класс <span>↗</span></span></div>
        {visibleFormats.length ? <div className="format-grid">{visibleFormats.map((format) => <FormatCard key={format.id} format={format} onSelect={selectFormat}/>)}</div> : <p className="search-empty">Форматы по запросу «{search}» не найдены.</p>}
        {notice && <p className="inline-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Закрыть сообщение"><Icon name="close"/></button></p>}
      </section>

      <div className="lower-grid">
        <section className="recent-section" aria-labelledby="recent-title">
          <div className="lower-heading"><div><span className="section-kicker">ВАША КОЛЛЕКЦИЯ</span><h2 id="recent-title">Мои последние материалы</h2></div><button className="text-button" onClick={onCreate}>Создать <Icon name="plus"/></button></div>
          {materials.length ? <div className="recent-materials">{materials.slice(0, 3).map((material) => <button key={material.id} className="recent-material" onClick={() => onOpenMaterial(material)}><span className="recent-material-icon"><Icon name="files"/></span><span><strong>{material.title || 'Без названия'}</strong><small>{material.subject || 'Рабочий лист'} · {new Date(material.updatedAt).toLocaleDateString('ru-RU')}</small></span><Icon name="chevron"/></button>)}</div> : <div className="empty-state"><div className="empty-art"><div className="empty-page"><span/><span/><span/></div><span className="empty-star">✦</span></div><div><h3>Здесь появятся ваши материалы</h3><p>Создайте первый учебный материал — и он будет всегда под рукой.</p><button className="text-button" onClick={onCreate}>Создать первый материал <Icon name="arrow"/></button></div></div>}
        </section>
        <section className="templates-card" aria-labelledby="templates-title">
          <div className="template-ornament" aria-hidden="true"><div className="template-swatch swatch-a">✿</div><div className="template-swatch swatch-b">Aa</div><div className="template-swatch swatch-c">✓</div></div>
          <span className="section-kicker">НЕМНОГО ВДОХНОВЕНИЯ</span><h2 id="templates-title">Шаблоны для лёгкого старта</h2><p>Подборки идей и заготовок помогут быстрее подготовиться к уроку.</p>
          <button className="template-link" onClick={onTemplates}>Скоро появятся <Icon name="arrow"/></button><span className="template-badge"><Icon name="sparkle"/> Уже готовим</span>
        </section>
      </div>
      <footer className="page-footer"><span><Icon name="leaf"/> Создано для тех, кто вдохновляет</span><span>Worksheet Studio <i>·</i> ранний доступ</span></footer>
    </main>
  )
}
