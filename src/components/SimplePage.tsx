import { Icon } from './Icon'

export function SimplePage({ title, description }: { title: string; description: string }) {
  return <main className="simple-page"><div className="simple-page-icon"><Icon name="sparkle"/></div><span className="brand-name">Teach<span>Mix</span></span><h1>{title}</h1><p>{description}</p><span className="simple-page-tag"><Icon name="clock"/> Раздел в разработке</span></main>
}
