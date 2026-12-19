import type { WorksheetThemeColors, WorksheetThemeId, WorksheetThemeOverrides } from './types'

export type WorksheetTheme = {
  id: WorksheetThemeId
  name: string
  description: string
  colors: WorksheetThemeColors
}

export const worksheetThemes: WorksheetTheme[] = [
  {
    id: 'pink-sky', name: 'Pink & Sky Blue', description: 'Фирменная нежная палитра Worksheet Studio',
    colors: { pageBackground: '#FFFFFF', text: '#172554', secondaryText: '#66708B', heading: '#172554', taskBackground: '#FFF6FA', accent: '#F02F87', border: '#F2D8E6', divider: '#D7E7F5', answerBackground: '#F3F9FF', answerLine: '#65A9E8', decoration: '#F02F87' },
  },
  {
    id: 'lavender', name: 'Lavender', description: 'Спокойные сиреневые и сливовые оттенки',
    colors: { pageBackground: '#FFFFFF', text: '#352A50', secondaryText: '#756A87', heading: '#493768', taskBackground: '#F6F2FC', accent: '#8264B7', border: '#DDD2EE', divider: '#D8D1E6', answerBackground: '#F7F5FB', answerLine: '#8C78B8', decoration: '#8264B7' },
  },
  {
    id: 'nature', name: 'Nature', description: 'Мягкие зелёные тона с природными акцентами',
    colors: { pageBackground: '#FFFFFF', text: '#243D35', secondaryText: '#63796E', heading: '#285746', taskBackground: '#F1F7F2', accent: '#43856D', border: '#CFE1D4', divider: '#C9DDD4', answerBackground: '#F5F9F5', answerLine: '#5E9A7F', decoration: '#43856D' },
  },
  {
    id: 'peach', name: 'Peach', description: 'Тёплые персиковые и терракотовые акценты',
    colors: { pageBackground: '#FFFFFF', text: '#50372F', secondaryText: '#80675D', heading: '#684235', taskBackground: '#FFF5EF', accent: '#C76D4B', border: '#F0D5C7', divider: '#E8D6CD', answerBackground: '#FFF9F5', answerLine: '#C98261', decoration: '#C76D4B' },
  },
  {
    id: 'minimal', name: 'Minimal', description: 'Сдержанная графитовая палитра для печати',
    colors: { pageBackground: '#FFFFFF', text: '#30343B', secondaryText: '#666D77', heading: '#20252D', taskBackground: '#F5F6F7', accent: '#596579', border: '#D9DDE2', divider: '#D1D5DB', answerBackground: '#FAFAFA', answerLine: '#737D8B', decoration: '#596579' },
  },
  {
    id: 'bright', name: 'Bright', description: 'Выразительные чистые акценты на светлых поверхностях',
    colors: { pageBackground: '#FFFFFF', text: '#24334C', secondaryText: '#5F6D82', heading: '#1C2F52', taskBackground: '#FFF8E8', accent: '#D95738', border: '#F0D3A3', divider: '#C7DBEF', answerBackground: '#F0F7FF', answerLine: '#387FC4', decoration: '#D95738' },
  },
]

export const defaultWorksheetThemeId: WorksheetThemeId = 'pink-sky'
export const themeColorFields: { key: keyof WorksheetThemeColors; label: string }[] = [
  { key: 'pageBackground', label: 'Фон страницы' },
  { key: 'text', label: 'Основной текст' },
  { key: 'secondaryText', label: 'Вторичный текст' },
  { key: 'heading', label: 'Заголовки' },
  { key: 'taskBackground', label: 'Фон заданий' },
  { key: 'accent', label: 'Акцентный цвет' },
  { key: 'border', label: 'Рамки' },
  { key: 'divider', label: 'Разделители' },
  { key: 'answerBackground', label: 'Фон полей для ответов' },
  { key: 'answerLine', label: 'Линии полей для ответов' },
  { key: 'decoration', label: 'Векторный декор' },
]

const hexColorPattern = /^#[\da-fA-F]{6}$/

export function isValidThemeColor(value: unknown): value is string {
  return typeof value === 'string' && hexColorPattern.test(value)
}

export function getWorksheetTheme(themeId: string | null | undefined): WorksheetTheme {
  return worksheetThemes.find((theme) => theme.id === themeId) ?? worksheetThemes[0]
}

export function resolveWorksheetTheme(themeId: string | null | undefined, overrides?: WorksheetThemeOverrides | null): WorksheetThemeColors {
  const base = getWorksheetTheme(themeId).colors
  return Object.fromEntries(themeColorFields.map(({ key }) => [key, isValidThemeColor(overrides?.[key]) ? overrides[key] : base[key]])) as WorksheetThemeColors
}

export function worksheetThemeCssVariables(colors: WorksheetThemeColors): Record<string, string> {
  return {
    '--ws-page-bg': colors.pageBackground,
    '--ws-text': colors.text,
    '--ws-secondary-text': colors.secondaryText,
    '--ws-heading': colors.heading,
    '--ws-task-bg': colors.taskBackground,
    '--ws-accent': colors.accent,
    '--ws-border': colors.border,
    '--ws-divider': colors.divider,
    '--ws-answer-bg': colors.answerBackground,
    '--ws-answer-line': colors.answerLine,
    '--ws-decoration': colors.decoration,
  }
}
