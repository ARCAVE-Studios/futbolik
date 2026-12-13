/**
 * 2 kişilik düello modlarının oyun motoru (arayüzden ve ağdan bağımsız, saf fonksiyonlar).
 *
 * Modlar:
 *  - 'teams'   → "2 Takım, 1 Futbolcu": iki oyuncu sırayla birer takım seçer; iki takımda da forma giymiş futbolcu aranır.
 *  - 'teamNat' → "1 Takım, 1 Milliyet, 1 Futbolcu": biri takım, diğeri milliyet seçer; o takımda oynamış o milliyetten futbolcu aranır.
 *
 * Tasarım:
 *  - Durum (DuelState) düz, JSON'a çevrilebilir bir nesnedir. İleride çevrimiçi oyunda tek bir "ev sahibi" (sunucu ya da
 *    oyunculardan biri) bu durumu tutar, oyunculardan gelen niyetleri (DuelIntent) `reduce` ile uygular ve yeni durumu
 *    iki tarafa yayınlar. Yerel test modunda aynı işi src/lib/duel/local.ts yapar.
 *  - Zaman, eyleme eklenen `now` (ms) ile gelir; motor saat okumaz. Bu yüzden sayaçlar iki ekranda aynı bitiş anını
 *    (deadline) gösterir ve testlerde zaman elle ilerletilebilir.
 *  - Takım/milliyet seçeneklerinin hangilerinin geçerli olduğu ve doğru cevapların listesi motorun dışında, `DuelWorld`
 *    üzerinden sorulur (gerçek oyunda futbolcu havuzu: src/lib/duel/world.ts).
 */

import { applyFreeze, canFreeze, clearFreeze, type Freezable } from '../jokers';

export type DuelMode = 'teams' | 'teamNat';
export type Seat = 0 | 1;
export type PickKind = 'team' | 'nat';

export const PICK_MS = 10_000;
export const GUESS_MS = 30_000;
export const RESULT_MS = 6_000;
export const TARGET_SCORE = 3;
/** Bir oyunun sonsuza dek sürmemesi için üst sınır: bu kadar raund üst üste kimse bilemezse oyun berabere biter. */
export const MAX_ROUNDS = 40;

export const MODE_TITLE: Record<DuelMode, string> = {
  teams: '2 Takım, 1 Futbolcu',
  teamNat: '1 Takım, 1 Milliyet, 1 Futbolcu',
};

export interface Pick { kind: PickKind; value: string; by: Seat; auto: boolean }
export interface PickTurn { seat: Seat; kind: PickKind }

export type GuessVerdict =
  | { kind: 'empty' }
  | { kind: 'correct'; playerId: string; name: string }
  | { kind: 'wrong'; shown: string; playerId?: string; unknown?: boolean }
  | { kind: 'ambiguous'; shown: string };

export interface GuessRec { seat: Seat; text: string; at: number; verdict: GuessVerdict }

export interface RoundResult {
  round: number;
  picks: Pick[];
  winner: Seat | null;
  reason: 'correct' | 'timeout';
  answerId?: string;
  answerName?: string;
  /** Bu raunt için doğru sayılacak futbolcu sayısı */
  answerCount: number;
  /** Raunt sonunda gösterilen örnek doğru cevaplar (en tanınmış birkaç futbolcu) */
  examples: string[];
}

export interface DuelState extends Freezable {
  mode: DuelMode;
  names: [string, string];
  scores: [number, number];
  round: number;
  phase: 'pick' | 'guess' | 'result' | 'over';
  /** Bu raunttaki seçimler */
  picks: Pick[];
  /** Bu rauntta sırası gelmemiş seçimler (ilki şu an seçim yapan) */
  queue: PickTurn[];
  /** Geçerli aşamanın bittiği an (ms) */
  deadline: number;
  /** Bu raunttaki tahminler (iki oyuncu ayrı ayrı) */
  guesses: GuessRec[];
  answerCount: number;
  last: RoundResult | null;
  history: RoundResult[];
  /** Kazanan; berabere bittiyse null */
  winner: Seat | null;
  /** Çevrimiçi maçta hükmen biten maçı kaybeden (oyundan çıktı ya da bağlantısı dönmedi) */
  forfeit?: Seat | null;
  /** Otomatik seçim için tekrarlanabilir rastgelelik */
  seed: number;
  /** Her durum değişikliğinde artar; çevrimiçi yayında eski durumları elemek için */
  rev: number;
}

/** Oyuncu niyetleri: çevrimiçi sürümde ağdan gelen mesajlar da bunlardır. */
export type DuelIntent =
  | { type: 'pick'; seat: Seat; value: string }
  | { type: 'guess'; seat: Seat; text: string; pickedId?: string | null }
  /** Süre Dondur jokeri: tahmin süresini 15 sn dondurur (oyuncu başına raunt başına bir kez) */
  | { type: 'freeze'; seat: Seat }
  | { type: 'next' };

export type DuelAction = (DuelIntent | { type: 'tick' }) & { now: number };

export interface DuelWorld {
  /** Seçim sırası gelen oyuncunun seçebileceği değerler (önceki seçimlerle en az bir ortak futbolcu verenler). */
  options(kind: PickKind, picks: Pick[]): string[];
  /** Seçimlere uyan bütün futbolcuların kimlikleri */
  answers(picks: Pick[]): string[];
  judge(text: string, pickedId: string | null | undefined, answers: string[]): GuessVerdict;
  /** Örnek doğru cevaplar (tanınırlık sırasıyla) */
  examples(answers: string[], n: number): string[];
}

/* ------------------------------ Sıra sistemi ------------------------------ */

/**
 * Raunt başına seçim sırası.
 *  - 'teams': 1. raunt 1. oyuncu önce seçer, 2. raunt 2. oyuncu önce seçer… (ikisi de her rauntta birer takım seçer)
 *  - 'teamNat': 1. raunt 1. oyuncu takım / 2. oyuncu milliyet, 2. raunt tersi… Takım önce seçilir; milliyet listesi
 *    seçilen takımda oynamış futbolcuların ülkelerine göre daraltılır.
 * Her iki modda da her oyuncu her rauntta tam bir seçim yapar; görevler raunttan raunda yer değiştirir.
 */
export function pickOrder(mode: DuelMode, round: number): PickTurn[] {
  const a: Seat = (round - 1) % 2 === 0 ? 0 : 1;
  const b: Seat = a === 0 ? 1 : 0;
  return mode === 'teams' ? [{ seat: a, kind: 'team' }, { seat: b, kind: 'team' }] : [{ seat: a, kind: 'team' }, { seat: b, kind: 'nat' }];
}

/* ------------------------------ Yardımcılar ------------------------------ */

function rand(seed: number): [number, number] {
  // mulberry32
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [r, (seed + 0x6d2b79f5) | 0];
}

function startRound(s: DuelState, round: number, now: number): DuelState {
  return { ...clearFreeze(s), round, phase: 'pick', picks: [], queue: pickOrder(s.mode, round), deadline: now + PICK_MS, guesses: [], answerCount: 0, rev: s.rev + 1 };
}

export function newDuel(mode: DuelMode, names: [string, string], now: number, seed = (now % 2147483647) | 0): DuelState {
  const base: DuelState = {
    mode, names, scores: [0, 0], round: 0, phase: 'pick', picks: [], queue: [], deadline: now, guesses: [], answerCount: 0,
    last: null, history: [], winner: null, seed, rev: 0,
  };
  return startRound(base, 1, now);
}

function applyPick(s: DuelState, w: DuelWorld, value: string, auto: boolean, now: number): DuelState {
  const turn = s.queue[0];
  const picks = [...s.picks, { kind: turn.kind, value, by: turn.seat, auto }];
  const queue = s.queue.slice(1);
  if (queue.length) return { ...s, picks, queue, deadline: now + PICK_MS, rev: s.rev + 1 };
  const answers = w.answers(picks);
  return { ...clearFreeze(s), picks, queue, phase: 'guess', deadline: now + GUESS_MS, guesses: [], answerCount: answers.length, rev: s.rev + 1 };
}

function endRound(s: DuelState, w: DuelWorld, winner: Seat | null, now: number, answer?: { id: string; name: string }): DuelState {
  const answers = w.answers(s.picks);
  const res: RoundResult = {
    round: s.round, picks: s.picks, winner, reason: winner === null ? 'timeout' : 'correct',
    answerId: answer?.id, answerName: answer?.name, answerCount: answers.length,
    examples: w.examples(answer ? answers.filter((id) => id !== answer.id) : answers, 5),
  };
  const scores: [number, number] = [...s.scores];
  if (winner !== null) scores[winner] += 1;
  const over = scores[0] >= TARGET_SCORE || scores[1] >= TARGET_SCORE || s.round >= MAX_ROUNDS;
  return {
    ...clearFreeze(s), scores, last: res, history: [...s.history, res], phase: 'result', deadline: now + RESULT_MS, rev: s.rev + 1,
    winner: over ? (scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1) : null,
  };
}

/** Oyun bitti mi? (son raunt sonucu gösterilirken de true döner) */
export const isDecided = (s: DuelState) => s.scores[0] >= TARGET_SCORE || s.scores[1] >= TARGET_SCORE || (s.phase !== 'pick' && s.phase !== 'guess' && s.round >= MAX_ROUNDS);

/* ------------------------------ İndirgeyici ------------------------------ */

export function reduce(s: DuelState, a: DuelAction, w: DuelWorld): DuelState {
  if (s.phase === 'over') return s;
  switch (a.type) {
    case 'pick': {
      if (s.phase !== 'pick') return s;
      const turn = s.queue[0];
      if (!turn || turn.seat !== a.seat || a.now > s.deadline) return s;
      if (!w.options(turn.kind, s.picks).includes(a.value)) return s;
      return applyPick(s, w, a.value, false, a.now);
    }
    case 'guess': {
      if (s.phase !== 'guess' || a.now > s.deadline) return s;
      const answers = w.answers(s.picks);
      const verdict = w.judge(a.text, a.pickedId, answers);
      if (verdict.kind === 'empty') return s;
      const rec: GuessRec = { seat: a.seat, text: a.text.trim(), at: a.now, verdict };
      const next = { ...s, guesses: [...s.guesses, rec], rev: s.rev + 1 };
      if (verdict.kind === 'correct') return endRound(next, w, a.seat, a.now, { id: verdict.playerId, name: verdict.name });
      return next;
    }
    case 'freeze': {
      if (s.phase !== 'guess' || a.now > s.deadline || (a.seat !== 0 && a.seat !== 1) || !canFreeze(s, a.seat)) return s;
      return applyFreeze(s, a.seat, a.now);
    }
    case 'next': {
      if (s.phase !== 'result') return s;
      if (isDecided(s)) return { ...s, phase: 'over', rev: s.rev + 1 };
      return startRound(s, s.round + 1, a.now);
    }
    case 'tick': {
      if (a.now < s.deadline) return s;
      if (s.phase === 'pick') {
        // Süre doldu: sistem, sırası gelen oyuncu adına geçerli seçeneklerden rastgele birini seçer.
        const opts = w.options(s.queue[0].kind, s.picks);
        if (!opts.length) return s;
        const [r, seed] = rand(s.seed);
        return applyPick({ ...s, seed }, w, opts[Math.floor(r * opts.length)], true, a.now);
      }
      if (s.phase === 'guess') return endRound(s, w, null, a.now);
      if (s.phase === 'result') return reduce(s, { type: 'next', now: a.now }, w);
      return s;
    }
  }
}

/** Kalan süre (saniye, yukarı yuvarlanmış) */
export const secondsLeft = (s: DuelState, now: number) => Math.max(0, Math.ceil((s.deadline - now) / 1000));

/* ------------------------------ Çevrimiçi oyun için yardımcılar ------------------------------ */

/** Duraklatmadan sonra (rakip bağlantısı koptuğunda geçen süre kadar) geçerli aşamanın bitiş anını ileri kaydırır. */
export function shiftDeadline(s: DuelState, ms: number): DuelState {
  if (ms <= 0 || s.phase === 'over') return s;
  return { ...s, deadline: s.deadline + ms, frozenUntil: s.frozenUntil === undefined ? undefined : s.frozenUntil + ms, rev: s.rev + 1 };
}

/** Kaydedilmiş bir oyun geri yüklenirken geçerli aşamanın süresini baştan başlatır (donma biter, kullanılan jokerler sayılı kalır). */
export function restartTimer(s: DuelState, now: number): DuelState {
  if (s.phase === 'over') return s;
  const total = s.phase === 'pick' ? PICK_MS : s.phase === 'guess' ? GUESS_MS : RESULT_MS;
  return { ...s, deadline: now + total, frozenUntil: undefined, rev: s.rev + 1 };
}
