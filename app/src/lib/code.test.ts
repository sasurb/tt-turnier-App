import { describe, expect, it } from 'vitest';
import { codeAnzeige, pinAnzeige, codeEingabe, codeGueltig, turnierKennungLesen } from './code';

describe('Persönliche sechsstellige Kennungen', () => {
  it('akzeptiert genau sechs Ziffern mit führenden Nullen, keine offensichtlichen Muster', () => {
    expect(codeGueltig('004271')).toBe(true);
    expect(codeGueltig('000001')).toBe(true);
    expect(codeGueltig('123456')).toBe(false);
    expect(codeGueltig('654321')).toBe(false);
    expect(codeGueltig('987654')).toBe(false);
    expect(codeGueltig('111111')).toBe(false);
    expect(codeGueltig('121212')).toBe(false);
    expect(codeGueltig('123123')).toBe(false);
    expect(codeGueltig('000000')).toBe(false);
    expect(codeGueltig('0042')).toBe(false);
    expect(codeGueltig('12345')).toBe(false);
    expect(codeGueltig('12345678')).toBe(false);
    expect(codeGueltig('1a34')).toBe(false);
  });

  it('bereinigt die Eingabe auf maximal sechs Stellen und zeigt Kennungen ohne Trennung', () => {
    expect(codeEingabe(' 004 271 ')).toBe('004271');
    expect(codeEingabe('123-407')).toBe('123407');
    expect(codeEingabe('12-34 5678')).toBe('');
    expect(pinAnzeige('004271')).toBe('004 271');
  });

  it('trennt persönliche Kennungen von Turnierkennungen und lehnt alte Links ab', () => {
    expect(turnierKennungLesen('https://example.org/tt/#/c/K7QM3XRP/004271')).toEqual({
      turnier: 'K7QM3XRP', code: '004271',
    });
    expect(turnierKennungLesen('https://example.org/tt/#/c/K7QM3XRP/12345678')).toBeNull();
    expect(turnierKennungLesen('https://example.org/tt/#/c/K7QM3XRP/12345')).toBeNull();
    expect(turnierKennungLesen('K7QM3XRP')).toEqual({ turnier: 'K7QM3XRP', code: null });
    expect(codeAnzeige('K7QM3XRP')).toBe('K7QM 3XRP');
  });
});
