import { useState } from 'react'
import { getWorksheetTheme, isValidThemeColor, resolveWorksheetTheme, themeColorFields, worksheetThemes } from '../materials/themes'
import type { WorksheetThemeId, WorksheetThemeOverrides } from '../materials/types'
import './ThemeSettings.css'

type ThemeSettingsProps = {
  themeId: string | null | undefined
  overrides?: WorksheetThemeOverrides
  onChange: (themeId: WorksheetThemeId, overrides: WorksheetThemeOverrides) => void
}

const colorGroups = [
  { title: 'Страница', keys: ['pageBackground'] },
  { title: 'Текст', keys: ['text', 'secondaryText', 'heading'] },
  { title: 'Задания', keys: ['taskBackground', 'accent', 'border', 'divider'] },
  { title: 'Поля для ответов', keys: ['answerBackground', 'answerLine'] },
  { title: 'Декор', keys: ['decoration'] },
] as const

const themeLabels: Record<WorksheetThemeId, string> = {
  'pink-sky': 'Розовый и голубой',
  lavender: 'Лаванда',
  nature: 'Природа',
  peach: 'Персик',
  minimal: 'Минимализм',
  bright: 'Яркая',
}

export function ThemeSettings({ themeId, overrides, onChange }: ThemeSettingsProps) {
  const activeTheme = getWorksheetTheme(themeId)
  const [pendingTheme, setPendingTheme] = useState<WorksheetThemeId | null>(null)
  const [hexDrafts, setHexDrafts] = useState<Record<string, string>>({})
  const hasOverrides = Object.keys(overrides ?? {}).length > 0
  const resolvedColors = resolveWorksheetTheme(activeTheme.id, overrides)

  const selectTheme = (nextThemeId: WorksheetThemeId) => {
    if (nextThemeId === activeTheme.id) return
    if (hasOverrides) {
      setPendingTheme(nextThemeId)
      return
    }
    setHexDrafts({})
    onChange(nextThemeId, {})
  }

  const confirmTheme = () => {
    if (pendingTheme) {
      setHexDrafts({})
      onChange(pendingTheme, {})
    }
    setPendingTheme(null)
  }

  const updateColor = (key: keyof WorksheetThemeOverrides, value: string) => {
    if (!isValidThemeColor(value)) return
    const validOverrides = Object.fromEntries(themeColorFields
      .filter(({ key: colorKey }) => isValidThemeColor(overrides?.[colorKey]))
      .map(({ key: colorKey }) => [colorKey, overrides?.[colorKey]])) as WorksheetThemeOverrides
    setHexDrafts((drafts) => {
      const next = { ...drafts }
      delete next[key]
      return next
    })
    onChange(activeTheme.id, { ...validOverrides, [key]: value.toUpperCase() })
  }

  const commitHex = (key: keyof WorksheetThemeOverrides) => {
    const draft = hexDrafts[key]
    if (!draft) return
    if (isValidThemeColor(draft)) updateColor(key, draft)
    else setHexDrafts({})
  }

  return <section className="theme-settings" aria-labelledby="theme-settings-title">
    <div className="theme-settings-heading">
      <h3 id="theme-settings-title">Цветовая тема</h3>
    </div>
    <div className="theme-preset-grid" role="group" aria-label="Готовые цветовые темы">
      {worksheetThemes.map((theme) => <div key={theme.id} className="theme-preset-item"><button
        type="button"
        className={'theme-preset' + (activeTheme.id === theme.id ? ' selected' : '')}
        aria-pressed={activeTheme.id === theme.id}
        onClick={() => selectTheme(theme.id)}
        aria-describedby={`theme-description-${theme.id}`}
      >
        <span className="theme-preset-swatches" aria-hidden="true">
          <i style={{ backgroundColor: theme.colors.accent }}/>
          <i style={{ backgroundColor: theme.colors.taskBackground }}/>
          <i style={{ backgroundColor: theme.colors.answerLine }}/>
        </span>
        <span>{themeLabels[theme.id]}</span>
      </button><span className="worksheet-tooltip" id={`theme-description-${theme.id}`} role="tooltip">{theme.description}</span></div>)}
    </div>

    {pendingTheme && <div className="theme-reset-warning" role="alert" aria-labelledby="theme-reset-title" aria-describedby="theme-reset-description">
      <strong id="theme-reset-title">Сбросить выбранные цвета?</strong>
      <p id="theme-reset-description">При переключении темы пользовательские переопределения будут удалены.</p>
      <div>
        <button type="button" className="theme-warning-cancel" onClick={() => setPendingTheme(null)}>Отмена</button>
        <button type="button" className="theme-warning-confirm" onClick={confirmTheme}>Переключить тему</button>
      </div>
    </div>}

    <div className="theme-color-heading">
      <div><strong>Настроить цвета</strong><span>Выберите образец и задайте HEX-код</span></div>
      {hasOverrides && <button type="button" onClick={() => { setHexDrafts({}); onChange(activeTheme.id, {}) }}>Сбросить</button>}
    </div>
    <div className="theme-color-groups">
      {colorGroups.map((group) => <section className="theme-color-group" key={group.title} aria-label={group.title}>
        <h4>{group.title}</h4>
        <div className="theme-color-list">
          {group.keys.map((rawKey) => {
            const key = rawKey as keyof WorksheetThemeOverrides
            const field = themeColorFields.find(({ key: fieldKey }) => fieldKey === key)
            if (!field) return null
            const value = resolvedColors[key]
            return <div className="theme-color-row" key={key}>
              <label className="theme-color-label" htmlFor={`theme-hex-${key}`}>{field.label}</label>
              <div className="theme-color-control">
                <label className="theme-color-swatch" style={{ backgroundColor: value }} title={`Выбрать цвет: ${field.label}`}>
                  <input
                    type="color"
                    value={value}
                    aria-label={`Выбор цвета: ${field.label}`}
                    onChange={(event) => updateColor(key, event.target.value.toUpperCase())}
                  />
                </label>
                <input
                  id={`theme-hex-${key}`}
                  className="theme-hex-input"
                  type="text"
                  value={hexDrafts[key] ?? value}
                  maxLength={7}
                  spellCheck={false}
                  aria-label={`${field.label}, HEX-код`}
                  aria-invalid={Boolean(hexDrafts[key] && !isValidThemeColor(hexDrafts[key]))}
                  onChange={(event) => setHexDrafts((drafts) => ({ ...drafts, [key]: event.target.value.toUpperCase() }))}
                  onBlur={() => commitHex(key)}
                  onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
                />
              </div>
            </div>
          })}
        </div>
      </section>)}
    </div>
  </section>
}
