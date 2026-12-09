/** Ab 08.12.2026 (Leitstand), ab 09.12.2026 gemeinsam genutzt: Farbe je Konkurrenz nach ihrer Reihenfolge im Turnier */
export const KONKURRENZ_FARBEN = ['#2563eb', '#9333ea', '#0f766e', '#c2410c', '#db2777', '#4338ca', '#0e7490', '#78350f'] as const;

export function farbeVonKonkurrenz(reihe: readonly string[], kid: string): string {
  const i = reihe.indexOf(kid);
  return KONKURRENZ_FARBEN[(i < 0 ? 0 : i) % KONKURRENZ_FARBEN.length]!;
}
