/**
 * Saatli Bomba için oda kodlu / rastgele eşleşmeli çevrimiçi oyun.
 *
 * Düelloların ve X-O-X'in oda altyapısını aynen kullanır (src/lib/duel/online.ts → OnlineSession; Supabase tarafı
 * src/lib/duel/room.ts, oda modu 'bomba', SQL supabase/migrations/011_bomba_rooms.sql). Ev sahibi (1. koltuk) kriteri
 * seçer, cevapları havuza göre değerlendirir, satranç saatini işletir ve durumu yayınlar. Konuk yalnızca kendi cevabını
 * gönderir.
 *
 *  - Süre ev sahibi saatine göredir; oturum konuğun saat farkını düzeltir (iki ekranda bomba aynı anda patlar).
 *  - Cevabın sonucu (`last`) durumla birlikte iki ekrana aynı anda gelir.
 *  - Rakibin bağlantısı koparsa oturum oyunu duraklatır; dönünce bitiş anı geçen süre kadar kaydırılır (shiftDeadline).
 *
 * Yayında kriterin cevap listesi gönderilmez (büyük ve gereksiz, hem de cevapları açık etmesin): konuk kendi havuzundan
 * yeniden hesaplar. İki tarafın aynı veriyle oynadığını `bombaDataVersion` doğrular.
 */
import { NATIONS } from '../data/nations';
import { OnlineSession, type GameAction, type NetGameState, type OnlineGame, type OnlineSessionOptions } from './duel/online';
import { xoxDataVersion } from './xoxOnline';
import {
  BOMBA_BANK_MS, BOMBA_INC_MS, BOMBA_TARGET, BOMBA_NATIONS, BOMBA_TEAMS, MIN_KNOWN, answer, critKey, generateCrit, isMatchOver, matchWinner, newMatch, nextRound, tick, validCrit,
  type BombaFeedback, type BombaMatch, type BombaWorld, type Rng, type Seat,
} from './bomba';

const SAVE_KEY = 'fsg.bombaroom.v1';
/** Raund bitince sonraki kritere geçmeden önce sonuç ekranı (ikisi de "Sonraki raund" derse daha erken) */
export const BOMBA_RESULT_MS = 8_000;

export interface BombaEvent { n: number; seat: Seat; fb: Exclude<BombaFeedback, { kind: 'invalid' }> | { kind: 'timeout' } }

export interface BombaNetState extends NetGameState {
  mode: 'bomba';
  phase: 'play' | 'result' | 'over';
  match: BombaMatch;
  last: BombaEvent | null;
}

export type BombaIntent = { type: 'answer'; seat: Seat; text: string; pickedId: string | null };

/** Kural sürümü: kriter üretimi ya da süre değişirse artırılır (eski sürümle eşleşmesin) */
const RULES = `r2:${BOMBA_BANK_MS}:${BOMBA_INC_MS}:${BOMBA_TARGET}:${MIN_KNOWN}:${BOMBA_TEAMS}:${BOMBA_NATIONS}`;
export const bombaDataVersion = () => `bomba:${RULES}:${xoxDataVersion()}`;

const NATION_SET = new Set(NATIONS.map((n) => n.name));

function hydrate(world: BombaWorld, s: BombaNetState): BombaNetState {
  const r = s.match.round;
  if (r.answers.length) return s;
  return { ...s, match: { ...s.match, round: { ...r, answers: world.answers(r.crit) } } };
}

/** Yayın: cevap listesi çıkarılır (konuk kendisi hesaplar) */
export function stripBomba(s: BombaNetState): BombaNetState {
  return { ...s, match: { ...s.match, round: { ...s.match.round, answers: [] } } };
}

function wrap(prev: BombaNetState | null, m: BombaMatch, now: number, last: BombaEvent | null): BombaNetState {
  const over = isMatchOver(m);
  const phase: BombaNetState['phase'] = over ? 'over' : m.round.boom ? 'result' : 'play';
  const deadline = phase === 'over' ? now : phase === 'result' ? now + BOMBA_RESULT_MS : (m.round.deadline ?? now);
  return { mode: 'bomba', names: m.settings.names, round: m.number, phase, deadline, winner: over ? matchWinner(m) : null, forfeit: null, rev: (prev?.rev ?? 0) + 1, match: m, last };
}

const nextN = (s: BombaNetState) => (s.last?.n ?? 0) + 1;

export function newBombaState(world: BombaWorld, names: [string, string], now: number, rnd: Rng = Math.random): BombaNetState {
  const starter: Seat = rnd() < 0.5 ? 0 : 1;
  return wrap(null, newMatch(world, { names }, generateCrit(world, rnd), now, starter), now, null);
}

/** Kuralları uygular (yalnızca ev sahibinde çalışır). Geçersiz/erken niyetlerde aynı durumu döndürür. */
export function reduceBomba(s0: BombaNetState, a: GameAction<BombaIntent>, world: BombaWorld, rnd: Rng = Math.random): BombaNetState {
  if (s0.phase === 'over') return s0;
  const s = hydrate(world, s0);
  const m = s.match;
  const now = a.now;
  const newRound = () => wrap(s, nextRound(m, world, generateCrit(world, rnd, m.seen), now), now, s.last);

  if (a.type === 'tick') {
    if (now < s.deadline) return s0;
    if (s.phase === 'result') return newRound();
    const seat = m.round.turn;
    return wrap(s, tick({ ...m, round: { ...m.round, deadline: s.deadline } }, Math.max(now, s.deadline)), now, { n: nextN(s), seat, fb: { kind: 'timeout' } });
  }
  if (a.type === 'next') return s.phase === 'result' ? newRound() : s0;
  if (s.phase !== 'play' || a.type !== 'answer') return s0;
  if (a.seat !== m.round.turn) return s0; // sırası gelmeyen oyuncu cevap veremez
  if (typeof a.text !== 'string' || a.text.length > 80) return s0;
  const picked = typeof a.pickedId === 'string' && /^Q\d{1,12}$/.test(a.pickedId) ? a.pickedId : null;
  const r = answer({ ...m, round: { ...m.round, deadline: s.deadline } }, world, a.text, picked, now);
  if (r.fb.kind === 'invalid') return s0;
  const ev: BombaEvent = { n: nextN(s), seat: a.seat, fb: r.fb };
  // Belirsiz ad / söylenmiş futbolcu: süre akmaya devam eder, yalnızca uyarı
  if (r.fb.kind === 'ambiguous' || r.fb.kind === 'used') return { ...s, last: ev, rev: s.rev + 1 };
  return wrap(s, r.match, now, ev);
}

/** Ev sahibi sayfayı yenilediyse: aşamanın süresi baştan (oyundaysa sıradaki oyuncunun kayıtlı kalan süresiyle) */
export function restartBombaTimer(s: BombaNetState, now: number): BombaNetState {
  if (s.phase === 'over') return s;
  if (s.phase === 'result') return { ...s, deadline: now + BOMBA_RESULT_MS, rev: s.rev + 1 };
  const r = s.match.round;
  const deadline = now + Math.max(1000, r.bank[r.turn]);
  return { ...s, deadline, match: { ...s.match, round: { ...r, deadline } }, rev: s.rev + 1 };
}

export function shiftBombaDeadline(s: BombaNetState, ms: number): BombaNetState {
  if (s.phase === 'over') return s;
  const r = s.match.round;
  return { ...s, deadline: s.deadline + ms, match: { ...s.match, round: { ...r, deadline: r.deadline === null ? null : r.deadline + ms } }, rev: s.rev + 1 };
}

/* ------------------------------ Doğrulama (ağdan gelen durum) ------------------------------ */

const isSeat = (v: unknown): v is Seat => v === 0 || v === 1;

export function validBombaState(v: unknown, world?: BombaWorld): v is BombaNetState {
  const s = v as BombaNetState;
  if (!s || typeof s !== 'object' || s.mode !== 'bomba' || !['play', 'result', 'over'].includes(s.phase)) return false;
  if (!Array.isArray(s.names) || s.names.length !== 2 || typeof s.rev !== 'number' || typeof s.deadline !== 'number' || typeof s.round !== 'number') return false;
  const m = s.match;
  if (!m || typeof m !== 'object' || !Array.isArray(m.score) || m.score.length !== 2 || !Array.isArray(m.seen) || !m.round) return false;
  const r = m.round;
  if (!isSeat(r.turn) || !isSeat(r.starter) || !Array.isArray(r.chain) || !Array.isArray(r.bank) || r.bank.length !== 2 || !Array.isArray(r.answers)) return false;
  // Artırım yüzünden süre başlangıcı aşabilir: en fazla başlangıç + (zincirdeki cevap sayısı × artırım)
  const maxBank = BOMBA_BANK_MS + r.chain.length * BOMBA_INC_MS;
  if (!r.bank.every((x) => typeof x === 'number' && x >= 0 && x <= maxBank)) return false;
  for (const c of r.chain) if (!(c && isSeat(c.seat) && typeof c.playerId === 'string' && (!world || world.pool.byId.has(c.playerId)))) return false;
  if (r.boom !== null && !(r.boom && isSeat(r.boom.seat) && (r.boom.reason === 'wrong' || r.boom.reason === 'timeout'))) return false;
  return validCrit(r.crit, NATION_SET);
}

/* ------------------------------ Oturum ------------------------------ */

export function bombaGame(world: BombaWorld, rnd?: Rng): OnlineGame<BombaNetState, BombaIntent> {
  return {
    mode: 'bomba',
    saveKey: SAVE_KEY,
    intentTypes: ['answer'],
    start: (names, now) => newBombaState(world, names, now, rnd),
    reduce: (s, a) => reduceBomba(s, a, world, rnd),
    restartTimer: (s, now) => restartBombaTimer(hydrate(world, s), now),
    shiftDeadline: shiftBombaDeadline,
    validate: (v): v is BombaNetState => validBombaState(v, world),
    publicView: stripBomba,
  };
}

export interface OnlineBombaOptions extends OnlineSessionOptions {
  world: BombaWorld;
  rnd?: Rng;
}

export class OnlineBombaSession extends OnlineSession<BombaNetState, BombaIntent> {
  readonly world: BombaWorld;
  constructor(opts: OnlineBombaOptions) {
    super(opts, bombaGame(opts.world, opts.rnd));
    this.world = opts.world;
  }
  /** Görüntülenecek durum: konukta cevap listesi havuzdan tamamlanır */
  full(): BombaNetState { return hydrate(this.world, this.getState()); }
}

/** Kriter anahtarı (testler ve ekran için yeniden dışa aktarım) */
export { critKey };
