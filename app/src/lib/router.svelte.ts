/**
 * Einfache Navigation über den Teil nach „#“ – braucht keine Server-Regeln
 * und funktioniert auf jedem Webspace, auf GitHub Pages und in der Android-Zentrale.
 */
export interface Ziel {
  seite: string;
  param: string | null;
  /** weitere Teile, z. B. #/t/<id>/<reiter> */
  rest: string[];
}

function lesen(): Ziel {
  const teile = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean).map(decodeURIComponent);
  return { seite: teile[0] ?? '', param: teile[1] ?? null, rest: teile.slice(2) };
}

export const route = $state<Ziel>(lesen());

/** Ab 0.37: Verlauf der Adressen innerhalb dieser App (für „Zurück“ dorthin, wo man herkam) */
const verlauf: string[] = [location.hash];

addEventListener('hashchange', () => {
  if (verlauf.length >= 2 && verlauf[verlauf.length - 2] === location.hash) verlauf.pop();
  else verlauf.push(location.hash);
  if (verlauf.length > 50) verlauf.splice(0, verlauf.length - 50);
  const z = lesen();
  const gleicheSeite = route.seite === z.seite && route.param === z.param;
  route.seite = z.seite;
  route.param = z.param;
  route.rest = z.rest;
  if (!gleicheSeite) scrollTo(0, 0);
});

export function gehe(pfad: string) {
  location.hash = '#/' + pfad.replace(/^\/+/, '');
}

/** Adresse ersetzen, ohne einen Eintrag im Verlauf (Zurück-Taste) anzulegen */
export function ersetze(pfad: string) {
  history.replaceState(null, '', '#/' + pfad.replace(/^\/+/, ''));
  verlauf[verlauf.length - 1] = location.hash;
  const z = lesen();
  route.seite = z.seite;
  route.param = z.param;
  route.rest = z.rest;
}

export function linkZu(pfad: string) {
  return '#/' + pfad.replace(/^\/+/, '');
}

/**
 * Ab 0.37: „Zurück“ führt dorthin, woher man kam (z. B. vom Leitstand in den Druck und wieder zurück).
 * Ohne vorherige Seite in dieser App (Link direkt geöffnet, neuer Tab) geht es zur Ersatzseite.
 * Als onclick eines Links mit href = Ersatzseite verwenden.
 */
export function zurueck(ersatz: string, ev?: Event) {
  if (verlauf.length >= 2) {
    ev?.preventDefault();
    history.back();
    return;
  }
  if (!ev) gehe(ersatz);
}

/** Für Tests und Anzeige: gibt es eine vorherige Seite in dieser App? */
export function hatHerkunft(): boolean {
  return verlauf.length >= 2;
}
