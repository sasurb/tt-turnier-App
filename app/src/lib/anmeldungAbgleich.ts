/**
 * Ab 09.12.2026: Angaben der Konkurrenzen (Name, Höchstzahl, Startgeld, Beginn, Zulassung, von Hand Gemeldete) in die
 * Einstellungen der Online-Anmeldung übernehmen – sofort nach jeder Änderung einer Konkurrenz, nicht erst beim Öffnen
 * des Reiters „Online-Anmeldungen“. Freigabe je Konkurrenz und Anmeldeform bleiben erhalten.
 */
import type { AnmeldeForm, AnmeldungEinstellungen, AnmeldungEintrag, AnmeldungKonkurrenz } from '@shared/protokoll';
import { api } from './dienste';
import { anmeldeKonkurrenzen } from './engine/anmeldung';
import { startgeldKassiert } from './engine/kasse';
import type { TurnierZustand } from './engine/zustand';

export type AnmeldeKonkurrenzMitVorab = AnmeldungKonkurrenz & { vorab: number };

/** Konkurrenzen mit Belegung durch von Hand eingetragene Meldungen („vorab“) */
export function konkurrenzenMitVorab(z: TurnierZustand, wahl: string[], formen: Record<string, AnmeldeForm>, liste: AnmeldungEintrag[]): AnmeldeKonkurrenzMitVorab[] {
  const ids = new Set(liste.map((a) => a.id));
  const gruppenIds = new Set(liste.filter((a) => a.typ === 'gruppe').map((a) => a.id));
  const istGruppenSpieler = (m: string) => /^[a-z0-9]{10}p\d+$/.test(m) && gruppenIds.has(m.slice(0, 10));
  return anmeldeKonkurrenzen(z, wahl, formen).map((k) => {
    const kz = z.konkurrenzen[k.id]!;
    const vorab = kz.einst.art === 'einzel' ? kz.meldungen.filter((m) => !ids.has(m) && !istGruppenSpieler(m)).length : kz.meldungen.filter((m) => !/^[mp]-[a-z0-9]{10}\d+$/.test(m)).length;
    return { ...k, vorab };
  });
}

/** Neue Einstellungen, falls sich etwas geändert hat – sonst null */
export function abgleichNoetig(z: TurnierZustand, e: AnmeldungEinstellungen, liste: AnmeldungEintrag[], mitBank = true): AnmeldungEinstellungen | null {
  const formen: Record<string, AnmeldeForm> = {};
  for (const k of e.konkurrenzen) if (k.form) formen[k.id] = k.form;
  const neu = konkurrenzenMitVorab(z, e.konkurrenzen.map((k) => k.id), formen, liste)
    .map((k) => (e.konkurrenzen.find((alt) => alt.id === k.id)?.freigegeben === false ? { ...k, freigegeben: false } : k));
  // Bei leerem oder noch unvollständigem Gerätespeicher darf die Serverbelegung nicht überschrieben werden.
  const vollstaendig = neu.length > 0 && neu.length === e.konkurrenzen.length;
  const konkAnders = vollstaendig && JSON.stringify(neu) !== JSON.stringify(e.konkurrenzen);
  // Ab 0.25: wird kein Startgeld (mehr) kassiert, verschwindet die Bankverbindung auch auf der Anmeldeseite
  const bankWeg = mitBank && vollstaendig && e.bank !== null && !startgeldKassiert(z);
  if (!(konkAnders || bankWeg) || !(z.datum || !e.offen)) return null;
  return { ...e, ...(konkAnders ? { konkurrenzen: neu } : {}), ...(bankWeg ? { bank: null } : {}) };
}

/** Vom Server laden und bei Bedarf still nachziehen; liefert den aktuellen Stand */
export async function anmeldungAbgleichen(z: TurnierZustand, token: string, turnierId: string) {
  const a = await api.anmeldungen(token, turnierId);
  // Im Hintergrund nur die Konkurrenzen nachziehen – die Bankverbindung regelt der Reiter „Online-Anmeldungen“
  const neu = abgleichNoetig(z, a.einstellungen, a.anmeldungen, false);
  return neu ? await api.anmeldungEinstellungen(token, turnierId, neu) : a;
}
