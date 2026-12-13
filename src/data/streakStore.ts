/**
 * Sonsuz seri modu kayıtları (bu cihaz): oyuncu profilleri, oyun geçmişi, son sorulan çiftler.
 * Eski 10 soruluk oyun kayıtları fsg.hl.v1 içinde olduğu gibi korunur; seri tablosuna karışmaz.
 */
import type { StatSource } from './compare';
import { addDays, istanbulDateKey } from '../lib/daily';
import type { Look } from './shop';

const KEY = 'fsg.streak.v1';

export const MILESTONES = [5, 10, 20, 30, 50, 100];
export const BADGES = [10, 20, 30, 50, 100];
const DAYS_KEPT = 60;
const GAMES_KEPT = 100;
const RECENT_KEPT = 300;

export interface WrongInfo {
  qid: string;
  setLabel: string;
  question: string;
  unit: string;
  decimals: number;
  measure: string;
  source: StatSource;
  picked: { name: string; value: number };
  correct: { name: string; value: number };
}

export interface StreakGame {
  id: string;
  player: string;
  pkey: string;
  streak: number;
  at: string;
  /** İstanbul günü (YYYY-MM-DD). */
  day: string;
  /** Rastgele karışık (resmî) oyun mu? Kategori seçili antrenman oyunları sıralamaya girmez. */
  ranked: boolean;
  ended: 'wrong' | 'quit';
  wrong?: WrongInfo;
}

export interface DayRec { best: number; at: string; games: number; correct: number }

export interface PlayerProfile {
  key: string;
  name: string;
  best: number;
  bestAt: string;
  last: number;
  games: number;
  totalCorrect: number;
  days: Record<string, DayRec>;
  /** Kazanılan seri rozetleri: eşik → ilk kazanıldığı an. */
  badges: Record<string, string>;
  /** Sunucunun hesapladığı sıralar (Supabase tablosu yalnızca ilk oyuncuları döndürdüğü için). */
  ranks?: Partial<Record<BoardFilter, number>>;
  /** Çevrimiçi tablo: profildeki hazır avatar ve tutulan takım (yerel tabloda yok). */
  avatar?: string | null;
  team?: string | null;
  /** Çevrimiçi tablo: takılı çerçeve / rozet / isim efekti */
  look?: Look;
}

export interface StreakStore {
  v: 1;
  players: Record<string, PlayerProfile>;
  games: StreakGame[];
  recent: string[];
  current: string;
}

export const playerKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');
export const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, 18);

const EMPTY = (): StreakStore => ({ v: 1, players: {}, games: [], recent: [], current: '' });

export function loadStreak(): StreakStore {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1 && s.players && Array.isArray(s.games)) return { ...EMPTY(), ...s };
  } catch { /* yoksay */ }
  return EMPTY();
}

function save(s: StreakStore): StreakStore {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

export function setCurrentPlayer(name: string): StreakStore {
  return save({ ...loadStreak(), current: cleanName(name) });
}

export function emptyProfile(key: string, name: string): PlayerProfile {
  return { key, name, best: 0, bestAt: '', last: 0, games: 0, totalCorrect: 0, days: {}, badges: {} };
}

/** Bir oyunun sonucunu profile uygular (yerel ve çevrimiçi kayıt aynı kuralı kullanır). */
export function applyGame(p: PlayerProfile, streak: number, at: string, day: string): PlayerProfile {
  const days = { ...p.days };
  const d = days[day] || { best: 0, at: '', games: 0, correct: 0 };
  days[day] = { best: Math.max(d.best, streak), at: streak > d.best || !d.at ? at : d.at, games: d.games + 1, correct: d.correct + streak };
  const cutoff = addDays(day, -DAYS_KEPT);
  for (const k of Object.keys(days)) if (k < cutoff) delete days[k];
  const badges = { ...p.badges };
  for (const b of BADGES) if (streak >= b && !badges[b]) badges[b] = at;
  const isBest = streak > p.best || !p.bestAt;
  return { ...p, best: Math.max(p.best, streak), bestAt: isBest ? at : p.bestAt, last: streak, games: p.games + 1, totalCorrect: p.totalCorrect + streak, days, badges };
}

export interface RecordResult { store: StreakStore; prevBest: number; newRecord: boolean; profile: PlayerProfile | null }

/** Biten oyunu kaydeder. Resmî oyunlar profili ve sıralamayı günceller; antrenman yalnızca geçmişe yazılır. */
export function recordGame(game: StreakGame, pairIds: string[]): RecordResult {
  const s = loadStreak();
  const prev = s.players[game.pkey];
  const prevBest = prev?.best ?? 0;
  const players = { ...s.players };
  let profile: PlayerProfile | null = null;
  if (game.ranked) {
    profile = applyGame(prev ? { ...prev, name: game.player } : emptyProfile(game.pkey, game.player), game.streak, game.at, game.day);
    players[game.pkey] = profile;
  }
  const recent = [...pairIds.slice().reverse(), ...s.recent.filter((id) => !pairIds.includes(id))].slice(0, RECENT_KEPT);
  const out = save({ ...s, players, games: [game, ...s.games].slice(0, GAMES_KEPT), recent });
  return { store: out, prevBest, newRecord: game.ranked && game.streak > prevBest && game.streak > 0, profile };
}

export function deletePlayer(key: string): StreakStore {
  const s = loadStreak();
  const players = { ...s.players }; delete players[key];
  return save({ ...s, players, games: s.games.filter((g) => g.pkey !== key) });
}

/* ------------------------------ Sıralama ------------------------------ */

export type BoardFilter = 'day' | 'week' | 'all';
export const FILTER_LABEL: Record<BoardFilter, string> = { day: 'Günlük', week: 'Haftalık', all: 'Tüm zamanlar' };

/** Pazartesi başlayan haftanın ilk günü (İstanbul takvimi). */
export function weekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // 0 = Pazartesi
  return addDays(day, -wd);
}

export interface PeriodStat { streak: number; games: number; at: string; correct: number }

export function periodStat(p: Pick<PlayerProfile, 'best' | 'bestAt' | 'games' | 'totalCorrect' | 'days'>, filter: BoardFilter, today: string = istanbulDateKey()): PeriodStat | null {
  if (filter === 'all') return p.games > 0 ? { streak: p.best, games: p.games, at: p.bestAt, correct: p.totalCorrect } : null;
  const from = filter === 'day' ? today : weekStart(today);
  let out: PeriodStat | null = null;
  for (const [k, d] of Object.entries(p.days || {})) {
    if (k < from || k > today) continue;
    if (!out) out = { streak: d.best, games: d.games, at: d.at, correct: d.correct };
    else {
      if (d.best > out.streak || (d.best === out.streak && d.at < out.at)) { out.streak = d.best; out.at = d.at; }
      out.games += d.games; out.correct += d.correct;
    }
  }
  return out;
}

export interface BoardRow { key: string; name: string; streak: number; games: number; at: string; rank: number; avatar?: string | null; team?: string | null; look?: Look }

/**
 * Sıralama: en yüksek seri önce. Eşit seriler AYNI sırayı alır (1, 1, 3 …).
 * Eşitlikte, gösterim sırası için rekoru daha önce yapan üstte listelenir.
 */
export function buildBoard(players: Pick<PlayerProfile, 'key' | 'name' | 'best' | 'bestAt' | 'games' | 'totalCorrect' | 'days' | 'ranks' | 'avatar' | 'team' | 'look'>[], filter: BoardFilter, today: string = istanbulDateKey()): BoardRow[] {
  const rows: (Omit<BoardRow, 'rank'> & { srv?: number })[] = [];
  for (const p of players) {
    const st = periodStat(p, filter, today);
    if (st) rows.push({ key: p.key, name: p.name, streak: st.streak, games: st.games, at: st.at, srv: p.ranks?.[filter], avatar: p.avatar, team: p.team, look: p.look });
  }
  rows.sort((a, b) => b.streak - a.streak || a.at.localeCompare(b.at) || a.name.localeCompare(b.name, 'tr'));
  return rows.map(({ srv, ...r }) => ({ ...r, rank: srv ?? 1 + rows.filter((x) => x.streak > r.streak).length }));
}

/** Tablonun ilk `n` sırası; kullanıcı bunların dışındaysa onun satırı da sona eklenir. */
export function topWithMe<R extends { key: string; rank: number }>(rows: R[], meKey: string | null | undefined, n = 20): R[] {
  const top = rows.filter((r) => r.rank <= n);
  const me = meKey ? rows.find((r) => r.key === meKey) : undefined;
  return me && !top.includes(me) ? [...top, me] : top;
}

/** Verilen seri, tablodaki diğer oyunculara göre kaçıncı sıraya denk gelir (kendi satırı hariç). */
export function rankFor(rows: BoardRow[], key: string, streak: number): number {
  return 1 + rows.filter((r) => r.key !== key && r.streak > streak).length;
}

export interface ProfileSummary { best: number; last: number; games: number; avg: number; totalCorrect: number; today: number; week: number }
export function summarizeProfile(p: PlayerProfile | undefined, today: string = istanbulDateKey()): ProfileSummary {
  if (!p) return { best: 0, last: 0, games: 0, avg: 0, totalCorrect: 0, today: 0, week: 0 };
  return {
    best: p.best, last: p.last, games: p.games, totalCorrect: p.totalCorrect,
    avg: p.games ? p.totalCorrect / p.games : 0,
    today: periodStat(p, 'day', today)?.streak ?? 0,
    week: periodStat(p, 'week', today)?.streak ?? 0,
  };
}

/** Seri büyüdükçe artan heyecan seviyesi (0–5). */
export function heatOf(n: number): number {
  if (n >= 50) return 5;
  if (n >= 20) return 4;
  if (n >= 10) return 3;
  if (n >= 5) return 2;
  if (n >= 3) return 1;
  return 0;
}

export const MILESTONE_TEXT: Record<number, { title: string; text: string }> = {
  5: { title: '5 SERİ!', text: 'Isındın. Seri başladı 🔥' },
  10: { title: '10 SERİ!', text: 'Çift haneye ulaştın!' },
  20: { title: '20 SERİ!', text: 'Durdurulamıyorsun!' },
  30: { title: '30 SERİ!', text: 'Efsane form!' },
  50: { title: '50 SERİ!', text: 'İstatistik ustası!' },
  100: { title: '100 SERİ!', text: 'Futbol ansiklopedisi! 🏆' },
};

export const BADGE_NAME: Record<number, string> = { 10: 'Çift Hane', 20: 'Seri Katili', 30: 'Efsane Form', 50: 'İstatistik Ustası', 100: 'Futbol Ansiklopedisi' };

export function endMessage(streak: number): string {
  if (streak >= 50) return 'Efsanevi bir seri!';
  if (streak >= 20) return 'Olağanüstü performans!';
  if (streak >= 10) return 'Harika performans!';
  if (streak >= 5) return 'Güzel seri!';
  if (streak >= 1) return 'İyi başlangıç. Rekoru zorla!';
  return 'İlk soruda takıldın. Rövanş zamanı!';
}
