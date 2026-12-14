import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { inEndrunde } from './modell';
import { Baukasten, saetze } from './test/baukasten';
import { platzGruppenBilden } from './zustand';

describe('Direkte Vorrundenergebnisse in Platzierungsgruppen', () => {
  it('übernimmt zwei Begegnungen je Vierergruppe und lässt nur vier Kreuzspiele offen', () => {
    const t = new Baukasten();
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) t.spieler(id);
    t.konkurrenz('k', { modus: 'gruppen_platz', aufsteiger: 2, vorrundeUebernehmen: true }, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    t.auslosen('k', 42);
    t.starten('k', 'gruppen');
    const vorrunde = [...t.z.konkurrenzen.k!.reihenfolge];
    for (const id of vorrunde) t.ergebnis('k', id, saetze(1, 2, 3));
    const plan = platzGruppenBilden(t.z.konkurrenzen.k!);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    t.e(ART.phaseGestartet, { konkurrenz: 'k', phase: 'ko', gruppen: plan.gruppen.map((g) => g.mitglieder) });
    const k = t.z.konkurrenzen.k!;
    const platz = k.reihenfolge.map((id) => k.spiele[id]!).filter((s) => inEndrunde(k, s));
    expect(platz).toHaveLength(12);
    expect(platz.filter((s) => s.ausVorrunde)).toHaveLength(4);
    expect(platz.filter((s) => s.status === 'offen')).toHaveLength(8);
    for (const nr of [2, 3]) {
      const gruppe = platz.filter((s) => s.gruppe === nr);
      expect(gruppe.filter((s) => s.status === 'offen')).toHaveLength(4);
      expect(gruppe.filter((s) => s.ausVorrunde && s.status === 'gespielt')).toHaveLength(2);
    }
  });

  it('lässt die Option nach dem Start der Platzierungsrunde unverändert', () => {
    const t = new Baukasten();
    for (const id of ['a', 'b', 'c', 'd']) t.spieler(id);
    t.konkurrenz('k', { modus: 'gruppen_platz', vorrundeUebernehmen: false }, ['a', 'b', 'c', 'd']);
    t.auslosen('k');
    t.starten('k', 'gruppen');
    for (const id of [...t.z.konkurrenzen.k!.reihenfolge]) t.ergebnis('k', id, saetze(1, 2, 3));
    const plan = platzGruppenBilden(t.z.konkurrenzen.k!);
    if (!plan.ok) throw new Error('Plan fehlt');
    t.e(ART.phaseGestartet, { konkurrenz: 'k', phase: 'ko', gruppen: plan.gruppen.map((g) => g.mitglieder) });
    t.e(ART.konkurrenzGeaendert, { id: 'k', einst: { ...t.z.konkurrenzen.k!.einst, vorrundeUebernehmen: true } });
    expect(t.z.konkurrenzen.k!.einst.vorrundeUebernehmen).toBe(false);
  });
});
