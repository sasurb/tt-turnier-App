import { describe, expect, it } from 'vitest';
import { ART, type Autor } from '@shared/protokoll';
import { anmeldeKonkurrenzen } from './anmeldung';
import { baumDruckModelle, baumVorlage } from './baumansicht';
import { kassenZeile } from './kasse';
import { Baukasten, LEITUNG, saetze } from './test/baukasten';
import { rueckgaengigPruefen } from './verlauf';
import { berechnen } from './zustand';

const AUFRUF: Autor = { rolle: 'helfer', name: 'Aufruf', aufgaben: ['aufruf'] };
const TISCHAUFRUF: Autor = { rolle: 'helfer', name: 'Altrecht', aufgaben: ['tischaufruf'] };
const ERGEBNISSE: Autor = { rolle: 'helfer', name: 'Ergebnisse', aufgaben: ['ergebnisse'] };
const SPIELER_HELFER: Autor = { rolle: 'spieler', name: 'Spielerhelfer', spieler: 'a', aufgaben: ['aufruf'] };

function turnier() {
  const t = new Baukasten();
  t.e(ART.turnierDaten, { tische: 3 });
  for (const id of ['a', 'b', 'c', 'd']) t.spieler(id);
  t.konkurrenz('k', { modus: 'jgj', bestOf: 3 }, ['a', 'b', 'c', 'd']);
  t.auslosen('k');
  t.starten('k', 'gruppen');
  return t;
}

function laufend(autor: Autor = LEITUNG) {
  const t = turnier();
  const id = t.z.konkurrenzen.k!.reihenfolge[0]!;
  t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: id, tisch: 1 });
  t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: id });
  const spiel = () => t.z.konkurrenzen.k!.spiele[id]!;
  return { t, id, spiel, autor };
}

function beendetOhneErgebnis(autor: Autor = AUFRUF) {
  const x = laufend();
  const start = x.spiel().gestartet;
  const aufruf = x.spiel().aufgerufen;
  x.t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: x.id });
  return { ...x, start, aufruf, autor };
}

describe('Paket 0.36: Spielstart abbrechen', () => {
  it('Leitung und Helfer mit genau „aufruf“ brechen ein laufendes Spiel ab', () => {
    for (const autor of [LEITUNG, AUFRUF]) {
      const { t, id, spiel } = laufend();
      t.e(ART.spielAbgebrochen, { konkurrenz: 'k', spiel: id }, autor);
      expect(spiel()).toMatchObject({
        status: 'offen', tisch: null, tisch2: null, aufgerufen: null,
        gestartet: null, schiri: null, ende: null, eintrag: null,
      });
      expect(t.z.warnungen).toEqual([]);
    }
  });

  it('Altrechte, andere Helfer und Spieler-Helfer dürfen nicht abbrechen', () => {
    for (const autor of [TISCHAUFRUF, ERGEBNISSE, SPIELER_HELFER]) {
      const { t, id, spiel } = laufend();
      t.e(ART.spielAbgebrochen, { konkurrenz: 'k', spiel: id }, autor);
      expect(spiel()).toMatchObject({ tisch: 1, gestartet: expect.any(String) });
      expect(t.z.warnungen.at(-1)?.text).toContain('Aufruf');
    }
  });

  it('verweigert nicht gestartete Spiele, Ergebnisse und den alten Aufruf-Rücknahmeweg', () => {
    const t = turnier();
    const [id, zweites] = t.z.konkurrenzen.k!.reihenfolge;
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: id!, tisch: 1 });
    t.e(ART.spielAbgebrochen, { konkurrenz: 'k', spiel: id! }, AUFRUF);
    expect(t.z.konkurrenzen.k!.spiele[id!]).toMatchObject({ tisch: 1 });
    expect(t.z.konkurrenzen.k!.spiele[id!]?.gestartet ?? null).toBeNull();
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: id! });
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: id! });
    t.ergebnis('k', id!, saetze(1, 2));
    t.e(ART.spielAbgebrochen, { konkurrenz: 'k', spiel: id! }, AUFRUF);
    expect(t.z.konkurrenzen.k!.spiele[id!]?.status).toBe('gespielt');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: zweites!, tisch: 2 });
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: zweites! });
    t.e(ART.spielAufrufZurueck, { konkurrenz: 'k', spiel: zweites! });
    expect(t.z.konkurrenzen.k!.spiele[zweites!]).toMatchObject({ tisch: 2, gestartet: expect.any(String) });
    expect(t.z.warnungen.at(-1)?.text).toContain('Spiel abbrechen');
  });

  it('lässt Gruppenzettel nur als ganzen Zettel zurücknehmen', () => {
    const t = turnier();
    t.e(ART.gruppeTisch, { konkurrenz: 'k', gruppe: 0, tische: [1, 2] }, AUFRUF);
    const s = Object.values(t.z.konkurrenzen.k!.spiele).find((x) => x.tisch !== null)!;
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: s.id });
    t.e(ART.spielAbgebrochen, { konkurrenz: 'k', spiel: s.id }, AUFRUF);
    expect(t.z.konkurrenzen.k!.spiele[s.id]).toMatchObject({ tisch: s.tisch, gestartet: expect.any(String) });
    expect(t.z.warnungen.at(-1)?.text).toContain('Gruppenzettel');
  });

  it('bleibt im Protokoll und lässt sich über die Rückgängigfunktion umkehren', () => {
    const { t, id, spiel } = laufend();
    const abbruch = t.e(ART.spielAbgebrochen, { konkurrenz: 'k', spiel: id }, AUFRUF);
    expect(rueckgaengigPruefen(t.liste, [abbruch], true)).toEqual({ ok: true });
    t.e(ART.eintragZurueck, { ereignisse: [abbruch], zurueck: true });
    expect(spiel()).toMatchObject({ tisch: 1, gestartet: expect.any(String) });
    expect(spiel().ende ?? null).toBeNull();
  });
});

describe('Paket 0.36: beendetes Spiel ohne Ergebnis fortsetzen', () => {
  it('behält ursprünglichen Start, Aufruf und Tisch und verwirft nur die Endzeit', () => {
    const { t, id, spiel, start, aufruf } = beendetOhneErgebnis();
    expect(spiel()).toMatchObject({ status: 'offen', tisch: null, ende: { tisch: 1 }, eintrag: null });
    t.e(ART.spielFortgesetzt, {
      konkurrenz: 'k', spiel: id, tisch: 1, ergebnisEintrag: null, folgen: [],
    }, AUFRUF);
    expect(spiel()).toMatchObject({ tisch: 1, ende: null, gestartet: start, aufgerufen: aufruf });
    expect(t.z.warnungen).toEqual([]);
  });

  it('verwendet bei Schnellspielen ohne Tischzahl den sichtbaren Standard-Tisch 1', () => {
    const t = new Baukasten();
    for (const id of ['a', 'b']) t.spieler(id);
    t.konkurrenz('k', { modus: 'ko', bestOf: 3 }, ['a', 'b']);
    t.auslosen('k');
    t.starten('k', 'ko');
    const id = t.z.konkurrenzen.k!.reihenfolge[0]!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: id, tisch: 1 }, AUFRUF);
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: id }, AUFRUF);
    const spiel = () => t.z.konkurrenzen.k!.spiele[id]!;
    const start = spiel().gestartet;
    const aufruf = spiel().aufgerufen;
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: id }, AUFRUF);
    expect(t.z.tische).toBeNull();
    t.e(ART.spielFortgesetzt, {
      konkurrenz: 'k', spiel: id, tisch: 1, ergebnisEintrag: null, folgen: [],
    }, AUFRUF);
    expect(spiel()).toMatchObject({ tisch: 1, ende: null, gestartet: start, aufgerufen: aufruf });
    expect(t.z.warnungen).toEqual([]);
  });

  it('verweigert Helfer mit Altrecht und Spieler-Helfer', () => {
    for (const autor of [TISCHAUFRUF, SPIELER_HELFER]) {
      const { t, id, spiel } = beendetOhneErgebnis();
      t.e(ART.spielFortgesetzt, {
        konkurrenz: 'k', spiel: id, tisch: 1, ergebnisEintrag: null, folgen: [],
      }, autor);
      expect(spiel().ende).not.toBeNull();
      expect(t.z.warnungen.at(-1)?.text).toContain('Aufruf');
    }
  });

  it('verweigert einen inzwischen belegten ursprünglichen Tisch', () => {
    const { t, id, spiel } = beendetOhneErgebnis();
    const anderes = t.z.konkurrenzen.k!.reihenfolge.find((x) => x !== id)!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: anderes, tisch: 1 });
    t.e(ART.spielFortgesetzt, {
      konkurrenz: 'k', spiel: id, tisch: 1, ergebnisEintrag: null, folgen: [],
    }, AUFRUF);
    expect(spiel().ende).not.toBeNull();
    expect(t.z.warnungen.at(-1)?.text).toContain('ursprüngliche Tisch');
  });

  it('verweigert anderweitig beschäftigte oder pausierende Teilnehmer', () => {
    const belegt = beendetOhneErgebnis();
    const s = belegt.spiel();
    const anderes = Object.values(belegt.t.z.konkurrenzen.k!.spiele).find((x) =>
      x.id !== belegt.id && [x.a, x.b].some((p) => p === s.a || p === s.b))!;
    belegt.t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: anderes.id, tisch: 2 });
    belegt.t.e(ART.spielFortgesetzt, {
      konkurrenz: 'k', spiel: belegt.id, tisch: 1, ergebnisEintrag: null, folgen: [],
    }, AUFRUF);
    expect(belegt.spiel().ende).not.toBeNull();
    expect(belegt.t.z.warnungen.at(-1)?.text).toContain('anderen Tisch');

    const pause = beendetOhneErgebnis();
    pause.t.e(ART.spielerPause, {
      spieler: [pause.spiel().a], bis: '2026-11-14T10:00:00.000Z',
    }, LEITUNG, Date.UTC(2026, 10, 14, 9, 30, 0));
    pause.t.e(ART.spielFortgesetzt, {
      konkurrenz: 'k', spiel: pause.id, tisch: 1, ergebnisEintrag: null, folgen: [],
    }, AUFRUF);
    expect(pause.spiel().ende).not.toBeNull();
    expect(pause.t.z.warnungen.at(-1)?.text).toContain('Pause');
  });

  it('lässt sich zurücknehmen; die komplexe Ergebniskorrektur bleibt Leitungssache', () => {
    const einfach = beendetOhneErgebnis();
    const fort = einfach.t.e(ART.spielFortgesetzt, {
      konkurrenz: 'k', spiel: einfach.id, tisch: 1, ergebnisEintrag: null, folgen: [],
    }, AUFRUF);
    expect(rueckgaengigPruefen(einfach.t.liste, [fort], true)).toEqual({ ok: true });
    einfach.t.e(ART.eintragZurueck, { ereignisse: [fort], zurueck: true });
    expect(einfach.spiel()).toMatchObject({ tisch: null, ende: { tisch: 1 } });

    const komplex = laufend();
    komplex.t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: komplex.id });
    const eintrag = komplex.t.ergebnis('k', komplex.id, saetze(1, 2));
    expect(komplex.t.z.warnungen).toEqual([]);
    expect(komplex.spiel().eintrag?.ereignis).toBe(eintrag);
    komplex.t.e(ART.spielFortgesetzt, {
      konkurrenz: 'k', spiel: komplex.id, tisch: 1, ergebnisEintrag: eintrag, folgen: [],
    }, AUFRUF);
    expect(komplex.spiel()).toMatchObject({ status: 'gespielt', eintrag: expect.objectContaining({ ereignis: eintrag }) });
    expect(komplex.t.z.warnungen.at(-1)?.text).toContain('Nur die Turnierleitung');
  });
});

describe('Paket 0.36: Konkurrenztag und Kassenjahrgang', () => {
  it('begrenzt Konkurrenztage auf mehrtägige Turniere und liefert sie an die Anmeldung', () => {
    const t = new Baukasten();
    t.e(ART.turnierAngelegt, { name: 'Wochenende', datum: '2026-12-19' });
    t.e(ART.turnierDaten, { enddatum: '2026-12-20' });
    t.konkurrenz('samstag', { name: 'Samstag', beginn: '09:30', tag: '2026-12-19' }, []);
    t.konkurrenz('sonntag', { name: 'Sonntag', tag: '2026-12-20' }, []);
    t.konkurrenz('ausserhalb', { name: 'Außerhalb', tag: '2026-12-21' }, []);
    expect(t.z.konkurrenzen.samstag!.einst.tag).toBe('2026-12-19');
    expect(t.z.konkurrenzen.sonntag!.einst.tag).toBe('2026-12-20');
    expect(t.z.konkurrenzen.ausserhalb!.einst.tag).toBeNull();
    expect(anmeldeKonkurrenzen(t.z, ['samstag', 'sonntag', 'ausserhalb'])).toEqual([
      expect.objectContaining({ id: 'samstag', tag: '2026-12-19', beginn: '09:30' }),
      expect.objectContaining({ id: 'sonntag', tag: '2026-12-20' }),
      expect.objectContaining({ id: 'ausserhalb', tag: '2026-12-19' }),
    ]);
    t.e(ART.turnierDaten, { enddatum: '2026-12-19' });
    expect(t.z.konkurrenzen.sonntag!.einst.tag).toBeNull();
    expect(anmeldeKonkurrenzen(t.z, ['sonntag'])[0]?.tag).toBe('2026-12-19');
  });

  it('berücksichtigt den Server-Kopf bei Online-Turnieren bereits vor den Konkurrenzen', () => {
    const t = new Baukasten();
    t.e(ART.turnierDaten, { enddatum: '2027-07-11' });
    t.konkurrenz('samstag', { name: 'Samstag', tag: '2027-07-10' }, []);
    t.konkurrenz('sonntag', { name: 'Sonntag', tag: '2027-07-11' }, []);
    const z = berechnen(t.liste, { name: 'Online-Wochenende', datum: '2027-07-10' });
    expect(z.datum).toBe('2027-07-10');
    expect(z.konkurrenzen.samstag!.einst.tag).toBe('2027-07-10');
    expect(z.konkurrenzen.sonntag!.einst.tag).toBe('2027-07-11');
  });

  it('zeigt kostenlose und bezahlte Ermäßigungen mit tatsächlich verwendetem Jahrgang', () => {
    const t = new Baukasten();
    t.e(ART.spielerAngelegt, { id: 'frei', vorname: 'Jana', nachname: 'Frei', jahrgang: 2010 });
    t.e(ART.spielerAngelegt, { id: 'erm', vorname: 'Emil', nachname: 'Erm', jahrgang: 2009 });
    t.e(ART.spielerAngelegt, { id: 'voll', vorname: 'Vera', nachname: 'Voll', jahrgang: 1980 });
    t.konkurrenz('frei', { startgeld: 500, ermaessigung: { betrag: 0, abJahrgang: 2010, text: 'Jugend' } }, ['frei']);
    t.konkurrenz('erm', { startgeld: 500, ermaessigung: { betrag: 200, abJahrgang: 2008, text: 'Jugend' } }, ['erm', 'voll']);
    t.e(ART.turnierDaten, { startgeldKassieren: true });
    expect(kassenZeile(t.z, 'frei')).toMatchObject({ soll: 0, posten: [{ betrag: 0, ermaessigtJahrgang: 2010 }] });
    expect(kassenZeile(t.z, 'erm')).toMatchObject({ soll: 200, posten: [{ betrag: 200, ermaessigtJahrgang: 2009 }] });
    expect(kassenZeile(t.z, 'voll')).toMatchObject({ soll: 500, posten: [{ betrag: 500, ermaessigtJahrgang: null }] });
  });
});

describe('Paket 0.36: mehrseitiger Hauptbaumdruck', () => {
  const teil = (n: number, gesamt: number) => `Teil ${n}/${gesamt}`;

  it('lässt kleine Bäume unverändert und behandelt fehlende Bäume leer', () => {
    const klein = baumVorlage(16)!;
    expect(baumDruckModelle(klein, teil, 'Endrunde')).toEqual([klein]);
    expect(baumDruckModelle(null, teil, 'Endrunde')).toEqual([]);
  });

  it('teilt 64 Plätze in zwei Teilbäume und eine Endrunde', () => {
    const m = baumVorlage(64)!;
    const seiten = baumDruckModelle(m, teil, 'Endrunde');
    expect(seiten).toHaveLength(3);
    expect(seiten.slice(0, 2).map((x) => x.druckTeil)).toEqual(['Teil 1/2', 'Teil 2/2']);
    expect(seiten[0]!.runden.map((r) => r.spiele.length)).toEqual([16, 8, 4, 2, 1]);
    expect(seiten[1]!.runden[0]!.spiele[0]!.a.nr).toBe(33);
    expect(seiten[2]!).toMatchObject({ druckTeil: 'Endrunde', runden: [{ spiele: [{}] }] });
  });

  it('teilt 128 Plätze in vier Teilbäume und eine Endrunde', () => {
    const seiten = baumDruckModelle(baumVorlage(128), teil, 'Endrunde');
    expect(seiten).toHaveLength(5);
    expect(seiten.slice(0, 4).every((x) => x.runden[0]?.spiele.length === 16)).toBe(true);
    expect(seiten[3]!.runden[0]!.spiele[0]!.a.nr).toBe(97);
    expect(seiten[4]!.druckTeil).toBe('Endrunde');
    expect(seiten[4]!.runden.map((r) => r.spiele.length)).toEqual([2, 1]);
  });
});
