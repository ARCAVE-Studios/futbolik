/** Saatli Bomba yerel kaydı: oyuncu adları ve son maçlar. Anahtar fsg.bomba.v1 */

const KEY = 'fsg.bomba.v1';

export interface BombaRecord { date: string; names: [string, string]; score: [number, number] }
export interface BombaStore { names: [string, string]; matches: BombaRecord[]; played: number }

export const DEFAULT_BOMBA_NAMES: [string, string] = ['Oyuncu 1', 'Oyuncu 2'];

export function loadBomba(): BombaStore {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!s || typeof s !== 'object') throw 0;
    const names = Array.isArray(s.names) && s.names.length === 2 && s.names.every((n: unknown) => typeof n === 'string') ? s.names as [string, string] : DEFAULT_BOMBA_NAMES;
    return { names, matches: Array.isArray(s.matches) ? s.matches.slice(0, 20) : [], played: Number(s.played) || 0 };
  } catch { return { names: DEFAULT_BOMBA_NAMES, matches: [], played: 0 }; }
}

export function saveBomba(s: BombaStore): BombaStore {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

export function addBombaMatch(s: BombaStore, rec: BombaRecord): BombaStore {
  return { ...s, matches: [rec, ...s.matches].slice(0, 20), played: s.played + 1 };
}
