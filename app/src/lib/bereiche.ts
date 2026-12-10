/**
 * Bereiche (Reiter) der Turnieransicht mit Farbe und Symbol (ab 0.20).
 * Die Farbe steht in app.css als --b-<bereich>; das Merkmal data-bereich="<bereich>" setzt --bereich.
 */

export const BEREICHE = [
  'leitstand',
  'meine',
  'spiele',
  'tische',
  'tabellen',
  'teilnehmer',
  'kasse',
  'konkurrenzen',
  'zugaenge',
  'nachrichten',
  'drucken',
  'pool',
  'einstellungen',
  'live',
] as const;
export type Bereich = (typeof BEREICHE)[number];

/** Bestandteil eines Symbols: Pfad, Kreis [cx, cy, r] oder Ellipse [cx, cy, rx, ry] */
export type SymbolTeil = { d: string } | { c: [number, number, number] } | { e: [number, number, number, number] };

/** Strichsymbole 24 × 24 (eigene Zeichnung, Linienstärke 2) */
export const SYMBOLE: Record<Bereich | 'stationen' | 'einklappen' | 'ausklappen' | 'hilfe' | 'turniere' | 'sparte' | 'kalender' | 'zulassung' | 'person' | 'paar' | 'mannschaft', SymbolTeil[]> = {
  leitstand: [{ d: 'M3 4h18v12H3z' }, { d: 'M8 20h8M12 16v4M3 10h18M12 4v12' }],
  meine: [{ c: [12, 8, 4] }, { d: 'M4 21c0-4 4-6 8-6s8 2 8 6' }],
  spiele: [{ d: 'M9 6h11M9 12h11M9 18h11' }, { c: [4.5, 6, 1.5] }, { c: [4.5, 12, 1.5] }, { c: [4.5, 18, 1.5] }],
  tische: [{ d: 'M2 9h20v6H2z' }, { d: 'M12 9v6M5 15v5M19 15v5' }],
  tabellen: [{ d: 'M2 20h20M3 20v-6h6v6M9 20V9h6v11M15 20v-4h6v4' }],
  teilnehmer: [{ c: [9, 8, 3.5] }, { d: 'M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c2.4.6 4 2.4 4 5.4' }],
  kasse: [{ c: [12, 12, 9] }, { d: 'M15.5 8.6a4.5 4.5 0 1 0 0 6.8M7 10.8h6M7 13.4h6' }],
  // ab 0.33: Pokal mit Stern, deutlich verschieden vom schlichten Pokal für „Meine Turniere“
  konkurrenzen: [{ d: 'M7 3h10v5a5 5 0 0 1-10 0zM5 4H3v2a4 4 0 0 0 4 4M19 4h2v2a4 4 0 0 1-4 4M12 13v4M8 21h8M9 17h6v4H9z' }, { d: 'M12 5l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 7.1l2-.3z' }],
  stationen: [{ d: 'M6 3h12v18H6zM9 7h6M9 11h6M9 15h2m2 0h2' }],
  // ab 09.12.2026: Briefumschlag für den Bereich „Nachrichten“
  nachrichten: [{ d: 'M3 6h18v12H3z' }, { d: 'M3 6l9 7 9-7' }],
  zugaenge: [{ c: [8, 15, 4] }, { d: 'M11 12l9-9M17 6l3 3M14.5 8.5l2 2' }],
  drucken: [{ d: 'M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2' }, { d: 'M7 14h10v7H7z' }],
  pool: [{ e: [12, 5, 8, 3] }, { d: 'M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' }],
  einstellungen: [{ d: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0' }, { c: [16, 6, 2] }, { c: [10, 12, 2] }, { c: [18, 18, 2] }],
  live: [{ d: 'M3 5h18v12H3z' }, { d: 'M8 21h8' }, { c: [12, 11, 2.5] }],
  einklappen: [{ d: 'M15 6l-6 6 6 6M20 4v16' }],
  ausklappen: [{ d: 'M9 6l6 6-6 6M4 4v16' }],
  hilfe: [{ c: [12, 12, 9] }, { d: 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h0' }],
  turniere: [{ d: 'M8 3h8v4a4 4 0 0 1-8 0zM5 4H3v2a3 3 0 0 0 5 2M19 4h2v2a3 3 0 0 1-5 2M12 11v5M8 21h8M9 16h6v5H9z' }],
  sparte: [{ d: 'M3 21h18M5 21V9l7-5 7 5v12M10 21v-6h4v6' }],
  // ab 08.12.2026: Konkurrenz-Karten der Anmeldeseite
  kalender: [{ d: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5' }, { d: 'M8 14h2M14 14h2M8 17h2' }],
  zulassung: [{ d: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z' }, { d: 'M9 12l2 2 4-4' }],
  person: [{ c: [12, 7, 4] }, { d: 'M5 21c0-4 3-6.5 7-6.5s7 2.5 7 6.5' }],
  paar: [{ c: [8, 8, 3] }, { c: [16, 8, 3] }, { d: 'M2 20c0-3 2.5-5 6-5 1.6 0 3 .4 4 1.2 1-.8 2.4-1.2 4-1.2 3.5 0 6 2 6 5' }],
  mannschaft: [{ c: [12, 6, 2.5] }, { c: [5, 9, 2.2] }, { c: [19, 9, 2.2] }, { d: 'M7 21c0-3 2-5 5-5s5 2 5 5M1.5 19c0-2.5 1.5-4 3.5-4M22.5 19c0-2.5-1.5-4-3.5-4' }],
};
