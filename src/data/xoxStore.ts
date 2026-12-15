/** Futbol X-O-X yerel kaydı: ayarlar ve son maçlar. Anahtar fsg.xox.v1 */
import type { Difficulty, XoxSettings } from '../lib/xox';

const KEY = 'fsg.xox.v1';

export interface XoxRecord { date: string; names: [string, string]; score: [number, number]; draws: number; difficulty: Difficulty }
export interface XoxStore { settings: XoxSettings; matches: XoxRecord[]; played: number }

export const DEFAULT_XOX_SETTINGS: XoxSettings = { names: ['Oyuncu 1', 'Oyuncu 2'], difficulty: 'easy', turnSec: 30, target: 2 };
const DIFFS: Difficulty[] = ['easy', 'normal', 'hard'];

export function loadXox(): XoxStore {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!s || typeof s !== 'object') throw 0;
    const st = { ...DEFAULT_XOX_SETTINGS, ...(s.settings || {}) } as XoxSettings;
    if (!Array.isArray(st.names) || st.names.length !== 2) st.names = DEFAULT_XOX_SETTINGS.names;
    if (!DIFFS.includes(st.difficulty)) st.difficulty = 'easy';
    if (![0, 20, 30, 45].includes(st.turnSec)) st.turnSec = 30;
    if (![1, 2, 3].includes(st.target)) st.target = 2;
    return { settings: st, matches: Array.isArray(s.matches) ? s.matches.slice(0, 20) : [], played: Number(s.played) || 0 };
  } catch { return { settings: DEFAULT_XOX_SETTINGS, matches: [], played: 0 }; }
}

export function saveXox(s: XoxStore): XoxStore {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

export function addMatch(s: XoxStore, rec: XoxRecord): XoxStore {
  return { ...s, matches: [rec, ...s.matches].slice(0, 20), played: s.played + 1 };
}
