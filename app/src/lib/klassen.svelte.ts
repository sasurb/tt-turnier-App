import { MAX_KLASSEN } from '@shared/protokoll';
import { app } from './app.svelte';
import { api } from './dienste';
import { ablageLesen, ablageSchreiben, geraetKlassen, geraetSkala, setzeGeraetKlassen, setzeGeraetSkala } from './einstellungen';
import { skalaPruefen, skalaSetzen } from './engine/stufen';
import type { SkalaStufe } from '@shared/protokoll';
import { aktiveSparteId } from './sparte.svelte';

/**
 * Begriffe für Leistungsklassen (z. B. „Anfänger“, „Fortgeschritten“, „A“, „B“).
 * Persönliche Vorgaben liegen im Konto auf dem Server, sonst nur auf dem Gerät.
 * Jeder neu eingetippte Begriff wird gemerkt und beim nächsten Tippen vorgeschlagen.
 */
export const klassen = $state<{ liste: string[]; geladen: boolean; skala: SkalaStufe[] | null }>({
  liste: geraetKlassen(),
  geladen: false,
  skala: null,
});

/* Ab 0.23: Wertungsskala der Sparte – beim Start die Kopie des Geräts, nach dem Laden die vom Server */
function skalaUebernehmen(roh: unknown) {
  const g = roh ? skalaPruefen(roh) : null;
  klassen.skala = g && g.ok ? g.skala : null;
  skalaSetzen(klassen.skala);
}
skalaUebernehmen(geraetSkala());

function onlineKonto() {
  return app.server.art === 'bereit' && app.sitzung && app.server.info.kennungen ? app.sitzung : null;
}

type KlassenCache = { klassen: string[]; skala: SkalaStufe[] | null };
const cacheSchluessel = (id: number) => 'tt.klassen.konto.' + id;
function cacheLesen(id: number): KlassenCache {
  return ablageLesen<KlassenCache>(cacheSchluessel(id), { klassen: [], skala: null });
}
function werteUebernehmen(e: { klassen: string[]; skala?: SkalaStufe[] | null }) {
  klassen.liste = e.klassen;
  skalaUebernehmen(e.skala ?? null);
}
function cacheSchreiben(id: number) {
  ablageSchreiben(cacheSchluessel(id), { klassen: klassen.liste, skala: klassen.skala });
}

export async function klassenLaden(): Promise<void> {
  const konto = app.sitzung;
  const s = onlineKonto();
  if (konto) werteUebernehmen(cacheLesen(konto.konto.id));
  else { klassen.liste = geraetKlassen(); skalaUebernehmen(geraetSkala()); }
  if (!s) {
    klassen.geladen = true;
    return;
  }
  try {
    const e = await api.kontoEinstellungen(s.token, aktiveSparteId(), true);
    if (app.sitzung?.token !== s.token) return;
    werteUebernehmen(e);
    cacheSchreiben(s.konto.id);
  } catch {
    // Der Cache ist nach Konto getrennt; nie die Vorgaben eines anderen Kontos übernehmen.
  } finally {
    klassen.geladen = true;
  }
}

/** Liste ersetzen (persönlich, bei einem Konto erst nach erfolgreicher Serverantwort übernehmen). */
export async function klassenSpeichern(liste: string[]): Promise<void> {
  const sauber = [...new Set(liste.map((k) => k.trim().slice(0, 40)).filter(Boolean))].slice(0, MAX_KLASSEN);
  const s = onlineKonto();
  if (app.sitzung && !s) throw new Error('Persönliche Kontovorgaben können nur bei bestehender Verbindung gespeichert werden.');
  if (s) {
    const e = await api.kontoEinstellungenSetzen(s.token, { klassen: sauber }, aktiveSparteId(), true);
    if (app.sitzung?.token !== s.token) return;
    werteUebernehmen(e);
    cacheSchreiben(s.konto.id);
  } else {
    klassen.liste = sauber;
    setzeGeraetKlassen(sauber);
  }
}

/** Begriffe merken, die gerade eingetippt wurden (nur neue; still, Fehler ignoriert) */
export function klassenMerken(...begriffe: (string | null | undefined)[]): void {
  const neu = begriffe.map((b) => (b ?? '').trim()).filter((b) => b && !klassen.liste.some((k) => k.toLowerCase() === b.toLowerCase()));
  if (!neu.length) return;
  void klassenSpeichern([...klassen.liste, ...neu]).catch(() => undefined);
}

/** Persönliche Wertungsskala speichern; null = Standard. */
export async function skalaSpeichern(skala: SkalaStufe[] | null): Promise<void> {
  const s = onlineKonto();
  if (app.sitzung && !s) throw new Error('Persönliche Kontovorgaben können nur bei bestehender Verbindung gespeichert werden.');
  if (s) {
    const e = await api.kontoEinstellungenSetzen(s.token, { skala }, aktiveSparteId(), true);
    if (app.sitzung?.token !== s.token) return;
    werteUebernehmen(e);
    cacheSchreiben(s.konto.id);
  } else {
    skalaUebernehmen(skala);
    setzeGeraetSkala(klassen.skala);
  }
}
