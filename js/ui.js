// Wspólne elementy interfejsu: ikony, okna (modal), komunikaty, zdjęcia.

import * as db from './db.js';
import { esc } from './util.js';
import { L, isPL } from './i18n.js';

const P = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  run: '<circle cx="14" cy="4.5" r="2"/><path d="M5 21l4-6 3 2 1-5 4 3h3M9 9l4-2 2 3"/>',
  bike: '<circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M5.5 17l4-8h6l3 8M9.5 9L8 6H6M15.5 9l-3 8H5.5M14 5h2.5"/>',
  magic: '<rect x="4" y="3" width="11" height="15" rx="2" transform="rotate(-8 9.5 10.5)"/><path d="M15.5 5.5l3.3.9a2 2 0 0 1 1.4 2.4l-2.9 10.7a2 2 0 0 1-2.4 1.4l-4-1.1"/><path d="M9.6 8.2c-1.2 1.1-2.3 2-2 3.2.3 1 1.5 1 2.1.3l-.5 1.8h1.6l-.6-1.6c.8.4 1.9 0 1.9-1 0-1.2-1.3-1.8-2.5-2.7z"/>',
  cook: '<path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-3zM2 11h20"/><path d="M9 7c0-1.5 1-1.5 1-3M14 7c0-1.5 1-1.5 1-3"/>',
  tasks: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  split: '<path d="M6 4v6a4 4 0 0 0 4 4h8M14 10l4 4-4 4M6 20v-2"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  sync: '<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  book: '<path d="M4 19.5V4.5A2.5 2.5 0 0 1 6.5 2H20v15H6.5A2.5 2.5 0 0 0 4 19.5 2.5 2.5 0 0 0 6.5 22H20v-5"/><path d="M8 7h8M8 11h6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5z" fill="currentColor"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.4 12h11.2L21 7H6.2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  flame: '<path d="M12 3c.5 3 3 4.5 4.5 6.5A6.5 6.5 0 1 1 6 11c.6 1 1.5 1.5 2.5 1.5C8 9 10 6 12 3z"/>',
  act: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  lang: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  geo: '<path d="M12 22s7-6.4 7-12a7 7 0 0 0-14 0c0 5.6 7 12 7 12z"/><rect x="9" y="7" width="6" height="5" rx="1"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h12v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16 13.5h2"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  scale: '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M8.5 10a3.5 3.5 0 0 1 7 0z"/><path d="M12 10l1.2-1.6"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  mountain: '<path d="M3 20l6.5-11 4 6.5L16 12l5 8z"/><path d="M9.5 9l1.8 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  map: '<path d="M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  repeat: '<path d="M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/>',
  pin: '<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7"/>',
  // Kategorie finansów
  utensils: '<path d="M4 3v6a3 3 0 0 0 6 0V3M7 3v18M17 21V3c-2.2 1.3-3.5 4-3.5 9H17"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 9.5V20h14V9.5M10 20v-6h4v6"/>',
  car: '<path d="M5 17H3v-5l2.2-5h13.6L21 12v5h-2M3 12h18M9.5 17h5"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
  taxi: '<path d="M5 17H3v-5l2.2-5h13.6L21 12v5h-2M3 12h18M9.5 17h5M10 7V4h4v3"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
  pill: '<path d="M10.5 20.5a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 7z"/><path d="M8.5 8.5l7 7"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/>',
  bag: '<path d="M5 7h14l-1 14H6z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
  plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  tv: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 3l4 4 4-4"/>',
  scooter: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 18h7M18 15.5 15 5h-3M7 13.5h8.3M3 10h6"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 21 2M16 7l3 3M18.5 4.5l2 2"/>',
  bulb: '<path d="M9 18h6M10 21.5h4"/><path d="M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.5.4.8 1 .8 1.7V18h6v-2c0-.7.3-1.3.8-1.7A6.5 6.5 0 0 0 12 2.5z"/>',
  wifi: '<path d="M2 8.8a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01"/>',
  sofa: '<path d="M4 11V8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3"/><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2zM5 18v2M19 18v2"/>',
  spray: '<path d="M8.5 10h7l1 3v8h-9v-8zM10 10V6h4M14 6l3-2M12 6V3.5M8 15h8.5"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10"/><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3"/>',
  train: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M8 17l-2 4M16 17l2 4M9 13.5h.01M15 13.5h.01"/>',
  stethoscope: '<path d="M5 3H4a1 1 0 0 0-1 1v5a5 5 0 0 0 10 0V4a1 1 0 0 0-1-1h-1"/><path d="M8 14v1a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
  droplet: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 11v2M13 17v2"/>',
  cards: '<rect x="3" y="7" width="11" height="14" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-2"/>',
  gamepad: '<path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.3 5H6.7a4 4 0 0 0-4 3.6L2 15a3 3 0 0 0 5.4 2.1L9 15h6l1.6 2.1A3 3 0 0 0 22 15l-.7-6.4a4 4 0 0 0-4-3.6z"/>',
  shirt: '<path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3a4 4 0 0 1-8 0z"/>',
  laptop: '<rect x="4" y="4" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8C10.5 4.5 7 4.5 7 6.5 7 8 9 8 12 8zM12 8c1.5-3.5 5-3.5 5-1.5C17 8 15 8 12 8z"/>',
  package: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8M7.5 5.5l9 5"/>',
  bed: '<path d="M3 5v15M3 16h18v4M21 16v-4a3 3 0 0 0-3-3h-7v7"/><circle cx="7" cy="12" r="2"/>',
  luggage: '<rect x="5" y="7" width="14" height="13" rx="2"/><path d="M9 7V4h6v3M9 11v5M15 11v5M8 20v1.5M16 20v1.5"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><path d="M7.5 7.5h.01"/>',
  trendUp: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  coins: '<circle cx="9" cy="9" r="6"/><path d="M15.5 9.2A6 6 0 1 1 9.2 15.5"/>',
  arrows: '<path d="M7 7h14M17 3l4 4-4 4M17 17H3M7 13l-4 4 4 4"/>',
  receipt: '<path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21z"/><path d="M9 8h6M9 12h6"/>',
  bank: '<path d="M3 10h18L12 4zM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  // Sporty
  paddle: '<path d="M2.5 14.5h19c-1 2.5-3 3.5-5 3.5h-9c-2 0-4-1-5-3.5zM8 21 18.5 5.5"/><path d="M17.5 3.5c1-1 2.5-.5 3 .5s-.2 2.2-1.5 2.5l-2 .5z"/>',
  wave: '<path d="M2 7c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0M2 12c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0M2 17c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0"/>',
  swim: '<circle cx="17" cy="7" r="2"/><path d="M4 13l4-4 4 3 3-2M2 18c1.7-1.3 3.3-1.3 5 0s3.3 1.3 5 0 3.3-1.3 5 0 3.3 1.3 5 0"/>',
  sail: '<path d="M3 18h18l-2 3H5zM12 3v15M12 3l7 12h-7M12 7l-5 8h5"/>',
  racket: '<ellipse cx="9" cy="10" rx="5" ry="6.5" transform="rotate(-45 9 10)"/><path d="M13.6 14.6 19.5 20.5M5.4 8.6l5 5M7.6 6.4l5 5M5.9 10.9l4-4M8.1 13.1l4-4"/><circle cx="18.5" cy="5.5" r="2"/>',
  walk: '<path d="M4 16v-2.4C4 11.5 3 10.5 3 8c0-2.7 1.5-6 4.5-6C9.4 2 10 3.8 10 5.5c0 3.1-2 5.7-2 8.7V16a2 2 0 1 1-4 0zM20 20v-2.4c0-2.1 1-3.1 1-5.6 0-2.7-1.5-6-4.5-6C14.6 6 14 7.8 14 9.5c0 3.1 2 5.7 2 8.7V20a2 2 0 1 0 4 0zM16 17h4M4 13h4"/>',
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  yoga: '<circle cx="12" cy="4.5" r="2"/><path d="M12 8v6M7 11l5-1 5 1M4 19c2-3 5-4 8-4s6 1 8 4M8 19h8"/>',
  stairs: '<path d="M3 20h5v-5h5v-5h5V5h3"/>',
  snow: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5"/>',
  skate: '<path d="M5 3h5v7l7 2a3 3 0 0 1 3 3v1H5zM3 20h18M8 16v4M17 16v4"/>',
  skateboard: '<path d="M2 13c1 1 2 1.5 3.5 1.5h13c1.5 0 2.5-.5 3.5-1.5"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5l4 3-1.5 4.5h-5L8 10.5zM12 3v4.5M16 10.5l4.5-1.5M14.5 15l2.5 4M9.5 15 7 19M8 10.5 3.5 9"/>',
  bball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6a9 9 0 0 1 0 12.8M18.4 5.6a9 9 0 0 0 0 12.8"/>',
  golf: '<path d="M10 18V3l7 3.5-7 3.5"/><path d="M4 19.5c0 .9 3.6 1.5 8 1.5s8-.6 8-1.5-3.6-1.7-8-1.7-8 .8-8 1.7z"/>',
  glove: '<path d="M8 17c-1.5-1-2.5-2.5-2.5-4.5V8a5 5 0 0 1 5-5h3A5.5 5.5 0 0 1 19 8.5v4a4.5 4.5 0 0 1-3 4.5zM5.5 9.5c2.5 0 5 1.5 5.5 4.5M8 17h8v4H8z"/>',
  // Pogoda
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z"/>',
  cloudSun: '<path d="M12 2v2M4.9 4.9l1.4 1.4M20 12h2M19.1 4.9l-1.4 1.4M15.9 12.7A4 4 0 0 0 10 8.5"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6z"/>',
  fog: '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2M8 17h8M6 21h10"/>',
  drizzle: '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2M8 14v1M8 19v1M12 16v1M12 21v1M16 14v1M16 19v1"/>',
  rain: '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2M8 14v6M12 16v6M16 14v6"/>',
  storm: '<path d="M6 16.3A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 .5 9"/><path d="M13 11l-4 6h6l-4 6"/>',
  thermo: '<path d="M14 4v10.5a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z"/>',
  // Drobne znaczki
  compass: '<circle cx="12" cy="12" r="9"/><path d="M16 8l-2 6-6 2 2-6z"/>',
  ruler: '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0zM14.5 12.5l2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2"/>',
  mapPin: '<path d="M12 22s7-6.4 7-12a7 7 0 0 0-14 0c0 5.6 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  cake: '<path d="M4 21v-8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8M2 21h20M4 16c1.3 0 2-1 4-1s2.7 1 4 1 2-1 4-1 2.7 1 4 1M12 11V8"/><path d="M12 4c.7.8 1 1.5 1 2a1 1 0 0 1-2 0c0-.5.3-1.2 1-2z"/>',
  umbrella: '<path d="M2 12a10 10 0 0 1 20 0zM12 12v7a2 2 0 0 1-4 0"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12h.01"/>',
  skull: '<path d="M12 3a8 8 0 0 0-5 14.2V20a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-2.8A8 8 0 0 0 12 3z"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><path d="M10 21v-2.5M14 21v-2.5M12 15.5l-.8 1.5h1.6z"/>',
  mood1: '<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01M8 16.5c2.5-2.3 5.5-2.3 8 0"/>',
  mood2: '<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01M9 16c2-1.2 4-1.2 6 0"/>',
  mood3: '<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01M9 15h6"/>',
  mood4: '<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01M9 14.5c1.7 1.6 4.3 1.6 6 0"/>',
  mood5: '<circle cx="12" cy="12" r="9"/><path d="M9 9.5h.01M15 9.5h.01M8 13.5h8a4 4 0 0 1-8 0z"/>',
};
export const icon = (name, size = 20) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
// Ikona w linii tekstu (rośnie z fontem): w etykietach, chipach, kafelkach kategorii
export const ico = (name, size = "1.15em") => icon(name, size).replace('class="ic"', 'class="ic ic-i"');
// Wyróżniony przycisk „Dziś” – skok do bieżącego dnia (Dziś, Muzyka, Migawki, Kalendarz)
// Przycisk zawsze zajmuje miejsce (gdy niepotrzebny – niewidoczny), żeby strzałki obok nie skakały
export const todayBtn = (href, hidden = false) => `<a class="btn sm today-jump${hidden ? ' is-hidden' : ''}" href="${href}" title="${L('Przejdź do dzisiaj', 'Go to today')}"${hidden ? ' aria-hidden="true" tabindex="-1"' : ''}><span>${L('Dziś', 'Today')}</span><span class="tj-arrow" aria-hidden="true">⇥</span></a>`;

// ---------- Komunikaty ----------
// Kilka komunikatów naraz układa się jeden nad drugim (najnowszy na dole), zamiast nachodzić na siebie;
// ten sam tekst nie dubluje się.
const toasts = [];
function layoutToasts() {
  let off = 0;
  for (let i = toasts.length - 1; i >= 0; i--) {
    const t = toasts[i];
    t.style.setProperty('--ty', `${-off}px`);
    off += t.offsetHeight + 8;
  }
}
function dropToast(el) {
  const i = toasts.indexOf(el);
  if (i >= 0) toasts.splice(i, 1);
  el.classList.remove('show');
  setTimeout(() => el.remove(), 300);
  layoutToasts();
}
export function toast(msg, ms = 2200) {
  toasts.filter((t) => t.textContent === String(msg)).forEach(dropToast);
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  toasts.push(el);
  layoutToasts();
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => dropToast(el), ms);
  // usunięcie z zewnątrz (np. komunikat postępu) też porządkuje stos
  const remove = el.remove.bind(el);
  el.remove = () => { const i = toasts.indexOf(el); if (i >= 0) { toasts.splice(i, 1); layoutToasts(); } remove(); };
  return el;
}
// Jednolite potwierdzenia po zapisie/usunięciu (z własnym tekstem albo domyślnym)
export const savedToast = (what) => toast(what || L('Zapisano', 'Saved'));
export const deletedToast = (what) => toast(what || L('Usunięto', 'Deleted'));

// ---------- Modal ----------
let modalCleanup = null;
// Gest/przycisk „wstecz” zamyka okno zamiast cofać stronę: przy otwarciu dokładamy wpis w historii
// (ten sam adres), a „wstecz” tylko go zdejmuje. Okno zamknięte krzyżykiem zdejmuje wpis samo.
window.addEventListener('popstate', (e) => {
  if (!modalCleanup || e.state?.modal) return;
  if (!leaveOk()) { history.pushState({ ...(history.state || {}), modal: true }, ''); return; } // „wstecz” na telefonie: okno zostaje
  modalCleanup(); modalCleanup = null;
});
// Dłuższy tekst wpisany w formularzu okna nie znika po przypadkowym „wstecz”, X, Esc ani kliknięciu w tło (data-draft = okno samo pamięta szkic)
function leaveOk() {
  const lost = [...document.querySelectorAll('.modal-wrap form:not([data-draft]) textarea')].some((t) => t.value.trim() !== t.defaultValue.trim() && t.value.trim().length > 20);
  return !lost || confirm(L('Zamknąć bez zapisywania? Wpisany tekst przepadnie.', 'Close without saving? The text you typed will be lost.'));
}
const userClose = () => { if (modalCleanup && leaveOk()) closeModal(); };
let modalOpener = null; // element, który miał fokus przed otwarciem okna – po zamknięciu wraca na niego
export function openModal(html, { onMount, wide = false } = {}) {
  if (modalCleanup) { modalCleanup(true); modalCleanup = null; } // okno zamiast okna: wpis w historii zostaje
  else {
    modalOpener = document.activeElement;
    if (!history.state?.modal) history.pushState({ ...(history.state || {}), modal: true }, '');
  }
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" tabindex="-1">
    <button type="button" class="icon-btn modal-x" data-close aria-label="${L('Zamknij', 'Close')}" title="${L('Zamknij', 'Close')}">${icon('close')}</button>${html}</div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('no-scroll');
  const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) userClose(); };
  // Zamknięcie kliknięciem w tło tylko, gdy i naciśnięcie, i puszczenie było na tle
  // (zaznaczanie tekstu w polu z puszczeniem myszy poza oknem nie zamyka formularza).
  let downOnBg = false;
  wrap.addEventListener('pointerdown', (e) => { downOnBg = e.target === wrap; });
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || (e.target === wrap && downOnBg)) userClose();
    downOnBg = false;
  });
  document.addEventListener('keydown', onKey);
  modalCleanup = (replacing = false) => {
    document.removeEventListener('keydown', onKey); wrap.remove(); document.querySelectorAll('.tp-pop').forEach((n) => n.remove()); document.body.classList.remove('no-scroll');
    if (!replacing) {
      const o = modalOpener; modalOpener = null;
      // (bez pól tekstowych – na telefonie fokus w polu wysunąłby klawiaturę)
      if (o && o.isConnected && typeof o.focus === 'function' && o !== document.body && !o.matches?.('input, textarea, select')) { try { o.focus({ preventScroll: true }); } catch { /* brak */ } }
      document.dispatchEvent(new Event('dpd:modalclose'));
    }
  };
  requestAnimationFrame(() => wrap.classList.add('show'));
  const modal = wrap.querySelector('.modal');
  const h = modal.querySelector('h2, h3');
  if (h) { h.id ||= `mh-${Date.now().toString(36)}`; modal.setAttribute('aria-labelledby', h.id); }
  hydrateImages(modal);
  onMount?.(modal);
  // pole z autofocus ma pierwszeństwo (np. minuty w nowej sesji – data jest już dzisiejsza)
  const first = modal.querySelector('[autofocus]') || modal.querySelector('input:not([type=hidden]):not([type=file]), textarea, select');
  if (first && window.matchMedia('(min-width: 820px)').matches) { first.focus(); try { first.setSelectionRange(first.value.length, first.value.length); } catch { /* data, liczba, lista */ } } // kursor za tekstem
  else if (!modal.contains(document.activeElement)) { try { modal.focus({ preventScroll: true }); } catch { /* brak */ } }
  return modal;
}
export function closeModal() {
  if (!modalCleanup) return;
  modalCleanup(); modalCleanup = null;
  // Zdejmij wpis okna z historii – ale dopiero po chwili i tylko gdy nie otwarto kolejnego okna
  // ani nie przechodzimy na inną stronę (inaczej „wstecz” cofnęłoby tę zmianę).
  const href = location.href;
  setTimeout(() => { if (!modalCleanup && history.state?.modal && location.href === href) history.back(); }, 0);
}

export function confirmBox(text) { return window.confirm(text); }

// Gwiazdki w formularzach
export function bindStars(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action="set-stars"]');
    if (!b) return;
    const name = b.dataset.name;
    const r = b.getBoundingClientRect();
    const leftHalf = e.clientX && e.clientX - r.left < r.width / 2;
    const v = Number(b.dataset.value) - (leftHalf ? 0.5 : 0);
    const input = root.querySelector(`input[name="${name}"]`);
    const nv = Number(input.value) === v ? 0 : v;
    input.value = nv;
    root.querySelectorAll(`[data-action="set-stars"][data-name="${name}"]`).forEach((s) => {
      const i = Number(s.dataset.value);
      s.classList.toggle('on', nv >= i);
      s.classList.toggle('half', nv < i && nv >= i - 0.5);
    });
    const numEl = root.querySelector(`[data-stars-num="${name}"]`);
    if (numEl) numEl.textContent = nv ? (isPL() ? String(nv).replace('.', ',') : String(nv)) : '';
  });
}

// Wybór "pigułek" (radio jako przyciski)
export function bindPills(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pill]');
    if (!b) return;
    const name = b.dataset.pill;
    const input = root.querySelector(`input[name="${name}"]`);
    const same = input.value === b.dataset.value;
    input.value = same && b.closest('[data-toggleable]') ? '' : b.dataset.value;
    root.querySelectorAll(`[data-pill="${name}"]`).forEach((p) => p.classList.toggle('on', p.dataset.value === input.value));
  });
}
export const pills = (name, options, value, { toggleable = true } = {}) =>
  `<div class="pills"${toggleable ? ' data-toggleable' : ''}><input type="hidden" name="${name}" value="${esc(value ?? '')}">${Object.entries(options)
    .map(([v, l]) => `<button type="button" class="pill${String(value) === v ? ' on' : ''}" data-pill="${name}" data-value="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

export const formData = (form) => Object.fromEntries(new FormData(form).entries());

// ---------- Zdjęcia ----------
// <img data-blob="ścieżka"> -> ładuje z lokalnej bazy / Supabase, leniwie.
const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const en of entries) if (en.isIntersecting) { io.unobserve(en.target); loadImg(en.target); }
}, { rootMargin: '300px' }) : null;

async function loadImg(img) {
  let url = null;
  try { url = await db.getBlobUrl(img.dataset.blob); } catch { /* brak sieci / błąd bazy – pokażemy brak zdjęcia */ }
  if (url) { img.src = url; img.classList.add('loaded'); }
  else img.classList.add('missing');
}
export function hydrateImages(root) {
  root.querySelectorAll('img[data-blob]:not([src])').forEach((img) => (io ? io.observe(img) : loadImg(img)));
}

// Zmniejsza zdjęcie (max bok, JPEG) – oszczędza miejsce w chmurze.
export async function compressImage(file, maxSide = 1600, quality = 0.82) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { bmp = await new Promise((res, rej) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = () => { URL.revokeObjectURL(u); rej(new Error(L('Nie da się odczytać zdjęcia (format HEIC?)', 'Cannot read this photo (HEIC format?)'))); }; i.src = u; }); }
  const w = bmp.width, h = bmp.height, s = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  // limit pliku to 1 MB – przy bardzo szczegółowych zdjęciach obniżamy jakość, aż się zmieści
  let q = quality, blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q));
  while (blob && blob.size > 900 * 1024 && q > 0.45) { q -= 0.1; blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q)); }
  return blob;
}

export function downloadText(filename, text, type = 'text/markdown') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Szybka podpowiedź dla elementów z atrybutem data-tip (np. kratki mapy roku).
const tip = document.createElement('div');
tip.className = 'tip';
document.addEventListener('mouseover', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (!t) { tip.remove(); return; }
  tip.textContent = t.dataset.tip;
  if (!tip.isConnected) document.body.appendChild(tip);
  const r = t.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2))}px`;
  tip.style.top = `${r.top - tip.offsetHeight - 6 < 8 ? r.bottom + 6 : r.top - tip.offsetHeight - 6}px`; // brak miejsca u góry = pod elementem
});
document.addEventListener('scroll', () => tip.remove(), true);

// Wybór roku: "Wszystkie" + lata z danymi (najnowsze pierwsze). sel: 'all' albo 'RRRR'.
export function pickYear(p, dates) {
  const cur = new Date().getFullYear().toString();
  const years = [...new Set([cur, ...dates.map((d) => d.slice(0, 4))])].sort().reverse();
  const sel = p.y === 'all' ? 'all' : years.includes(p.y) ? p.y : cur;
  return { years, sel, inSel: (d) => sel === 'all' || (d || '').startsWith(sel) };
}
export const yearChips = (route, years, sel, extra = {}) => {
  const href = (y) => `#/${route}?${new URLSearchParams(Object.entries({ ...extra, y }).filter(([, v]) => v))}`;
  return `<div class="chips year-sel"><a class="chip${sel === 'all' ? ' on' : ''}" href="${href('all')}">${L('Wszystkie lata', 'All years')}</a>${years.map((y) => `<a class="chip${sel === y ? ' on' : ''}" href="${href(y)}">${y}</a>`).join('')}</div>`;
};

export const emptyState = (text, action = '') => `<div class="empty"><p>${text}</p>${action}</div>`;

// ---------- Sortowanie tabel po kliknięciu w nagłówek ----------
// Nagłówek: <th data-sort="klucz" data-type="num|text">, wiersz: data-s-klucz="wartość".
// Klik w tę samą kolumnę odwraca kierunek; wybór zapamiętujemy (localStorage). Przy stronicowaniu
// (wiersze z atrybutem hidden) liczba widocznych wierszy zostaje ta sama.
export const sortTh = (key, label, type = 'text', cls = '') => `<th data-sort="${key}" data-type="${type}"${cls ? ` class="${cls}"` : ''} tabindex="0" aria-sort="none"><span class="th-sort">${label}<i aria-hidden="true"></i></span></th>`;
export function sortableTable(table, { store, key = null, dir = 'desc' } = {}) {
  if (!table) return;
  let st = { key, dir };
  try { st = { ...st, ...JSON.parse(localStorage.getItem(store) || '{}') }; } catch { /* brak */ }
  const ths = [...table.querySelectorAll('th[data-sort]')];
  if (!ths.some((th) => th.dataset.sort === st.key)) st.key = key;
  const apply = () => {
    const th = ths.find((x) => x.dataset.sort === st.key); if (!th) return;
    const tb = table.tBodies[0], rows = [...tb.rows], shown = rows.filter((r) => !r.hidden).length;
    const num = th.dataset.type === 'num', k = `s${st.key[0].toUpperCase()}${st.key.slice(1)}`;
    const val = (r) => (num ? Number(r.dataset[k]) || 0 : String(r.dataset[k] || ''));
    rows.sort((a, b) => { const x = val(a), y = val(b); const c = num ? x - y : x.localeCompare(y, undefined, { sensitivity: 'base' }); return st.dir === 'asc' ? c : -c; });
    rows.forEach((r, i) => { tb.appendChild(r); if (shown < rows.length) r.hidden = i >= shown; });
    ths.forEach((x) => { const on = x === th; x.classList.toggle('sorted', on); x.setAttribute('aria-sort', on ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none'); x.querySelector('i').textContent = on ? (st.dir === 'asc' ? '↑' : '↓') : ''; });
  };
  const click = (th) => {
    if (st.key === th.dataset.sort) st.dir = st.dir === 'asc' ? 'desc' : 'asc';
    else { st.key = th.dataset.sort; st.dir = th.dataset.type === 'text' ? 'asc' : 'desc'; }
    try { localStorage.setItem(store, JSON.stringify(st)); } catch { /* brak */ }
    apply();
  };
  ths.forEach((th) => {
    th.addEventListener('click', () => click(th));
    th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(th); } });
  });
  apply();
}

// Układanie listy przeciąganiem za uchwyt ⋮⋮ (mysz i dotyk): Zakupy i Notatki. Wiersze mają data-id; done dostaje id w nowej kolejności.
export const dragHandle = () => `<span class="shop-drag" data-drag title="${L('Przeciągnij, żeby zmienić kolejność', 'Drag to reorder')}" aria-hidden="true"><svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg></span>`;
export function dragSort(box, done) {
  const ids = () => [...box.children].map((x) => x.dataset.id).filter(Boolean);
  box.addEventListener('click', (e) => { if (e.target.closest('[data-drag]')) { e.preventDefault(); e.stopPropagation(); } }); // uchwyt w linku nie otwiera wiersza
  box.addEventListener('dragstart', (e) => e.preventDefault());
  box.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('[data-drag]'); if (!h) return;
    e.preventDefault();
    const row = h.closest('[data-id]'), before = ids().join();
    row.classList.add('dragging'); box.classList.add('sorting');
    // nasłuch na oknie (nie na uchwycie): przestawienie wiersza w DOM zrywa przechwycenie wskaźnika
    let raf = 0, y = e.clientY;
    const place = () => {
      const after = [...box.children].filter((x) => x !== row).find((x) => { const r = x.getBoundingClientRect(); return y < r.top + r.height / 2; });
      if (after) { if (row.nextElementSibling !== after) box.insertBefore(row, after); } else if (box.lastElementChild !== row) box.appendChild(row);
    };
    // przy krawędzi przewijamy listę albo ekran, żeby dało się przenieść daleko
    const own = box.scrollHeight > box.clientHeight + 1 && getComputedStyle(box).overflowY !== 'visible';
    const tick = () => {
      const r = own ? box.getBoundingClientRect() : { top: 0, bottom: innerHeight }, d = y < r.top + (own ? 32 : 80) ? -10 : y > r.bottom - (own ? 32 : 120) ? 10 : 0;
      if (d) { if (own) box.scrollTop += d; else scrollBy(0, d); place(); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const move = (ev) => { y = ev.clientY; place(); };
    const up = () => {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      row.classList.remove('dragging'); box.classList.remove('sorting');
      if (ids().join() !== before) done(ids());
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
