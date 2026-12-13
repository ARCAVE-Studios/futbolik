/**
 * Oyun içi para: altın (yaygın) ve elmas (nadir, daha değerli).
 *
 * PAY-TO-WIN DEĞİL: altın ve elmasla yalnızca görünüm (avatar, çerçeve, rozet, isim rengi) ve joker alınır. Jokerler
 * zaten her gün ücretsizdir. Gerçek parayla satın alma şimdilik YOK (oyun çıkışına yakın eklenecek).
 *
 * Kazanma
 *  - Altın: oyun kazanınca (online daha fazla), kaybedince küçük katılım ödülü, her gün ilk girişte günlük ödül.
 *    Oyunlardan bir günde kazanılabilecek altın GAME_GOLD_DAILY_CAP ile sınırlıdır (günlük giriş ödülü sınıra dahil değil).
 *  - Elmas: 7 gün üst üste girişte (7., 14., 21. … gün) STREAK_GEMS; haftalık liderlik tablosunda (Hangisi Daha Fazla?
 *    ve Gizemli Futbolcu çevrimiçi tabloları) ilk 3'e girince LEADERBOARD_GEMS (yalnızca giriş yapanlar).
 *  - Yeni oyuncu START_GOLD altınla başlar (mağazayı gezip bir şeyler alabilsin).
 *
 * Saklama: giriş yapmayan oyuncu için bu cihazda (localStorage fsg.economy.v1). Giriş yapan oyuncunun bakiyesi
 * Supabase'te tutulur ve yalnızca sunucu fonksiyonlarıyla değişir (supabase/migrations/007_economy.sql); ödül
 * miktarlarını da sunucu belirler, istemci yalnızca "ne oldu" bilgisini gönderir.
 */
import { addDays } from './daily';

/** Yeni oyuncu başlangıç altını */
export const START_GOLD = 500;
/** Günlük giriş ödülü (altın) */
export const DAILY_LOGIN_GOLD = 50;
/** Kaç gün üst üste girişte elmas verilir */
export const STREAK_DAYS = 7;
export const STREAK_GEMS = 10;
/** Haftalık liderlik tablosu: 1., 2., 3. sıra elması (her tablo için ayrı) */
export const LEADERBOARD_GEMS: [number, number, number] = [15, 10, 5];
/** Oyunlardan günde en çok bu kadar altın */
export const GAME_GOLD_DAILY_CAP = 400;
export const MAX_BALANCE = 9_999_999;

/**
 * Oyun sonucu türleri (sunucudaki award_game ile aynı):
 *  - win / lose: tek kişilik modlar (Hangisi Daha Fazla?, Gizemli Futbolcu, Kariyer Yolu, Çengel Bulmaca …)
 *  - online-win / online-draw / online-lose: çevrimiçi maçlar
 *  - local: aynı cihazda iki kişilik oyun bitti (kimin kazandığı cihaza göre belli değil)
 */
export type GameOutcome = 'win' | 'lose' | 'online-win' | 'online-draw' | 'online-lose' | 'local';
export const GAME_GOLD: Record<GameOutcome, number> = {
  win: 20,
  lose: 5,
  'online-win': 35,
  'online-draw': 15,
  'online-lose': 10,
  local: 10,
};
export const isGameOutcome = (v: unknown): v is GameOutcome => typeof v === 'string' && v in GAME_GOLD;

export const OUTCOME_TEXT: Record<GameOutcome, string> = {
  win: 'Galibiyet',
  lose: 'Katılım ödülü',
  'online-win': 'Çevrimiçi galibiyet',
  'online-draw': 'Çevrimiçi beraberlik',
  'online-lose': 'Katılım ödülü',
  local: 'Oyun bitti',
};

export interface Balance { gold: number; gems: number }

const clean = (v: unknown, max = MAX_BALANCE): number => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(max, Math.floor(n))) : 0;
};
const day = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/* ------------------------------ Giriş serisi ------------------------------ */

/**
 * Bugünün girişi: dün de girildiyse seri 1 artar, değilse 1'den başlar. Seri STREAK_DAYS'in katına ulaştığı gün elmas.
 * Bugün zaten sayıldıysa null.
 */
export function nextLogin(last: string | null, streak: number, today: string): { streak: number; gold: number; gems: number } | null {
  if (last === today) return null;
  const s = last && addDays(last, 1) === today ? streak + 1 : 1;
  return { streak: s, gold: DAILY_LOGIN_GOLD, gems: s % STREAK_DAYS === 0 ? STREAK_GEMS : 0 };
}

/** Seri göstergesi: 7 günlük döngüde kaçıncı gün (1–7). Seri koptuysa (dün girilmediyse) 0. */
export function streakProgress(last: string | null, streak: number, today: string): number {
  if (!last || streak <= 0) return 0;
  if (last !== today && addDays(last, 1) !== today) return 0;
  return ((streak - 1) % STREAK_DAYS) + 1;
}

/* ------------------------------ Oyun ödülü (günlük sınır) ------------------------------ */

/** Sınırı aşmadan verilecek altın: bugün oyunlardan `earnedToday` kazanıldıysa */
export const capGameGold = (amount: number, earnedToday: number) => Math.max(0, Math.min(amount, GAME_GOLD_DAILY_CAP - earnedToday));

/* ------------------------------ Misafir (bu cihaz) ------------------------------ */

const KEY = 'fsg.economy.v1';

export interface GuestEconomy {
  v: 1;
  gold: number;
  gems: number;
  /** Başlangıç altını verildi mi */
  started: boolean;
  /** Son günlük giriş ödülünün günü ve seri */
  loginDay: string | null;
  streak: number;
  /** Oyunlardan kazanılan altın: hangi gün, ne kadar */
  gameDay: string | null;
  gameGold: number;
}

const EMPTY = (): GuestEconomy => ({ v: 1, gold: 0, gems: 0, started: false, loginDay: null, streak: 0, gameDay: null, gameGold: 0 });

export function loadGuestEconomy(): GuestEconomy {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1) {
      return { v: 1, gold: clean(s.gold), gems: clean(s.gems), started: !!s.started, loginDay: day(s.loginDay), streak: clean(s.streak, 100000), gameDay: day(s.gameDay), gameGold: clean(s.gameGold, GAME_GOLD_DAILY_CAP) };
    }
  } catch { /* yoksay */ }
  return EMPTY();
}

export function saveGuestEconomy(s: GuestEconomy): GuestEconomy {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

/** İlk açılışta başlangıç altını; zaten verildiyse aynı nesne */
export function startGuest(s: GuestEconomy): GuestEconomy {
  if (s.started) return s;
  return { ...s, started: true, gold: Math.min(MAX_BALANCE, s.gold + START_GOLD) };
}

/** Günlük giriş ödülü; bugün alındıysa null */
export function loginGuest(s: GuestEconomy, today: string): { s: GuestEconomy; gold: number; gems: number; streak: number } | null {
  const n = nextLogin(s.loginDay, s.streak, today);
  if (!n) return null;
  return { s: { ...s, loginDay: today, streak: n.streak, gold: Math.min(MAX_BALANCE, s.gold + n.gold), gems: Math.min(MAX_BALANCE, s.gems + n.gems) }, gold: n.gold, gems: n.gems, streak: n.streak };
}

/** Oyun ödülü (günlük sınırla) */
export function awardGuest(s: GuestEconomy, outcome: GameOutcome, today: string): { s: GuestEconomy; gold: number } {
  const earned = s.gameDay === today ? s.gameGold : 0;
  const gold = capGameGold(GAME_GOLD[outcome], earned);
  return { s: { ...s, gold: Math.min(MAX_BALANCE, s.gold + gold), gameDay: today, gameGold: earned + gold }, gold };
}

/** Harcama; yetmezse null */
export function spendGuest(s: GuestEconomy, cur: 'gold' | 'gem', price: number): GuestEconomy | null {
  if (price < 0) return null;
  if (cur === 'gold') return s.gold >= price ? { ...s, gold: s.gold - price } : null;
  return s.gems >= price ? { ...s, gems: s.gems - price } : null;
}

/* ------------------------------ Sunucu yanıtı ------------------------------ */

export interface ServerEconomy {
  gold: number;
  gems: number;
  loginDay: string | null;
  streak: number;
  gameDay: string | null;
  gameGold: number;
  /** Sahip olunan ürün kimlikleri ('frame:altin' …) */
  owned: string[];
  /** Takılı çerçeve / rozet / isim efekti (ham; istemci katalogla doğrular) */
  frame: unknown;
  badge: unknown;
  fx: unknown;
  /** Bu istekte başlangıç altını verildi */
  started: boolean;
}

/** economy_state / buy_item / set_look … fonksiyonlarının döndürdüğü jsonb'yi doğrular */
export function parseServerEconomy(v: unknown): ServerEconomy | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  if (!('gold' in r) || !('gems' in r)) return null;
  const owned = Array.isArray(r.owned) ? r.owned.filter((x): x is string => typeof x === 'string' && x.length <= 48).slice(0, 500) : [];
  return {
    gold: clean(r.gold), gems: clean(r.gems),
    loginDay: day(r.login_day), streak: clean(r.login_streak, 100000),
    gameDay: day(r.game_day), gameGold: clean(r.game_gold, GAME_GOLD_DAILY_CAP),
    owned, frame: r.frame_id, badge: r.badge_id, fx: r.name_fx, started: r.started === true,
  };
}

/* ------------------------------ Tek kişilik modlarda "kazanmak" ------------------------------ */

/** Hangisi Daha Fazla?: bu seriye ulaşmak galibiyet sayılır */
export const HL_WIN_STREAK = 5;
export const streakOutcome = (streak: number): GameOutcome => (streak >= HL_WIN_STREAK ? 'win' : 'lose');
/** Puanlı modlar (Gizemli Futbolcu, Kariyer Yolu): en yüksek puanın en az yarısı galibiyet */
export const scoreOutcome = (score: number, max: number): GameOutcome => (max > 0 && score * 2 >= max ? 'win' : 'lose');
