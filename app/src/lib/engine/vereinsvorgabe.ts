/** Gemeinsame, überprüfbare Vereinsdarstellung; Turnierdaten dürfen nicht vom Browser-Speicher abhängen. */
import type { VereinsVorgabe } from '@shared/protokoll';
export type { VereinsVorgabe } from '@shared/protokoll';
export const VEREINSFARBEN = ['#1d4ed8', '#6d28d9', '#0f766e', '#be185d', '#92400e', '#334155', '#0e7490', '#a21caf'] as const;
export const vereinSchluessel = (s: string) => s.trim().toLowerCase();
export function vereinsVorgabeLesen(x: unknown): VereinsVorgabe | null {
  if (!x || typeof x !== 'object') return null;
  const v = x as Record<string, unknown>;
  if (typeof v.verein !== 'string' || typeof v.kurz !== 'string' || typeof v.farbe !== 'string') return null;
  const verein = [...v.verein.trim()].slice(0, 120).join('');
  const kurz = v.kurz.trim().toUpperCase();
  const farbe = v.farbe.toLowerCase();
  if (!verein || !/^[\p{L}\p{N}]{1,5}$/u.test(kurz) || !(VEREINSFARBEN as readonly string[]).includes(farbe)) return null;
  return { verein, kurz, farbe };
}
export function vorgabeFuer(liste: readonly VereinsVorgabe[], verein: string): VereinsVorgabe | undefined {
  return liste.find(v => vereinSchluessel(v.verein) === vereinSchluessel(verein));
}
export function vorgabeErsetzen(liste: readonly VereinsVorgabe[], v: VereinsVorgabe): VereinsVorgabe[] {
  return [...liste.filter(x => vereinSchluessel(x.verein) !== vereinSchluessel(v.verein)), v];
}
export function freiesVereinskuerzel(verein: string, vergeben: ReadonlySet<string>): string {
  const wort = verein.split(/[\s.\-/]+/).map(x => x.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean).sort((a,b) => b.length-a.length)[0] ?? 'V';
  const basis = [...wort.toUpperCase()].slice(0, 3).join('');
  let kurz = basis;
  for (let n=2; vergeben.has(kurz); n++) {
    const suffix=String(n);
    kurz=[...basis].slice(0, Math.max(0, 5 - suffix.length)).join('') + suffix;
  }
  return kurz;
}
