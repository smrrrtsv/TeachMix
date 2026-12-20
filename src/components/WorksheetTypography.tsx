import { getWorksheetFont, worksheetFonts } from '../materials/typography'
import type { WorksheetFont, WorksheetTypography } from '../materials/types'
import { Icon } from './Icon'

export function TypographySettings({ value, onChange }: { value?: WorksheetTypography; onChange: (value?: WorksheetTypography) => void }) {
  return <section className="worksheet-typography" aria-labelledby="worksheet-fonts-title">
    <h3 id="worksheet-fonts-title">Типографика</h3>
    {(['heading', 'body'] as const).map((role) => {
      const current = getWorksheetFont(value?.[role])
      return <div key={role} className="worksheet-font-field">
        <label className="field-label">{role === 'heading' ? 'Шрифт заголовков' : 'Шрифт основного текста'}
          <select value={current ? value?.[role] : ''} onChange={(event) => {
            const next = { ...value }
            if (event.target.value) next[role] = event.target.value as WorksheetFont
            else delete next[role]
            onChange(Object.keys(next).length ? next : undefined)
          }}>
            <option value="">По умолчанию</option>
            {worksheetFonts.map(([id, font]) => <option key={id} value={id}>{font.name}</option>)}
          </select>
        </label>
        <span className="worksheet-font-sample" style={{ fontFamily: current?.family, fontWeight: role === 'heading' ? 800 : 400 }}>Рабочий лист · Aa Бб 123</span>
      </div>
    })}
    <button className="worksheet-font-reset" type="button" disabled={!value || !Object.keys(value).length} onClick={() => onChange()}>
      <Icon name="arrow"/>Сбросить шрифты
    </button>
  </section>
}
