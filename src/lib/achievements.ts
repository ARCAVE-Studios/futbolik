/**
 * Başarım rozetleri: oyunlarda belli hedeflere ulaşınca kazanılır, Profil'de sergilenir (en çok 3 vitrin rozeti).
 * Mağazadaki "rozet" kozmetiğinden (profiles.badge_id, Cosmetics.tsx Badge) AYRI bir kavramdır; satın alınmaz.
 *
 * Akış: oyun bitince ilgili ekran `trackAch(olay)` çağırır → sayaçlar güncellenir → yeni rozet varsa
 * kaydedilir ve `fsg-ach` olayı yayılır (AchievementToasts bildirim gösterir).
 * Kayıt bu cihazdadır: fsg.achievements.v1. Rozet kimliklerini asla yeniden adlandırma.
 */

export type AchTier = 'bronz' | 'gumus' | 'altin' | 'efsane';
export type AchGroup = 'Hangisi Daha Fazla?' | 'Gizemli Futbolcu' | 'Kariyer Yolu' | 'Çengel Bulmaca' | 'İki kişilik' | 'Online' | 'Genel';

/** Oyun olayları */
export type AchEvent =
  | { k: 'hl'; streak: number }
  | { k: 'gf'; score: number; max: number; correct: number; total: number }
  | { k: 'kp'; score: number; max: number }
  | { k: 'kpDaily'; won: boolean }
  | { k: 'cw'; level: number; stars: number }
  | { k: 'local'; mode: string; daily?: string }
  | { k: 'online'; mode: string; result: 'win' | 'lose' | 'draw' }
  | { k: 'login'; streak: number };

export interface AchStats {
  games: number;
  modes: string[];
  hlBest: number;
  gfBest: number;
  gfPerfect: number;
  gfHalf: number;
  kpHalf: number;
  kpDailyWins: number;
  cwMaxLevel: number;
  cwThree: number[];
  local: number;
  tabu: number;
  xox: number;
  bomba: number;
  onlineWins: number;
  onlineGames: number;
  dailyDays: string[];
  loginBest: number;
}

export interface AchDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
  tier: AchTier;
  group: AchGroup;
  goal: number;
  /** Mevcut ilerleme (goal'a ulaşınca kazanılır) */
  value: (s: AchStats) => number;
}

const d = (id: string, title: string, desc: string, icon: string, tier: AchTier, group: AchGroup, goal: number, value: (s: AchStats) => number): AchDef =>
  ({ id, title, desc, icon, tier, group, goal, value });

export const ACHIEVEMENTS: AchDef[] = [
  d('hl-5', 'Isınma Turu', 'Hangisi Daha Fazla?\'da 5 doğruluk seri yap.', '🔥', 'bronz', 'Hangisi Daha Fazla?', 5, (s) => s.hlBest),
  d('hl-10', 'Seri Katili', '10 doğruluk seri yap.', '⚡', 'gumus', 'Hangisi Daha Fazla?', 10, (s) => s.hlBest),
  d('hl-20', 'Durdurulamaz', '20 doğruluk seri yap.', '🚀', 'altin', 'Hangisi Daha Fazla?', 20, (s) => s.hlBest),
  d('hl-50', 'İstatistik Canavarı', '50 doğruluk seri yap.', '👑', 'efsane', 'Hangisi Daha Fazla?', 50, (s) => s.hlBest),

  d('gf-half', 'Dedektif', 'Gizemli Futbolcu\'da en yüksek puanın yarısını geç (3 oyun).', '🔍', 'bronz', 'Gizemli Futbolcu', 3, (s) => s.gfHalf),
  d('gf-30', 'Sherlock', 'Tek oyunda 30 puan topla.', '🕵️', 'altin', 'Gizemli Futbolcu', 30, (s) => s.gfBest),
  d('gf-perfect', 'Kusursuz Hafıza', '10 futbolcunun hepsini bul.', '🧠', 'efsane', 'Gizemli Futbolcu', 1, (s) => s.gfPerfect),

  d('kp-half', 'Kariyer Avcısı', 'Kariyer Yolu\'nda en yüksek puanın yarısını geç (3 oyun).', '🧭', 'bronz', 'Kariyer Yolu', 3, (s) => s.kpHalf),
  d('kp-daily', 'Günlük Kâşif', 'Günün kariyer futbolcusunu 7 kez bul.', '📅', 'gumus', 'Kariyer Yolu', 7, (s) => s.kpDailyWins),

  d('cw-1', 'İlk Bulmaca', 'Çengel Bulmaca\'da ilk bölümü bitir.', '✏️', 'bronz', 'Çengel Bulmaca', 1, (s) => s.cwMaxLevel),
  d('cw-25', 'Çengel Ustası', '25. bölüme kadar bitir.', '🧩', 'gumus', 'Çengel Bulmaca', 25, (s) => s.cwMaxLevel),
  d('cw-stars', 'Üç Yıldızlı', '10 bölümü 3 yıldızla bitir.', '⭐', 'altin', 'Çengel Bulmaca', 10, (s) => s.cwThree.length),
  d('cw-100', 'Bulmaca Efsanesi', '100 bölümün hepsini bitir.', '🏆', 'efsane', 'Çengel Bulmaca', 100, (s) => s.cwMaxLevel),

  d('local-10', 'Arkadaş Canlısı', 'Aynı cihazda 10 iki kişilik maç bitir.', '🤝', 'bronz', 'İki kişilik', 10, (s) => s.local),
  d('xox-10', 'X-O-X Ustası', '10 Futbol X-O-X maçı bitir.', '❌', 'gumus', 'İki kişilik', 10, (s) => s.xox),
  d('bomba-10', 'Bomba İmha Uzmanı', '10 Saatli Bomba maçı bitir.', '💣', 'gumus', 'İki kişilik', 10, (s) => s.bomba),
  d('tabu-5', 'Parti Kurdu', '5 Futbol Tabu oyunu bitir.', '🎉', 'gumus', 'İki kişilik', 5, (s) => s.tabu),

  d('on-1', 'İlk Zafer', 'İlk online maçını kazan.', '🥇', 'bronz', 'Online', 1, (s) => s.onlineWins),
  d('on-10', 'Arena Savaşçısı', '10 online maç kazan.', '⚔️', 'gumus', 'Online', 10, (s) => s.onlineWins),
  d('on-50', 'Online Efsane', '50 online maç kazan.', '🌟', 'efsane', 'Online', 50, (s) => s.onlineWins),

  d('daily-7', 'Günün Adamı', 'Günün Meydan Okuması\'nı 7 farklı gün oyna.', '☀️', 'gumus', 'Genel', 7, (s) => s.dailyDays.length),
  d('login-7', 'Sadık Taraftar', '7 gün üst üste giriş yap.', '🧣', 'bronz', 'Genel', 7, (s) => s.loginBest),
  d('login-30', 'Kombine Sahibi', '30 gün üst üste giriş yap.', '🎟️', 'altin', 'Genel', 30, (s) => s.loginBest),
  d('modes-6', 'Çok Yönlü', '6 farklı oyun modunda oyun bitir.', '🎯', 'gumus', 'Genel', 6, (s) => s.modes.length),
  d('games-100', 'Maratoncu', 'Toplam 100 oyun bitir.', '🏃', 'altin', 'Genel', 100, (s) => s.games),
];

export const TIER_NAME: Record<AchTier, string> = { bronz: 'Bronz', gumus: 'Gümüş', altin: 'Altın', efsane: 'Efsane' };
export const SHOWCASE_MAX = 3;

export interface AchStore {
  v: 1;
  stats: AchStats;
  /** rozet kimliği → kazanma zamanı (ISO) */
  earned: Record<string, string>;
  /** Profilde sergilenen rozetler (en çok 3) */
  showcase: string[];
}

export const EMPTY_STATS: AchStats = {
  games: 0, modes: [], hlBest: 0, gfBest: 0, gfPerfect: 0, gfHalf: 0, kpHalf: 0, kpDailyWins: 0, cwMaxLevel: 0, cwThree: [],
  local: 0, tabu: 0, xox: 0, bomba: 0, onlineWins: 0, onlineGames: 0, dailyDays: [], loginBest: 0,
};

const KEY = 'fsg.achievements.v1';
const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
export const achDef = (id: string) => BY_ID.get(id);

export function emptyStore(): AchStore { return { v: 1, stats: { ...EMPTY_STATS }, earned: {}, showcase: [] }; }

export function loadAch(): AchStore {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (!raw) return emptyStore();
    const p = JSON.parse(raw) as Partial<AchStore>;
    const stats = { ...EMPTY_STATS, ...(p.stats ?? {}) } as AchStats;
    const earned = p.earned && typeof p.earned === 'object' ? Object.fromEntries(Object.entries(p.earned).filter(([id]) => BY_ID.has(id))) : {};
    const showcase = Array.isArray(p.showcase) ? p.showcase.filter((id) => typeof id === 'string' && earned[id]).slice(0, SHOWCASE_MAX) : [];
    return { v: 1, stats, earned, showcase };
  } catch { return emptyStore(); }
}

export function saveAch(s: AchStore): AchStore {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yer yok */ }
  return s;
}

const addUniq = <T,>(arr: T[], x: T) => (arr.includes(x) ? arr : [...arr, x]);

/** Olayı sayaçlara işler (saf) */
export function applyEvent(st: AchStats, e: AchEvent): AchStats {
  const s: AchStats = { ...st };
  const game = (mode: string) => { s.games += 1; s.modes = addUniq(s.modes, mode); };
  switch (e.k) {
    case 'hl': game('hl'); s.hlBest = Math.max(s.hlBest, e.streak); break;
    case 'gf':
      game('gf');
      s.gfBest = Math.max(s.gfBest, e.score);
      if (e.score * 2 >= e.max) s.gfHalf += 1;
      if (e.total > 0 && e.correct >= e.total) s.gfPerfect += 1;
      break;
    case 'kp': game('kp'); if (e.score * 2 >= e.max) s.kpHalf += 1; break;
    case 'kpDaily': game('kp'); if (e.won) s.kpDailyWins += 1; break;
    case 'cw':
      game('cw');
      s.cwMaxLevel = Math.max(s.cwMaxLevel, e.level);
      if (e.stars >= 3) s.cwThree = addUniq(s.cwThree, e.level);
      break;
    case 'local':
      game(e.mode);
      s.local += 1;
      if (e.mode === 'tabu') s.tabu += 1;
      if (e.mode === 'xox') s.xox += 1;
      if (e.mode === 'bomba') s.bomba += 1;
      if (e.daily) s.dailyDays = addUniq(s.dailyDays, e.daily);
      break;
    case 'online':
      game(e.mode);
      s.onlineGames += 1;
      if (e.result === 'win') s.onlineWins += 1;
      if (e.mode === 'xox') s.xox += 1;
      if (e.mode === 'bomba') s.bomba += 1;
      break;
    case 'login': s.loginBest = Math.max(s.loginBest, e.streak); break;
  }
  return s;
}

/** Sayaçlara göre yeni kazanılan rozetler */
export function newlyEarned(stats: AchStats, earned: Record<string, string>): AchDef[] {
  return ACHIEVEMENTS.filter((a) => !earned[a.id] && a.value(stats) >= a.goal);
}

/** Saf: olay → yeni kayıt + yeni rozetler. Showcase boşsa ilk rozetler otomatik vitrine girer. */
export function reduceAch(store: AchStore, e: AchEvent, now = new Date().toISOString()): { store: AchStore; fresh: AchDef[] } {
  const stats = applyEvent(store.stats, e);
  const fresh = newlyEarned(stats, store.earned);
  const earned = { ...store.earned };
  for (const a of fresh) earned[a.id] = now;
  let showcase = store.showcase;
  for (const a of fresh) if (showcase.length < SHOWCASE_MAX && !showcase.includes(a.id)) showcase = [...showcase, a.id];
  return { store: { v: 1, stats, earned, showcase }, fresh };
}

export const ACH_EVENT = 'fsg-ach';

/** Oyun ekranları çağırır: kaydeder, yeni rozet varsa bildirim olayı yayar */
export function trackAch(e: AchEvent): AchDef[] {
  try {
    const r = reduceAch(loadAch(), e);
    saveAch(r.store);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ACH_EVENT, { detail: { fresh: r.fresh.map((a) => a.id) } }));
    return r.fresh;
  } catch { return []; }
}

/** Vitrine ekle / çıkar (yalnızca kazanılmış rozetler, en çok 3) */
export function toggleShowcase(store: AchStore, id: string): AchStore {
  if (!store.earned[id]) return store;
  const on = store.showcase.includes(id);
  if (!on && store.showcase.length >= SHOWCASE_MAX) return store;
  const showcase = on ? store.showcase.filter((x) => x !== id) : [...store.showcase, id];
  return { ...store, showcase };
}
