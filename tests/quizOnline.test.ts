import { describe, it, expect } from 'vitest';
import type { Question } from '../src/types';
import { RECONNECT_MS, type NetMsg, type DuelTransport, type LinkStatus } from '../src/lib/duel/online';
import { QUIZ_GUESS_MS, QUIZ_RESULT_MS, hideGuesses, newQuiz, reduceQuiz, restartQuizTimer, scoreQuizRound, validQuizState } from '../src/lib/quiz/engine';
import { OnlineQuizSession, quizBankVersion } from '../src/lib/quiz/online';
import { DEFAULT_QUESTIONS } from '../src/data/questions';

const Q = (id: string, answer: number): Question => ({ id, text: id, answer, unit: 'gol', category: 'player', difficulty: 'easy', sourceName: 's', sourceUrl: 'https://x', validAsOf: '2026', explanation: '' });
const QS = [Q('a', 100), Q('b', 50), Q('c', 10)];
const bank = (id: string) => QS.find((q) => q.id === id);

/* ------------------------------ Bellek içi kanal (online.test.ts ile aynı) ------------------------------ */
class Bus {
  members = new Set<MemTransport>();
  queue: { to: MemTransport; msg: NetMsg }[] = [];
  flush() {
    for (let i = 0; i < 100 && this.queue.length; i++) {
      const q = this.queue; this.queue = [];
      for (const { to, msg } of q) if (to.up) to.msgFns.forEach((f) => f(JSON.parse(JSON.stringify(msg))));
    }
  }
  presence() {
    const ids = [...this.members].filter((m) => m.up).map((m) => m.selfId);
    for (const m of this.members) if (m.up) m.presFns.forEach((f) => f(ids));
  }
}
class MemTransport implements DuelTransport {
  up = false;
  msgFns: ((m: NetMsg) => void)[] = [];
  presFns: ((ids: string[]) => void)[] = [];
  statFns: ((s: LinkStatus) => void)[] = [];
  sent: NetMsg[] = [];
  constructor(private bus: Bus, readonly selfId: string) { bus.members.add(this); }
  send(msg: NetMsg) {
    if (!this.up) return;
    this.sent.push(msg);
    for (const m of this.bus.members) if (m !== this && m.up) this.bus.queue.push({ to: m, msg });
  }
  onMessage(f: (m: NetMsg) => void) { this.msgFns.push(f); }
  onPresence(f: (ids: string[]) => void) { this.presFns.push(f); }
  onStatus(f: (s: LinkStatus) => void) { this.statFns.push(f); }
  connect() { this.up = true; this.statFns.forEach((f) => f('online')); this.bus.presence(); this.bus.flush(); }
  drop() { this.up = false; this.statFns.forEach((f) => f('offline')); this.bus.presence(); this.bus.flush(); }
  close() { this.up = false; this.bus.members.delete(this); this.bus.presence(); }
}
const memStore = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };

function setup(opts: { rounds?: number; guestQs?: Question[]; store?: ReturnType<typeof memStore> } = {}) {
  const clock = { h: 1_000_000 };
  const SKEW = 3000;
  const bus = new Bus();
  const store = opts.store || memStore();
  const ht = new MemTransport(bus, 'host-id');
  const gt = new MemTransport(bus, 'guest-id');
  const host = new OnlineQuizSession({ role: 'host', code: 'ABCDE', selfName: 'Ali', transport: ht, questions: QS, rounds: opts.rounds ?? 3, version: quizBankVersion(QS), clock: () => clock.h, autoTick: false, storage: store, rnd: () => 0.999 });
  const gqs = opts.guestQs || QS;
  const guest = new OnlineQuizSession({ role: 'guest', code: 'ABCDE', selfName: 'Ece', transport: gt, questions: gqs, rounds: 99, version: quizBankVersion(gqs), clock: () => clock.h - SKEW, autoTick: false, storage: null });
  const tick = (ms: number) => { for (let t = 0; t < ms; t += 200) { clock.h += Math.min(200, ms - t); host.tick(); guest.tick(); bus.flush(); } };
  return { clock, SKEW, bus, ht, gt, host, guest, tick, store };
}

describe('Yakın Olan Kazanır motoru (online)', () => {
  it('puanlama yerel oyunla aynı; tahmin girmeyen en uzak sayılır', () => {
    expect(scoreQuizRound(1, 'a', [100, 90], QS[0]).points).toEqual([2, 0]);
    expect(scoreQuizRound(1, 'a', [100, 100], QS[0]).points).toEqual([2, 2]);
    expect(scoreQuizRound(1, 'a', [95, 90], QS[0])).toMatchObject({ points: [1, 0], winner: 0 });
    expect(scoreQuizRound(1, 'a', [95, 105], QS[0])).toMatchObject({ points: [0, 0], winner: null });
    expect(scoreQuizRound(1, 'a', [null, 5000], QS[0])).toMatchObject({ points: [0, 1], winner: 1 });
    expect(scoreQuizRound(1, 'a', [null, null], QS[0])).toMatchObject({ points: [0, 0], winner: null });
  });

  it('iki tahmin gelince cevap açılır; süre dolunca girmeyen puan alamaz; son sorudan sonra maç biter', () => {
    let s = newQuiz(['A', 'B'], ['a', 'b'], 0);
    s = reduceQuiz(s, { type: 'guess', seat: 0, value: 90, now: 10 }, bank);
    expect(s.phase).toBe('guess');
    expect(reduceQuiz(s, { type: 'guess', seat: 0, value: 100, now: 11 }, bank)).toBe(s); // ikinci kez tahmin yok
    s = reduceQuiz(s, { type: 'guess', seat: 1, value: 100, now: 20 }, bank);
    expect(s.phase).toBe('result');
    expect(s.scores).toEqual([0, 2]);
    s = reduceQuiz(s, { type: 'tick', now: 20 + QUIZ_RESULT_MS }, bank);
    expect(s).toMatchObject({ phase: 'guess', round: 2, guesses: [null, null], locked: [false, false] });
    s = reduceQuiz(s, { type: 'guess', seat: 0, value: 40, now: s.deadline - 1 }, bank);
    s = reduceQuiz(s, { type: 'guess', seat: 1, value: 50, now: s.deadline + 1 }, bank); // süre geçti
    expect(s.locked).toEqual([true, false]);
    s = reduceQuiz(s, { type: 'tick', now: s.deadline }, bank);
    expect(s.last).toMatchObject({ guesses: [40, null], points: [1, 0] });
    s = reduceQuiz(s, { type: 'next', now: s.deadline - 1 }, bank);
    expect(s).toMatchObject({ phase: 'over', scores: [1, 2], winner: 1 });
  });

  it('geçersiz tahminleri reddeder; rakibe giden görünümde tahmin değeri gizlidir', () => {
    const s0 = newQuiz(['A', 'B'], ['a'], 0);
    expect(reduceQuiz(s0, { type: 'guess', seat: 0, value: NaN, now: 1 }, bank)).toBe(s0);
    expect(reduceQuiz(s0, { type: 'guess', seat: 0, value: 1e20, now: 1 }, bank)).toBe(s0);
    const s1 = reduceQuiz(s0, { type: 'guess', seat: 0, value: 77, now: 1 }, bank);
    expect(hideGuesses(s1)).toMatchObject({ guesses: [null, null], locked: [true, false] });
    // Gizli durumdan geri yüklenince değeri bilinmeyen kilit açılır
    expect(restartQuizTimer(hideGuesses(s1), 5).locked).toEqual([false, false]);
    expect(restartQuizTimer(s1, 5).locked).toEqual([true, false]);
    expect(validQuizState(JSON.parse(JSON.stringify(s1)))).toBe(true);
    expect(validQuizState({ ...s1, mode: 'teams' })).toBe(false);
  });

  it('yerleşik soru bankasının sürüm izi kararlıdır ve cevap değişince değişir', () => {
    expect(quizBankVersion(DEFAULT_QUESTIONS)).toBe(quizBankVersion([...DEFAULT_QUESTIONS]));
    const changed = DEFAULT_QUESTIONS.map((q, i) => (i === 0 ? { ...q, answer: q.answer + 1 } : q));
    expect(quizBankVersion(changed)).not.toBe(quizBankVersion(DEFAULT_QUESTIONS));
  });
});

describe('Yakın Olan Kazanır online oturumu', () => {
  it('konuk katılınca aynı sorularla maç başlar; tahminler aynı anda verilir', () => {
    const { host, guest, ht, gt, bus, tick, SKEW } = setup();
    ht.connect(); gt.connect();
    expect(host.hasState() && guest.hasState()).toBe(true);
    expect(guest.getState().qids).toEqual(host.getState().qids);
    expect(host.getState().qids).toHaveLength(3);
    expect(host.getNet().mode).toBe('yakin');
    tick(1200);
    expect(guest.getState().deadline).toBe(host.getState().deadline - SKEW);
    // Konuk önce tahmin eder: ev sahibine değer gider, ama ev sahibinin yayınında değer görünmez
    guest.send({ type: 'guess', seat: 0, value: 12 }); bus.flush();
    expect(host.getState().guesses).toEqual([null, 12]);
    expect(host.getState().locked).toEqual([false, true]);
    host.send({ type: 'guess', seat: 0, value: 999 }); bus.flush();
    // Ev sahibinin tahmini cevap açılmadan konuğa ulaşmadı mı? (yayınlanan her durumda tahmin aşamasında değer yok)
    const leaked = (ht.sent as NetMsg<{ phase: string; guesses: unknown[] }>[]).some((m) => m.t === 'state' && m.state.phase === 'guess' && m.state.guesses.some((g) => g !== null));
    expect(leaked).toBe(false);
    expect(guest.getState().phase).toBe('result');
    expect(guest.getState().last?.guesses).toEqual([999, 12]);
    expect(guest.getState().scores).toEqual(host.getState().scores);
  });

  it('Süre Dondur: konuğun isteği ev sahibinde uygulanır, donma anı konuğun saatine çevrilir', () => {
    const { host, guest, ht, gt, bus, tick, SKEW } = setup();
    ht.connect(); gt.connect();
    tick(1000);
    const d0 = host.getState().deadline;
    guest.send({ type: 'freeze', seat: 0 }); bus.flush();
    expect(host.getState().freezes).toEqual([0, 1]);
    expect(host.getState().deadline).toBe(d0 + 15_000);
    expect(guest.getState().frozenUntil).toBe(host.getState().frozenUntil! - SKEW);
    expect(guest.getState().frozenBy).toBe(1);
    // İkinci kez olmaz
    guest.send({ type: 'freeze', seat: 1 }); bus.flush();
    expect(host.getState().deadline).toBe(d0 + 15_000);
  });

  it('sonraki soruya ikisi de hazır olunca geçilir; maç sonunda rövanş yeni sorularla başlar', () => {
    const { host, guest, ht, gt, bus, tick } = setup({ rounds: 1 });
    ht.connect(); gt.connect();
    host.send({ type: 'guess', seat: 0, value: 1 }); guest.send({ type: 'guess', seat: 1, value: 2 }); bus.flush();
    expect(host.getState().phase).toBe('result');
    host.send({ type: 'next' }); bus.flush();
    expect(guest.getNet().ready).toEqual([true, false]);
    guest.send({ type: 'next' }); bus.flush();
    expect(host.getState().phase).toBe('over');
    expect(guest.getState().phase).toBe('over');
    host.rematch(); bus.flush();
    expect(guest.getNet().rematch).toEqual([true, false]);
    guest.rematch(); bus.flush();
    expect(host.getNet().game).toBe(2);
    expect(guest.getState()).toMatchObject({ phase: 'guess', round: 1, scores: [0, 0] });
    tick(QUIZ_GUESS_MS + 400); // kimse tahmin etmezse süre dolar
    expect(guest.getState().last).toMatchObject({ guesses: [null, null], points: [0, 0] });
  });

  it('rakip düşünce süre durur, dönünce kaldığı yerden sürer', () => {
    const { host, guest, ht, gt, tick } = setup();
    ht.connect(); gt.connect();
    tick(10_000);
    const before = host.getState().deadline;
    gt.drop();
    tick(20_000);
    expect(host.getNet().pausedSince).not.toBeNull();
    expect(host.getState().phase).toBe('guess');
    gt.connect();
    tick(400);
    expect(host.getNet().pausedSince).toBeNull();
    expect(host.getState().deadline).toBeGreaterThanOrEqual(before + 20_000);
    expect(guest.getState().phase).toBe('guess');
    gt.drop();
    tick(RECONNECT_MS + 1000);
    expect(host.getNet().ended).toBe('opponent-left');
    expect(host.getState()).toMatchObject({ phase: 'over', winner: 0, forfeit: 1 });
  });

  it('cevap ekranı birkaç saniye sonra kendiliğinden sonraki soruya geçer (buton gerekmez)', () => {
    const { host, guest, ht, gt, tick } = setup();
    ht.connect(); gt.connect();
    host.send({ type: 'guess', seat: 0, value: 90 });
    guest.send({ type: 'guess', seat: 1, value: 50 });
    tick(200);
    expect(guest.getState().phase).toBe('result');
    expect(QUIZ_RESULT_MS).toBeLessThanOrEqual(6000);
    tick(QUIZ_RESULT_MS + 400);
    expect(guest.getState()).toMatchObject({ phase: 'guess', round: 2 });
  });

  it('oyundan çıkan hükmen kaybeder', () => {
    const { host, guest, ht, gt, bus } = setup();
    ht.connect(); gt.connect();
    host.leave(); bus.flush();
    expect(guest.getNet().ended).toBe('opponent-quit');
    expect(guest.getState()).toMatchObject({ phase: 'over', winner: 1, forfeit: 0 });
  });

  it('soru bankası farklıysa maç başlamaz (sürüm uyuşmazlığı)', () => {
    const { host, guest, ht, gt } = setup({ guestQs: [Q('a', 100), Q('b', 51), Q('c', 10)] });
    ht.connect(); gt.connect();
    expect(host.getNet().ended).toBe('version');
    expect(guest.getNet().ended).toBe('version');
  });

  it('ev sahibi sayfayı yenilerse oyun kayıttan geri gelir', () => {
    const store = memStore();
    const a = setup({ store });
    a.ht.connect(); a.gt.connect();
    a.host.send({ type: 'guess', seat: 0, value: 5 }); a.bus.flush();
    const qids = a.host.getState().qids;
    a.tick(2200);
    a.host.dispose();
    const b = setup({ store });
    b.ht.connect(); b.gt.connect();
    expect(b.host.getState().qids).toEqual(qids);
    expect(b.host.getState().locked).toEqual([true, false]);
    expect(b.guest.getState().locked).toEqual([true, false]);
  });
});
