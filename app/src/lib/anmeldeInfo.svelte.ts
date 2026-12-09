/**
 * Ab 09.12.2026: Vorschläge für Infomails an Online-Angemeldete. TurnierAnsicht meldet hier das Leitungs-Token an
 * (nur online, Leitung, Mailversand eingerichtet); Konkurrenz-Komponenten fragen danach, ob für gemeldete Spieler
 * eine Adresse vorliegt bzw. wer nach der Auslosung noch auf der Warteliste steht, und schicken die Mail auf Wunsch.
 */
import type { AnmeldungEintrag } from '@shared/protokoll';
import { api } from './dienste';

let aktiv: { turnier: string; token: string } | null = null;

export function infomailAnmelden(turnier: string, token: string | null): void {
  aktiv = token ? { turnier, token } : aktiv?.turnier === turnier ? null : aktiv;
}

async function liste(): Promise<AnmeldungEintrag[] | null> {
  if (!aktiv) return null;
  try {
    return (await api.anmeldungen(aktiv.token, aktiv.turnier)).anmeldungen;
  } catch {
    return null;
  }
}

/** Spieler-ID im Turnier → Anmeldung mit Adresse (eigene Anmeldung oder Gruppenspieler „<Anmeldung>p<n>“) */
export function anmeldungZu(listeAnm: AnmeldungEintrag[], spieler: string): AnmeldungEintrag | null {
  const a = listeAnm.find((x) => x.id === spieler && x.typ !== 'gruppe') ?? listeAnm.find((x) => x.typ === 'gruppe' && /^[a-z0-9]{10}p\d+$/.test(spieler) && spieler.startsWith(x.id));
  return a && a.bestaetigt && a.email ? a : null;
}

/** Welche der Spieler haben eine Online-Anmeldung mit Adresse? */
export async function mitAdresse(spieler: string[]): Promise<string[]> {
  const l = await liste();
  return l ? spieler.filter((s) => !!anmeldungZu(l, s)) : [];
}

/** Spieler-IDs der Anmeldungen, die in dieser Konkurrenz noch auf der Warteliste stehen (je Anmeldung eine) */
export async function wartende(konkurrenz: string): Promise<{ ids: string[]; namen: string[] }> {
  const l = await liste();
  const ids: string[] = [];
  const namen: string[] = [];
  for (const a of l ?? []) {
    if (!a.bestaetigt || !a.email) continue;
    const k = a.konkurrenzen.find((x) => x.id === konkurrenz && x.status === 'warteliste');
    if (!k) continue;
    ids.push(a.typ === 'gruppe' ? `${a.id}${k.wer?.[0] ?? 'p1'}` : a.id);
    namen.push(`${a.vorname} ${a.nachname}`.trim());
  }
  return { ids, namen };
}

export async function infomailSenden(konkurrenz: string, art: 'zugeteilt' | 'nicht_beruecksichtigt', ids: string[]): Promise<number> {
  if (!aktiv || !ids.length) return 0;
  return (await api.anmeldungInfomail(aktiv.token, aktiv.turnier, konkurrenz, art, ids)).gesendet;
}
