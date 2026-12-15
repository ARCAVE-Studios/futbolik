/** Futbol Tabu yerel kaydı: ayarlar, görülen kartlar (tekrar gelmesin), son oyunlar. Anahtar fsg.tabu.v1 */
import { TABU_BANK_VERSION } from './tabu';
import type { TabuSettings } from '../lib/tabu';

const KEY = 'fsg.tabu.v1';

export interface TabuRecord { date: string; teams: string[]; scores: number[] }
export interface TabuStore {
  bank: number;
  settings: TabuSettings;
  /** Eskiden yeniye görülen kart id'leri */
  seen: string[];
  games: TabuRecord[];
}

export const DEFAULT_TEAM_NAMES = ['Mavi Takım', 'Kırmızı Takım', 'Sarı Takım', 'Yeşil Takım'];
export const DEFAULT_TABU_SETTINGS: TabuSettings = { teams: DEFAULT_TEAM_NAMES.slice(0, 2), seconds: 60, turns: 3, passes: 3 };

const empty = (): TabuStore => ({ bank: TABU_BANK_VERSION, settings: DEFAULT_TABU_SETTINGS, seen: [], games: [] });

export function loadTabu(): TabuStore {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!s || typeof s !== 'object') return empty();
    const settings = { ...DEFAULT_TABU_SETTINGS, ...(s.settings || {}) } as TabuSettings;
    if (!Array.isArray(settings.teams) || settings.teams.length < 1 || settings.teams.length > 4) settings.teams = DEFAULT_TABU_SETTINGS.teams;
    return {
      bank: TABU_BANK_VERSION,
      settings,
      seen: s.bank === TABU_BANK_VERSION && Array.isArray(s.seen) ? s.seen.filter((x: unknown) => typeof x === 'string') : [],
      games: Array.isArray(s.games) ? s.games.slice(0, 20) : [],
    };
  } catch { return empty(); }
}

export function saveTabu(s: TabuStore): TabuStore {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

/** Görülen kartları ekle; deste tükenince liste baştan başlar (en eskiler yeniden gelir). */
export function markSeen(s: TabuStore, ids: string[], bankSize: number): TabuStore {
  let seen = [...s.seen.filter((id) => !ids.includes(id)), ...ids];
  if (seen.length >= bankSize) seen = ids.slice();
  return { ...s, seen };
}

export function addGame(s: TabuStore, rec: TabuRecord): TabuStore {
  return { ...s, games: [rec, ...s.games].slice(0, 20) };
}
