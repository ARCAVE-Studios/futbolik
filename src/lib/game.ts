import type { Question, RoundResult, GameSettings, PlayerGuess } from '../types';
import { absError } from './number';

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function eligibleQuestions(bank: Question[], s: Pick<GameSettings, 'categories' | 'difficulties'>): Question[] {
  return bank.filter((q) => s.categories.includes(q.category) && s.difficulties.includes(q.difficulty));
}

/** Oyun için tekrarsız, rastgele soru listesi. */
export function pickQuestions(bank: Question[], s: GameSettings): Question[] {
  return shuffle(eligibleQuestions(bank, s)).slice(0, s.rounds);
}

/** Puan kuralları. */
export const POINTS_EXACT = 2;
export const POINTS_CLOSEST = 1;

/**
 * Raund puanlaması:
 * - Tam isabet (fark 0) yapan oyuncu 2 puan alır; ikisi de tam isabet yaparsa ikisi de 2 puan alır.
 * - Kimse tam isabet yapmadıysa, doğru cevaba daha yakın olan 1 puan alır.
 * - Biri tam isabet yaptıysa diğer oyuncu puan almaz (raundu tam isabet kazanır).
 * - Uzaklıklar eşitse (ve tam isabet yoksa) kimse puan almaz.
 */
export function roundPoints(e1: number, e2: number): [number, number] {
  const ex1 = e1 === 0, ex2 = e2 === 0;
  if (ex1 || ex2) return [ex1 ? POINTS_EXACT : 0, ex2 ? POINTS_EXACT : 0];
  if (e1 === e2) return [0, 0];
  return e1 < e2 ? [POINTS_CLOSEST, 0] : [0, POINTS_CLOSEST];
}

export function scoreRound(round: number, q: Question, g1: number, g2: number): RoundResult {
  const a: PlayerGuess = { value: g1, error: absError(g1, q.answer) };
  const b: PlayerGuess = { value: g2, error: absError(g2, q.answer) };
  const winner = a.error === b.error ? null : a.error < b.error ? 0 : 1;
  return { round, question: q, guesses: [a, b], winner, points: roundPoints(a.error, b.error) };
}

/** Toplam puan. Eski kayıtlarda `points` yoksa eski kural (kazanana 1) uygulanır. */
export function totals(results: RoundResult[]): [number, number] {
  return results.reduce<[number, number]>((acc, r) => {
    const p = r.points ?? (r.winner === null ? [0, 0] : r.winner === 0 ? [1, 0] : [0, 1]);
    acc[0] += p[0]; acc[1] += p[1];
    return acc;
  }, [0, 0]);
}

/** Doğruluk yüzdesi: 100 - göreli hata (%), 0'ın altına inmez. */
export function accuracy(guess: PlayerGuess, answer: number): number {
  if (answer === 0) return guess.error === 0 ? 100 : 0;
  return Math.max(0, 100 - (guess.error / Math.abs(answer)) * 100);
}

export interface PlayerStats { wins: number; exact: number; avgAccuracy: number; avgRelError: number; avgError: number }

export function playerStats(results: RoundResult[], p: 0 | 1): PlayerStats {
  const n = results.length || 1;
  let wins = 0, exact = 0, acc = 0, rel = 0, err = 0;
  for (const r of results) {
    const g = r.guesses[p];
    if (r.winner === p) wins++;
    if (g.error === 0) exact++;
    acc += accuracy(g, r.question.answer);
    rel += r.question.answer ? (g.error / Math.abs(r.question.answer)) * 100 : 0;
    err += g.error;
  }
  return { wins, exact, avgAccuracy: acc / n, avgRelError: rel / n, avgError: err / n };
}
