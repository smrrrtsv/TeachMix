import type { SVGProps } from 'react'

export type IconName = 'home' | 'files' | 'pdf' | 'grid' | 'upload' | 'search' | 'plus' | 'arrow' | 'sparkle' | 'book' | 'close' | 'leaf' | 'clock' | 'chevron' | 'trash' | 'more' | 'star' | 'refresh' | 'alert'
  | 'heading' | 'text' | 'formula' | 'cells' | 'ruled' | 'image' | 'divider'
  | 'single-choice' | 'multiple-choice' | 'fill-blanks' | 'matching' | 'sequence'
  | 'short-answer' | 'drag-drop' | 'long-answer' | 'eye' | 'save' | 'cloud' | 'page' | 'palette' | 'copy' | 'minus'

const paths: Record<IconName, React.ReactNode> = {
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
  files: <><path d="M14 2H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
  pdf: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h2.5a1.5 1.5 0 0 1 0 3H8v-3Zm0 3v2m6-5h1.2a2 2 0 0 1 0 4H14v-4Zm0 0v4m6-4h-2v4m0-2h1.5"/></>,
  grid: <><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  minus: <path d="M5 12h14"/>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 5a1 1 0 0 0-1-1H6a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1"/></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
  sparkle: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3Z"/><path d="m19 14 1 2.5 2.5 1-2.5 1L19 21l-1-2.5-2.5-1 2.5-1L19 14Z"/></>,
  book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></>,
  close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  leaf: <><path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-6 10-16Z"/><path d="M4 21c3-5 6-8 12-11"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  chevron: <path d="m9 18 6-6-6-6"/>,
  trash: <><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/><path d="M3 7h18"/></>,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3"/>,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>,
  refresh: <><path d="M20 5v5h-5M4 19v-5h5"/><path d="M5.2 9a7.5 7.5 0 0 1 12.1-3.1L20 10M4 14l2.7 4.1A7.5 7.5 0 0 0 18.8 15"/></>,
  alert: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5m0 4h.01"/></>,
  heading: <path d="M5 5v14M19 5v14M5 12h14"/>,
  text: <path d="M4 5h16M4 10h16M4 15h16M4 20h10"/>,
  formula: <path d="M18 5H6l7 7-7 7h12"/>,
  cells: <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/></>,
  ruled: <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18"/></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-4 4 3 4-5 5 5"/></>,
  divider: <path d="M3 12h18"/>,
  'single-choice': <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/></>,
  'multiple-choice': <><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/></>,
  'fill-blanks': <path d="M3 8h7m4 0h7M3 16h3m12 0h3m-12 2h6m-3-7v4"/>,
  matching: <><path d="m7 6 10 12M7 18 17 6"/><circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></>,
  sequence: <path d="M4 5h8M4 12h8M4 19h8m5-14v14m-3-3 3 3 3-3"/>,
  'short-answer': <path d="m5 14 9-9 4 4-9 9H5v-4Zm8-8 4 4M4 21h16"/>,
  'drag-drop': <><rect x="3" y="3" width="6" height="6" rx="1"/><path d="m10 10 5 5m-4 0h4v-4M14 4h6v6m0 4v6h-6m-4 0H4v-6"/></>,
  'long-answer': <path d="M5 3h14v18H5zM8 8h8M8 12h8m-8 4h5"/>,
  eye: <><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></>,
  save: <path d="M4 4h13l3 3v13H4zM8 4v5h8V4M8 20v-7h8v7"/>,
  cloud: <path d="M6 18a4 4 0 1 1 1-7.9 5 5 0 0 1 9.8 1.4A3.3 3.3 0 1 1 18 18H6Z"/>,
  page: <path d="M6 3h8l4 4v14H6zM14 3v5h4"/>,
  palette: <path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.5-3.3 1.5 1.5 0 0 1 1.2-2.5H18c2 0 3-1.6 3-3.5A9 9 0 0 0 12 3ZM7 12h.01M9 8h.01M14 7h.01M17 10h.01"/>,
}

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>
}
