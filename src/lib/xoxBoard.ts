/**
 * Futbol X-O-X online liderlik tablosu (yalnızca web derlemesi, Supabase).
 *
 * - Online maç bitince iki oyuncu da kendi sonucunu bildirir (`reportXoxResult`). Sunucu sonucu ancak bildirimler
 *   çelişmiyorsa sayar; ayrıntılar supabase/migrations/010_xox_leaderboard.sql.
 * - Tablo `xox_leaderboard` fonksiyonuyla oyuncu başına özet olarak okunur: tüm zamanlar, bu hafta ve bugün
 *   (İstanbul saati). Sıralama galibiyete göre, eşitlikte az mağlubiyet önde. Sıralar sunucuda hesaplanır.
 * - Giriş yapmayan herkes tabloyu okuyabilir.
 */
import { cleanAvatarId, cleanTeamId } from '../data/profileOptions';
import { cleanLook, type Look } from '../data/shop';
import type { BoardFilter } from '../data/streakStore';
import { getSupabase } from './supabase';
import { BOARD_LIMIT } from './onlineBoard';

export type XoxOutcome = 'win' | 'lose' | 'draw';

export interface XoxRecord { w: number; l: number; d: number }

export interface XoxBoardRow {
  key: string;
  name: string;
  avatar: string | null;
  team: string | null;
  look: Look;
  all: XoxRecord;
  week: XoxRecord;
  day: XoxRecord;
  lastAt: string;
  ranks: Partial<Record<BoardFilter, number>>;
}

type Row = Record<string, unknown>;
const int = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.min(1_000_000, Math.floor(n)) : 0;
};
const rank = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.floor(v) : undefined);
const str = (v: unknown, max = 40) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Sunucu yanıtı da güvenilmez kabul edilir: her alan doğrulanır. */
export function parseXoxRows(data: unknown): XoxBoardRow[] {
  if (!Array.isArray(data)) return [];
  const out: XoxBoardRow[] = [];
  for (const raw of data) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Row;
    const key = str(r.user_id, 64);
    if (!key) continue;
    const ranks: XoxBoardRow['ranks'] = {};
    const ra = rank(r.rank_all), rw = rank(r.rank_week), rd = rank(r.rank_day);
    if (ra) ranks.all = ra;
    if (rw) ranks.week = rw;
    if (rd) ranks.day = rd;
    const t = Date.parse(str(r.last_at));
    out.push({
      key,
      name: str(r.display_name).trim() || 'Oyuncu',
      avatar: cleanAvatarId(r.avatar_id),
      team: cleanTeamId(r.favorite_team),
      look: cleanLook({ frame: r.frame_id, badge: r.badge_id, fx: r.name_fx }),
      all: { w: int(r.wins), l: int(r.losses), d: int(r.draws) },
      week: { w: int(r.w_wins), l: int(r.w_losses), d: int(r.w_draws) },
      day: { w: int(r.d_wins), l: int(r.d_losses), d: int(r.d_draws) },
      lastAt: Number.isNaN(t) ? '' : new Date(t).toISOString(),
      ranks,
    });
  }
  return out;
}

export const games = (r: XoxRecord) => r.w + r.l + r.d;
/** Galibiyet yüzdesi (beraberlikler maç sayısına dahil); maç yoksa null */
export const winPct = (r: XoxRecord) => (games(r) ? Math.round((100 * r.w) / games(r)) : null);

/** Seçilen dönemin satırları, sunucunun verdiği sırayla (o dönemde maçı olmayanlar çıkarılır). */
export function boardFor(rows: XoxBoardRow[], filter: BoardFilter, meKey: string | null, limit = BOARD_LIMIT): (XoxBoardRow & { rank: number; rec: XoxRecord })[] {
  const list = rows
    .filter((r) => r.ranks[filter] !== undefined && games(r[filter]) > 0)
    .map((r) => ({ ...r, rank: r.ranks[filter]!, rec: r[filter] }))
    .sort((a, b) => a.rank - b.rank || b.rec.w - a.rec.w || a.rec.l - b.rec.l || a.name.localeCompare(b.name, 'tr'));
  const top = list.slice(0, limit);
  const me = meKey ? list.find((r) => r.key === meKey) : undefined;
  if (me && !top.includes(me)) top.push(me);
  return top;
}

export async function fetchXoxBoard(): Promise<XoxBoardRow[] | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc('xox_leaderboard', { p_limit: BOARD_LIMIT });
  if (error) throw error;
  return parseXoxRows(data);
}

const reported = new Set<string>();

/**
 * Maç sonucunu bildirir (maç sonu ekranından bir kez). Aynı oda + maç için ikinci çağrı yok sayılır.
 * Sunucu çok sık bildirim derse (rate_limited) bir kez 12 sn sonra yeniden dener.
 */
export async function reportXoxResult(code: string, game: number, outcome: XoxOutcome): Promise<boolean> {
  const id = `${code}#${game}`;
  if (!code || reported.has(id)) return false;
  reported.add(id);
  const sb = await getSupabase();
  if (!sb) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await sb.rpc('report_xox_result', { p_code: code, p_game: game, p_result: outcome });
    if (!error) return true;
    if (!/rate_limited/.test(error.message || '') || attempt) return false;
    await new Promise((r) => setTimeout(r, 12_000));
  }
  return false;
}
