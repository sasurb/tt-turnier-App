import { ablageSchreiben } from './einstellungen';

export const FARBSCHEMATA = ['system', 'hell', 'dunkel'] as const;
export const DICHTEN = ['standard', 'kompakt'] as const;
type Farbschema = (typeof FARBSCHEMATA)[number];
type Dichte = (typeof DICHTEN)[number];

const SCHLUESSEL = 'darstellung';
const systemDunkel = matchMedia('(prefers-color-scheme: dark)');

// Die dauerhafte Fußzeilenwahl entfällt. Alte manuelle Auswahl nicht erneut
// übernehmen, da sie ohne das weggefallene Formular nicht zurückgesetzt werden könnte.
// Die Oberfläche folgt dem Systemfarbschema und dem responsiven Layout.
export const darstellung = $state<{ farbschema: Farbschema; dichte: Dichte }>({
  farbschema: 'system',
  dichte: 'standard',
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

/** Für alternative Einstelloberflächen weiterhin verfügbar, nicht mehr im Fußbereich. */
export function darstellungSetzen(wahl: Partial<{ farbschema: Farbschema; dichte: Dichte }>) {
  Object.assign(darstellung, wahl);
  ablageSchreiben(SCHLUESSEL, $state.snapshot(darstellung));
  anwenden();
}
