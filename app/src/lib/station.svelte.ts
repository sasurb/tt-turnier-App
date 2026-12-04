import type { StationOeffnenAntwort } from '@shared/protokoll';
import { gptLocalStorage } from './gptSpeicher';
import { gemerkteTurniere, turnierAbmelden } from './einstellungen';
import { setzeSitzung } from './app.svelte';
import { ersetze } from './router.svelte';

const KEY = 'station-aktiv';
function lesen(): StationOeffnenAntwort | null {
  try {
    const s = JSON.parse(gptLocalStorage.getItem(KEY) ?? 'null') as StationOeffnenAntwort | null;
    return s && /^st-[a-f0-9]{64}$/.test(s.token) && typeof s.turnier === 'string'
      && (s.modus === 'spielfeld' || s.modus === 'pausenraum') ? s : null;
  } catch { return null; }
}
export const station = $state<{aktiv: StationOeffnenAntwort | null}>({aktiv: lesen()});
function normaleAnmeldungenEntfernen() {
  setzeSitzung(null);
  for (const t of gemerkteTurniere()) if (t.token) turnierAbmelden(t.id);
}
if (station.aktiv) normaleAnmeldungenEntfernen();
export function stationAktivieren(s: StationOeffnenAntwort) {
  gptLocalStorage.setItem(KEY, JSON.stringify(s));
  if (lesen()?.token !== s.token) throw new Error('Der Stationsmodus kann nicht dauerhaft gesichert werden.');
  station.aktiv = s;
  normaleAnmeldungenEntfernen();
}
export function stationFreigeben() {
  gptLocalStorage.removeItem(KEY);
  station.aktiv = null;
}
addEventListener('storage', () => {
  const s = lesen();
  if (s && s.token !== station.aktiv?.token) {
    station.aktiv = s;
    normaleAnmeldungenEntfernen();
  } else if (!s && station.aktiv) {
    ersetze('station-beendet');
    station.aktiv = null;
  }
});
