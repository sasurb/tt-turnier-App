import { afterEach, describe, expect, it, vi } from 'vitest';
import { GPT_SPEICHER_PREFIX, gptLocalStorage, gptSessionStorage } from './gptSpeicher';

afterEach(() => vi.unstubAllGlobals());

describe('GPT-Speicher-Isolation', () => {
  for (const [art, ablage] of [['localStorage', gptLocalStorage], ['sessionStorage', gptSessionStorage]] as const) {
    it(art + ': Originalschlüssel bleibt unverändert', () => {
      const daten = new Map<string, string>([['tt.konto', 'original']]);
      vi.stubGlobal(art, {
        getItem: (k: string) => daten.get(k) ?? null,
        setItem: (k: string, v: string) => daten.set(k, v),
        removeItem: (k: string) => daten.delete(k),
      });
      expect(ablage.getItem('tt.konto')).toBeNull();
      ablage.setItem('tt.konto', 'gpt');
      expect(ablage.getItem('tt.konto')).toBe('gpt');
      expect(daten.get('tt.konto')).toBe('original');
      expect(daten.get(GPT_SPEICHER_PREFIX + 'tt.konto')).toBe('gpt');
      ablage.removeItem('tt.konto');
      expect(daten.get('tt.konto')).toBe('original');
      expect(ablage.getItem('tt.konto')).toBeNull();
    });
  }
});
