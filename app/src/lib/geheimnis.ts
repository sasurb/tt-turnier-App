import { gptSessionStorage } from './gptSpeicher';
/**
 * Geheimnis, mit dem die Hülle (Android-App oder Start am PC) die App geöffnet hat: …/?zentrale=<geheimnis>.
 * Nur mit diesem Geheimnis nimmt die Zentrale Geräte-Routen (zentrale.*) an – so kann keine fremde
 * Webseite im Browser des Handys die Zentrale über 127.0.0.1 steuern. Wird im Sitzungsspeicher gehalten
 * und aus der Adresse entfernt, damit es nicht in geteilten Links landet.
 */
const GEHEIMNIS_SCHLUESSEL = 'tt-zentrale-geheimnis';
export function zentraleGeheimnis(): string | null {
  try {
    const q = new URLSearchParams(location.search);
    const neu = q.get('zentrale');
    if (neu && /^[0-9a-f]{32}$/.test(neu)) {
      gptSessionStorage.setItem(GEHEIMNIS_SCHLUESSEL, neu);
      q.delete('zentrale');
      const rest = q.toString();
      history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    }
    return gptSessionStorage.getItem(GEHEIMNIS_SCHLUESSEL);
  } catch {
    return null;
  }
}

/**
 * Nach dem unbeaufsichtigten Ende einer Eingabestation (Zugang abgelaufen) darf das Gerät nicht ohne Passwort
 * das Konto der Zentrale anmelden – sonst hätte jeder am Gerät Leitungsrechte. Die Hülle setzt das Geheimnis
 * beim nächsten regulären Start wieder.
 */
export function zentraleGeheimnisVergessen(): void {
  try { gptSessionStorage.removeItem(GEHEIMNIS_SCHLUESSEL); } catch { /* Speicher gesperrt */ }
}
