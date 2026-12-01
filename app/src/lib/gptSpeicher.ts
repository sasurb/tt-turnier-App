/** Isoliert die GPT-Version vom Original auf derselben Web-Origin. Kein Zugriff auf unpräfixierte Schlüssel. */
export const GPT_SPEICHER_PREFIX = 'ttgpt:';
function bereich(art: 'localStorage' | 'sessionStorage') {
  return {
    getItem: (key: string) => globalThis[art].getItem(GPT_SPEICHER_PREFIX + key),
    setItem: (key: string, value: string) => globalThis[art].setItem(GPT_SPEICHER_PREFIX + key, value),
    removeItem: (key: string) => globalThis[art].removeItem(GPT_SPEICHER_PREFIX + key),
  };
}
export const gptLocalStorage = bereich('localStorage');
export const gptSessionStorage = bereich('sessionStorage');
