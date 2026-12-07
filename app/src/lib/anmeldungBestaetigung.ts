import type { AnmeldungEintrag } from '@shared/protokoll';
import { gptLocalStorage } from './gptSpeicher';

/**
 * Ab 07.12.2026: Bestätigung nach der Übernahme einer Online-Anmeldung ins Turnier.
 * - Mit E-Mail-Adresse verschickt der Server die Mail (POST anmeldung.uebernahme_mail).
 * - Ohne Adresse bietet die App denselben Text zum Teilen per WhatsApp an (keine Telefonnummer, nichts gespeichert).
 * Der frei anpassbare Text wird je Gerät und Turnier gemerkt.
 */

export const TEXT_MAX = 1500;

export function standardText(turnierName: string): string {
  return `deine Anmeldung zu „${turnierName}“ wurde von der Turnierleitung übernommen – du bist im Turnier eingetragen. Wir freuen uns auf dich!`;
}

const schluessel = (turnier: string) => `tt-uebernahme-text|${turnier}`;

export function textLaden(turnier: string, turnierName: string): string {
  try {
    const t = gptLocalStorage.getItem(schluessel(turnier));
    if (t !== null && t.trim() !== '') return t.slice(0, TEXT_MAX);
  } catch {
    /* Speicher nicht verfügbar */
  }
  return standardText(turnierName);
}

export function textSpeichern(turnier: string, turnierName: string, text: string): void {
  try {
    if (!text.trim() || text.trim() === standardText(turnierName)) gptLocalStorage.removeItem(schluessel(turnier));
    else gptLocalStorage.setItem(schluessel(turnier), text.slice(0, TEXT_MAX));
  } catch {
    /* Speicher nicht verfügbar */
  }
}

/** Wie auf dem Server (Api::wieLink): keine Links, Domains, IP- oder Mail-Adressen im frei geschriebenen Text */
const PUNKT = String.raw`(?:[.。．․｡]|\s*\[\s*\.\s*\]\s*|\s*[(\[]\s*dot\s*[)\]]\s*)`;
const LINK = new RegExp(String.raw`(://|hxxps?|https?\s*:|www${PUNKT}|[@＠]|\b\d{1,3}(?:${PUNKT}\d{1,3}){3}\b|[\p{L}\p{N}_-]${PUNKT}\p{L}{2,})`, 'u');
export function textHatLink(text: string): boolean {
  return LINK.test(text.normalize('NFKC').replace(/\p{Cf}+/gu, '').toLowerCase());
}

/** Übernommene, nicht gestrichene Meldungen einer Anmeldung als Zeilen („• Herren: Platz sicher“) */
export function meldungsZeilen(a: AnmeldungEintrag, konkurrenzName: (id: string) => string): string[] {
  const namen = new Map((a.personen ?? []).map((p) => [p.pid, `${p.vorname} ${p.nachname}`]));
  return a.konkurrenzen
    .filter((k) => k.status !== 'abgemeldet')
    .map((k) => {
      const personen = (k.wer ?? []).map((pid) => namen.get(pid) ?? '?');
      const wer = k.mannschaft ? `${k.mannschaft.name} (${personen.join(', ')})` : personen.join(' / ');
      const status = k.status === 'platz' ? 'Platz sicher' : k.status === 'warteliste' ? 'Warteliste' : '';
      return `• ${konkurrenzName(k.id)}${wer ? `: ${wer}` : ''}${status ? ` – ${status}` : ''}`;
    });
}

/** Text zum Teilen (WhatsApp) – entspricht der Mail, ohne Absenderfuß */
export function nachrichtText(a: AnmeldungEintrag, text: string, turnierName: string, konkurrenzName: (id: string) => string): string {
  const zeilen = meldungsZeilen(a, konkurrenzName);
  const kopf = a.typ === 'gruppe' ? 'Übernommene Meldungen:' : 'Deine Meldungen:';
  return [`Hallo ${a.vorname},`, '', (text.trim() || standardText(turnierName)), ...(zeilen.length ? ['', kopf, ...zeilen] : []), '', `Turnier: „${turnierName}“`].join('\n');
}

/** WhatsApp-Link ohne Telefonnummer: WhatsApp fragt selbst nach dem Empfänger */
export function whatsappLink(nachricht: string): string {
  return `https://wa.me/?text=${encodeURIComponent(nachricht)}`;
}

/** Enthält die Anmeldung eine Mannschaftsmeldung? */
export function istMannschaftsMeldung(a: AnmeldungEintrag): boolean {
  return a.typ === 'gruppe' && a.konkurrenzen.some((k) => !!k.mannschaft && k.status !== 'abgemeldet');
}

/**
 * Teilt die Liste für die Leitung: Mannschaftsmeldungen als eigener Block (nach Konkurrenz und Mannschaftsname,
 * damit sie zügig hintereinander bearbeitet werden können), danach alle übrigen in der bisherigen Reihenfolge.
 */
export function anmeldungenAufteilen(liste: AnmeldungEintrag[], reihenfolge: string[]): { mannschaften: AnmeldungEintrag[]; uebrige: AnmeldungEintrag[] } {
  const rang = new Map(reihenfolge.map((id, i) => [id, i]));
  const ersteMannschaft = (a: AnmeldungEintrag) => {
    const ms = a.konkurrenzen.filter((k) => !!k.mannschaft && k.status !== 'abgemeldet');
    ms.sort((x, y) => (rang.get(x.id) ?? 999) - (rang.get(y.id) ?? 999) || x.mannschaft!.name.localeCompare(y.mannschaft!.name, 'de'));
    return ms[0]!;
  };
  const mannschaften = liste.filter(istMannschaftsMeldung).sort((a, b) => {
    const x = ersteMannschaft(a);
    const y = ersteMannschaft(b);
    return Number(!a.bestaetigt) - Number(!b.bestaetigt) || (rang.get(x.id) ?? 999) - (rang.get(y.id) ?? 999) || x.mannschaft!.name.localeCompare(y.mannschaft!.name, 'de');
  });
  const uebrige = liste.filter((a) => !istMannschaftsMeldung(a));
  return { mannschaften, uebrige };
}

/** Vom Server als übernommen vermerkt (Voraussetzung für die Bestätigung) */
export function uebernommen(a: AnmeldungEintrag): boolean {
  return !!a.bestaetigt && !!a.spieler;
}

/** Übernommen und mit Adresse: Bestätigung per Mail möglich; ohne Adresse: Text zum Teilen */
export function bestaetigungsWeg(a: AnmeldungEintrag): 'mail' | 'teilen' | null {
  if (!uebernommen(a)) return null;
  return a.email !== '' ? 'mail' : 'teilen';
}
