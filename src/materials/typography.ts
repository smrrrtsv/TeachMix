import type { WorksheetFont } from './types'

const fonts: Record<WorksheetFont, { name: string; family: string }> = {
  manrope: { name: 'Manrope', family: "Manrope, 'Segoe UI', sans-serif" },
  playfair: { name: 'Playfair Display', family: "'Playfair Display', Georgia, serif" },
  arial: { name: 'Arial', family: 'Arial, sans-serif' },
  georgia: { name: 'Georgia', family: "Georgia, 'Times New Roman', serif" },
}

export const worksheetFonts = Object.entries(fonts)

export function getWorksheetFont(id?: WorksheetFont) {
  return id && Object.hasOwn(fonts, id) ? fonts[id] : undefined
}
