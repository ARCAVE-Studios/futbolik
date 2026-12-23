/**
 * Saatli Bomba: iki oyuncu, ortadaki kritere uyan futbolcuları sırayla söyler. Bomba sırası gelende tıkırdar.
 *
 * - Her raundda bir kriter gelir (ör. "Hem Barcelona hem Milan formasını giymiş futbolcular").
 * - Satranç saati (artırımlı): her oyuncu raunda BOMBA_BANK_MS (30 sn) süreyle başlar. Süre yalnızca sırası gelen
 *   oyuncuda akar; doğru cevap verince durur, oyuncunun süresine BOMBA_INC_MS (3 sn) eklenir ve sıra rakibe geçer.
 *   Hızlı cevap veren süre biriktirir, yavaş kalanın süresi erir.
 * - Yanlış cevap (kritere uymayan ya da veri tabanında olmayan futbolcu) ya da süresi biten oyuncuda bomba patlar:
 *   o raundu kaybeder, rakibi 1 puan alır. İlk BOMBA_TARGET (3) puana ulaşan kazanır.
 * - Aynı raundda söylenmiş futbolcu ve birden fazla ünlü futbolcuya uyan ad (ör. yalnızca soyadı) yanlış sayılmaz:
 *   uyarı çıkar, süre akmaya devam eder.
 *
 * Kriterler ve doğru cevaplar oyunun futbolcu havuzundan (src/data/players) X-O-X'teki kategorilerle türetilir:
 * kulüp (Wikidata kulüp kayıtları), milliyet, kupa/ödül (İngilizce Vikipedi kazananlar kategorileri) ve mevki.
 * Kriter, yeterince tanınmış cevabı olanlar arasından seçilir ("çok zor olmasın").
 *
 * Bu dosya saf mantıktır (React yok); süre için `now` dışarıdan verilir.
 */
import { LEAGUES, TEAM_BY_ID } from '../data/leagues';
import { judgeDuelGuess } from './duel/world';
import { TROPHY_IDS, XoxWorld, catKey, catLabel, mulberry32, type TrophyId, type XoxCat, type XoxPos } from './xox';

export { mulberry32 };
export type Seat = 0 | 1;
export type Rng = () => number;

/** Her oyuncunun raund başındaki süresi (Aralık 2026: 15 sn → 30 sn, Eyüp) */
export const BOMBA_BANK_MS = 30_000;
/** Satranç saati artırımı: her doğru cevapta cevaplayanın süresine eklenen süre (Eyüp: +3 sn) */
export const BOMBA_INC_MS = 3_000;
/** Maçı kazanmak için gereken puan */
export const BOMBA_TARGET = 3;
/**
 * Kriterin oynanabilir sayılması için gereken tanınmış cevap sayısı. Kriterler kolay tutulur: yalnızca en tanınmış
 * kulüp ve milliyetler, her kriterde en az bu kadar tanınmış cevap.
 * Aralık 2026 (Eyüp: zorluk %10-12 düşsün): 20 → 25, kulüp 24 → 21, milliyet 14 → 12. Ölçüm (1.500 kriter):
 * tanınmış cevap sayısının medyanı 32 → 36 (+%12,5), geometrik ortalaması 34,5 → 37,7 (+%9).
 * Aralık 2026, 2. revize (Eyüp: kriterler daha da basit olsun): 25 → 30, kulüp 21 → 18, milliyet 12 → 10, en zor tür
 * olan "milliyet + kulüp" (TN) çıkarıldı. Ölçüm (1.500 kriter): medyan 36 → 42, geometrik ortalama 37,7 → 45,6, en zor %10'luk dilim 26 → 31.
 */
export const MIN_KNOWN = 30;
/** Kriterlerde kullanılan kulüp (tanınırlık sırasıyla ilk n + Türk büyükleri) ve milliyet sayısı */
export const BOMBA_TEAMS = 18;
export const BOMBA_NATIONS = 10;
/** Tanınmış futbolcu eşiği (Vikipedi dil sayısı); Türk kulübü/milliyeti içeren kriterde daha düşük */
export const KNOWN_POP = 30;
export const KNOWN_POP_TR = 15;

/* ------------------------------ Kriterler ------------------------------ */

/** `b` yoksa tek koşullu kriter (yalnızca kupa/ödül). */
export interface BombaCrit { a: XoxCat; b: XoxCat | null }
export type CritKind = 'TT' | 'TN' | 'TC' | 'NC' | 'CC' | 'TP' | 'C';

const TROPHY_NOUN: Record<TrophyId, string> = {
  wc: 'Dünya Kupası', ucl: 'Şampiyonlar Ligi', uel: 'Avrupa Ligi (UEFA Kupası)', euro: 'EURO', copa: 'Copa América', bdo: "Ballon d'Or",
};
const POS_PLURAL: Record<XoxPos, string> = { K: 'kaleciler', D: 'defans oyuncuları', F: 'forvetler' };

export const critKey = (c: BombaCrit) => (c.b ? [catKey(c.a), catKey(c.b)].sort().join('+') : catKey(c.a));

export function critKind(c: BombaCrit): CritKind {
  if (!c.b) return 'C';
  const k = [c.a.kind, c.b.kind].sort().join(',');
  if (k === 'team,team') return 'TT';
  if (k === 'nation,team') return 'TN';
  if (k === 'team,trophy') return 'TC';
  if (k === 'nation,trophy') return 'NC';
  if (k === 'trophy,trophy') return 'CC';
  return 'TP';
}

const by = <K extends XoxCat['kind']>(c: BombaCrit, kind: K) => [c.a, c.b].find((x): x is Extract<XoxCat, { kind: K }> => !!x && x.kind === kind);

/** Kriterin Türkçe cümlesi (ekran başlığı) */
export function critText(c: BombaCrit): string {
  const team = by(c, 'team'), nat = by(c, 'nation'), tro = by(c, 'trophy'), pos = by(c, 'pos');
  switch (critKind(c)) {
    case 'TT': return `Hem ${catLabel(c.a)} hem ${catLabel(c.b!)} formasını giymiş futbolcular`;
    case 'TN': return `Milliyeti ${nat!.name} olan, ${catLabel(team!)} formasını giymiş futbolcular`;
    case 'TC': return `${TROPHY_NOUN[tro!.id]} kazanmış, ${catLabel(team!)} formasını giymiş futbolcular`;
    case 'NC': return `Milliyeti ${nat!.name} olan, ${TROPHY_NOUN[tro!.id]} kazanmış futbolcular`;
    case 'CC': return `Hem ${TROPHY_NOUN[(c.a as { id: TrophyId }).id]} hem ${TROPHY_NOUN[(c.b as { id: TrophyId }).id]} kazanmış futbolcular`;
    case 'TP': return `${catLabel(team!)} formasını giymiş ${POS_PLURAL[pos!.g]}`;
    case 'C': return `${TROPHY_NOUN[(c.a as { id: TrophyId }).id]} kazanmış futbolcular`;
  }
}

/** Kriterin parçaları (küçük etiketler) */
export function critChips(c: BombaCrit): { kind: XoxCat['kind']; label: string }[] {
  return [c.a, c.b].filter((x): x is XoxCat => !!x).map((x) => ({ kind: x.kind, label: x.kind === 'trophy' ? `${TROPHY_NOUN[x.id]} kazanmış` : catLabel(x) }));
}

/** Türk kulüpleri: Türk futbolcuların Vikipedi dil sayısı düşük olduğu için tanınırlık eşiği daha düşük tutulur */
const TR_TEAMS = new Set(LEAGUES.filter((l) => l.code === 'TUR').flatMap((l) => l.teams.map((t) => t.id)));
const TEAM_COUNTRY = new Map(LEAGUES.flatMap((l) => l.teams.map((t) => [t.id, l.country] as const)));

export class BombaWorld {
  readonly pool: XoxWorld['pool'];
  private cache = new Map<string, string[]>();
  private teams: string[];
  private nations: string[];
  constructor(readonly xox: XoxWorld) {
    this.pool = xox.pool;
    this.teams = xox.teamTop(BOMBA_TEAMS);
    this.nations = xox.nationTop(BOMBA_NATIONS);
  }

  /** Kritere uyan bütün futbolcular, tanınırlığa göre azalan */
  answers(c: BombaCrit): string[] {
    const k = critKey(c);
    let a = this.cache.get(k);
    if (!a) {
      a = c.b ? this.xox.answers(c.a, c.b) : [...this.xox.set(c.a)].sort((p, q) => this.pool.byId.get(q)!.popularity - this.pool.byId.get(p)!.popularity);
      if (this.cache.size > 200) this.cache.clear();
      this.cache.set(k, a);
    }
    return a;
  }

  fits(playerId: string, c: BombaCrit): boolean {
    return this.xox.fits(playerId, c.a) && (!c.b || this.xox.fits(playerId, c.b));
  }

  /** Futbolseverin makul olarak bilebileceği cevap sayısı */
  known(c: BombaCrit): number {
    const tr = [c.a, c.b].some((x) => x?.kind === 'team' && TR_TEAMS.has(x.id)) || [c.a, c.b].some((x) => x?.kind === 'nation' && x.name === 'Türkiye');
    const min = tr ? KNOWN_POP_TR : KNOWN_POP;
    let n = 0;
    for (const id of this.answers(c)) if (this.pool.byId.get(id)!.popularity >= min) n++;
    return n;
  }

  /** Kriter oynanabilir mi: yeterince tanınmış cevap var, anlamsız/aşırı kolay değil */
  playable(c: BombaCrit): boolean {
    if (c.b && catKey(c.a) === catKey(c.b)) return false;
    const team = by(c, 'team'), nat = by(c, 'nation');
    // "Galatasaray formasını giymiş Türk futbolcular" gibi: neredeyse kulübün bütün kadrosu
    if (team && nat && TEAM_COUNTRY.get(team.id) === nat.name) return false;
    if (!c.b && !(c.a.kind === 'trophy' && c.a.id === 'bdo')) return false;
    return this.known(c) >= MIN_KNOWN;
  }

  /** Tür için rastgele bir aday kriter */
  candidate(kind: CritKind, rng: Rng): BombaCrit {
    const pick = <T>(a: readonly T[]) => a[Math.floor(rng() * a.length)];
    const T = (): XoxCat => ({ kind: 'team', id: pick(this.teams) });
    const N = (): XoxCat => ({ kind: 'nation', name: pick(this.nations) });
    const C = (): XoxCat => ({ kind: 'trophy', id: pick(TROPHY_IDS.filter((t) => t !== 'bdo')) });
    const P = (): XoxCat => ({ kind: 'pos', g: pick(['K', 'D', 'F'] as XoxPos[]) });
    switch (kind) {
      case 'TT': return { a: T(), b: T() };
      case 'TN': return { a: T(), b: N() };
      case 'TC': return { a: T(), b: C() };
      case 'NC': return { a: N(), b: C() };
      case 'CC': return { a: C(), b: C() };
      case 'TP': return { a: T(), b: P() };
      case 'C': return { a: { kind: 'trophy', id: 'bdo' }, b: null };
    }
  }
}

/**
 * Tür ağırlıkları. TN ("Milliyeti X olan, Y formasını giymiş") en az tanınmış cevabı olan türdü ve MIN_KNOWN 30'da
 * neredeyse hiç kriteri kalmıyor; 2. revizede çıkarıldı (eskisi TT .27, TN .2, TC .2, NC .12, TP .1, CC .07, C .04).
 * Payı daha çok cevabı olan türlere (TC, NC, TP, CC) dağıtıldı.
 */
const KIND_WEIGHTS: [CritKind, number][] = [['TT', 0.3], ['TC', 0.25], ['NC', 0.15], ['TP', 0.14], ['CC', 0.11], ['C', 0.05]];
function pickKind(rng: Rng): CritKind {
  let r = rng();
  for (const [k, w] of KIND_WEIGHTS) { if (r < w) return k; r -= w; }
  return 'TT';
}

/** Rastgele, oynanabilir ve bu maçta daha önce gelmemiş bir kriter. */
export function generateCrit(world: BombaWorld, rng: Rng = Math.random, avoid: Iterable<string> = []): BombaCrit {
  const seen = new Set(avoid);
  // Önce tür seçilir, sonra o türden uygun bir kriter aranır (her türün payı ağırlığına yakın kalsın)
  for (let k = 0; k < 40; k++) {
    const kind = k >= 30 ? 'TC' : pickKind(rng);
    for (let attempt = 0; attempt < 250; attempt++) {
      const c = world.candidate(kind, rng);
      if (seen.has(critKey(c)) || !world.playable(c)) continue;
      return c;
    }
  }
  throw new Error('Uygun kriter bulunamadı');
}

/* ------------------------------ Oyun durumu ------------------------------ */

export interface BombaSettings { names: [string, string] }

export interface BombaChainItem { seat: Seat; playerId: string }
export interface BombaBoom { seat: Seat; reason: 'wrong' | 'timeout'; text?: string; playerId?: string; unknown?: boolean }

export interface BombaRound {
  crit: BombaCrit;
  /** Kriterin bütün doğru cevapları (havuz kimlikleri). Çevrimiçi yayında boş gönderilir, konuk kendisi hesaplar. */
  answers: string[];
  starter: Seat;
  turn: Seat;
  /** Bu raundda doğru söylenen futbolcular, sırayla */
  chain: BombaChainItem[];
  /** Satranç saati: her oyuncunun kalan süresi (ms; artırımla başlangıç süresini aşabilir). Sırası gelen oyuncunun gerçek kalanı `deadline - now`. */
  bank: [number, number];
  /** Sırası gelen oyuncunun süresinin bittiği an; raund bitince null */
  deadline: number | null;
  /** Bomba kimde patladı (raund bitti) */
  boom: BombaBoom | null;
}

export interface BombaMatch {
  settings: BombaSettings;
  round: BombaRound;
  /** Kaçıncı raund (1'den) */
  number: number;
  score: [number, number];
  /** Bu maçta gelmiş kriterler (tekrar gelmesin) */
  seen: string[];
}

const other = (s: Seat): Seat => (s === 0 ? 1 : 0);

export function newRound(world: BombaWorld, crit: BombaCrit, starter: Seat, now: number): BombaRound {
  return { crit, answers: world.answers(crit), starter, turn: starter, chain: [], bank: [BOMBA_BANK_MS, BOMBA_BANK_MS], deadline: now + BOMBA_BANK_MS, boom: null };
}

export function newMatch(world: BombaWorld, settings: BombaSettings, crit: BombaCrit, now: number, starter: Seat = 0): BombaMatch {
  return { settings, round: newRound(world, crit, starter, now), number: 1, score: [0, 0], seen: [critKey(crit)] };
}

export const matchWinner = (m: BombaMatch): Seat | null => (m.score[0] >= BOMBA_TARGET ? 0 : m.score[1] >= BOMBA_TARGET ? 1 : null);
export const isMatchOver = (m: BombaMatch) => matchWinner(m) !== null;

/** Sıradaki raund: yeni kriter, başlayan değişir. */
export function nextRound(m: BombaMatch, world: BombaWorld, crit: BombaCrit, now: number): BombaMatch {
  return { ...m, round: newRound(world, crit, other(m.round.starter), now), number: m.number + 1, seen: [...m.seen, critKey(crit)] };
}

/** Sırası gelen oyuncunun şu anki kalan süresi */
export function timeLeft(r: BombaRound, seat: Seat, now: number): number {
  if (r.boom || r.deadline === null || seat !== r.turn) return r.bank[seat];
  return Math.max(0, r.deadline - now);
}

function explode(m: BombaMatch, boom: BombaBoom, now: number): BombaMatch {
  const r = m.round;
  const bank: [number, number] = [...r.bank];
  bank[r.turn] = boom.reason === 'timeout' ? 0 : timeLeft(r, r.turn, now);
  const score: [number, number] = [...m.score];
  score[other(boom.seat)] += 1;
  return { ...m, score, round: { ...r, bank, deadline: null, boom } };
}

export type BombaFeedback =
  | { kind: 'correct'; seat: Seat; playerId: string; name: string }
  | { kind: 'wrong'; seat: Seat; text: string; playerId?: string; name?: string; unknown?: boolean }
  | { kind: 'ambiguous'; seat: Seat; text: string }
  | { kind: 'used'; seat: Seat; name: string }
  | { kind: 'invalid' };

/**
 * Sırası gelen oyuncunun cevabı.
 * - Doğru: süresi durur, kalan süresine BOMBA_INC_MS eklenir, sıra rakibe geçer.
 * - Yanlış: bomba onda patlar, rakibi puan alır.
 * - Belirsiz ad / bu raundda söylenmiş futbolcu: uyarı, süre akmaya devam eder.
 * Süresi bitmiş oyuncunun cevabı kabul edilmez (önce `tick`).
 */
export function answer(m: BombaMatch, world: BombaWorld, text: string, pickedId: string | null, now: number): { match: BombaMatch; fb: BombaFeedback } {
  const r = m.round;
  if (r.boom || r.deadline === null || now >= r.deadline) return { match: m, fb: { kind: 'invalid' } };
  const seat = r.turn;
  const v = judgeDuelGuess(world.pool, text, pickedId, new Set(r.answers));
  if (v.kind === 'empty') return { match: m, fb: { kind: 'invalid' } };
  if (v.kind === 'ambiguous') return { match: m, fb: { kind: 'ambiguous', seat, text: v.shown } };
  if (v.kind === 'correct') {
    if (r.chain.some((c) => c.playerId === v.playerId)) return { match: m, fb: { kind: 'used', seat, name: v.name } };
    const bank: [number, number] = [...r.bank];
    bank[seat] = r.deadline - now + BOMBA_INC_MS;
    const next = other(seat);
    const round: BombaRound = { ...r, bank, turn: next, chain: [...r.chain, { seat, playerId: v.playerId }], deadline: now + bank[next] };
    return { match: { ...m, round }, fb: { kind: 'correct', seat, playerId: v.playerId, name: v.name } };
  }
  const boom: BombaBoom = { seat, reason: 'wrong', text: text.trim().slice(0, 60), playerId: v.playerId, unknown: v.unknown };
  return { match: explode(m, boom, now), fb: { kind: 'wrong', seat, text: boom.text!, playerId: v.playerId, name: v.playerId ? v.shown : undefined, unknown: v.unknown } };
}

/** Süre dolduysa bomba sıradaki oyuncuda patlar; dolmadıysa aynı maçı döndürür */
export function tick(m: BombaMatch, now: number): BombaMatch {
  const r = m.round;
  if (r.boom || r.deadline === null || now < r.deadline) return m;
  return explode(m, { seat: r.turn, reason: 'timeout' }, now);
}

/** Raund bitince gösterilecek, söylenmemiş örnek cevaplar */
export function sampleAnswers(world: BombaWorld, r: BombaRound, n = 6): string[] {
  const used = new Set(r.chain.map((c) => c.playerId));
  return r.answers.filter((id) => !used.has(id)).slice(0, n).map((id) => world.pool.byId.get(id)!.name);
}

/** Yanlış cevapta açıklama: futbolcu kriterin hangi parçasına uyuyor */
export function whyWrong(world: BombaWorld, c: BombaCrit, playerId: string): { label: string; ok: boolean }[] {
  return [c.a, c.b].filter((x): x is XoxCat => !!x).map((x) => ({ label: x.kind === 'trophy' ? `${TROPHY_NOUN[x.id]} kazanmış` : x.kind === 'team' ? `${catLabel(x)} formasını giymiş` : x.kind === 'nation' ? `Milliyeti ${x.name}` : catLabel(x), ok: world.xox.fits(playerId, x) }));
}

/** Ağdan gelen kriterin geçerliliği (kulüp/ülke/kupa listelerinde var mı) */
export function validCrit(c: unknown, nations: Set<string>): c is BombaCrit {
  const x = c as BombaCrit;
  const cat = (v: unknown): v is XoxCat => {
    const k = v as XoxCat;
    if (!k || typeof k !== 'object') return false;
    if (k.kind === 'team') return TEAM_BY_ID.has(k.id);
    if (k.kind === 'nation') return nations.has(k.name);
    if (k.kind === 'trophy') return (TROPHY_IDS as string[]).includes(k.id);
    if (k.kind === 'pos') return k.g === 'K' || k.g === 'D' || k.g === 'F';
    return false;
  };
  return !!x && typeof x === 'object' && cat(x.a) && (x.b === null || cat(x.b));
}
