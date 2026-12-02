import { ablageLesen, ablageSchreiben } from './einstellungen';

export const FARBSCHEMATA = ['system', 'hell', 'dunkel'] as const;
export const DICHTEN = ['standard', 'kompakt'] as const;
type Farbschema = (typeof FARBSCHEMATA)[number];
type Dichte = (typeof DICHTEN)[number];

const SCHLUESSEL = 'darstellung';
const systemDunkel = matchMedia('(prefers-color-scheme: dark)');
const gespeichert = ablageLesen<Partial<{ farbschema: Farbschema; dichte: Dichte }> | null>(SCHLUESSEL, null);
export const darstellung = $state({
  farbschema: FARBSCHEMATA.find((w) => w === gespeichert?.farbschema) ?? 'system',
  dichte: DICHTEN.find((w) => w === gespeichert?.dichte) ?? 'standard',
});

function anwenden() {
  const dunkel = darstellung.farbschema === 'dunkel' || (darstellung.farbschema === 'system' && systemDunkel.matches);
  document.documentElement.dataset.farbschema = dunkel ? 'dunkel' : 'hell';
  document.documentElement.dataset.dichte = darstellung.dichte;
}

export function darstellungStarten() {
  anwenden();
  systemDunkel.addEventListener('change', anwenden);
}

export function darstellungSetzen(wahl: Partial<{ farbschema: Farbschema; dichte: Dichte }>) {
  Object.assign(darstellung, wahl);
  ablageSchreiben(SCHLUESSEL, $state.snapshot(darstellung));
  anwenden();
}
