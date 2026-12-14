import { ART, ID_MUSTER, type AnmeldeForm, type AnmeldungEintrag, type AnmeldungKonkurrenz, type GruppenPerson } from '@shared/protokoll';
import { begonnen, teilnehmerVon, type TurnierZustand } from './zustand';
import { staerkeVon } from './mannschaft';

/**
 * Online-Anmeldung → Turnier. Die Anmeldungen liegen auf dem Server (mit E-Mail), ins Turnier kommen
 * sie erst, wenn die Leitung sie übernimmt: als Spieler (ID = Anmelde-ID) mit Meldungen für die
 * Einzel-Konkurrenzen, in denen sie einen Platz haben. Doppel/Mixed bildet die Leitung von Hand
 * (der Partnerwunsch steht in der Liste).
 */

/** Konkurrenzen, wie die Anmeldeseite sie anbietet (aus dem aktuellen Turnier) */
export function anmeldeKonkurrenzen(z: TurnierZustand, auswahl: string[], formen: Record<string, AnmeldeForm> = {}): AnmeldungKonkurrenz[] {
  return z.konkurrenzReihe
    .filter((id) => auswahl.includes(id))
    .map((id) => {
      const k = z.konkurrenzen[id]!;
      const art = k.einst.art;
      const aus: AnmeldungKonkurrenz = { id, name: k.einst.name, art, max: k.einst.maxTeilnehmer, startgeld: k.einst.startgeld };
      // ab 08.12.2026: Ermäßigung und Angaben für die Konkurrenz-Karten der Anmeldeseite (keine Personendaten)
      if (k.einst.startgeld && k.einst.ermaessigung) aus.ermaessigung = { ...k.einst.ermaessigung };
      aus.tag = k.einst.tag ?? z.datum;
      if (k.einst.beginn) aus.beginn = k.einst.beginn;
      aus.modus = k.einst.modus;
      const zu = k.einst.zulassung;
      if (zu.ttrMin !== null || zu.ttrMax !== null || zu.jahrgangVon !== null || zu.jahrgangBis !== null || zu.geschlecht.length || zu.nurHobby) {
        aus.zulassung = { ttrMin: zu.ttrMin, ttrMax: zu.ttrMax, jahrgangVon: zu.jahrgangVon, jahrgangBis: zu.jahrgangBis, geschlecht: [...zu.geschlecht], ...(zu.nurHobby ? { nurHobby: true } : {}) };
      }
      // ab 0.18: Anmeldeform und Sollstärke (Mannschaft)
      if (art !== 'einzel') aus.form = formen[id] ?? standardForm(art);
      if (art === 'mannschaft') {
        const st = staerkeVon(k.einst);
        aus.min = st.min;
        aus.maxSpieler = st.max;
      }
      return aus;
    });
}

/** Jahrgang ins Turnier übernehmen: wenn die Leitung ihn verlangt oder (ab 08.12.2026) ein Startgeld nach Jahrgang ermäßigt ist */
export function jahrgangUebernehmen(z: Pick<TurnierZustand, 'angaben' | 'konkurrenzReihe' | 'konkurrenzen'>): boolean {
  return z.angaben.includes('jahrgang') || z.konkurrenzReihe.some((id) => !!z.konkurrenzen[id]?.einst.startgeld && !!z.konkurrenzen[id]?.einst.ermaessigung);
}

export function standardForm(art: AnmeldungKonkurrenz['art']): AnmeldeForm {
  return art === 'einzel' ? 'einzel' : art === 'mannschaft' ? 'gruppe' : 'beides';
}

/** Spieler-ID einer Person aus einer Gruppenanmeldung („…p2“) bzw. der Mannschaftsleitung als Begleitperson („…l“) */
export function gruppenSpielerId(anmeldung: string, pid: string): string {
  return pid === 'leitung' ? `${anmeldung}l` : `${anmeldung}${pid}`;
}

export interface UebernahmeSchritt {
  /** Feste Ereignis-ID bei spieler.angelegt (zwei Geräte legen den Spieler nicht doppelt an); sonst null */
  id: string | null;
  art: string;
  daten: Record<string, unknown>;
  /** Für die Anzeige */
  text: string;
}

export interface Uebernahme {
  schritte: UebernahmeSchritt[];
  /** Anmeldungen, die danach als übernommen gelten */
  uebernommen: string[];
  /** Hinweise für die Leitung (z. B. Doppel von Hand bilden, Konkurrenz läuft schon) */
  hinweise: string[];
}

/** Was fehlt im Turnier, damit es zu den Anmeldungen passt? (Nur bestätigte Anmeldungen) */
export function uebernahmePlanen(z: TurnierZustand, liste: AnmeldungEintrag[]): Uebernahme {
  const schritte: UebernahmeSchritt[] = [];
  const uebernommen: string[] = [];
  const hinweise: string[] = [];
  for (const a of liste) {
    if (!a.bestaetigt || !ID_MUSTER.test(a.id)) continue;
    if (a.typ === 'gruppe') {
      gruppeUebernehmen(z, a, schritte, hinweise);
      if (!a.spieler) uebernommen.push(a.id);
      continue;
    }
    const name = `${a.vorname} ${a.nachname}`.trim();
    const mitPlatz = a.konkurrenzen.filter((x) => x.status === 'platz');
    let spielerDa = !!z.spieler[a.id];
    if (!spielerDa && mitPlatz.length) {
      const daten: Record<string, unknown> = { id: a.id, vorname: a.vorname, nachname: a.nachname, verein: a.verein };
      if (z.angaben.includes('ttr') && a.ttr !== null) {
        daten.ttr = a.ttr;
        if (a.ttrGeschaetzt) daten.ttrGeschaetzt = true;
      }
      if (z.angaben.includes('klasse') && a.klasse) daten.klasse = a.klasse;
      if (z.angaben.includes('geschlecht') && a.geschlecht) daten.geschlecht = a.geschlecht;
      if (jahrgangUebernehmen(z) && a.jahrgang !== null) daten.jahrgang = a.jahrgang;
      schritte.push({ id: `anm-${a.id}-sp`, art: ART.spielerAngelegt, daten, text: `${name}: Spieler anlegen` });
      spielerDa = true;
    }
    if (!spielerDa) continue;
    for (const x of a.konkurrenzen) {
      const k = z.konkurrenzen[x.id];
      if (!k) continue;
      const gemeldet = !!teilnehmerVon(k, a.id);
      if (k.einst.art !== 'einzel') {
        if (x.status === 'platz' && !gemeldet)
          hinweise.push(k.einst.art === 'mannschaft' ? `${name}: ${k.einst.name} – einer Mannschaft zuordnen.` : `${name}: ${k.einst.name} – Paar von Hand bilden${x.partner ? ` (Partner/in: ${x.partner})` : ''}.`);
        continue;
      }
      if (x.status === 'platz' && !gemeldet) {
        if (begonnen(k)) hinweise.push(`${name}: „${k.einst.name}“ läuft schon – bitte unter „Konkurrenzen“ nachmelden.`);
        else schritte.push({ id: null, art: ART.teilnehmerGemeldet, daten: { konkurrenz: k.id, id: a.id }, text: `${name}: in „${k.einst.name}“ melden` });
      } else if (x.status !== 'platz' && gemeldet && k.meldungen.includes(a.id)) {
        if (begonnen(k)) hinweise.push(`${name}: hat sich von „${k.einst.name}“ abgemeldet – die Konkurrenz läuft schon (Rückzug von Hand).`);
        else schritte.push({ id: null, art: ART.teilnehmerAbgemeldet, daten: { konkurrenz: k.id, id: a.id }, text: `${name}: Meldung in „${k.einst.name}“ streichen` });
      }
    }
    if (!a.spieler) uebernommen.push(a.id);
  }
  return { schritte, uebernommen, hinweise };
}

/**
 * Gruppenanmeldung (ab 0.18) übernehmen: Personen mit mindestens einem sicheren Platz als Spieler (ID Anmelde-ID + pid),
 * die Mannschaftsleitung als Begleitperson, wenn sie eine Mannschaft führt; Einzel melden, Paare und Mannschaften
 * mit festen IDs bilden. Läuft eine Konkurrenz schon, gibt es einen Hinweis statt einer Meldung.
 */
function gruppeUebernehmen(z: TurnierZustand, a: AnmeldungEintrag, schritte: UebernahmeSchritt[], hinweise: string[]) {
  const personen = new Map<string, GruppenPerson>((a.personen ?? []).map((p) => [p.pid, p]));
  const name = (pid: string) => (pid === 'leitung' ? `${a.vorname} ${a.nachname}` : `${personen.get(pid)?.vorname ?? ''} ${personen.get(pid)?.nachname ?? ''}`.trim());
  const mitPlatz = a.konkurrenzen.filter((x) => x.status === 'platz' && Array.isArray(x.wer));
  const brauche = new Set<string>();
  for (const x of mitPlatz) {
    for (const pid of x.wer!) brauche.add(pid);
    if (x.mannschaft?.fuehrer === 'leitung') brauche.add('leitung');
  }
  for (const pid of brauche) {
    const sid = gruppenSpielerId(a.id, pid);
    const da = z.spieler[sid];
    const p0 = personen.get(pid);
    if (da && p0 && (da.vorname !== p0.vorname || da.nachname !== p0.nachname)) {
      hinweise.push(`${da.vorname} ${da.nachname}: in der Anmeldung jetzt „${p0.vorname} ${p0.nachname}“ – bitte unter „Teilnehmer“ prüfen.`);
    }
    if (da || !ID_MUSTER.test(sid)) continue;
    const daten: Record<string, unknown> = { id: sid, vorname: pid === 'leitung' ? a.vorname : personen.get(pid)?.vorname ?? '', nachname: pid === 'leitung' ? a.nachname : personen.get(pid)?.nachname ?? '', verein: a.verein };
    if (pid === 'leitung') daten.begleitung = true;
    const p = personen.get(pid);
    if (p) {
      if (z.angaben.includes('ttr') && p.ttr !== null) {
        daten.ttr = p.ttr;
        if (p.ttrGeschaetzt) daten.ttrGeschaetzt = true;
      }
      if (z.angaben.includes('klasse') && p.klasse) daten.klasse = p.klasse;
      if (z.angaben.includes('geschlecht') && p.geschlecht) daten.geschlecht = p.geschlecht;
      if (jahrgangUebernehmen(z) && p.jahrgang !== null) daten.jahrgang = p.jahrgang;
    }
    schritte.push({ id: `anm-${sid}`, art: ART.spielerAngelegt, daten, text: `${name(pid)}: ${pid === 'leitung' ? 'Begleitperson' : 'Spieler'} anlegen` });
  }
  for (const x of a.konkurrenzen) {
    const k = z.konkurrenzen[x.id];
    if (!k || !Array.isArray(x.wer)) continue;
    const ids = x.wer.map((pid) => gruppenSpielerId(a.id, pid));
    const wer = x.wer.map(name).join(' / ');
    const nr = x.eintrag ?? 0;
    const mid = `m-${a.id}${nr}`;
    const paarId = `p-${a.id}${nr}`;
    // Mannschaft nach „Klassen nach Team-Wertung“ in eine andere Konkurrenz umgemeldet: dort weiterführen (Befund N7)
    if (x.mannschaft && !(k.mannschaften[mid] && k.meldungen.includes(mid))) {
      const woanders = z.konkurrenzReihe.map((id) => z.konkurrenzen[id]!).find((kk) => kk.id !== k.id && kk.mannschaften[mid] && kk.meldungen.includes(mid));
      if (woanders) {
        if (x.status !== 'platz') {
          if (begonnen(woanders)) hinweise.push(`${x.mannschaft.name}: über den Link abgemeldet, „${woanders.einst.name}“ läuft schon (Rückzug von Hand).`);
          else schritte.push({ id: null, art: ART.teilnehmerAbgemeldet, daten: { konkurrenz: woanders.id, id: mid }, text: `${x.mannschaft.name}: Meldung in „${woanders.einst.name}“ streichen` });
        } else {
          const m = woanders.mannschaften[mid]!;
          const ids2 = x.wer.map((pid) => gruppenSpielerId(a.id, pid));
          const fuehrer = x.mannschaft.fuehrer ? gruppenSpielerId(a.id, x.mannschaft.fuehrer) : null;
          const wechsler = x.mannschaft.wechsler.map((pid) => gruppenSpielerId(a.id, pid));
          const gleich = (p: string[], q: string[]) => p.length === q.length && p.every((v) => q.includes(v));
          if (!(m.name === x.mannschaft.name && m.fuehrer === fuehrer && gleich(m.spieler, ids2) && gleich(m.wechsler ?? [], wechsler))) {
            if (begonnen(woanders)) hinweise.push(`${x.mannschaft.name}: über den Link geändert, „${woanders.einst.name}“ läuft schon – bitte prüfen.`);
            else schritte.push({ id: null, art: ART.mannschaftGemeldet, daten: { konkurrenz: woanders.id, id: mid, name: x.mannschaft.name, verein: a.verein, spieler: ids2, fuehrer, wechsler }, text: `${x.mannschaft.name}: Mannschaft in „${woanders.einst.name}“ anpassen` });
          }
        }
        continue;
      }
    }
    // Ab 0.24: Teilnehmer, der im Turnier schon für diese Meldung steht (die Mannschaftsleitung kann über ihren Link ändern)
    const bisher =
      k.mannschaften[mid] && k.meldungen.includes(mid) ? mid
      : k.paare[paarId] && k.meldungen.includes(paarId) ? paarId
      : k.einst.art === 'einzel' && ids.length === 1 && k.meldungen.includes(ids[0]!) ? ids[0]!
      : null;
    if (x.status !== 'platz') {
      // Dieselbe Person hat für diese Konkurrenz noch eine Meldung mit Platz (neu gemeldet) – nicht streichen (Befund M3)
      if (bisher && ids.length === 1 && a.konkurrenzen.some((y) => y !== x && y.id === x.id && y.status === 'platz' && y.wer?.length === 1 && y.wer[0] === x.wer![0])) continue;
      if (!bisher) {
        // Einzeln für Doppel/Mannschaft gemeldet und gestrichen: Paar/Mannschaft bildet die Leitung – nur Hinweis (Befund N8)
        if (ids.length === 1 && k.einst.art !== 'einzel' && teilnehmerVon(k, ids[0]!))
          hinweise.push(`${wer}: über den Link aus „${k.einst.name}“ abgemeldet – Paar bzw. Mannschaft bitte von Hand anpassen.`);
        continue;
      }
      if (begonnen(k)) hinweise.push(`${wer}: „${k.einst.name}“ – über den Link abgemeldet, die Konkurrenz läuft schon (Rückzug von Hand).`);
      else schritte.push({ id: null, art: ART.teilnehmerAbgemeldet, daten: { konkurrenz: k.id, id: bisher }, text: `${wer}: Meldung in „${k.einst.name}“ streichen` });
      continue;
    }
    if (k.einst.art === 'mannschaft' && x.mannschaft) {
      const fuehrer = x.mannschaft.fuehrer ? gruppenSpielerId(a.id, x.mannschaft.fuehrer) : null;
      const wechsler = x.mannschaft.wechsler.map((pid) => gruppenSpielerId(a.id, pid));
      const daten = { konkurrenz: k.id, id: mid, name: x.mannschaft.name, verein: a.verein, spieler: ids, fuehrer, wechsler };
      const m = bisher === mid ? k.mannschaften[mid]! : null;
      if (m) {
        const gleich = (p: string[], q: string[]) => p.length === q.length && p.every((v) => q.includes(v));
        if (m.name === daten.name && m.fuehrer === fuehrer && gleich(m.spieler, ids) && gleich(m.wechsler ?? [], wechsler)) continue;
        if (begonnen(k)) hinweise.push(`${x.mannschaft.name}: über den Link geändert, „${k.einst.name}“ läuft schon – bitte unter „Konkurrenzen“ prüfen.`);
        else schritte.push({ id: null, art: ART.mannschaftGemeldet, daten, text: `${x.mannschaft.name}: Mannschaft in „${k.einst.name}“ anpassen` });
        continue;
      }
      if (ids.some((sid) => teilnehmerVon(k, sid))) continue;
      if (begonnen(k)) hinweise.push(`${wer}: „${k.einst.name}“ läuft schon – bitte unter „Konkurrenzen“ nachmelden.`);
      else schritte.push({ id: null, art: ART.mannschaftGemeldet, daten, text: `${x.mannschaft.name}: Mannschaft in „${k.einst.name}“ melden` });
      continue;
    }
    if (bisher === paarId) {
      const p = k.paare[paarId]!;
      if (ids.length === 2 && p.spieler.every((v) => ids.includes(v))) continue;
      if (begonnen(k)) {
        hinweise.push(`${wer}: Paar über den Link geändert, „${k.einst.name}“ läuft schon – bitte von Hand ersetzen.`);
        continue;
      }
      schritte.push({ id: null, art: ART.teilnehmerAbgemeldet, daten: { konkurrenz: k.id, id: paarId }, text: `${k.einst.name}: bisheriges Paar streichen` });
      if (ids.length === 2) schritte.push({ id: null, art: ART.paarGemeldet, daten: { konkurrenz: k.id, id: paarId, spieler: ids }, text: `${wer}: Paar in „${k.einst.name}“ melden` });
      continue;
    }
    if (ids.some((sid) => teilnehmerVon(k, sid))) continue;
    if (begonnen(k)) {
      hinweise.push(`${wer}: „${k.einst.name}“ läuft schon – bitte unter „Konkurrenzen“ nachmelden.`);
      continue;
    }
    if (k.einst.art === 'einzel' || ids.length === 1) {
      if (k.einst.art === 'einzel') schritte.push({ id: null, art: ART.teilnehmerGemeldet, daten: { konkurrenz: k.id, id: ids[0] }, text: `${wer}: in „${k.einst.name}“ melden` });
      else hinweise.push(`${wer}: ${k.einst.name} – ${k.einst.art === 'mannschaft' ? 'einer Mannschaft zuordnen' : 'Paar von Hand bilden'}.`);
    } else if (ids.length === 2) {
      schritte.push({ id: null, art: ART.paarGemeldet, daten: { konkurrenz: k.id, id: paarId, spieler: ids }, text: `${wer}: Paar in „${k.einst.name}“ melden` });
    }
  }
}
