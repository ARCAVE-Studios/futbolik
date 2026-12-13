import { describe, it, expect, beforeEach } from 'vitest';
import {
  FREEZE_MS, WELCOME_JOKERS, applyFreeze, claimGuestDaily, frozenLeft, loadGuestJokers, parseServerJokers, saveGuestJokers, spendGuest, timeLeft, welcomeGuest,
} from '../src/lib/jokers';
import { GUESS_MS, newDuel, reduce, restartTimer, shiftDeadline, type DuelState, type DuelWorld } from '../src/lib/duel/engine';
import { QUIZ_GUESS_MS, newQuiz, reduceQuiz, validQuizState } from '../src/lib/quiz/engine';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(), key: () => null, length: 0,
  } as Storage;
});

describe('joker envanteri (bu cihaz)', () => {
  it('yeni oyuncuya her jokerden 10 adet bir kez verilir', () => {
    const g = welcomeGuest(loadGuestJokers());
    expect(g.counts).toEqual({ freeze: WELCOME_JOKERS, letter: WELCOME_JOKERS });
    saveGuestJokers(g);
    const again = loadGuestJokers();
    expect(welcomeGuest(again)).toBe(again);
  });
  it('günlük joker günde bir kez alınır ve birikir', () => {
    let g = welcomeGuest(loadGuestJokers());
    g = claimGuestDaily(g, 'freeze', '2026-12-13')!;
    expect(g.counts.freeze).toBe(11);
    expect(claimGuestDaily(g, 'letter', '2026-12-13')).toBeNull();
    g = claimGuestDaily(g, 'letter', '2026-12-14')!;
    expect(g.counts).toEqual({ freeze: 11, letter: 11 });
  });
  it('elde yoksa harcanamaz', () => {
    let g = loadGuestJokers();
    expect(spendGuest(g, 'letter')).toBeNull();
    g = welcomeGuest(g);
    for (let i = 0; i < WELCOME_JOKERS; i++) g = spendGuest(g, 'letter')!;
    expect(g.counts.letter).toBe(0);
    expect(spendGuest(g, 'letter')).toBeNull();
  });
  it('bozuk kayıt ve sunucu yanıtı temizlenir', () => {
    mem.set('fsg.jokers.v1', JSON.stringify({ v: 1, counts: { freeze: -4, letter: '7' }, daily: 5, welcomed: 1 }));
    expect(loadGuestJokers()).toEqual({ v: 1, counts: { freeze: 0, letter: 7 }, daily: null, welcomed: true });
    expect(parseServerJokers({ freeze: 12, letter: 3.7, daily_on: '2026-12-13', granted: true })).toEqual({ counts: { freeze: 12, letter: 3 }, daily: '2026-12-13', welcomed: true });
    expect(parseServerJokers({ freeze: 1 })).toBeNull();
    expect(parseServerJokers(null)).toBeNull();
  });
});

describe('Süre Dondur', () => {
  it('sayaç 15 sn donar, sonra kaldığı yerden sürer', () => {
    const s = applyFreeze({ deadline: 30_000, rev: 0 }, 0, 10_000);
    expect(s.deadline).toBe(30_000 + FREEZE_MS);
    expect(timeLeft(s, 10_000)).toBe(20_000);
    expect(timeLeft(s, 24_000)).toBe(20_000);
    expect(frozenLeft(s, 24_000)).toBe(1_000);
    expect(timeLeft(s, 25_000)).toBe(20_000);
    expect(timeLeft(s, 30_000)).toBe(15_000);
  });
  it('iki oyuncu üst üste dondurursa donma uzar', () => {
    let s = applyFreeze({ deadline: 30_000, rev: 0 }, 0, 10_000);
    s = applyFreeze(s, 1, 12_000);
    expect(s.frozenUntil).toBe(10_000 + 2 * FREEZE_MS);
    expect(timeLeft(s, 39_000)).toBe(20_000);
    expect(s.freezes).toEqual([1, 1]);
  });
});

const fake: DuelWorld = {
  answers: () => ['x'],
  options: (kind) => (kind === 'team' ? ['A', 'B'] : ['TR']),
  judge: (t, _i, a) => (!t.trim() ? { kind: 'empty' } : a.includes(t) ? { kind: 'correct', playerId: t, name: t } : { kind: 'wrong', shown: t }),
  examples: (a, n) => a.slice(0, n),
};

describe('düello motorunda Süre Dondur', () => {
  const toGuess = (): DuelState => {
    let s = newDuel('teams', ['A', 'B'], 0);
    s = reduce(s, { type: 'pick', seat: 0, value: 'A', now: 1 }, fake);
    return reduce(s, { type: 'pick', seat: 1, value: 'B', now: 2 }, fake);
  };
  it('yalnızca tahmin aşamasında, oyuncu başına raunt başına bir kez', () => {
    const p = newDuel('teams', ['A', 'B'], 0);
    expect(reduce(p, { type: 'freeze', seat: 0, now: 1 }, fake)).toBe(p);
    let s = toGuess();
    expect(s.phase).toBe('guess');
    s = reduce(s, { type: 'freeze', seat: 0, now: 1000 }, fake);
    expect(s.deadline).toBe(2 + GUESS_MS + FREEZE_MS);
    expect(reduce(s, { type: 'freeze', seat: 0, now: 2000 }, fake)).toBe(s);
    // Donukken süre dolmaz
    expect(reduce(s, { type: 'tick', now: 2 + GUESS_MS }, fake).phase).toBe('guess');
    expect(reduce(s, { type: 'tick', now: 2 + GUESS_MS + FREEZE_MS }, fake).phase).toBe('result');
    // Raunt bitince dondurma bilgisi sıfırlanır
    const r = reduce(s, { type: 'guess', seat: 1, text: 'x', now: 3000 }, fake);
    expect(r.phase).toBe('result');
    expect(r.freezes).toBeUndefined();
    expect(r.frozenUntil).toBeUndefined();
  });
  it('duraklatma donma anını da kaydırır; yeniden başlatma donmayı bitirir', () => {
    const s = reduce(toGuess(), { type: 'freeze', seat: 1, now: 1000 }, fake);
    expect(shiftDeadline(s, 5000).frozenUntil).toBe(s.frozenUntil! + 5000);
    const r = restartTimer(s, 50_000);
    expect(r.frozenUntil).toBeUndefined();
    expect(r.freezes).toEqual([0, 1]);
  });
});

describe('online Yakın Olan Kazanır motorunda Süre Dondur', () => {
  const bank = () => ({ id: 'a', answer: 100 } as never);
  it('kilitledikten sonra dondurulamaz; sonraki soruda sıfırlanır', () => {
    let s = newQuiz(['A', 'B'], ['a', 'b'], 0);
    s = reduceQuiz(s, { type: 'guess', seat: 0, value: 5, now: 10 }, bank);
    expect(reduceQuiz(s, { type: 'freeze', seat: 0, now: 20 }, bank)).toBe(s);
    s = reduceQuiz(s, { type: 'freeze', seat: 1, now: 20 }, bank);
    expect(s.deadline).toBe(QUIZ_GUESS_MS + FREEZE_MS);
    expect(validQuizState(s)).toBe(true);
    expect(validQuizState({ ...s, freezes: 'x' })).toBe(false);
    s = reduceQuiz(s, { type: 'tick', now: s.deadline }, bank);
    expect(s.phase).toBe('result');
    s = reduceQuiz(s, { type: 'tick', now: s.deadline }, bank);
    expect(s.phase).toBe('guess');
    expect(s.freezes).toBeUndefined();
  });
});
