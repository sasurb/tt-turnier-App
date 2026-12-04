import { describe, expect, it } from 'vitest';
import { codeAnzeige, codeEingabe, codeGueltig, turnierKennungLesen } from './code';

describe('Persönliche vierstellige PINs', () => {
  it('akzeptiert genau vier Ziffern mit führenden Nullen, keine offensichtlichen Muster', () => {
    expect(codeGueltig('0042')).toBe(true);
    expect(codeGueltig('0001')).toBe(true);
    expect(codeGueltig('1234')).toBe(false);
    expect(codeGueltig('9876')).toBe(false);
    expect(codeGueltig('0000')).toBe(false);
    expect(codeGueltig('123')).toBe(false);
    expect(codeGueltig('12345')).toBe(false);
    expect(codeGueltig('12345678')).toBe(false);
    expect(codeGueltig('1a34')).toBe(false);
  });

  it('bereinigt die Eingabe auf maximal vier Stellen und zeigt PINs ohne Trennung', () => {
    expect(codeEingabe(' 00 42 ')).toBe('0042');
    expect(codeEingabe('12-34')).toBe('1234');
    expect(codeEingabe('12-34 5678')).toBe('');
    expect(codeAnzeige('0042')).toBe('0042');
  });

  it('trennt persönliche PINs von Turnierkennungen und lehnt alte Links ab', () => {
    expect(turnierKennungLesen('https://example.org/tt/#/c/K7QM3XRP/0042')).toEqual({
      turnier: 'K7QM3XRP', code: '0042',
    });
    expect(turnierKennungLesen('https://example.org/tt/#/c/K7QM3XRP/12345678')).toBeNull();
    expect(turnierKennungLesen('https://example.org/tt/#/c/K7QM3XRP/12345')).toBeNull();
    expect(turnierKennungLesen('K7QM3XRP')).toEqual({ turnier: 'K7QM3XRP', code: null });
    expect(codeAnzeige('K7QM3XRP')).toBe('K7QM 3XRP');
  });
});
