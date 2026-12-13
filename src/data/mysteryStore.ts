/**
 * Gizemli Futbolcu kayıtları (bu cihaz): oyun geçmişi, son sorulan futbolcular, oyuncu adı.
 * Anahtar: fsg.mystery.v1
 */
import { addDays, istanbulDateKey } from '../lib/daily';
import { cleanName, playerKey, weekStart, type BoardFilter } from './streakStore';
import type { MysteryLevel } from '../lib/mystery';
import type { Look } from './shop';

const KEY = 'fsg.mystery.v1';
const GAMES_KEPT = 100;
const RECENT_KEPT = 120;

export interface MysteryGameRec {
  id: string;
  player: string;
  pkey: string;
  level: MysteryLevel;
  score: number;
  correct: number;
  wrong: number;
  notFound: number;
  at: string;
  /** İstanbul günü (YYYY-MM-DD) */
  day: string;
}

export interface MysteryStore { v: 1; name: string; level: MysteryLevel; recent: string[]; games: MysteryGameRec[] }

const EMPTY = (): MysteryStore => ({ v: 1, name: '', level: 'mixed', recent: [], games: [] });

export function loadMystery(): MysteryStore {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1 && Array.isArray(s.games) && Array.isArray(s.recent)) return { ...EMPTY(), ...s };
  } catch { /* yoksay */ }
  return EMPTY();
}

function save(s: MysteryStore): MysteryStore {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

export const savePrefs = (name: string, level: MysteryLevel) => save({ ...loadMystery(), name: cleanName(name), level });

/** Oyun başında sorulan futbolcuları "son görülenler" listesinin başına ekler (oyun yarıda kalsa bile tekrar azaltılır). */
export function markSeen(ids: string[]): MysteryStore {
  const s = loadMystery();
  return save({ ...s, recent: [...ids, ...s.recent.filter((x) => !ids.includes(x))].slice(0, RECENT_KEPT) });
}

export interface RecordOutcome { store: MysteryStore; prevBest: number; newRecord: boolean }

export function recordMystery(g: MysteryGameRec): RecordOutcome {
  const s = loadMystery();
  const prevBest = personalBest(s.games, g.pkey);
  const out = save({ ...s, games: [g, ...s.games.filter((x) => x.id !== g.id)].slice(0, GAMES_KEPT) });
  return { store: out, prevBest, newRecord: g.score > prevBest && s.games.some((x) => x.pkey === g.pkey) };
}

export const personalBest = (games: MysteryGameRec[], pkey: string) => games.filter((g) => g.pkey === pkey).reduce((m, g) => Math.max(m, g.score), 0);

export function clearMysteryHistory(): MysteryStore { return save({ ...loadMystery(), games: [] }); }

/* ------------------------------ Liderlik tablosu ------------------------------ */

export interface DayBest { best: number; at: string; games: number }
/** Bir oyuncunun özet satırı (yerel: oyunlardan türetilir; çevrimiçi: sunucudaki belge). */
export interface MysteryProfile {
  key: string; name: string; best: number; bestAt: string; games: number; days: Record<string, DayBest>;
  /** Sunucunun hesapladığı sıralar (Supabase). */
  ranks?: Partial<Record<BoardFilter, number>>;
  /** Çevrimiçi tablo: profildeki hazır avatar ve tutulan takım. */
  avatar?: string | null;
  team?: string | null;
  /** Çevrimiçi tablo: takılı çerçeve / rozet / isim efekti */
  look?: Look;
}

export function applyScore(p: MysteryProfile, score: number, at: string, day: string, keepDays = 60): MysteryProfile {
  const days = { ...p.days };
  const d = days[day] || { best: 0, at: '', games: 0 };
  days[day] = { best: Math.max(d.best, score), at: score > d.best || !d.at ? at : d.at, games: d.games + 1 };
  const cutoff = addDays(day, -keepDays);
  for (const k of Object.keys(days)) if (k < cutoff) delete days[k];
  const isBest = score > p.best || !p.bestAt;
  return { ...p, best: Math.max(p.best, score), bestAt: isBest ? at : p.bestAt, games: p.games + 1, days };
}

export function localProfiles(games: MysteryGameRec[]): MysteryProfile[] {
  const map = new Map<string, MysteryProfile>();
  for (const g of games.slice().reverse()) {
    const p = map.get(g.pkey) || { key: g.pkey, name: g.player, best: 0, bestAt: '', games: 0, days: {} };
    map.set(g.pkey, applyScore({ ...p, name: g.player }, g.score, g.at, g.day));
  }
  return [...map.values()];
}

export interface MBoardRow { key: string; name: string; score: number; games: number; at: string; rank: number; avatar?: string | null; team?: string | null; look?: Look }

/** En yüksek toplam puana göre sıralama; eşit puanlar aynı sırayı alır, gösterimde önce yapan üstte. */
export function buildMysteryBoard(players: MysteryProfile[], filter: BoardFilter, today: string = istanbulDateKey()): MBoardRow[] {
  const rows: (Omit<MBoardRow, 'rank'> & { srv?: number })[] = [];
  for (const p of players) {
    const srv = p.ranks?.[filter];
    if (filter === 'all') { if (p.games > 0) rows.push({ key: p.key, name: p.name, score: p.best, games: p.games, at: p.bestAt, srv, avatar: p.avatar, team: p.team, look: p.look }); continue; }
    const from = filter === 'day' ? today : weekStart(today);
    let best: (Omit<MBoardRow, 'rank'> & { srv?: number }) | null = null;
    for (const [k, d] of Object.entries(p.days || {})) {
      if (k < from || k > today) continue;
      if (!best) best = { key: p.key, name: p.name, score: d.best, games: d.games, at: d.at, srv, avatar: p.avatar, team: p.team, look: p.look };
      else { if (d.best > best.score || (d.best === best.score && d.at < best.at)) { best.score = d.best; best.at = d.at; } best.games += d.games; }
    }
    if (best) rows.push(best);
  }
  rows.sort((a, b) => b.score - a.score || a.at.localeCompare(b.at) || a.name.localeCompare(b.name, 'tr'));
  return rows.map(({ srv, ...r }) => ({ ...r, rank: srv ?? 1 + rows.filter((x) => x.score > r.score).length }));
}

export { playerKey, cleanName };
