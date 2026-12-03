import { MAX_KLASSEN, type KontoEinstellungen } from '@shared/protokoll';
import { app } from './app.svelte';
import { api } from './dienste';
import { ablageLesen, ablageSchreiben, geraetKlassen, geraetSkala, setzeGeraetKlassen, setzeGeraetSkala } from './einstellungen';
import { skalaPruefen, skalaSetzen } from './engine/stufen';
import type { SkalaStufe } from '@shared/protokoll';
import { aktiveSparteId } from './sparte.svelte';
import { vereinsVorgaben as geraetVereine, vereinsVorgabeMerken as geraetVereinMerken } from './vereine';
import { vereinSchluessel, vorgabeErsetzen, type VereinsVorgabe } from './engine/vereinsvorgabe';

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
  return app.server.art === 'bereit' && !app.server.offline && app.sitzung && app.server.info.kennungen ? app.sitzung : null;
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

const vereinsCache = $state<{ konto: number | null; liste: VereinsVorgabe[] }>({ konto: null, liste: [] });
const vereinsCacheSchluessel = (id: number) => 'tt.vereinsvorgaben.konto.' + id;
const warteschlangeSchluessel = (id: number) => 'tt.vereinsvorgaben.offen.' + id;
const offeneVereine = (id: number) => ablageLesen<VereinsVorgabe[]>(warteschlangeSchluessel(id), []);
const vereinAuftraege = new Map<string, Promise<void>>();
let vereinsAbrufVersion = 0;

export function vereinsVorgaben(): VereinsVorgabe[] {
  const id = app.sitzung?.konto.id;
  if (id == null) return geraetVereine();
  return vereinsCache.konto === id ? vereinsCache.liste : [];
}

function vereineUebernehmen(id: number, liste: VereinsVorgabe[]) {
  vereinsCache.konto = id;
  vereinsCache.liste = offeneVereine(id).reduce(vorgabeErsetzen, liste);
}

function vereineVomServer(e: KontoEinstellungen, id: number) {
  if (!e.vereinsvorgaben) return;
  ablageSchreiben(vereinsCacheSchluessel(id), e.vereinsvorgaben);
  vereineUebernehmen(id, e.vereinsvorgaben);
}

function vereineAbgleichen(s: NonNullable<ReturnType<typeof onlineKonto>>): Promise<void> {
  const laeuft = vereinAuftraege.get(s.token);
  if (laeuft) return laeuft;
  const id = s.konto.id;
  const abgleich = async () => {
    while (app.sitzung?.token === s.token) {
      const [v] = offeneVereine(id);
      if (!v) return;
      const e = await api.kontoEinstellungenSetzen(s.token, { vereinsvorgabe: v }, aktiveSparteId(), true);
      if (app.sitzung?.token !== s.token || !e.vereinsvorgaben) return;
      // Eine zwischenzeitlich geänderte Vorgabe bleibt zur Übertragung vorgemerkt.
      ablageSchreiben(warteschlangeSchluessel(id), offeneVereine(id).filter(x =>
        vereinSchluessel(x.verein) !== vereinSchluessel(v.verein) || x.kurz !== v.kurz || x.farbe !== v.farbe));
      vereinsAbrufVersion++;
      vereineVomServer(e, id);
    }
  };
  const auftrag = abgleich().finally(() => vereinAuftraege.delete(s.token));
  vereinAuftraege.set(s.token, auftrag);
  return auftrag;
}

export async function vereinsVorgabeMerken(v: VereinsVorgabe): Promise<void> {
  const id = app.sitzung?.konto.id;
  if (id == null) {
    geraetVereinMerken(v);
    return;
  }
  const bisher = vereinsVorgaben().find(x => vereinSchluessel(x.verein) === vereinSchluessel(v.verein));
  if (bisher?.kurz === v.kurz && bisher.farbe === v.farbe) return;
  ablageSchreiben(warteschlangeSchluessel(id), vorgabeErsetzen(offeneVereine(id), v));
  vereineUebernehmen(id, ablageLesen<VereinsVorgabe[]>(vereinsCacheSchluessel(id), []));
  const s = onlineKonto();
  if (s) await vereineAbgleichen(s).catch(() => undefined);
}

export async function klassenLaden(): Promise<void> {
  const konto = app.sitzung;
  const s = onlineKonto();
  if (konto) {
    const id = konto.konto.id;
    werteUebernehmen(cacheLesen(id));
    vereineUebernehmen(id, ablageLesen<VereinsVorgabe[]>(vereinsCacheSchluessel(id), []));
  }
  else { klassen.liste = geraetKlassen(); skalaUebernehmen(geraetSkala()); }
  if (!s) {
    klassen.geladen = true;
    return;
  }
  const abruf = ++vereinsAbrufVersion;
  try {
    const e = await api.kontoEinstellungen(s.token, aktiveSparteId(), true);
    if (app.sitzung?.token !== s.token) return;
    werteUebernehmen(e);
    cacheSchreiben(s.konto.id);
    if (abruf === vereinsAbrufVersion) vereineVomServer(e, s.konto.id);
    await vereineAbgleichen(s);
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
