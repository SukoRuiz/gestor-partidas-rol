/* Iconos de trazo (24×24), dibujados con el color del texto. */
const PATHS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  games: 'M12 2l9 5v10l-9 5-9-5V7zM12 2v20M3 7l9 5 9-5',
  campaigns: 'M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4zM8 9h8M8 13h6',
  groups: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 20a5 5 0 0 0-5-5',
  players: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM3 22a9 9 0 0 1 18 0',
  sheets: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h6',
  sheetLandscape: 'M2 5h15l5 5v9H2zM17 5v5h5M5 13h10M5 16h7',
  stats: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  users: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zM9 12l2 2 4-4',
  settings: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.5-4.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  back: 'M19 12H5M11 18l-6-6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12l5 5 9-10',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  table: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16',
  image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  print: 'M6 9V3h12v6M6 17H3v-7h18v7h-3M6 14h12v7H6z',
  download: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  alignLeft: 'M4 3v18M8 7h12v4H8zM8 13h7v4H8z',
  alignCenterH: 'M12 3v4M12 11v2M12 17v4M5 7h14v4H5zM8 13h8v4H8z',
  alignRight: 'M20 3v18M4 7h12v4H4zM9 13h7v4H9z',
  alignTop: 'M3 4h18M7 8h4v12H7zM13 8h4v7h-4z',
  alignMiddle: 'M3 12h4M11 12h2M17 12h4M7 5h4v14H7zM13 8h4v8h-4z',
  alignBottom: 'M3 20h18M7 4h4v12H7zM13 9h4v7h-4z',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
  star: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  type: 'M5 6V4h14v2M12 4v16M9 20h6',
  unlock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 7.7-1.5',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  phone: 'M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  fx: 'M16 4.5a3 3 0 0 0-4.2 1.7L8.2 18.4A3 3 0 0 1 4 20M7.5 10h8',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  chevDown: 'M6 9l6 6 6-6',
  play: 'M7 4l13 8-13 8z',
  unlink: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1M3 3l18 18',
  book: 'M3 5a2 2 0 0 1 2-1h5a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H3zM21 5a2 2 0 0 0-2-1h-5a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h7z',
  chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  pen: 'M4 20h4L18.5 9.5l-4-4L4 16zM13 7l4 4M14 20h6',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, class: cls }: { name: IconName; size?: number; class?: string }) {
  return (
    <svg class={`icon ${cls ?? ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
