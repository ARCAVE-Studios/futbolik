/**
 * "Yakın Olan Kazanır" için oda kodlu çevrimiçi oturum.
 *
 * Düelloların oda altyapısını olduğu gibi kullanır (src/lib/duel/online.ts → OnlineSession; Supabase tarafı
 * src/lib/duel/room.ts, oda modu 'yakin'). Ev sahibi soruları seçer, süreleri işletir ve durumu yayınlar; konuk yalnızca
 * kendi tahminini gönderir. Yayında tahmin değerleri cevap açıklanana dek gizlenir (yalnızca "kilitledi" bilgisi gider).
 */
import type { Question } from '../../types';
import { OnlineSession, type OnlineGame, type OnlineSessionOptions } from '../duel/online';
import {
  QUIZ_DEFAULT_ROUNDS, hideGuesses, newQuiz, pickQuizIds, reduceQuiz, restartQuizTimer, shiftQuizDeadline, validQuizState,
  type QuizBank, type QuizIntent, type QuizState,
} from './engine';

const SAVE_KEY = 'fsg.quizroom.v1';

/** İki tarafın aynı soru bankasıyla oynadığını doğrulamak için kısa parmak izi (soru kimlikleri + cevaplar) */
export function quizBankVersion(questions: Question[]): string {
  let h = 2166136261;
  for (const q of questions) {
    const s = `${q.id}=${q.answer};`;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  }
  return `yakin:${questions.length}:${(h >>> 0).toString(36)}`;
}

export function quizGame(questions: Question[], rounds: number, rnd?: () => number): OnlineGame<QuizState, QuizIntent> {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const bank: QuizBank = (id) => byId.get(id);
  const n = Math.max(1, Math.min(rounds || QUIZ_DEFAULT_ROUNDS, questions.length));
  return {
    mode: 'yakin',
    saveKey: SAVE_KEY,
    intentTypes: ['guess', 'freeze'],
    start: (names, now) => newQuiz(names, pickQuizIds(questions, n, rnd), now),
    reduce: (s, a) => reduceQuiz(s, a, bank),
    restartTimer: restartQuizTimer,
    shiftDeadline: shiftQuizDeadline,
    // Bilinmeyen soru kimliği taşıyan durum (farklı sürüm) kabul edilmez
    validate: (v): v is QuizState => validQuizState(v) && v.qids.every((id) => byId.has(id)),
    publicView: hideGuesses,
  };
}

export interface OnlineQuizOptions extends OnlineSessionOptions {
  /** Yerleşik soru bankası (iki tarafta aynı olmalı) */
  questions: Question[];
  /** Ev sahibinin seçtiği soru sayısı (konukta kullanılmaz) */
  rounds: number;
  rnd?: () => number;
}

export class OnlineQuizSession extends OnlineSession<QuizState, QuizIntent> {
  private readonly byId: Map<string, Question>;
  constructor(opts: OnlineQuizOptions) {
    super(opts, quizGame(opts.questions, opts.rounds, opts.rnd));
    this.byId = new Map(opts.questions.map((q) => [q.id, q]));
  }
  question(id: string): Question | undefined { return this.byId.get(id); }
}
