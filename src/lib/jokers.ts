/**
 * Jokerler (güç kartları).
 *
 *  - 'freeze' → Süre Dondur: süreli modlarda cevap süresini 15 saniye dondurur (sayaç durur, sonra kaldığı yerden sürer).
 *  - 'letter' → Harf Aç: Çengel Bulmaca'da seçili kelimeden bir harfi açar. İpucu sayılmaz, yıldız düşürmez.
 *
 * Kazanma: yeni oyuncuya her jokerden WELCOME_JOKERS adet; her gün (İstanbul günü) ilk açılışta oyuncu iki jokerden
 * birini seçer ve 1 adet alır. Jokerler birikir, süresi dolmaz.
 *
 * Saklama: giriş yapmayan oyuncu için bu cihazda (localStorage fsg.jokers.v1, "misafir" envanteri). Giriş yapan
 * oyuncunun sayıları Supabase profiles tablosunda tutulur ve yalnızca sunucu fonksiyonlarıyla değişir
 * (supabase/migrations/006_jokers.sql); bu dosya o yanıtları doğrulayan saf yardımcıları da içerir.
 */
export type JokerKind = 'freeze' | 'letter';
export const JOKER_KINDS: readonly JokerKind[] = ['freeze', 'letter'];
export type JokerCounts = Record<JokerKind, number>;

/** Süre Dondur'un dondurduğu süre */
export const FREEZE_MS = 15_000;
/** Bir oyuncu aynı raunt/soru içinde en çok bu kadar Süre Dondur kullanabilir */
export const FREEZE_PER_ROUND = 1;
/** Yeni oyuncu hediyesi (her jokerden) */
export const WELCOME_JOKERS = 10;
/** Bozuk/aşırı değerlere karşı üst sınır */
export const MAX_JOKERS = 9999;

export const JOKER_INFO: Record<JokerKind, { name: string; short: string; desc: string; where: string }> = {
  freeze: {
    name: 'Süre Dondur',
    short: 'Dondur',
    desc: `Cevap süresini ${FREEZE_MS / 1000} saniye dondurur. Sayaç durur, sonra kaldığı yerden devam eder.`,
    where: 'Süreli modlarda: online maçlar ve düellolar',
  },
  letter: {
    name: 'Harf Aç',
    short: 'Harf Aç',
    desc: 'Çengel Bulmaca’da seçili kelimeden bir harfi açar. İpucu sayılmaz, yıldızın düşmez.',
    where: 'Çengel Bulmaca',
  },
};

export const isJokerKind = (v: unknown): v is JokerKind => v === 'freeze' || v === 'letter';

const cleanCount = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(MAX_JOKERS, Math.floor(n))) : 0;
};

/* ------------------------------ Misafir envanteri (bu cihaz) ------------------------------ */

const KEY = 'fsg.jokers.v1';

export interface GuestJokers {
  v: 1;
  counts: JokerCounts;
  /** Günlük jokerin en son alındığı İstanbul günü (YYYY-MM-DD) */
  daily: string | null;
  /** Yeni oyuncu hediyesi verildi mi */
  welcomed: boolean;
}

const EMPTY = (): GuestJokers => ({ v: 1, counts: { freeze: 0, letter: 0 }, daily: null, welcomed: false });

export function loadGuestJokers(): GuestJokers {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1 && s.counts) {
      return { v: 1, counts: { freeze: cleanCount(s.counts.freeze), letter: cleanCount(s.counts.letter) }, daily: typeof s.daily === 'string' ? s.daily : null, welcomed: !!s.welcomed };
    }
  } catch { /* yoksay */ }
  return EMPTY();
}

export function saveGuestJokers(s: GuestJokers): GuestJokers {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yoksay */ }
  return s;
}

/** İlk açılışta yeni oyuncu hediyesi; zaten verildiyse aynı nesne döner. */
export function welcomeGuest(s: GuestJokers): GuestJokers {
  if (s.welcomed) return s;
  return { ...s, welcomed: true, counts: { freeze: s.counts.freeze + WELCOME_JOKERS, letter: s.counts.letter + WELCOME_JOKERS } };
}

/** Bugünün jokerini ekler; bugün zaten alındıysa null. */
export function claimGuestDaily(s: GuestJokers, kind: JokerKind, today: string): GuestJokers | null {
  if (s.daily === today) return null;
  return { ...s, daily: today, counts: { ...s.counts, [kind]: Math.min(MAX_JOKERS, s.counts[kind] + 1) } };
}

/** Bir joker harcar; elde yoksa null. */
export function spendGuest(s: GuestJokers, kind: JokerKind): GuestJokers | null {
  if (s.counts[kind] <= 0) return null;
  return { ...s, counts: { ...s.counts, [kind]: s.counts[kind] - 1 } };
}

/* ------------------------------ Sunucu yanıtı ------------------------------ */

export interface ServerJokers {
  counts: JokerCounts;
  /** Günlük jokerin en son alındığı gün (sunucu İstanbul gününe göre yazar) */
  daily: string | null;
  /** Bu istekte yeni oyuncu hediyesi verildi */
  welcomed: boolean;
}

/** joker_state / claim_daily_joker / use_joker fonksiyonlarının döndürdüğü jsonb'yi doğrular. */
export function parseServerJokers(v: unknown): ServerJokers | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  if (!('freeze' in r) || !('letter' in r)) return null;
  const d = typeof r.daily_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.daily_on) ? r.daily_on : null;
  return { counts: { freeze: cleanCount(r.freeze), letter: cleanCount(r.letter) }, daily: d, welcomed: r.granted === true };
}

/* ------------------------------ Süre Dondur (oyun motorları için) ------------------------------ */

/** Dondurma alanları olan her oyun durumu (düello ve online "Yakın Olan Kazanır") */
export interface Freezable {
  deadline: number;
  /** Sayaç bu ana kadar donuk (ev sahibi saati); yoksa donuk değil */
  frozenUntil?: number;
  /** Bu raunt/soru içinde her oyuncunun kullandığı Süre Dondur sayısı */
  freezes?: [number, number];
  /** Son dondurmayı yapan koltuk (ekranda "X süreyi dondurdu" yazmak için) */
  frozenBy?: 0 | 1;
}

export const freezesUsed = (s: Freezable, seat: 0 | 1) => (s.freezes ? s.freezes[seat] || 0 : 0);
export const canFreeze = (s: Freezable, seat: 0 | 1) => freezesUsed(s, seat) < FREEZE_PER_ROUND;

/**
 * Sayacı FREEZE_MS dondurur: bitiş anı o kadar ileri kayar, ekranda sayaç donukken kalan süre sabit görünür.
 * Sayaç zaten donuksa (rakip de dondurduysa) donma süresi uzar.
 */
export function applyFreeze<S extends Freezable & { rev: number }>(s: S, seat: 0 | 1, now: number): S {
  const from = Math.max(now, s.frozenUntil ?? 0);
  const freezes: [number, number] = s.freezes ? [s.freezes[0] || 0, s.freezes[1] || 0] : [0, 0];
  freezes[seat] += 1;
  return { ...s, deadline: s.deadline + FREEZE_MS, frozenUntil: from + FREEZE_MS, freezes, frozenBy: seat, rev: s.rev + 1 };
}

/** Yeni raunt/aşama: dondurma bilgisi sıfırlanır */
export function clearFreeze<S extends Freezable>(s: S): S {
  if (s.frozenUntil === undefined && s.freezes === undefined && s.frozenBy === undefined) return s;
  const { frozenUntil: _f, freezes: _z, frozenBy: _b, ...rest } = s;
  return rest as S;
}

/** Kalan süre (ms): sayaç donukken donmanın başladığı andaki kalan süre sabit kalır */
export function timeLeft(s: Pick<Freezable, 'deadline' | 'frozenUntil'>, now: number): number {
  const from = s.frozenUntil && s.frozenUntil > now ? s.frozenUntil : now;
  return Math.max(0, s.deadline - from);
}

/** Donma kaç ms daha sürecek (donuk değilse 0) */
export const frozenLeft = (s: Pick<Freezable, 'frozenUntil'>, now: number) => (s.frozenUntil && s.frozenUntil > now ? s.frozenUntil - now : 0);

/** Ağdan gelen dondurma alanlarının biçim denetimi (alanlar isteğe bağlı: eski sürümler göndermez) */
export function validFreezeFields(x: Freezable): boolean {
  if (x.frozenUntil !== undefined && (typeof x.frozenUntil !== 'number' || !Number.isFinite(x.frozenUntil))) return false;
  if (x.freezes !== undefined && !(Array.isArray(x.freezes) && x.freezes.length === 2 && x.freezes.every((n) => typeof n === 'number'))) return false;
  if (x.frozenBy !== undefined && x.frozenBy !== 0 && x.frozenBy !== 1) return false;
  return true;
}
