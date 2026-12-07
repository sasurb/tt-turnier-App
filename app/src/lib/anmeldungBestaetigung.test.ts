import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnmeldungEintrag } from '@shared/protokoll';
import { anmeldungenAufteilen, bestaetigungsWeg, meldungsZeilen, nachrichtText, standardText, textHatLink, textLaden, textSpeichern, whatsappLink } from './anmeldungBestaetigung';

function anm(teil: Partial<AnmeldungEintrag> & { id: string }): AnmeldungEintrag {
  return { vorname: 'Ada', nachname: 'Aufschlag', verein: '', email: 'ada@example.org', ttr: null, klasse: null, geschlecht: null, jahrgang: null,
    angelegt: '2027-01-01T10:00:00Z', bestaetigt: '2027-01-01T10:05:00Z', konkurrenzen: [], spieler: null, typ: 'einzel', personen: null, ...teil };
}
const name = (id: string) => ({ h: 'Herren', t: 'Teams', d: 'Doppel' })[id] ?? id;
const team = (id: string, mname: string, bestaetigt: string | null = '2027-01-01T10:05:00Z') => anm({
  id, typ: 'gruppe', bestaetigt,
  personen: [{ pid: 'p0', vorname: 'Tim', nachname: 'Block', ttr: null, ttrGeschaetzt: false, klasse: null, geschlecht: null, jahrgang: null },
    { pid: 'p1', vorname: 'Tom', nachname: 'Netz', ttr: null, ttrGeschaetzt: false, klasse: null, geschlecht: null, jahrgang: null }],
  konkurrenzen: [{ id: 't', status: 'platz', position: null, partner: null, wer: ['p0', 'p1'], mannschaft: { name: mname, fuehrer: 'p0', wechsler: [] } },
    { id: 'h', status: 'warteliste', position: 1, partner: null, wer: ['p1'] }],
});

describe('Bestätigung nach der Übernahme', () => {
  let daten: Map<string, string>;
  beforeEach(() => {
    daten = new Map();
    vi.stubGlobal('localStorage', { getItem: (k: string) => daten.get(k) ?? null, setItem: (k: string, v: string) => daten.set(k, v), removeItem: (k: string) => daten.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('merkt angepassten Text je Turnier, Standardtext wird nicht gespeichert', () => {
    expect(textLaden('T1', 'Cup')).toBe(standardText('Cup'));
    textSpeichern('T1', 'Cup', 'Bis Samstag!');
    expect(textLaden('T1', 'Cup')).toBe('Bis Samstag!');
    expect(textLaden('T2', 'Cup')).toBe(standardText('Cup'));
    textSpeichern('T1', 'Cup', standardText('Cup'));
    expect(daten.size).toBe(0);
  });

  it('erkennt Links und Adressen wie der Server', () => {
    expect(textHatLink('Infos unter www.verein.de')).toBe(true);
    expect(textHatLink('schreib an info@verein.de')).toBe(true);
    expect(textHatLink('siehe https://x')).toBe(true);
    expect(textHatLink('Bitte 30 Minuten vorher da sein.')).toBe(false);
    for (const x of ['mailto:x', 'bit.ly/abc', 'evil.shop', '192.168.1.1', 'evil\u3002de', 'evil\u200b.de', 'evil.\uff44\uff45', 'evil[.]de', 'evil(dot)de', 'hxxps//x'])
      expect(textHatLink(x), x).toBe(true);
    for (const x of [standardText('Cup'), 'z.B. ab 9.30 Uhr', 'TTC Musterstadt e.V.', 'ca. 30 Min.', 'Pokal des 1.FC Kiel', 'St.Pauli Open', 'Halle im 2.OG', 'pünktlich sein.Danke!', 'Tel: 0461 12345'])
      expect(textHatLink(x), x).toBe(false);
  });

  it('Meldungszeilen mit Mannschaft, Personen und Status, ohne Gestrichene', () => {
    const a = team('a', 'TSV I');
    a.konkurrenzen.push({ id: 'd', status: 'abgemeldet', position: null, partner: null, wer: ['p0'] });
    expect(meldungsZeilen(a, name)).toEqual(['• Teams: TSV I (Tim Block, Tom Netz) – Platz sicher', '• Herren: Tom Netz – Warteliste']);
  });

  it('WhatsApp-Text ohne Telefonnummer, Gruppen mit eigener Überschrift', () => {
    const t = nachrichtText(team('a', 'TSV I'), '', 'Cup', name);
    expect(t.startsWith('Hallo Ada,\n\n' + standardText('Cup'))).toBe(true);
    expect(t).toContain('Übernommene Meldungen:');
    const einzel = nachrichtText(anm({ id: 'b', konkurrenzen: [{ id: 'h', status: 'platz', position: null, partner: null }] }), 'Hallo!', 'Cup', name);
    expect(einzel).toContain('Deine Meldungen:\n• Herren – Platz sicher');
    expect(whatsappLink('a b&c')).toBe('https://wa.me/?text=a%20b%26c');
  });

  it('Mannschaften als Block nach Konkurrenz und Name, Rest in bisheriger Reihenfolge', () => {
    const e1 = anm({ id: 'e1' });
    const e2 = anm({ id: 'e2' });
    const { mannschaften, uebrige } = anmeldungenAufteilen([e1, team('m2', 'TSV II'), e2, team('m1', 'Ahrensburg'), team('m0', 'Zeta', null)], ['h', 't']);
    expect(mannschaften.map((a) => a.id)).toEqual(['m1', 'm2', 'm0']);
    expect(uebrige.map((a) => a.id)).toEqual(['e1', 'e2']);
  });

  it('Bestätigungsweg: Mail, Teilen oder (noch) nicht', () => {
    expect(bestaetigungsWeg(anm({ id: 'x' }))).toBeNull();
    expect(bestaetigungsWeg(anm({ id: 'x', spieler: 'x' }))).toBe('mail');
    expect(bestaetigungsWeg(anm({ id: 'x', spieler: 'x', email: '' }))).toBe('teilen');
    expect(bestaetigungsWeg(anm({ id: 'x', spieler: 'x', bestaetigt: null }))).toBeNull();
  });
});
