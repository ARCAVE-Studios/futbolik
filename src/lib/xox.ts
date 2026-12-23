/**
 * Futbol X-O-X: 3×3 tahtada klasik X-O-X, ama bir kareyi almak için o karenin satır ve sütun koşuluna uyan bir futbolcu
 * yazmak gerekir. Aynı cihazda iki oyuncu.
 *
 * - Satırlar: 3 kulüp. Sütunlar: 3 kulüp ya da özellik (milliyet, kupa, mevki) ya da karışık.
 * - Doğru cevap → karede oyuncunun işareti (X/O) ve futbolcunun adı. Yanlış cevap ya da süre biterse sıra rakibe geçer.
 * - Yan yana, alt alta ya da çapraz üç kare alan kazanır. Bir futbolcu aynı oyunda bir kez kullanılabilir.
 *
 * Bütün doğrulama oyunun futbolcu havuzuna (src/data/players) göre yapılır:
 *  - Kulüp: Wikidata P54 kulüp kaydı (düello modlarıyla aynı kural, src/lib/duel/world.ts: kayıtta açıkça 0 maç varsa sayılmaz).
 *  - Milliyet: spor için temsil ettiği ülke (havuzdaki ülke listesi, src/data/nations.ts).
 *  - Kupa/ödül: İngilizce Vikipedi kazanan kategorileri (src/data/xoxTrophies.ts, tools/xox/build-trophies.mjs).
 *  - Mevki: havuzdaki mevki kayıtlarından biri o grupta (ör. Messi hem orta saha hem forvet).
 *
 * Bu dosya saf mantıktır (React yok); süre için `now` dışarıdan verilir.
 */
import type { PlayerPool } from '../data/players/pool';
import type { PosGroup } from '../data/players/schema';
import { ALL_TEAMS, TEAM_BY_ID } from '../data/leagues';
import { NATIONS } from '../data/nations';
import { TROPHY_QIDS } from '../data/xoxTrophies';
import { PoolWorld } from './duel/world';
import { judgeDuelGuess } from './duel/world';

export type Seat = 0 | 1;
export type TrophyId = 'wc' | 'ucl' | 'uel' | 'euro' | 'copa' | 'bdo';
export type XoxPos = Exclude<PosGroup, 'O'>;
export type XoxCat =
  | { kind: 'team'; id: string }
  | { kind: 'nation'; name: string }
  | { kind: 'trophy'; id: TrophyId }
  | { kind: 'pos'; g: XoxPos };

export const TROPHY_LABEL: Record<TrophyId, string> = {
  wc: 'Dünya Kupası şampiyonu',
  ucl: 'Şampiyonlar Ligi şampiyonu',
  uel: 'Avrupa Ligi (UEFA Kupası) şampiyonu',
  euro: 'EURO şampiyonu',
  copa: 'Copa América şampiyonu',
  bdo: "Ballon d'Or kazanmış",
};
/** Tahtadaki başlıklarda kullanılan kısa ad */
export const TROPHY_SHORT: Record<TrophyId, string> = {
  wc: 'Dünya Kupası şampiyonu', ucl: 'Şampiyonlar Ligi şampiyonu', uel: 'Avrupa Ligi şampiyonu', euro: 'EURO şampiyonu', copa: 'Copa América şampiyonu', bdo: "Ballon d'Or sahibi",
};
export const POS_LABEL: Record<XoxPos, string> = { K: 'Kaleci', D: 'Defans oyuncusu', F: 'Forvet' };
export const TROPHY_IDS = Object.keys(TROPHY_LABEL) as TrophyId[];

export const catKey = (c: XoxCat) => (c.kind === 'team' ? `t:${c.id}` : c.kind === 'nation' ? `n:${c.name}` : c.kind === 'trophy' ? `c:${c.id}` : `p:${c.g}`);
export function catLabel(c: XoxCat): string {
  if (c.kind === 'team') return TEAM_BY_ID.get(c.id)?.name || c.id;
  if (c.kind === 'nation') return c.name;
  if (c.kind === 'trophy') return TROPHY_SHORT[c.id];
  return POS_LABEL[c.g];
}
/** Başlığın üstündeki küçük etiket */
export const catKind = (c: XoxCat) => (c.kind === 'team' ? 'Kulüp' : c.kind === 'nation' ? 'Milliyet' : c.kind === 'trophy' ? 'Kupa' : 'Mevki');

/** Bir oyuncu koşula neden uymadı/uydu: açıklama satırı */
export function catRule(c: XoxCat): string {
  if (c.kind === 'team') return `${catLabel(c)} formasını giymiş`;
  if (c.kind === 'nation') return `${c.name} millî takımını seçmiş (spor milliyeti)`;
  if (c.kind === 'trophy') return TROPHY_LABEL[c.id];
  return `${POS_LABEL[c.g]} olarak oynamış`;
}

/** Tanınırlık eşikleri (Wikipedia dil sayısı): kolay tahtada her karede bunlardan birkaçı olmalı */
const KNOWN = 35;

export type Difficulty = 'easy' | 'normal' | 'hard';
export type BoardKind = 'teams' | 'mixed' | 'attrs';
export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Kolay', normal: 'Orta', hard: 'Zor' };

/** Türk oyuncular için her zaman havuzda olan büyük kulüpler */
const TR_BIG = ['Q495299', 'Q6601875', 'Q172567', 'Q192641'];

/* ------------------------------ Dünya: kategori → oyuncu kümesi ------------------------------ */

function decodeQids(v: string): string[] {
  let p = 0;
  return v ? v.split(',').map((x) => 'Q' + (p += parseInt(x, 36))) : [];
}

export class XoxWorld {
  readonly pool: PlayerPool;
  private trophies = new Map<TrophyId, Set<string>>();
  private posSets = new Map<XoxPos, Set<string>>();
  private fameCache = new Map<string, number>();
  constructor(readonly base: PoolWorld) {
    this.pool = base.pool;
    for (const id of TROPHY_IDS) this.trophies.set(id, new Set(decodeQids(TROPHY_QIDS[id] || '').filter((q) => this.pool.byId.has(q))));
    for (const g of ['K', 'D', 'F'] as XoxPos[]) this.posSets.set(g, new Set());
    for (const p of this.pool.players) for (const g of p.posGroups) if (g !== 'O') this.posSets.get(g)!.add(p.id);
  }

  set(c: XoxCat): Set<string> {
    if (c.kind === 'team') return this.base.teamSet(c.id);
    if (c.kind === 'nation') return this.base.natSet(c.name);
    if (c.kind === 'trophy') return this.trophies.get(c.id)!;
    return this.posSets.get(c.g)!;
  }

  fits(playerId: string, c: XoxCat): boolean { return this.set(c).has(playerId); }

  /** İki koşulun ortak futbolcuları, tanınırlığa göre azalan */
  answers(a: XoxCat, b: XoxCat): string[] {
    let x = this.set(a), y = this.set(b);
    if (x.size > y.size) [x, y] = [y, x];
    const out: string[] = [];
    for (const id of x) if (y.has(id)) out.push(id);
    return out.sort((p, q) => (this.pool.byId.get(q)!.popularity - this.pool.byId.get(p)!.popularity));
  }

  /** Kulübün tanınmış futbolcu sayısı (tahta zorluğu için) */
  fame(teamId: string): number {
    let f = this.fameCache.get(teamId);
    if (f === undefined) {
      f = 0;
      for (const id of this.base.teamSet(teamId)) if (this.pool.byId.get(id)!.popularity >= KNOWN) f++;
      this.fameCache.set(teamId, f);
    }
    return f;
  }

  /** Tanınırlığa göre ilk n kulüp + Türk büyükleri */
  teamTop(n: number): string[] {
    const ranked = ALL_TEAMS.map((t) => t.id).filter((id) => this.base.teamSet(id).size >= 120).sort((a, b) => this.fame(b) - this.fame(a));
    return [...new Set([...ranked.slice(0, n), ...TR_BIG])];
  }

  teamTier(d: Difficulty): string[] {
    // Aralık 2026: iki kez kolaylaştırıldı (Eyüp: alt lig / az bilinen kulüpler çıkıyordu). 24/60/hepsi → 18/40/80 → 14/30/60.
    return this.teamTop(d === 'easy' ? 14 : d === 'normal' ? 30 : 60);
  }

  /** Tanınmış futbolcusu en çok olan ilk n milli takım */
  nationTop(n: number): string[] {
    const known = (name: string) => { let k = 0; for (const id of this.base.natSet(name)) if (this.pool.byId.get(id)!.popularity >= KNOWN) k++; return k; };
    const ranked = NATIONS.map((x) => ({ n: x.name, k: known(x.name) })).filter((x) => x.k >= 15).sort((a, b) => b.k - a.k).map((x) => x.n);
    return ranked.slice(0, n);
  }

  nationTier(d: Difficulty): string[] {
    return this.nationTop(d === 'easy' ? 9 : d === 'normal' ? 15 : 26);
  }
}

/* ------------------------------ Tahta üretimi ------------------------------ */

export interface XoxBoard {
  kind: BoardKind;
  difficulty: Difficulty;
  rows: XoxCat[];
  cols: XoxCat[];
  /** 9 kare (satır × 3 + sütun): o karenin bütün doğru cevapları (havuz kimlikleri, tanınırlığa göre) */
  answers: string[][];
}

export type Rng = () => number;
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(a: T[], rng: Rng): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

/** Bir karenin bu zorlukta "oynanabilir" sayılması için yeterli cevap var mı? */
export function cellOk(world: XoxWorld, ids: string[], d: Difficulty): boolean {
  const pop = (id: string) => world.pool.byId.get(id)!.popularity;
  if (d === 'easy') return ids.filter((id) => pop(id) >= KNOWN).length >= 5;
  if (d === 'normal') return ids.filter((id) => pop(id) >= KNOWN).length >= 3;
  return ids.filter((id) => pop(id) >= 25).length >= 2;
}

const KIND_WEIGHTS: [BoardKind, number][] = [['teams', 0.4], ['mixed', 0.35], ['attrs', 0.25]];
function pickKind(rng: Rng): BoardKind {
  let r = rng();
  for (const [k, w] of KIND_WEIGHTS) { if (r < w) return k; r -= w; }
  return 'teams';
}

function attrPool(world: XoxWorld, d: Difficulty): XoxCat[] {
  return [
    ...world.nationTier(d).map((name): XoxCat => ({ kind: 'nation', name })),
    ...TROPHY_IDS.map((id): XoxCat => ({ kind: 'trophy', id })),
    ...(['K', 'D', 'F'] as XoxPos[]).map((g): XoxCat => ({ kind: 'pos', g })),
  ];
}

/**
 * Rastgele bir tahta kurar: satırlara 3 kulüp, sütunlara türe göre kulüp/özellik. Her karede zorluğa uygun sayıda cevap
 * olması şarttır. Özellik sütunlarında aynı türden en fazla 2 (ör. iki milliyet + bir kupa), mevki en fazla 1.
 */
export function generateBoard(world: XoxWorld, d: Difficulty, rng: Rng = Math.random, kind: BoardKind = pickKind(rng)): XoxBoard {
  const teams = world.teamTier(d);
  const attrs = attrPool(world, d);
  for (let attempt = 0; attempt < 600; attempt++) {
    const k = attempt > 300 && kind !== 'teams' ? 'mixed' : kind;
    const rows = shuffle(teams, rng).slice(0, 3).map((id): XoxCat => ({ kind: 'team', id }));
    const used = new Set(rows.map(catKey));
    const need = k === 'teams' ? ['team', 'team', 'team'] : k === 'mixed' ? ['team', 'attr', 'attr'] : ['attr', 'attr', 'attr'];
    const cols: XoxCat[] = [];
    const answers: string[][][] = [];
    for (const slot of need) {
      const cands: XoxCat[] = slot === 'team' ? shuffle(teams, rng).map((id) => ({ kind: 'team', id })) : shuffle(attrs, rng);
      let found = false;
      for (const c of cands) {
        if (used.has(catKey(c))) continue;
        if (c.kind !== 'team') {
          const same = cols.filter((x) => x.kind === c.kind).length;
          if (same >= (c.kind === 'pos' ? 1 : 2)) continue;
        }
        const col = rows.map((r) => world.answers(r, c));
        if (!col.every((ids) => cellOk(world, ids, d))) continue;
        cols.push(c); answers.push(col); used.add(catKey(c)); found = true;
        break;
      }
      if (!found) break;
    }
    if (cols.length < 3) continue;
    // Sütun sırasını karıştır (karışık tahtada kulüp hep ilk sütunda olmasın)
    const order = shuffle([0, 1, 2], rng);
    const C = order.map((i) => cols[i]);
    const A = order.map((i) => answers[i]);
    const cells: string[][] = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push(A[c][r]);
    return { kind: k, difficulty: d, rows, cols: C, answers: cells };
  }
  throw new Error('Uygun tahta bulunamadı');
}

/* ------------------------------ Oyun durumu ------------------------------ */

export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
/** Üst üste bu kadar tur işaret konmadan geçerse oyun berabere biter (tahta kilitlendi) */
export const STUCK_TURNS = 8;
export const MARK: Record<Seat, string> = { 0: 'X', 1: 'O' };

export interface XoxSettings {
  names: [string, string];
  difficulty: Difficulty;
  /** Hamle süresi (sn); 0 = süresiz */
  turnSec: number;
  /** Maçı kazanmak için gereken oyun sayısı (1 = tek oyun) */
  target: number;
}

export interface XoxCell { seat: Seat; playerId: string }
export type MoveKind = 'correct' | 'wrong' | 'timeout' | 'pass';
export interface XoxMove { seat: Seat; cell: number; kind: MoveKind; text?: string; playerId?: string }
export interface XoxResult { winner: Seat | null; line: number[] | null; reason: 'line' | 'full' | 'stuck' }

export interface XoxGame {
  board: XoxBoard;
  cells: (XoxCell | null)[];
  turn: Seat;
  starter: Seat;
  moves: XoxMove[];
  /** Üst üste işaretsiz geçen tur sayısı */
  idle: number;
  deadline: number | null;
  result: XoxResult | null;
}

export interface XoxMatch {
  settings: XoxSettings;
  game: XoxGame;
  /** Kaçıncı oyun (1'den) */
  number: number;
  score: [number, number];
  draws: number;
}

export function newGame(board: XoxBoard, starter: Seat, settings: XoxSettings, now: number): XoxGame {
  return { board, cells: Array(9).fill(null), turn: starter, starter, moves: [], idle: 0, deadline: settings.turnSec ? now + settings.turnSec * 1000 : null, result: null };
}

export function newMatch(settings: XoxSettings, board: XoxBoard, now: number, starter: Seat = 0): XoxMatch {
  return { settings, game: newGame(board, starter, settings, now), number: 1, score: [0, 0], draws: 0 };
}

export const matchWinner = (m: XoxMatch): Seat | null => (m.score[0] >= m.settings.target ? 0 : m.score[1] >= m.settings.target ? 1 : null);
export const isMatchOver = (m: XoxMatch) => matchWinner(m) !== null;

/** Sıradaki oyun: yeni tahta, başlayan değişir. */
export function nextGame(m: XoxMatch, board: XoxBoard, now: number): XoxMatch {
  const starter: Seat = m.game.starter === 0 ? 1 : 0;
  return { ...m, game: newGame(board, starter, m.settings, now), number: m.number + 1 };
}

export function usedPlayers(g: XoxGame): Set<string> {
  return new Set(g.cells.filter((c): c is XoxCell => !!c).map((c) => c.playerId));
}

function winLine(cells: (XoxCell | null)[], seat: Seat): number[] | null {
  return LINES.find((l) => l.every((i) => cells[i]?.seat === seat)) || null;
}

/** Bir hamleden sonra sırayı geçirir ve oyun bitti mi bakar */
function advance(m: XoxMatch, g: XoxGame, move: XoxMove, now: number): XoxMatch {
  const marked = move.kind === 'correct';
  const game: XoxGame = { ...g, moves: [...g.moves, move], idle: marked ? 0 : g.idle + 1 };
  let result: XoxResult | null = null;
  const line = marked ? winLine(game.cells, move.seat) : null;
  if (line) result = { winner: move.seat, line, reason: 'line' };
  else if (game.cells.every(Boolean)) result = { winner: null, line: null, reason: 'full' };
  else if (game.idle >= STUCK_TURNS) result = { winner: null, line: null, reason: 'stuck' };
  if (result) {
    const score: [number, number] = [...m.score];
    if (result.winner !== null) score[result.winner] += 1;
    return { ...m, score, draws: m.draws + (result.winner === null ? 1 : 0), game: { ...game, result, deadline: null } };
  }
  const turn: Seat = g.turn === 0 ? 1 : 0;
  return { ...m, game: { ...game, turn, deadline: m.settings.turnSec ? now + m.settings.turnSec * 1000 : null } };
}

export type XoxFeedback =
  | { kind: 'correct'; seat: Seat; cell: number; playerId: string; name: string }
  | { kind: 'wrong'; seat: Seat; cell: number; text: string; playerId?: string; name?: string; unknown?: boolean; fitsRow?: boolean; fitsCol?: boolean }
  | { kind: 'ambiguous'; text: string }
  | { kind: 'used'; name: string }
  | { kind: 'invalid' };

/**
 * Bir kareye cevap verir.
 * - Doğru: kare işaretlenir, sıra geçer (ya da oyun biter).
 * - Yanlış (havuzda başka bir futbolcu ya da bilinmeyen ad): sıra rakibe geçer, kare boş kalır.
 * - Belirsiz (ör. yalnızca soyadı, birden fazla ünlü futbolcuya uyuyor) ya da bu oyunda zaten kullanılmış futbolcu:
 *   sıra geçmez, oyuncu başka bir ad yazabilir.
 */
export function answer(m: XoxMatch, world: XoxWorld, cell: number, text: string, pickedId: string | null, now: number): { match: XoxMatch; fb: XoxFeedback } {
  const g = m.game;
  if (g.result || cell < 0 || cell > 8 || g.cells[cell]) return { match: m, fb: { kind: 'invalid' } };
  const seat = g.turn;
  const used = usedPlayers(g);
  const v = judgeDuelGuess(world.pool, text, pickedId, new Set(g.board.answers[cell]));
  if (v.kind === 'empty') return { match: m, fb: { kind: 'invalid' } };
  if (v.kind === 'ambiguous') return { match: m, fb: { kind: 'ambiguous', text: v.shown } };
  if (v.kind === 'correct') {
    if (used.has(v.playerId)) return { match: m, fb: { kind: 'used', name: v.name } };
    const cells = [...g.cells];
    cells[cell] = { seat, playerId: v.playerId };
    const match = advance(m, { ...g, cells }, { seat, cell, kind: 'correct', text, playerId: v.playerId }, now);
    return { match, fb: { kind: 'correct', seat, cell, playerId: v.playerId, name: v.name } };
  }
  const pid = v.playerId;
  const r = Math.floor(cell / 3), c = cell % 3;
  const fb: XoxFeedback = {
    kind: 'wrong', seat, cell, text: text.trim(), playerId: pid, name: pid ? v.shown : undefined, unknown: v.unknown,
    fitsRow: pid ? world.fits(pid, g.board.rows[r]) : undefined, fitsCol: pid ? world.fits(pid, g.board.cols[c]) : undefined,
  };
  return { match: advance(m, g, { seat, cell, kind: 'wrong', text, playerId: pid }, now), fb };
}

/** Oyuncu sırasını kendi isteğiyle geçer */
export function pass(m: XoxMatch, now: number): XoxMatch {
  if (m.game.result) return m;
  return advance(m, m.game, { seat: m.game.turn, cell: -1, kind: 'pass' }, now);
}

/** Süre dolduysa sırayı geçirir; dolmadıysa aynı maçı döndürür */
export function tick(m: XoxMatch, now: number): XoxMatch {
  const g = m.game;
  if (g.result || g.deadline === null || now < g.deadline) return m;
  return advance(m, g, { seat: g.turn, cell: -1, kind: 'timeout' }, now);
}

/** Oyun bitince boş karelerin örnek cevapları */
export function sampleAnswers(world: XoxWorld, g: XoxGame, cell: number, n = 3): string[] {
  const used = usedPlayers(g);
  return g.board.answers[cell].filter((id) => !used.has(id)).slice(0, n).map((id) => world.pool.byId.get(id)!.name);
}
