import { describe, expect, it } from 'vitest';
import css from '../app.css?raw';
import { kontrast, variablen } from './farben';
import { BEREICHE } from './bereiche';

const hell = variablen(css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {'))));
const dunkelStart = css.indexOf(":root[data-farbschema='dunkel'] {");
const dunkel = { ...hell, ...variablen(css.slice(dunkelStart, css.indexOf('\n}\n', dunkelStart))) };

describe('Farben (Lesbarkeit auch bei Sonnenlicht)', () => {
  it('Hell- und Dunkelwerte werden getrennt gelesen', () => {
    expect(dunkel['--auf-bereich']).not.toBe(hell['--auf-bereich']);
    expect(dunkel['--k-primaer']).not.toBe(hell['--k-primaer']);
  });
  it('Kontrastrechnung stimmt', () => {
    expect(kontrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(kontrast('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
  });

  for (const [modus, v] of [['hell', hell], ['dunkel', dunkel]] as const) {
    describe(modus, () => {
      it('Knöpfe: Schrift auf Fläche mindestens 4,5:1', () => {
        for (const art of ['primaer', 'ok', 'warn', 'gefahr']) {
          const f = v[`--k-${art}`];
          const t = v[`--k-${art}-text`];
          expect(f, `--k-${art}`).toBeTruthy();
          expect(kontrast(f!, t!), `${art} ${f}/${t}`).toBeGreaterThanOrEqual(4.5);
        }
      });
      it('Umrandete Knöpfe: Schrift auf Fläche und Grund mindestens 4,5:1', () => {
        for (const art of ['--t-ok', '--t-warn', '--t-gefahr', '--t-neutral', '--blau']) {
          for (const grund of ['--flaeche', '--grund']) {
            expect(kontrast(v[art]!, v[grund]!), `${art} auf ${grund}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      });
      it('Bereichsfarben: Schrift auf aktivem Reiter 4,5:1, Symbol auf Grund 3:1', () => {
        for (const b of BEREICHE) {
          const f = v[`--b-${b}`];
          expect(f, `--b-${b}`).toBeTruthy();
          expect(kontrast(f!, v['--auf-bereich']!), `${b} aktiv`).toBeGreaterThanOrEqual(4.5);
          expect(kontrast(f!, v['--grund']!), `${b} auf Grund`).toBeGreaterThanOrEqual(3);
          expect(kontrast(f!, v['--flaeche']!), `${b} auf Fläche`).toBeGreaterThanOrEqual(3);
        }
      });
      it('Kopfzeile: weiße Schrift auf Kopf-Blau', () => {
        expect(kontrast(v['--kopf']!, '#ffffff')).toBeGreaterThanOrEqual(7);
      });
      it('GPT-Navigation auf allen Geräten: Schrift und aktiver Reiter lesbar', () => {
        expect(kontrast(v['--gpt-nav']!, v['--gpt-nav-text']!)).toBeGreaterThanOrEqual(4.5);
        expect(kontrast(v['--gpt-nav']!, v['--gpt-nav-icon']!)).toBeGreaterThanOrEqual(4.5);
        expect(kontrast(v['--gpt-nav-hover']!, v['--gpt-nav-text']!)).toBeGreaterThanOrEqual(4.5);
        expect(kontrast(v['--gpt-nav-active']!, '#ffffff')).toBeGreaterThanOrEqual(4.5);
      });
      it('Normale Schrift und leise Schrift lesbar', () => {
        expect(kontrast(v['--text']!, v['--flaeche']!)).toBeGreaterThanOrEqual(7);
        expect(kontrast(v['--leise']!, v['--grund']!)).toBeGreaterThanOrEqual(4.5);
      });
    });
  }

  it('Jede Bereichsfarbe hat ein CSS-Merkmal [data-bereich]', () => {
    for (const b of BEREICHE) expect(css).toContain(`[data-bereich='${b}'] { --bereich: var(--b-${b}); }`);
  });
});
