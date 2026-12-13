/**
 * "Yakın Olan Kazanır" çevrimiçi oyun motoru (saf fonksiyonlar; arayüzden ve ağdan bağımsız).
 *
 * Yerel oyundan farkı: iki oyuncu kendi cihazında AYNI ANDA tahmin eder (cihaz el değiştirmez). Puanlama aynıdır
 * (src/lib/game.ts → roundPoints): tam isabet 2, kimse tam bilemezse en yakın tahmin 1, eşit uzaklık 0.
 *
 *  - Her soruda QUIZ_GUESS_MS süre vardır. Süre dolduğunda tahmin girmemiş oyuncu "tahmin yok" sayılır: o raunttan
 *    puan alamaz, tahmin giren rakibi (tam isabet değilse) en yakın tahmin sayılır ve 1 puan alır.
 *  - İki oyuncu da tahminini kilitleyince süre beklenmeden cevap açıklanır.
 *  - Durum düz, JSON'a çevrilebilir bir nesnedir; soruların kendisi değil kimlikleri taşınır (iki taraf da aynı yerleşik
 *    soru bankasını kullanır, sürüm denetimi src/lib/quiz/online.ts içinde).
 *  - Zaman, eyleme eklenen `now` ile gelir; motor saat okumaz.
 */
import type { Question } from '../../types';
import { absError } from '../number';
import { roundPoints } from '../game';
import { applyFreeze, canFreeze, clearFreeze, validFreezeFields, type Freezable } from '../jokers';

export type Seat = 0 | 1;

export const QUIZ_GUESS_MS = 45_000;
/** Cevap ekranı bu kadar gösterilir, sonra kendiliğinden sonraki soruya geçilir (buton yok) */
export const QUIZ_RESULT_MS = 5_000;
export const QUIZ_ROUND_OPTIONS = [5, 10, 15] as const;
export const QUIZ_DEFAULT_ROUNDS = 10;

export interface QuizRound {
  round: number;
  qid: string;
  /** null = süre doldu, tahmin girilmedi */
  guesses: [number | null, number | null];
  points: [number, number];
  /** Daha yakın olan; berabere ya da kimse tahmin etmediyse null */
  winner: Seat | null;
}

export interface QuizState extends Freezable {
  mode: 'yakin';
  names: [string, string];
  scores: [number, number];
  /** 1'den başlar */
  round: number;
  phase: 'guess' | 'result' | 'over';
  qids: string[];
  deadline: number;
  /** Bu raunttaki tahminler (rakibe yayınlanırken açıklanana dek gizlenir: bkz. hideGuesses) */
  guesses: [number | null, number | null];
  /** Bu rauntta tahminini kilitleyenler (rakibe de gösterilir) */
  locked: [boolean, boolean];
  last: QuizRound | null;
  history: QuizRound[];
  winner: Seat | null;
  /** Maçı hükmen kaybeden (oyundan çıktı ya da bağlantısı süresinde dönmedi) */
  forfeit?: Seat | null;
  rev: number;
}

export type QuizIntent =
  | { type: 'guess'; seat: Seat; value: number }
  /** Süre Dondur jokeri: tahmin süresini 15 sn dondurur (oyuncu başına soru başına bir kez; kilitledikten sonra olmaz) */
  | { type: 'freeze'; seat: Seat }
  | { type: 'next' };
export type QuizAction = (QuizIntent | { type: 'tick' }) & { now: number };

/** Soru kimliğinden soruya (gerçek oyunda yerleşik banka) */
export type QuizBank = (id: string) => Question | undefined;

/** Tahmin olarak kabul edilen en büyük mutlak değer (bozuk/aşırı mesajlara karşı) */
const MAX_ABS = 1e15;

export function pickQuizIds(bank: Question[], rounds: number, rnd: () => number = Math.random): string[] {
  const a = bank.map((q) => q.id);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, rounds);
}

export function newQuiz(names: [string, string], qids: string[], now: number): QuizState {
  return {
    mode: 'yakin', names, scores: [0, 0], round: 1, phase: 'guess', qids, deadline: now + QUIZ_GUESS_MS,
    guesses: [null, null], locked: [false, false], last: null, history: [], winner: null, rev: 0,
  };
}

/** Uzaklık; tahmin yoksa sonsuz (her zaman en uzak) */
export const quizError = (guess: number | null, answer: number) => (guess === null ? Infinity : absError(guess, answer));

export function scoreQuizRound(round: number, qid: string, guesses: [number | null, number | null], q: Question | undefined): QuizRound {
  if (!q) return { round, qid, guesses, points: [0, 0], winner: null };
  const e0 = quizError(guesses[0], q.answer), e1 = quizError(guesses[1], q.answer);
  const winner: Seat | null = e0 === e1 ? null : e0 < e1 ? 0 : 1;
  return { round, qid, guesses, points: roundPoints(e0, e1), winner };
}

function endRound(s: QuizState, bank: QuizBank, now: number): QuizState {
  const qid = s.qids[s.round - 1];
  const res = scoreQuizRound(s.round, qid, s.guesses, bank(qid));
  const scores: [number, number] = [s.scores[0] + res.points[0], s.scores[1] + res.points[1]];
  return { ...clearFreeze(s), scores, phase: 'result', deadline: now + QUIZ_RESULT_MS, last: res, history: [...s.history, res], rev: s.rev + 1 };
}

export const quizWinner = (scores: [number, number]): Seat | null => (scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1);

export function reduceQuiz(s: QuizState, a: QuizAction, bank: QuizBank): QuizState {
  if (s.phase === 'over') return s;
  switch (a.type) {
    case 'guess': {
      if (s.phase !== 'guess' || a.now > s.deadline || (a.seat !== 0 && a.seat !== 1) || s.locked[a.seat]) return s;
      const v = a.value;
      if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > MAX_ABS) return s;
      const guesses: [number | null, number | null] = [...s.guesses];
      const locked: [boolean, boolean] = [...s.locked];
      guesses[a.seat] = v;
      locked[a.seat] = true;
      const next = { ...s, guesses, locked, rev: s.rev + 1 };
      return locked[0] && locked[1] ? endRound(next, bank, a.now) : next;
    }
    case 'freeze': {
      if (s.phase !== 'guess' || a.now > s.deadline || (a.seat !== 0 && a.seat !== 1) || s.locked[a.seat] || !canFreeze(s, a.seat)) return s;
      return applyFreeze(s, a.seat, a.now);
    }
    case 'next': {
      if (s.phase !== 'result') return s;
      if (s.round >= s.qids.length) return { ...s, phase: 'over', winner: quizWinner(s.scores), rev: s.rev + 1 };
      return { ...clearFreeze(s), round: s.round + 1, phase: 'guess', deadline: a.now + QUIZ_GUESS_MS, guesses: [null, null], locked: [false, false], rev: s.rev + 1 };
    }
    case 'tick': {
      if (a.now < s.deadline) return s;
      if (s.phase === 'guess') return endRound(s, bank, a.now);
      if (s.phase === 'result') return reduceQuiz(s, { type: 'next', now: a.now }, bank);
      return s;
    }
  }
  return s;
}

/** Rakibe gönderilen görünüm: tahmin aşamasında değerler gizlenir, yalnızca kimin kilitlediği görünür. */
export function hideGuesses(s: QuizState): QuizState {
  if (s.phase !== 'guess' || (s.guesses[0] === null && s.guesses[1] === null)) return s;
  return { ...s, guesses: [null, null] };
}

export function shiftQuizDeadline(s: QuizState, ms: number): QuizState {
  if (ms <= 0 || s.phase === 'over') return s;
  return { ...s, deadline: s.deadline + ms, frozenUntil: s.frozenUntil === undefined ? undefined : s.frozenUntil + ms, rev: s.rev + 1 };
}

/**
 * Kayıttan ya da konuğun elindeki son durumdan geri yüklerken geçerli aşamanın süresini baştan başlatır.
 * Konuğun elindeki durumda tahminler gizli olduğundan değeri bilinmeyen kilitler açılır (o oyuncu yeniden tahmin eder).
 */
export function restartQuizTimer(s: QuizState, now: number): QuizState {
  if (s.phase === 'over') return s;
  const locked: [boolean, boolean] = [s.guesses[0] !== null, s.guesses[1] !== null];
  return { ...s, frozenUntil: undefined, locked: s.phase === 'guess' ? locked : s.locked, deadline: now + (s.phase === 'guess' ? QUIZ_GUESS_MS : QUIZ_RESULT_MS), rev: s.rev + 1 };
}

const isNumOrNull = (x: unknown) => x === null || (typeof x === 'number' && Number.isFinite(x));
const isPair = (x: unknown, f: (v: unknown) => boolean) => Array.isArray(x) && x.length === 2 && f(x[0]) && f(x[1]);

/** Ağdan gelen durumun biçim denetimi */
export function validQuizState(v: unknown): v is QuizState {
  const x = v as QuizState;
  return !!x && typeof x === 'object' && x.mode === 'yakin' && isPair(x.names, (n) => typeof n === 'string')
    && isPair(x.scores, (n) => typeof n === 'number') && typeof x.round === 'number' && typeof x.deadline === 'number' && typeof x.rev === 'number'
    && ['guess', 'result', 'over'].includes(x.phase) && Array.isArray(x.qids) && x.qids.length > 0 && x.qids.every((q) => typeof q === 'string')
    && x.round >= 1 && x.round <= x.qids.length && isPair(x.guesses, isNumOrNull) && isPair(x.locked, (b) => typeof b === 'boolean') && Array.isArray(x.history) && validFreezeFields(x);
}
