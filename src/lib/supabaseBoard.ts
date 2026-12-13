/**
 * Supabase liderlik tabloları (yalnızca web derlemesi).
 *
 * - Her bitmiş oyun bir satırdır (hl_leaderboard / mystery_leaderboard). Ad ve resim sunucuda profilden alınır.
 * - Tablo, `leaderboard_profiles` fonksiyonuyla oyuncu başına özet olarak okunur: tüm zamanlar, bu hafta ve
 *   bugünün ilk 20 oyuncusu + giriş yapan kullanıcı. Sıralar sunucuda hesaplanır.
 * - Giriş yapmayan herkes okuyabilir; yalnızca giriş yapan kendi skorunu ekleyebilir (RLS).
 * SQL: supabase/migrations/001_auth_leaderboards.sql
 */
import type { PlayerProfile } from '../data/streakStore';
import type { MysteryProfile } from '../data/mysteryStore';
import { MAX_SCORE } from './mystery';
import { cleanAvatarId, cleanTeamId } from '../data/profileOptions';
import { cleanLook } from '../data/shop';
import { getSupabase } from './supabase';
import { BOARD_LIMIT, type OnlineConn, type SubmitResult } from './onlineBoard';

export type BoardId = 'hl' | 'mystery';
const TABLE: Record<BoardId, string> = { hl: 'hl_leaderboard', mystery: 'mystery_leaderboard' };
const POLL_MS = 60_000;

const int = (v: unknown, max = Number.MAX_SAFE_INTEGER) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.min(max, Math.floor(n)) : 0;
};
const rank = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.floor(v) : undefined);
const str = (v: unknown, max = 40) => (typeof v === 'string' ? v.slice(0, max) : '');
const iso = (v: unknown) => {
  const s = str(v, 40);
  const t = Date.parse(s);
  return Number.isNaN(t) ? '' : new Date(t).toISOString();
};

type Row = Record<string, unknown>;

function parseCommon(r: Row, max: number) {
  const key = str(r.user_id, 64);
  if (!key) return null;
  const name = str(r.display_name, 40).trim() || 'Oyuncu';
  const ranks: PlayerProfile['ranks'] = {};
  const ra = rank(r.rank_all), rw = rank(r.rank_week), rd = rank(r.rank_day);
  if (ra) ranks.all = ra;
  if (rw) ranks.week = rw;
  if (rd) ranks.day = rd;
  const rawDays = r.days && typeof r.days === 'object' ? (r.days as Record<string, Row>) : {};
  const days: Record<string, { best: number; at: string; games: number; correct: number }> = {};
  for (const [k, v] of Object.entries(rawDays)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
    days[k] = { best: int(v.best, max), at: iso(v.at), games: int(v.games), correct: int(v.correct) };
  }
  return { key, name, avatar: cleanAvatarId(r.avatar_id), team: cleanTeamId(r.favorite_team), look: cleanLook({ frame: r.frame_id, badge: r.badge_id, fx: r.name_fx }), best: int(r.best, max), bestAt: iso(r.best_at), games: int(r.games), total: int(r.total), last: int(r.last_score, max), days, ranks };
}

/** Sunucu yanıtı da güvenilmez kabul edilir: her alan doğrulanır. */
export function parseHLRows(data: unknown): PlayerProfile[] {
  if (!Array.isArray(data)) return [];
  const out: PlayerProfile[] = [];
  for (const r of data) {
    const c = r && typeof r === 'object' ? parseCommon(r as Row, 10000) : null;
    if (c) out.push({ key: c.key, name: c.name, best: c.best, bestAt: c.bestAt, last: c.last, games: c.games, totalCorrect: c.total, days: c.days, badges: {}, ranks: c.ranks, avatar: c.avatar, team: c.team, look: c.look });
  }
  return out;
}

export function parseMysteryRows(data: unknown): MysteryProfile[] {
  if (!Array.isArray(data)) return [];
  const out: MysteryProfile[] = [];
  for (const r of data) {
    const c = r && typeof r === 'object' ? parseCommon(r as Row, MAX_SCORE) : null;
    if (!c) continue;
    const days: MysteryProfile['days'] = {};
    for (const [k, d] of Object.entries(c.days)) days[k] = { best: d.best, at: d.at, games: d.games };
    out.push({ key: c.key, name: c.name, best: c.best, bestAt: c.bestAt, games: c.games, days, ranks: c.ranks, avatar: c.avatar, team: c.team, look: c.look });
  }
  return out;
}

export function supabaseBoard(board: 'hl', uid: string | null): Promise<OnlineConn<PlayerProfile> | null>;
export function supabaseBoard(board: 'mystery', uid: string | null): Promise<OnlineConn<MysteryProfile> | null>;
export async function supabaseBoard(board: BoardId, uid: string | null): Promise<OnlineConn<PlayerProfile> | OnlineConn<MysteryProfile> | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  const parse = board === 'hl' ? parseHLRows : parseMysteryRows;
  const listeners = new Set<() => void>();

  const fetchRows = async () => {
    const { data, error } = await sb.rpc('leaderboard_profiles', { p_board: board, p_limit: BOARD_LIMIT });
    if (error) throw error;
    return parse(data);
  };

  return {
    kind: 'supabase',
    uid,
    canWrite: uid ? true : false,
    subscribe(onRows: (rows: never[], confirmed: boolean) => void, onError: () => void) {
      let alive = true;
      let seq = 0;
      const load = async () => {
        const my = ++seq;
        try {
          const rows = await fetchRows();
          if (alive && my === seq) onRows(rows as never[], true);
        } catch {
          if (alive && my === seq) onError();
        }
      };
      load();
      const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
      const onVis = () => { if (document.visibilityState === 'visible') load(); };
      document.addEventListener('visibilitychange', onVis);
      listeners.add(load);
      return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVis); listeners.delete(load); };
    },
    async submit(_name: string, score: number): Promise<SubmitResult> {
      if (!uid) return 'denied';
      const { error } = await sb.from(TABLE[board]).insert({ user_id: uid, score: Math.max(0, Math.floor(score)) });
      if (error) return error.code === '42501' || error.code === '23514' ? 'denied' : 'error';
      // Yeni sıranın görünmesi için tabloyu hemen tazele.
      await Promise.all([...listeners].map((l) => l()));
      return 'ok';
    },
  } as OnlineConn<PlayerProfile> | OnlineConn<MysteryProfile>;
}
