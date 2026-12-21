import { useState } from 'react'
import { defaultCardTypography, type resolveCardAppearance } from '../materials/cardAppearance'
import type { CardAppearance, CardWeight } from '../materials/cards'
import { Icon } from './Icon'

const themes = [
  { id: 'pink', label: 'Розовая', background: '#fff0f6', textColor: '#30203c', accentColor: '#d785ac' },
  { id: 'blue', label: 'Голубая', background: '#edf5ff', textColor: '#1b3155', accentColor: '#82a6d9' },
  { id: 'lavender', label: 'Лавандовая', background: '#f4efff', textColor: '#342350', accentColor: '#a792d0' },
  { id: 'nature', label: 'Природная', background: '#eef7ee', textColor: '#233d2c', accentColor: '#83ae8d' },
  { id: 'peach', label: 'Персиковая', background: '#fff1e8', textColor: '#503023', accentColor: '#d79b7d' },
  { id: 'minimal', label: 'Минимализм', background: '#ffffff', textColor: '#232638', accentColor: '#a3aabc' },
] as const

const fonts = ['Manrope', 'Playfair Display', 'Arial', 'Georgia'] as const
const weights: [CardWeight, string][] = [
  ['normal', 'Обычное'], ['bold', 'Полужирное'], ['italic', 'Курсив'], ['bold-italic', 'Полужирный курсив'],
]

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState<string>()
  const invalid = draft !== undefined && !/^#[\da-f]{6}$/i.test(draft)
  return <div className="card-color-field">
    <input type="color" aria-label={label} value={value}
      onChange={event => { setDraft(undefined); onChange(event.target.value) }}/>
    <label>{label}
      <input type="text" aria-label={`${label} HEX`} spellCheck={false} maxLength={7}
        value={draft ?? value} aria-invalid={invalid} onChange={event => {
          const next = event.target.value
          setDraft(next)
          if (/^#[\da-f]{6}$/i.test(next)) onChange(next.toLowerCase())
        }} onBlur={() => setDraft(undefined)} onKeyDown={event => {
          if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
        }}/>
    </label>
  </div>
}

export function CardAppearancePanel({ appearance, disabled, update, beginEdit, copy, oppositeLabel }: {
  appearance: ReturnType<typeof resolveCardAppearance>
  disabled: boolean
  update: (patch: CardAppearance, grouped?: boolean) => void
  beginEdit: () => void
  copy: () => void
  oppositeLabel: string
}) {
  const activeTheme = themes.find(theme => theme.id === appearance.theme
    && theme.background === appearance.background && theme.textColor === appearance.textColor
    && theme.accentColor === appearance.accentColor)

  function range(key: 'borderWidth' | 'radius' | 'padding' | 'headingSize' | 'bodySize', label: string, min: number, max: number) {
    return <label className="card-range">
      <span>{label} <output>{appearance[key]}</output></span>
      <input type="range" min={min} max={max} value={appearance[key]} aria-label={label}
        onChange={event => update({ [key]: event.target.valueAsNumber }, true)}/>
    </label>
  }

  return <fieldset className="card-appearance" disabled={disabled} onFocusCapture={beginEdit}>
    <legend>Оформление стороны</legend>
    <details open>
      <summary>Цвета и рамка</summary>
      <div className="card-theme-swatches" role="group" aria-label="Цветовые темы">
        {themes.map(({ id, label, background, textColor, accentColor }) => <button key={id} type="button"
          title={label} aria-label={label} aria-pressed={id === activeTheme?.id}
          style={{ backgroundColor: background, color: textColor, borderColor: accentColor }}
          onClick={() => update({ theme: id, background, textColor, accentColor })}>Аа</button>)}
      </div>
      <p className="card-theme-label">{activeTheme?.label ?? 'Пользовательская тема'}</p>
      {([
        ['background', 'Фон'], ['textColor', 'Текст'], ['accentColor', 'Рамка'],
      ] as const).map(([key, label]) => <ColorField key={key} label={label} value={appearance[key]}
        onChange={value => {
          if (value !== appearance[key]) update({ [key]: value, theme: 'custom' }, true)
        }}/>)}
      {range('borderWidth', 'Толщина рамки', 0, 8)}
      {range('radius', 'Скругление', 0, 36)}
    </details>
    <details>
      <summary>Расположение</summary>
      {range('padding', 'Внутренние отступы', 4, 48)}
      <label>Содержимое по высоте
        <select value={appearance.verticalAlign} onChange={event => update({ verticalAlign: event.target.value as CardAppearance['verticalAlign'] })}>
          <option value="start">Сверху</option><option value="center">По центру</option><option value="end">Снизу</option>
        </select>
      </label>
      <label>Размер изображений
        <select value={appearance.imageSize} onChange={event => update({ imageSize: event.target.value as CardAppearance['imageSize'] })}>
          <option value="full">Крупные</option><option value="compact">Компактные</option>
        </select>
      </label>
    </details>
    <details>
      <summary>Типографика</summary>
      {(['heading', 'body'] as const).map(role => {
        const label = role === 'heading' ? 'Заголовок' : 'Основной текст'
        return <div className="card-font-settings" key={role}>
          <label>Шрифт {role === 'heading' ? 'заголовков' : 'текста'}
            <select value={appearance[`${role}Font`]}
              onChange={event => update({ [`${role}Font`]: event.target.value })}>
              {fonts.map(font => <option key={font}>{font}</option>)}
            </select>
          </label>
          {range(`${role}Size`, `${label}, размер`, 8, 48)}
          <label>{label}, начертание
            <select value={appearance[`${role}Weight`]}
              onChange={event => update({ [`${role}Weight`]: event.target.value })}>
              {weights.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
        </div>
      })}
      <label>Выравнивание текста
        <select value={appearance.textAlign} onChange={event => update({ textAlign: event.target.value as CardAppearance['textAlign'] })}>
          <option value="left">По левому краю</option><option value="center">По центру</option><option value="right">По правому краю</option>
        </select>
      </label>
      <button type="button" className="editor-secondary" onClick={() => update(defaultCardTypography)}>Сбросить типографику</button>
    </details>
    <button type="button" className="editor-secondary card-copy-appearance" onClick={copy} title={`Назначение: ${oppositeLabel}`}>
      <Icon name="copy"/>На другую сторону
    </button>
  </fieldset>
}
