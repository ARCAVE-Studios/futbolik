import { describe, it, expect } from 'vitest';
import { newDuel, reduce, pickOrder, GUESS_MS, PICK_MS, RESULT_MS, TARGET_SCORE, type DuelState, type DuelWorld, type Pick } from '../src/lib/duel/engine';
import { LocalDuelSession } from '../src/lib/duel/local';

/* ------------------------------ Sahte dünya: motoru veri tabanından bağımsız sınamak için ------------------------------ */
// A takımı: x, y · B takımı: y, z · C takımı: z · milliyet TR: x, z
const SETS: Record<string, string[]> = { A: ['x', 'y'], B: ['y', 'z'], C: ['z'], TR: ['x', 'z'] };
const fake: DuelWorld = {
  answers: (picks) => picks.map((p) => SETS[p.value]).reduce((a, b) => a.filter((x) => b.includes(x))),
  options(kind, picks) {
    const all = kind === 'team' ? ['A', 'B', 'C'] : ['TR'];
    return all.filter((v) => !picks.some((p) => p.value === v) && this.answers([...picks, { kind, value: v, by: 0, auto: false }]).length > 0);
  },
  judge: (text, _id, answers) => (!text.trim() ? { kind: 'empty' } : answers.includes(text.trim()) ? { kind: 'correct', playerId: text.trim(), name: text.trim().toUpperCase() } : { kind: 'wrong', shown: text.trim() }),
  examples: (a, n) => a.slice(0, n),
};

const T0 = 1_000_000;
const pick = (s: DuelState, seat: 0 | 1, value: string, now: number) => reduce(s, { type: 'pick', seat, value, now }, fake);
const guess = (s: DuelState, seat: 0 | 1, text: string, now: number) => reduce(s, { type: 'guess', seat, text, now }, fake);
const tick = (s: DuelState, now: number) => reduce(s, { type: 'tick', now }, fake);

describe('düello motoru – sıra sistemi', () => {
  it('2 Takım modunda ilk seçen oyuncu raunttan raunda değişir', () => {
    expect(pickOrder('teams', 1)).toEqual([{ seat: 0, kind: 'team' }, { seat: 1, kind: 'team' }]);
    expect(pickOrder('teams', 2)).toEqual([{ seat: 1, kind: 'team' }, { seat: 0, kind: 'team' }]);
  });
  it('Takım+Milliyet modunda görevler her raunt yer değiştirir ve eşit dağılır', () => {
    const count = [{ team: 0, nat: 0 }, { team: 0, nat: 0 }];
    for (let r = 1; r <= 6; r++) for (const t of pickOrder('teamNat', r)) count[t.seat][t.kind]++;
    expect(count).toEqual([{ team: 3, nat: 3 }, { team: 3, nat: 3 }]);
    expect(pickOrder('teamNat', 1).map((t) => `${t.seat}${t.kind}`)).toEqual(['0team', '1nat']);
    expect(pickOrder('teamNat', 2).map((t) => `${t.seat}${t.kind}`)).toEqual(['1team', '0nat']);
  });
});

describe('düello motoru – raunt akışı', () => {
  it('sırası olmayan oyuncu seçim yapamaz; geçersiz (ortak futbolcusu olmayan) seçim reddedilir', () => {
    let s = newDuel('teams', ['Ali', 'Ece'], T0);
    expect(pick(s, 1, 'A', T0 + 10)).toBe(s);
    s = pick(s, 0, 'A', T0 + 10);
    expect(s.picks).toHaveLength(1);
    expect(s.queue[0].seat).toBe(1);
    expect(pick(s, 1, 'C', T0 + 20)).toBe(s); // A ile C'nin ortak futbolcusu yok
    expect(pick(s, 1, 'A', T0 + 20)).toBe(s); // aynı takım
    s = pick(s, 1, 'B', T0 + 20);
    expect(s.phase).toBe('guess');
    expect(s.deadline).toBe(T0 + 20 + GUESS_MS);
    expect(s.answerCount).toBe(1);
  });

  it('yanlış cevap puan getirmez, doğruyu ilk yazan 1 puan alır', () => {
    let s = newDuel('teams', ['Ali', 'Ece'], T0);
    s = pick(pick(s, 0, 'A', T0 + 1), 1, 'B', T0 + 2);
    s = guess(s, 0, 'x', T0 + 100);
    expect(s.phase).toBe('guess');
    expect(s.scores).toEqual([0, 0]);
    expect(s.guesses).toHaveLength(1);
    s = guess(s, 1, 'y', T0 + 200);
    expect(s.phase).toBe('result');
    expect(s.scores).toEqual([0, 1]);
    expect(s.last?.winner).toBe(1);
    expect(s.last?.answerName).toBe('Y');
    // Raunt bittikten sonra gelen cevap sayılmaz
    expect(guess(s, 0, 'y', T0 + 300)).toBe(s);
  });

  it('30 saniyede kimse bilemezse puan verilmez ve yeni raunt başlar', () => {
    let s = newDuel('teams', ['Ali', 'Ece'], T0);
    s = pick(pick(s, 0, 'A', T0 + 1), 1, 'B', T0 + 2);
    expect(tick(s, T0 + 2 + GUESS_MS - 1)).toBe(s);
    s = tick(s, T0 + 2 + GUESS_MS);
    expect(s.phase).toBe('result');
    expect(s.last).toMatchObject({ winner: null, reason: 'timeout', examples: ['y'] });
    expect(s.scores).toEqual([0, 0]);
    // süre dolduktan sonraki cevap kabul edilmez
    expect(guess({ ...s, phase: 'guess' }, 0, 'y', s.deadline + 1).phase).toBe('guess');
    s = tick(s, s.deadline);
    expect(s.phase).toBe('pick');
    expect(s.round).toBe(2);
    expect(s.queue[0].seat).toBe(1);
    expect(s.picks).toEqual([]);
  });

  it('seçim süresi (10 sn) dolarsa geçerli seçeneklerden biri otomatik seçilir', () => {
    let s = newDuel('teams', ['Ali', 'Ece'], T0);
    s = tick(s, T0 + PICK_MS);
    expect(s.picks).toHaveLength(1);
    expect(s.picks[0]).toMatchObject({ by: 0, auto: true });
    const first = s.picks[0].value;
    s = tick(s, s.deadline);
    expect(s.phase).toBe('guess');
    expect(s.picks[1].value).not.toBe(first);
    expect(fake.answers(s.picks).length).toBeGreaterThan(0);
  });

  it('ilk 3 puana ulaşan kazanır; oyun bitince durum değişmez', () => {
    let s = newDuel('teams', ['Ali', 'Ece'], T0);
    let now = T0;
    for (let r = 1; r <= TARGET_SCORE; r++) {
      const [a, b] = s.queue.map((q) => q.seat);
      s = pick(s, a, 'A', ++now);
      s = pick(s, b, 'B', ++now);
      s = guess(s, 0, 'y', ++now);
      expect(s.scores[0]).toBe(r);
      s = reduce(s, { type: 'next', now: ++now }, fake);
    }
    expect(s.phase).toBe('over');
    expect(s.winner).toBe(0);
    expect(s.history).toHaveLength(TARGET_SCORE);
    expect(tick(s, now + RESULT_MS * 10)).toBe(s);
  });

  it('Takım+Milliyet: milliyet listesi takıma göre daralır ve kesişim aranır', () => {
    let s = newDuel('teamNat', ['Ali', 'Ece'], T0);
    expect(s.queue[0]).toEqual({ seat: 0, kind: 'team' });
    s = pick(s, 0, 'A', T0 + 1);
    expect(s.queue[0]).toEqual({ seat: 1, kind: 'nat' });
    s = pick(s, 1, 'TR', T0 + 2);
    expect(s.phase).toBe('guess');
    expect(fake.answers(s.picks as Pick[])).toEqual(['x']);
    expect(guess(s, 1, 'y', T0 + 3).phase).toBe('guess');
    expect(guess(s, 1, 'x', T0 + 4).scores).toEqual([0, 1]);
  });

  it('durum JSON ile taşınabilir (çevrimiçi yayına hazır)', () => {
    let s = newDuel('teamNat', ['Ali', 'Ece'], T0);
    s = pick(s, 0, 'A', T0 + 1);
    const copy = JSON.parse(JSON.stringify(s)) as DuelState;
    expect(pick(copy, 1, 'TR', T0 + 2)).toEqual(pick(s, 1, 'TR', T0 + 2));
  });
});

describe('yerel oturum', () => {
  it('iki koltuk aynı oturumda; abone olan ekranlar aynı durumu görür', () => {
    let now = T0;
    const sess = new LocalDuelSession('teams', ['Ali', 'Ece'], fake, () => now, false);
    const seen: number[] = [];
    const seen2: number[] = [];
    sess.subscribe((s) => seen.push(s.rev));
    sess.subscribe((s) => seen2.push(s.rev));
    expect(sess.seats).toEqual([0, 1]);
    sess.send({ type: 'pick', seat: 0, value: 'A' });
    sess.send({ type: 'pick', seat: 1, value: 'B' });
    now += 5000;
    sess.send({ type: 'guess', seat: 0, text: 'y' });
    expect(sess.getState().scores).toEqual([1, 0]);
    expect(seen).toEqual(seen2);
    now += RESULT_MS;
    sess.tick();
    expect(sess.getState().round).toBe(2);
    sess.dispose();
  });
});
