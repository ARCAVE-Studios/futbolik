/**
 * Futbol X-O-X için oda kodlu / rastgele eşleşmeli çevrimiçi oyun.
 *
 * Düelloların oda altyapısını olduğu gibi kullanır (src/lib/duel/online.ts → OnlineSession; Supabase tarafı
 * src/lib/duel/room.ts, oda modu 'xox'). Ev sahibi (X, 1. koltuk) tahtayı kurar, cevapları havuza göre değerlendirir,
 * hamle süresini işletir ve durumu yayınlar. Konuk (O) yalnızca kendi niyetlerini gönderir: kare seçimi, cevap, pas.
 *
 * Eşzamanlılık (düello seçimlerindeki gibi iki ekran aynı anı görür):
 *  - Sırası gelen oyuncunun seçtiği kare (`sel`) rakibin ekranında da anında işaretlenir ("rakip bu kareyi düşünüyor").
 *  - Cevabı yalnızca ev sahibi değerlendirir; sonuç (`last`) durumla birlikte iki ekrana aynı anda gelir. Konuk kendi
 *    cevabını kendisi işaretlemez: iki ekranda aynı anda açılır.
 *  - Hamle süresi ev sahibi saatine göredir; oturum konuğun saat farkını düzeltir (iki sayaç aynı anda biter).
 *
 * Yayında tahtanın cevap listeleri gönderilmez (büyük ve gereksiz): konuk bunları kendi havuzundan satır/sütun
 * başlıklarına göre yeniden hesaplar (`withAnswers`). İki tarafın aynı veriyle oynadığını `xoxDataVersion` doğrular.
 */
import { POOL_INFO } from '../data/players/pool';
import { ALL_TEAMS, TEAM_BY_ID } from '../data/leagues';
import { NATIONS } from '../data/nations';
import { TROPHY_QIDS } from '../data/xoxTrophies';
import { OnlineSession, type GameAction, type NetGameState, type OnlineGame, type OnlineSessionOptions } from './duel/online';
import {
  TROPHY_IDS, answer, catKey, generateBoard, isMatchOver, matchWinner, newMatch, nextGame, pass, tick,
  type Difficulty, type Seat, type XoxBoard, type XoxCat, type XoxFeedback, type XoxMatch, type XoxSettings, type XoxWorld,
} from './xox';

const SAVE_KEY = 'fsg.xoxroom.v1';
/** Online'da seçilebilen hamle süreleri (süresiz yok: sıra rakipteyken oyun sonsuza dek beklemesin) */
export const XOX_ONLINE_SECS = [20, 30, 45] as const;
export const XOX_ONLINE_TARGETS = [1, 2, 3] as const;
/** Oyun bitince sonraki tahtaya geçmeden önce sonuç ekranı (ikisi de "Sonraki oyun" derse daha erken) */
export const XOX_RESULT_MS = 12_000;
/** Rastgele eşleşmede kimse ayar seçmez: bunlar kullanılır */
export const XOX_MATCH_DEFAULTS: OnlineXoxSettings = { difficulty: 'normal', turnSec: 30, target: 2 };

export type OnlineXoxSettings = Pick<XoxSettings, 'difficulty' | 'turnSec' | 'target'>;

/** Ekranda gösterilecek son olay (iki ekranda aynı anda) */
export type XoxEvent =
  | { n: number; seat: Seat; fb: XoxFeedback }
  | { n: number; seat: Seat; fb: { kind: 'timeout' | 'pass' } };

export interface XoxNetState extends NetGameState {
  mode: 'xox';
  phase: 'play' | 'result' | 'over';
  match: XoxMatch;
  /** Sırası gelen oyuncunun şu an seçtiği kare (rakibin ekranında da görünür); seçim yoksa null */
  sel: number | null;
  last: XoxEvent | null;
}

export type XoxIntent =
  | { type: 'select'; seat: Seat; cell: number | null }
  | { type: 'answer'; seat: Seat; cell: number; text: string; pickedId: string | null }
  | { type: 'pass'; seat: Seat };

/* ------------------------------ Sürüm ------------------------------ */

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

/** İki oyuncunun aynı futbolcu havuzu, kulüp/ülke listesi ve kupa listeleriyle oynadığını doğrular */
export const xoxDataVersion = () =>
  `xox:${POOL_INFO.asOf}:${POOL_INFO.players}:${ALL_TEAMS.length}:${NATIONS.length}:${hash(TROPHY_IDS.map((id) => TROPHY_QIDS[id] || '').join('|'))}`;

/* ------------------------------ Yardımcılar ------------------------------ */

export function cleanXoxSettings(v: Partial<OnlineXoxSettings> | null | undefined): OnlineXoxSettings {
  const d = v?.difficulty;
  return {
    difficulty: d === 'easy' || d === 'normal' || d === 'hard' ? d : XOX_MATCH_DEFAULTS.difficulty,
    turnSec: (XOX_ONLINE_SECS as readonly number[]).includes(Number(v?.turnSec)) ? Number(v!.turnSec) : XOX_MATCH_DEFAULTS.turnSec,
    target: (XOX_ONLINE_TARGETS as readonly number[]).includes(Number(v?.target)) ? Number(v!.target) : XOX_MATCH_DEFAULTS.target,
  };
}

const answersCache = new Map<string, string[][]>();
/** Tahtanın cevap listeleri boşsa (yayından geldiyse) havuzdan yeniden hesaplar. */
export function withAnswers(world: XoxWorld, board: XoxBoard): XoxBoard {
  if (board.answers.length === 9) return board;
  const key = [...board.rows, ...board.cols].map(catKey).join(',');
  let a = answersCache.get(key);
  if (!a) {
    a = [];
    for (const r of board.rows) for (const c of board.cols) a.push(world.answers(r, c));
    if (answersCache.size > 50) answersCache.clear();
    answersCache.set(key, a);
  }
  return { ...board, answers: a };
}

const hydrate = (world: XoxWorld, s: XoxNetState): XoxNetState => {
  const b = s.match.game.board;
  if (b.answers.length === 9) return s;
  return { ...s, match: { ...s.match, game: { ...s.match.game, board: withAnswers(world, b) } } };
};

/** Yayın: cevap listeleri çıkarılır (konuk kendisi hesaplar) */
export function stripAnswers(s: XoxNetState): XoxNetState {
  return { ...s, match: { ...s.match, game: { ...s.match.game, board: { ...s.match.game.board, answers: [] } } } };
}

/** Maç durumundan çevrimiçi durumu kurar (aşama, bitiş anı, kazanan) */
function wrap(prev: XoxNetState | null, m: XoxMatch, now: number, last: XoxEvent | null, sel: number | null): XoxNetState {
  const over = isMatchOver(m);
  const phase: XoxNetState['phase'] = over ? 'over' : m.game.result ? 'result' : 'play';
  const deadline = phase === 'over' ? now : phase === 'result' ? now + XOX_RESULT_MS : (m.game.deadline ?? now + m.settings.turnSec * 1000);
  return {
    mode: 'xox', names: m.settings.names, round: m.number, phase, deadline, winner: over ? matchWinner(m) : null, forfeit: null,
    rev: (prev?.rev ?? 0) + 1, match: m, sel: phase === 'play' ? sel : null, last,
  };
}

const nextN = (s: XoxNetState) => (s.last?.n ?? 0) + 1;

export function newXoxState(world: XoxWorld, names: [string, string], settings: OnlineXoxSettings, now: number, rnd: () => number = Math.random): XoxNetState {
  const st: XoxSettings = { names, ...cleanXoxSettings(settings) };
  const starter: Seat = rnd() < 0.5 ? 0 : 1;
  return wrap(null, newMatch(st, generateBoard(world, st.difficulty, rnd), now, starter), now, null, null);
}

/** Kuralları uygular (yalnızca ev sahibinde çalışır). Geçersiz/erken niyetlerde aynı durumu döndürür. */
export function reduceXox(s0: XoxNetState, a: GameAction<XoxIntent>, world: XoxWorld, rnd: () => number = Math.random): XoxNetState {
  if (s0.phase === 'over') return s0;
  const s = hydrate(world, s0);
  const m = s.match;
  const g = m.game;
  const now = a.now;
  const newBoard = () => nextGame(m, generateBoard(world, m.settings.difficulty, rnd), now);

  if (a.type === 'tick') {
    if (now < s.deadline) return s0;
    if (s.phase === 'result') return wrap(s, newBoard(), now, null, null);
    const seat = g.turn;
    return wrap(s, tick({ ...m, game: { ...g, deadline: s.deadline } }, now), now, { n: nextN(s), seat, fb: { kind: 'timeout' } }, null);
  }
  if (a.type === 'next') return s.phase === 'result' ? wrap(s, newBoard(), now, null, null) : s0;
  if (s.phase !== 'play') return s0;
  const seat = (a as { seat?: unknown }).seat;
  if (seat !== g.turn) return s0; // sırası gelmeyen oyuncu hamle yapamaz

  if (a.type === 'select') {
    const c = a.cell;
    if (c !== null && !(Number.isInteger(c) && c >= 0 && c <= 8 && !g.cells[c])) return s0;
    if (c === s.sel) return s0;
    return { ...s, sel: c, rev: s.rev + 1 };
  }
  if (a.type === 'pass') return wrap(s, pass(m, now), now, { n: nextN(s), seat: g.turn, fb: { kind: 'pass' } }, null);
  if (a.type === 'answer') {
    if (!Number.isInteger(a.cell) || typeof a.text !== 'string' || a.text.length > 80) return s0;
    const picked = typeof a.pickedId === 'string' && /^Q\d{1,12}$/.test(a.pickedId) ? a.pickedId : null;
    const r = answer(m, world, a.cell, a.text, picked, now);
    if (r.fb.kind === 'invalid') return s0;
    const ev: XoxEvent = { n: nextN(s), seat: g.turn, fb: r.fb };
    // Belirsiz ad / kullanılmış futbolcu: sıra geçmez, yalnızca uyarı gösterilir
    if (r.fb.kind === 'ambiguous' || r.fb.kind === 'used') return { ...s, last: ev, rev: s.rev + 1 };
    return wrap(s, r.match, now, ev, null);
  }
  return s0;
}

export function restartXoxTimer(s: XoxNetState, now: number): XoxNetState {
  if (s.phase === 'over') return s;
  const ms = s.phase === 'result' ? XOX_RESULT_MS : s.match.settings.turnSec * 1000;
  const deadline = now + ms;
  return { ...s, deadline, match: { ...s.match, game: { ...s.match.game, deadline: s.phase === 'play' ? deadline : null } }, rev: s.rev + 1 };
}

export function shiftXoxDeadline(s: XoxNetState, ms: number): XoxNetState {
  if (s.phase === 'over') return s;
  const gd = s.match.game.deadline;
  return { ...s, deadline: s.deadline + ms, match: { ...s.match, game: { ...s.match.game, deadline: gd === null ? null : gd + ms } }, rev: s.rev + 1 };
}

/* ------------------------------ Doğrulama (ağdan gelen durum) ------------------------------ */

const NATION_SET = new Set(NATIONS.map((n) => n.name));
function validCat(c: unknown): c is XoxCat {
  const x = c as XoxCat;
  if (!x || typeof x !== 'object') return false;
  if (x.kind === 'team') return TEAM_BY_ID.has(x.id);
  if (x.kind === 'nation') return NATION_SET.has(x.name);
  if (x.kind === 'trophy') return (TROPHY_IDS as string[]).includes(x.id);
  if (x.kind === 'pos') return x.g === 'K' || x.g === 'D' || x.g === 'F';
  return false;
}
const isSeat = (v: unknown): v is Seat => v === 0 || v === 1;

export function validXoxState(v: unknown, world?: XoxWorld): v is XoxNetState {
  const s = v as XoxNetState;
  if (!s || typeof s !== 'object' || s.mode !== 'xox' || !['play', 'result', 'over'].includes(s.phase)) return false;
  if (!Array.isArray(s.names) || s.names.length !== 2 || typeof s.rev !== 'number' || typeof s.deadline !== 'number' || typeof s.round !== 'number') return false;
  if (!(s.sel === null || (Number.isInteger(s.sel) && s.sel >= 0 && s.sel <= 8))) return false;
  const m = s.match;
  if (!m || typeof m !== 'object' || !Array.isArray(m.score) || m.score.length !== 2 || !m.settings || !m.game) return false;
  const st = m.settings;
  if (!(['easy', 'normal', 'hard'] as Difficulty[]).includes(st.difficulty) || !(st.turnSec > 0) || !(st.target >= 1)) return false;
  const g = m.game;
  if (!isSeat(g.turn) || !isSeat(g.starter) || !Array.isArray(g.cells) || g.cells.length !== 9 || !Array.isArray(g.moves) || typeof g.idle !== 'number') return false;
  for (const c of g.cells) if (c !== null && !(c && isSeat(c.seat) && typeof c.playerId === 'string' && (!world || world.pool.byId.has(c.playerId)))) return false;
  const b = g.board;
  if (!b || !Array.isArray(b.rows) || !Array.isArray(b.cols) || b.rows.length !== 3 || b.cols.length !== 3 || !Array.isArray(b.answers)) return false;
  return [...b.rows, ...b.cols].every(validCat);
}

/* ------------------------------ Oturum ------------------------------ */

export function xoxGame(world: XoxWorld, settings: OnlineXoxSettings, rnd?: () => number): OnlineGame<XoxNetState, XoxIntent> {
  const st = cleanXoxSettings(settings);
  return {
    mode: 'xox',
    saveKey: SAVE_KEY,
    intentTypes: ['select', 'answer', 'pass'],
    start: (names, now) => newXoxState(world, names, st, now, rnd),
    reduce: (s, a) => reduceXox(s, a, world, rnd),
    restartTimer: (s, now) => restartXoxTimer(hydrate(world, s), now),
    shiftDeadline: shiftXoxDeadline,
    validate: (v): v is XoxNetState => validXoxState(v, world),
    publicView: stripAnswers,
  };
}

export interface OnlineXoxOptions extends OnlineSessionOptions {
  world: XoxWorld;
  /** Ev sahibinin seçtiği ayarlar (konukta kullanılmaz; ayarlar durumla gelir) */
  settings: OnlineXoxSettings;
  rnd?: () => number;
}

export class OnlineXoxSession extends OnlineSession<XoxNetState, XoxIntent> {
  readonly world: XoxWorld;
  constructor(opts: OnlineXoxOptions) {
    super(opts, xoxGame(opts.world, opts.settings, opts.rnd));
    this.world = opts.world;
  }
  /** Görüntülenecek durum: konukta cevap listeleri havuzdan tamamlanır */
  full(): XoxNetState { return hydrate(this.world, this.getState()); }
}
