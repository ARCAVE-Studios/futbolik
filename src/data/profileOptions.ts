/**
 * Profil seçenekleri: hazır avatarlar ve "Tuttuğun takım" listesi.
 *
 * GÖRSEL KURALI: avatarlar yalnızca futbol temalı nesne çizimleridir (top, kupa, düdük …). Futbolcu fotoğrafı,
 * yüz, silüet, kulüp arması ya da forma görseli YOKTUR. Çizimler src/components/Avatar.tsx içindedir.
 *
 * Kimlikler sunucuda (profiles.avatar_id / favorite_team) saklanır: bir kimliği değiştirmek ya da silmek eski
 * seçimleri geçersiz kılar (bilinmeyen kimlik baş harflere düşer). Yeni avatar ya da takım eklemek güvenlidir.
 */
import { LEAGUES, type DuelTeam } from './leagues';

export interface AvatarDef { id: string; label: string; bg: string }

export const AVATARS: AvatarDef[] = [
  { id: 'top', label: 'Top', bg: '#12b886' },
  { id: 'kupa', label: 'Kupa', bg: '#2f80ed' },
  { id: 'duduk', label: 'Düdük', bg: '#ee5267' },
  { id: 'kale', label: 'Kale', bg: '#0ca678' },
  { id: 'kronometre', label: 'Kronometre', bg: '#7b61ff' },
  { id: 'kaptan', label: 'Kaptan', bg: '#1c7ed6' },
  { id: 'korner', label: 'Korner', bg: '#20c997' },
  { id: 'yildiz', label: 'Yıldız', bg: '#f08c00' },
  { id: 'simsek', label: 'Şimşek', bg: '#4c6ef5' },
  { id: 'alev', label: 'Alev', bg: '#1f3447' },
  { id: 'tac', label: 'Taç', bg: '#e64980' },
  { id: 'hedef', label: 'Hedef', bg: '#15aabf' },
  { id: 'madalya', label: 'Madalya', bg: '#37b24d' },
  { id: 'saha', label: 'Saha', bg: '#339af0' },
  { id: 'on-numara', label: 'On Numara', bg: '#f5a623' },
  { id: 'kartlar', label: 'Kartlar', bg: '#5c7cfa' },
];

const AVATAR_BY_ID = new Map(AVATARS.map((a) => [a.id, a]));
export const avatarById = (id: string | null | undefined): AvatarDef | null => (id ? AVATAR_BY_ID.get(id) ?? null : null);

/**
 * "Büyük takımlar" (şimdilik): oyunun 2026-27 lig listesindeki (src/data/leagues.ts) kulüplerden seçildi.
 * Kimlikler Wikidata Q-numarasıdır; ad ve lig leagues.ts'ten okunur.
 */
const FAVORITE_IDS: Record<string, string[]> = {
  TUR: ['Q495299', 'Q6601875', 'Q172567', 'Q192641', 'Q857938'],
  ENG: ['Q9617', 'Q9616', 'Q1130849', 'Q50602', 'Q18656', 'Q18741', 'Q18716'],
  ESP: ['Q8682', 'Q7156', 'Q8701', 'Q10329'],
  ITA: ['Q1422', 'Q631', 'Q1543', 'Q2641', 'Q2739', 'Q2609'],
  GER: ['Q15789', 'Q41420', 'Q104761'],
  FRA: ['Q483020', 'Q132885', 'Q704', 'Q180305'],
  NED: ['Q81888', 'Q11938', 'Q134241'],
  BEL: ['Q190916', 'Q187528'],
};

export interface FavoriteGroup { code: string; country: string; league: string; teams: DuelTeam[] }

export const FAVORITE_GROUPS: FavoriteGroup[] = Object.entries(FAVORITE_IDS).map(([code, ids]) => {
  const lg = LEAGUES.find((l) => l.code === code);
  const teams = ids.map((id) => lg?.teams.find((t) => t.id === id)).filter((t): t is DuelTeam => !!t);
  return { code, country: lg?.country ?? code, league: lg?.league ?? '', teams };
}).filter((g) => g.teams.length > 0);

const TEAM_BY_ID = new Map(FAVORITE_GROUPS.flatMap((g) => g.teams.map((t) => [t.id, t] as const)));
export const FAVORITE_TEAM_COUNT = TEAM_BY_ID.size;

/** Tutulan takımın adı (yalnızca listedeki takımlar; bilinmeyen kimlik → null). */
export const favoriteTeamName = (id: string | null | undefined): string | null => (id ? TEAM_BY_ID.get(id)?.name ?? null : null);

/** Sunucudan / rakipten gelen değeri doğrular: listede olmayan kimlik yok sayılır. */
export const cleanAvatarId = (v: unknown): string | null => (typeof v === 'string' && AVATAR_BY_ID.has(v) ? v : null);
export const cleanTeamId = (v: unknown): string | null => (typeof v === 'string' && TEAM_BY_ID.has(v) ? v : null);
