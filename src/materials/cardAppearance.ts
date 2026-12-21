import type { CardAppearance } from './cards'

export const defaultCardTypography = {
  headingFont: 'Manrope', bodyFont: 'Manrope', headingSize: 24, bodySize: 16,
  headingWeight: 'bold', bodyWeight: 'normal', textAlign: 'left',
} as const

const defaults: Required<Omit<CardAppearance, 'theme'>> = {
  background: '#ffffff', textColor: '#20264b', accentColor: '#cdddf4',
  borderWidth: 1, radius: 12, padding: 18, verticalAlign: 'center', imageSize: 'full', ...defaultCardTypography,
}

export function resolveCardAppearance(set: CardAppearance, side: CardAppearance) {
  return { ...defaults, ...set, ...side }
}

