import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { endrundeErstellen, name, tabelle } from './abfragen';
import { platzBaumModelle, stufenModell } from './baumansicht';
import { gruppenName } from './modell';
import { Baukasten, saetze } from './test/baukasten';
import { gruppenTabelleVon, platzGruppenBilden, vorrundenGruppen } from './zustand';

const ACHT = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

describe('Turnierbäume für jede Konkurrenz mit Stufen (0.36)', () => {
  it('Gruppen + K.-o.: Baum der Plätze 5–8 mit Sieger = Platz 5 und Spiel um Platz 7', () => {
    const t = new Baukasten();
    for (const id of ACHT) t.spieler(id);
    t.konkurrenz('k', { modus: 'gruppen_ko', aufsteiger: 2, plaetze5bis8: true }, ACHT);
    t.auslosen('k', 42);
    t.starten('k', 'gruppen');
    for (const id of [...t.z.konkurrenzen.k!.reihenfolge]) t.ergebnis('k', id, saetze(1, 2, 3));
    t.e(ART.auslosung, endrundeErstellen(t.z, t.z.konkurrenzen.k!, 42)!);
    t.starten('k', 'ko');
    let baeume = platzBaumModelle(t.z, t.z.konkurrenzen.k!);
    expect(baeume).toHaveLength(1);
    const b = baeume[0]!;
    expect(b.titel).toBe('Plätze 5–8');
    expect(b.runden.map((r) => r.spiele.length)).toEqual([2, 1]);
    expect(b.siegerTitel).toBe('Platz 5');
    expect(b.nebenTitel).toBe('Spiel um Platz 7');
    expect(b.runden[0]!.spiele[0]!.a.nr).toBeNull();
    expect(b.sieger).toBe('');
    t.ergebnis('k', 'pl5-0', saetze(1, 2, 3));
    t.ergebnis('k', 'pl5-1', saetze(1, 2, 3));
    t.ergebnis('k', 'pl5-2', saetze(1, 2, 3));
    const k = t.z.konkurrenzen.k!;
    baeume = platzBaumModelle(t.z, k);
    expect(baeume[0]!.sieger).toBe(name(t.z, k.spiele['pl5-2']!.a, k));
    expect(baeume[0]!.platz3?.spiel?.id).toBe('pl5-3');
  });

  it('ohne Plätze 5–8 gibt es keine Zusatzbäume', () => {
    const t = new Baukasten();
    for (const id of ACHT) t.spieler(id);
    t.konkurrenz('k', { modus: 'gruppen_ko', aufsteiger: 2 }, ACHT);
    t.auslosen('k', 42);
    t.starten('k', 'gruppen');
    for (const id of [...t.z.konkurrenzen.k!.reihenfolge]) t.ergebnis('k', id, saetze(1, 2, 3));
    t.e(ART.auslosung, endrundeErstellen(t.z, t.z.konkurrenzen.k!, 42)!);
    t.starten('k', 'ko');
    expect(platzBaumModelle(t.z, t.z.konkurrenzen.k!)).toEqual([]);
  });

  it('Gruppen + Platzierungsgruppen: Ablaufbaum zeigt vor dem Start den Plan und danach die Endplätze', () => {
    const t = new Baukasten();
    for (const id of ACHT) t.spieler(id);
    t.konkurrenz('k', { modus: 'gruppen_platz', aufsteiger: 2 }, ACHT);
    t.auslosen('k', 42);
    t.starten('k', 'gruppen');
    const tab = (nr: number) => tabelle(t.z.konkurrenzen.k!, nr);
    let m = stufenModell(t.z, t.z.konkurrenzen.k!, tab, gruppenName)!;
    expect(m.vorlage).toBe(true);
    expect(m.platzierung.map((b) => b.titel)).toEqual(['Plätze 1–4', 'Plätze 5–8']);
    expect(m.platzierung[0]!.zeilen.map((z) => z.herkunft)).toEqual(['A1', 'B1', 'A2', 'B2']);
    expect(m.platzierung[0]!.zeilen.every((z) => z.text === '')).toBe(true);
    for (const id of [...t.z.konkurrenzen.k!.reihenfolge]) t.ergebnis('k', id, saetze(1, 2, 3));
    let k = t.z.konkurrenzen.k!;
    m = stufenModell(t.z, k, tab, gruppenName)!;
    const rang = vorrundenGruppen(k).map((g) => gruppenTabelleVon(k, g.nr).zeilen.map((r) => r.id));
    expect(m.platzierung[0]!.zeilen[0]!.text).toBe(name(t.z, rang[0]![0]!, k));
    const plan = platzGruppenBilden(k);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    t.e(ART.phaseGestartet, { konkurrenz: 'k', phase: 'ko', gruppen: plan.gruppen.map((g) => g.mitglieder) });
    for (const id of [...t.z.konkurrenzen.k!.reihenfolge]) if (!t.z.konkurrenzen.k!.spiele[id]!.ergebnis) t.ergebnis('k', id, saetze(1, 2, 3));
    k = t.z.konkurrenzen.k!;
    m = stufenModell(t.z, k, tab, gruppenName)!;
    expect(m.vorlage).toBe(false);
    expect(m.platzierung[1]!.zeilen.map((z) => z.platz).sort()).toEqual([5, 6, 7, 8]);
    expect(m.platzierung[0]!.zeilen.map((z) => z.herkunft).sort()).toEqual(['A1', 'A2', 'B1', 'B2']);
  });

  it('andere Modi haben keinen Ablaufbaum', () => {
    const t = new Baukasten();
    for (const id of ACHT) t.spieler(id);
    t.konkurrenz('k', { modus: 'gruppen_ko', aufsteiger: 2 }, ACHT);
    t.auslosen('k', 42);
    t.starten('k', 'gruppen');
    expect(stufenModell(t.z, t.z.konkurrenzen.k!, (nr) => tabelle(t.z.konkurrenzen.k!, nr), gruppenName)).toBeNull();
  });
});
