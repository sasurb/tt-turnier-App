import { tische } from './abfragen';
import { spielDauerMin, zeitplan, type Zeitplan } from './zeitplan';
import { spielerVon, type TurnierZustand } from './zustand';

export const STOCKEN_VERZOEGERUNG_MIN = 10;
export const STOCKEN_LEERLAUF_MIN = 5;

const MIN = 60_000;

export interface PausenPruefung {
  betroffen: boolean;
  naechstesSpiel?: {
    spielId: string;
    konkurrenz: string;
    startVoraussichtlich: string;
  };
  ersatzReicht: boolean;
  stocken: boolean;
  verzoegerungMin?: number;
  laengsteOhneKollision?: number;
  grund?: 'kein_zeitplan' | 'keine_spiele' | 'nicht_gestartet';
}

interface BeteiligtesSpiel {
  schluessel: string;
  konkurrenzId: string;
  spielId: string;
  konkurrenz: string;
  start: number;
}

function offeneSpiele(z: TurnierZustand, ids: Set<string>): BeteiligtesSpiel[] {
  const aus: BeteiligtesSpiel[] = [];
  for (const kid of z.konkurrenzReihe) {
    const k = z.konkurrenzen[kid];
    if (!k) continue;
    for (const s of Object.values(k.spiele)) {
      if ((s.status !== 'offen' && s.status !== 'wartet') || s.eintrag || s.ende || s.tisch !== null) continue;
      const beteiligt = [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
      if (beteiligt.some((id) => ids.has(id))) aus.push({ schluessel: `${kid}/${s.id}`, konkurrenzId: kid, spielId: s.id, konkurrenz: k.einst.name, start: 0 });
    }
  }
  return aus;
}

function fruehestes(spiele: BeteiligtesSpiel[], plan: Zeitplan, ende: number): BeteiligtesSpiel | null {
  let fruehestens: BeteiligtesSpiel | null = null;
  for (const s of spiele) {
    const eintrag = plan.spiele.get(s.schluessel);
    if (!eintrag || eintrag.start >= ende) continue;
    if (!fruehestens || eintrag.start < fruehestens.start) fruehestens = { ...s, start: eintrag.start };
  }
  return fruehestens;
}

/** Ungenutzte Minuten eines Tisches im Beobachtungsfenster. */
function leerlauf(plan: Zeitplan, nr: number, von: number, bis: number): number {
  const eintraege = plan.tische.find((t) => t.nr === nr)?.eintraege ?? [];
  let cursor = von;
  let frei = 0;
  for (const e of eintraege) {
    if (e.ende <= cursor) continue;
    if (e.start >= bis) break;
    frei += Math.max(0, Math.min(bis, e.start) - cursor);
    cursor = Math.max(cursor, Math.min(bis, e.ende));
    if (cursor >= bis) break;
  }
  frei += Math.max(0, bis - cursor);
  return frei / MIN;
}

/**
 * Reine Prognose für eine neue Pause. Sie verändert weder den Turnierstand noch die bisherigen Pausenregeln.
 * Die eigentliche Belegung samt Mindestpausen und Folgeabhängigkeiten kommt vollständig aus `zeitplan`.
 */
export function pausePruefen(
  z: TurnierZustand,
  spielerIds: string[],
  beginn: string,
  ende: string,
  jetzt: string,
  dauerAuswahl?: readonly number[],
): PausenPruefung {
  const neutral = (grund?: PausenPruefung['grund']): PausenPruefung => ({ betroffen: false, ersatzReicht: false, stocken: false, ...(grund ? { grund } : {}) });
  try {
    const von = Date.parse(beginn);
    const bis = Date.parse(ende);
    const nun = Date.parse(jetzt);
    const ids = new Set(spielerIds.filter((id) => !!z.spieler[id]));
    if (!ids.size || !Number.isFinite(von) || !Number.isFinite(bis) || !Number.isFinite(nun) || bis <= von) return neutral('kein_zeitplan');
    if (!z.konkurrenzReihe.some((kid) => {
      const k = z.konkurrenzen[kid];
      return !!k && (k.gestartet.gruppen || k.gestartet.ko);
    })) return neutral('nicht_gestartet');
    if (!tische(z).some((t) => !t.gesperrt && !t.entfaellt)) return neutral('kein_zeitplan');
    const offene = offeneSpiele(z, ids);
    if (!offene.length) return neutral('keine_spiele');

    const ohne = zeitplan(z, nun);
    const naechstes = fruehestes(offene, ohne, bis);
    if (!naechstes) return neutral();

    const sperren = Object.fromEntries([...ids].map((id) => [id, new Date(bis).toISOString()]));
    const mit = zeitplan(z, nun, { spielerGesperrtBis: sperren });
    const endeDiff = ohne.ende !== null && mit.ende !== null ? Math.max(0, (mit.ende - ohne.ende) / MIN) : 0;

    const k = z.konkurrenzen[naechstes.konkurrenzId];
    const s = k?.spiele[naechstes.spielId];
    const spielMinuten = k && s ? spielDauerMin(k, ohne.satzMinuten, s) : 12;
    const fensterEnde = bis + spielMinuten * MIN;
    let groessterLeerlauf = 0;
    for (const t of ohne.tische) {
      const zusatz = Math.max(0, leerlauf(mit, t.nr, nun, fensterEnde) - leerlauf(ohne, t.nr, nun, fensterEnde));
      groessterLeerlauf = Math.max(groessterLeerlauf, zusatz);
    }
    const verzoegerung = Math.max(endeDiff, groessterLeerlauf);
    const stocken = endeDiff >= STOCKEN_VERZOEGERUNG_MIN || groessterLeerlauf >= STOCKEN_LEERLAUF_MIN;

    let laengsteOhneKollision: number | undefined;
    if (dauerAuswahl?.length) {
      const kandidaten = [...new Set(dauerAuswahl.filter((m) => Number.isInteger(m) && m > 0 && m * MIN < bis - von))].sort((a, b) => a - b);
      for (const m of kandidaten) {
        if (fruehestes(offene, ohne, von + m * MIN)) break;
        laengsteOhneKollision = m;
      }
    }

    return {
      betroffen: true,
      naechstesSpiel: {
        spielId: naechstes.spielId,
        konkurrenz: naechstes.konkurrenz,
        startVoraussichtlich: new Date(Math.floor(naechstes.start / MIN) * MIN).toISOString(),
      },
      ersatzReicht: !stocken,
      stocken,
      ...(verzoegerung > 0 ? { verzoegerungMin: Math.max(1, Math.round(verzoegerung)) } : {}),
      ...(laengsteOhneKollision !== undefined ? { laengsteOhneKollision } : {}),
    };
  } catch {
    // Eine fehlerhafte Prognose darf weder Kiosk noch Leitstand blockieren.
    return neutral('kein_zeitplan');
  }
}
