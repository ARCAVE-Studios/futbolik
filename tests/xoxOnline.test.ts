import { describe, it, expect } from 'vitest';
import { getPool } from '../src/data/players/pool';
import { PoolWorld } from '../src/lib/duel/world';
import { ROOM_MODES, RECONNECT_MS, type NetMsg, type DuelTransport, type LinkStatus } from '../src/lib/duel/online';
import { parseRoom } from '../src/lib/duel/room';
import { XoxWorld, mulberry32, type Seat } from '../src/lib/xox';
import {
  OnlineXoxSession, XOX_RESULT_MS, cleanXoxSettings, newXoxState, reduceXox, restartXoxTimer, shiftXoxDeadline, stripAnswers, validXoxState, withAnswers, xoxDataVersion,
  type XoxNetState,
} from '../src/lib/xoxOnline';

const pool = getPool();
const world = new XoxWorld(new PoolWorld(pool));
const SET = { difficulty: 'easy' as const, turnSec: 30, target: 2 };

/** Karenin doğru cevaplarından henüz kullanılmamış en tanınmış futbolcu */
const goodAnswer = (s: XoxNetState, cell: number) => {
  const used = new Set(s.match.game.cells.filter(Boolean).map((c) => c!.playerId));
  const id = s.match.game.board.answers[cell].find((x) => !used.has(x))!;
  return { id, text: pool.byId.get(id)!.name };
};
/** Karenin hem satırına hem sütununa uymayan tanınmış bir futbolcu */
const badAnswer = (s: XoxNetState, cell: number) => {
  const ok = new Set(s.match.game.board.answers[cell]);
  const p = pool.players.filter((x) => !ok.has(x.id)).sort((a, b) => b.popularity - a.popularity)[0];
  return { id: p.id, text: p.name };
};
const other = (s: Seat): Seat => (s === 0 ? 1 : 0);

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

function setup(opts: { guestVersion?: string; seed?: number; target?: number } = {}) {
  const clock = { h: 1_000_000 };
  const SKEW = 3000;
  const bus = new Bus();
  const ht = new MemTransport(bus, 'host-id');
  const gt = new MemTransport(bus, 'guest-id');
  const v = xoxDataVersion();
  const host = new OnlineXoxSession({ role: 'host', code: 'ABCDE', selfName: 'Ali', transport: ht, world, settings: { ...SET, target: opts.target ?? 2 }, version: v, clock: () => clock.h, autoTick: false, storage: null, rnd: mulberry32(opts.seed ?? 7) });
  // Konuğun ayarları yok sayılır: maç ev sahibinin ayarlarıyla oynanır
  const guest = new OnlineXoxSession({ role: 'guest', code: 'ABCDE', selfName: 'Ece', transport: gt, world, settings: { difficulty: 'hard', turnSec: 45, target: 3 }, version: opts.guestVersion ?? v, clock: () => clock.h - SKEW, autoTick: false, storage: null });
  const tick = (ms: number) => { for (let t = 0; t < ms; t += 200) { clock.h += Math.min(200, ms - t); host.tick(); guest.tick(); bus.flush(); } };
  const sessionOf = (seat: Seat) => (seat === 0 ? host : guest);
  return { clock, SKEW, bus, ht, gt, host, guest, tick, sessionOf };
}

describe('X-O-X online kuralları', () => {
  const start = () => newXoxState(world, ['A', 'B'], SET, 0, mulberry32(3));

  it('yalnızca sırası gelen oyuncu kare seçer ve cevap verir', () => {
    const s = start();
    const turn = s.match.game.turn;
    expect(s).toMatchObject({ mode: 'xox', phase: 'play', round: 1, sel: null, winner: null });
    expect(s.deadline).toBe(30_000);
    expect(reduceXox(s, { type: 'select', seat: other(turn), cell: 4, now: 1 }, world)).toBe(s);
    const a = goodAnswer(s, 4);
    expect(reduceXox(s, { type: 'answer', seat: other(turn), cell: 4, text: a.text, pickedId: a.id, now: 1 }, world)).toBe(s);
    const s1 = reduceXox(s, { type: 'select', seat: turn, cell: 4, now: 1 }, world);
    expect(s1.sel).toBe(4);
    expect(s1.rev).toBe(s.rev + 1);
    expect(reduceXox(s1, { type: 'select', seat: turn, cell: 9, now: 1 }, world)).toBe(s1);
  });

  it('doğru cevap kareyi alır ve sırayı geçirir; olay iki ekrana aynı durumla gider', () => {
    const s = start();
    const turn = s.match.game.turn;
    const a = goodAnswer(s, 0);
    const s1 = reduceXox({ ...s, sel: 0 }, { type: 'answer', seat: turn, cell: 0, text: a.text, pickedId: a.id, now: 5000 }, world);
    expect(s1.match.game.cells[0]).toEqual({ seat: turn, playerId: a.id });
    expect(s1.match.game.turn).toBe(other(turn));
    expect(s1.sel).toBeNull();
    expect(s1.last).toMatchObject({ n: 1, seat: turn, fb: { kind: 'correct', cell: 0, playerId: a.id } });
    expect(s1.deadline).toBe(5000 + 30_000);
    expect(s1.match.game.deadline).toBe(s1.deadline);
  });

  it('yanlış cevap ve pas sırayı geçirir; aynı futbolcu ikinci kez kullanılamaz (sıra geçmez)', () => {
    const s = start();
    const t0 = s.match.game.turn;
    const a = goodAnswer(s, 0);
    const s1 = reduceXox(s, { type: 'answer', seat: t0, cell: 0, text: a.text, pickedId: a.id, now: 1 }, world);
    const b = badAnswer(s1, 1);
    const s2 = reduceXox(s1, { type: 'answer', seat: other(t0), cell: 1, text: b.text, pickedId: b.id, now: 2 }, world);
    expect(s2.match.game.cells[1]).toBeNull();
    expect(s2.match.game.turn).toBe(t0);
    expect(s2.last).toMatchObject({ seat: other(t0), fb: { kind: 'wrong', cell: 1 } });
    // Aynı futbolcu başka karede: uyarı, sıra geçmez
    const again = [1, 2, 3, 4, 5, 6, 7, 8].find((c) => s2.match.game.board.answers[c].includes(a.id));
    if (again !== undefined) {
      const s3 = reduceXox(s2, { type: 'answer', seat: t0, cell: again, text: a.text, pickedId: a.id, now: 3 }, world);
      expect(s3.last).toMatchObject({ seat: t0, fb: { kind: 'used' } });
      expect(s3.match).toBe(s2.match);
    }
    const s4 = reduceXox(s2, { type: 'pass', seat: t0, now: 4 }, world);
    expect(s4.match.game.turn).toBe(other(t0));
    expect(s4.last).toMatchObject({ seat: t0, fb: { kind: 'pass' } });
  });

  it('süre dolunca sıra geçer; tahta kazanılınca sonuç ekranı, hedef galibiyette maç biter', () => {
    let s = start();
    const t0 = s.match.game.turn;
    expect(reduceXox(s, { type: 'tick', now: s.deadline - 1 }, world)).toBe(s);
    s = reduceXox(s, { type: 'tick', now: s.deadline }, world);
    expect(s.match.game.turn).toBe(other(t0));
    expect(s.last).toMatchObject({ seat: t0, fb: { kind: 'timeout' } });
    // t0 sol sütunu (0, 3, 6) alır, rakip pas geçer
    s = reduceXox(s, { type: 'pass', seat: other(t0), now: 10 }, world);
    for (const cell of [0, 3, 6]) {
      const a = goodAnswer(s, cell);
      s = reduceXox(s, { type: 'answer', seat: t0, cell, text: a.text, pickedId: a.id, now: 20 }, world);
      if (cell !== 6) s = reduceXox(s, { type: 'pass', seat: other(t0), now: 20 }, world);
    }
    expect(s.phase).toBe('result');
    expect(s.match.score[t0]).toBe(1);
    expect(s.deadline).toBe(20 + XOX_RESULT_MS);
    expect(reduceXox(s, { type: 'answer', seat: other(t0), cell: 1, text: 'x', pickedId: null, now: 21 }, world)).toBe(s);
    // Süre dolunca yeni tahta, başlayan değişir
    const n = reduceXox(s, { type: 'tick', now: s.deadline }, world, mulberry32(9));
    expect(n).toMatchObject({ phase: 'play', round: 2 });
    expect(n.match.game.starter).toBe(other(s.match.game.starter));
    expect(n.match.game.cells.every((c) => c === null)).toBe(true);
    // Hedef 1 galibiyetse maç biter
    const one = newXoxState(world, ['A', 'B'], { ...SET, target: 1 }, 0, mulberry32(3));
    let o = one;
    const st = o.match.game.turn;
    for (const cell of [0, 4, 8]) {
      const a = goodAnswer(o, cell);
      o = reduceXox(o, { type: 'answer', seat: st, cell, text: a.text, pickedId: a.id, now: 1 }, world);
      if (cell !== 8) o = reduceXox(o, { type: 'pass', seat: other(st), now: 1 }, world);
    }
    expect(o).toMatchObject({ phase: 'over', winner: st });
    expect(reduceXox(o, { type: 'next', now: 2 }, world)).toBe(o);
  });

  it('yayında cevap listeleri gönderilmez; alan taraf havuzdan aynılarını hesaplar', () => {
    const s = start();
    const pub = stripAnswers(s);
    expect(pub.match.game.board.answers).toEqual([]);
    expect(JSON.stringify(pub).length).toBeLessThan(JSON.stringify(s).length);
    const back = JSON.parse(JSON.stringify(pub)) as XoxNetState;
    expect(validXoxState(back, world)).toBe(true);
    expect(withAnswers(world, back.match.game.board).answers).toEqual(s.match.game.board.answers);
    // Cevapsız durumla da kurallar çalışır (ev sahibi sayfayı yenileyip konuğun durumunu aldıysa)
    const turn = back.match.game.turn;
    const a = goodAnswer(s, 2);
    const r = reduceXox(back, { type: 'answer', seat: turn, cell: 2, text: a.text, pickedId: a.id, now: 1 }, world);
    expect(r.match.game.cells[2]?.playerId).toBe(a.id);
  });

  it('bozuk ya da bilinmeyen veri taşıyan durumu reddeder; ayarlar sınırlanır', () => {
    const s = start();
    expect(validXoxState({ ...s, mode: 'teams' })).toBe(false);
    const badCol = { ...s, match: { ...s.match, game: { ...s.match.game, board: { ...s.match.game.board, cols: [{ kind: 'nation', name: 'Atlantis' }, ...s.match.game.board.cols.slice(1)] } } } };
    expect(validXoxState(badCol)).toBe(false);
    const badCell = { ...s, match: { ...s.match, game: { ...s.match.game, cells: [{ seat: 0, playerId: 'Q0' }, ...s.match.game.cells.slice(1)] } } };
    expect(validXoxState(badCell, world)).toBe(false);
    expect(cleanXoxSettings({ difficulty: 'x' as never, turnSec: 0, target: 9 })).toEqual({ difficulty: 'normal', turnSec: 30, target: 2 });
    expect(cleanXoxSettings({ difficulty: 'hard', turnSec: 45, target: 3 })).toEqual({ difficulty: 'hard', turnSec: 45, target: 3 });
  });

  it('duraklama süreyi kaydırır; geri yüklemede süre baştan başlar', () => {
    const s = start();
    const sh = shiftXoxDeadline(s, 5000);
    expect(sh.deadline).toBe(s.deadline + 5000);
    expect(sh.match.game.deadline).toBe(s.deadline + 5000);
    const r = restartXoxTimer(stripAnswers(s), 100);
    expect(r.deadline).toBe(100 + 30_000);
  });

  it('xox oda modu tanınır', () => {
    expect(ROOM_MODES).toContain('xox');
    expect(parseRoom({ code: 'ABCDE', mode: 'xox', role: 'host', host_name: 'Ali' })).toMatchObject({ mode: 'xox', role: 'host' });
    expect(xoxDataVersion()).toMatch(/^xox:/);
  });
});

describe('X-O-X online oturumu', () => {
  it('konuk katılınca ev sahibinin ayarlarıyla aynı tahta açılır', () => {
    const { host, guest, ht, gt, tick, SKEW } = setup();
    ht.connect(); gt.connect();
    expect(host.hasState() && guest.hasState()).toBe(true);
    expect(host.getNet().mode).toBe('xox');
    const h = host.full(), g = guest.full();
    expect(g.match.settings).toEqual({ names: ['Ali', 'Ece'], ...SET });
    expect(g.match.game.board.rows).toEqual(h.match.game.board.rows);
    expect(g.match.game.board.answers).toEqual(h.match.game.board.answers);
    expect(g.match.game.turn).toBe(h.match.game.turn);
    // Yayında cevap listesi yok
    const sent = ht.sent.filter((m) => m.t === 'state') as NetMsg<XoxNetState>[];
    expect(sent.every((m) => m.t === 'state' && m.state.match.game.board.answers.length === 0)).toBe(true);
    tick(1200);
    expect(guest.getState().deadline).toBe(host.getState().deadline - SKEW);
  });

  it('sıradaki oyuncunun kare seçimi rakibin ekranında anında görünür; cevap iki ekranda aynı anda açılır', () => {
    const { host, guest, ht, gt, bus, sessionOf } = setup();
    ht.connect(); gt.connect();
    const turn = host.getState().match.game.turn;
    const mover = sessionOf(turn), watcher = sessionOf(other(turn));
    // Sırası olmayan seçemez
    watcher.send({ type: 'select', seat: 0, cell: 2 }); bus.flush();
    expect(host.getState().sel).toBeNull();
    mover.send({ type: 'select', seat: 0, cell: 4 }); bus.flush();
    expect(watcher.getState().sel).toBe(4);
    expect(mover.getState().sel).toBe(4);
    const a = goodAnswer(host.full(), 4);
    mover.send({ type: 'answer', seat: 0, cell: 4, text: a.text, pickedId: a.id }); bus.flush();
    for (const s of [host, guest]) {
      expect(s.getState().match.game.cells[4]).toEqual({ seat: turn, playerId: a.id });
      expect(s.getState().last).toMatchObject({ seat: turn, fb: { kind: 'correct', cell: 4 } });
      expect(s.getState().sel).toBeNull();
    }
    expect(guest.getState().rev).toBe(host.getState().rev);
    // Sıra rakipte: eski oyuncu bir daha oynayamaz
    const b = goodAnswer(host.full(), 0);
    mover.send({ type: 'answer', seat: 0, cell: 0, text: b.text, pickedId: b.id }); bus.flush();
    expect(host.getState().match.game.cells[0]).toBeNull();
    expect(host.getState().match.game.turn).toBe(other(turn));
  });

  it('konuk koltuğu taklit edemez (ev sahibi niyeti her zaman 2. koltuk sayar)', () => {
    const { host, guest, ht, gt, bus } = setup();
    ht.connect(); gt.connect();
    if (host.getState().match.game.turn === 1) { host.send({ type: 'pass', seat: 0 }); bus.flush(); }
    expect(host.getState().match.game.turn).toBe(0);
    guest.send({ type: 'pass', seat: 0 }); bus.flush();
    expect(host.getState().match.game.turn).toBe(0);
    expect(host.getState().last?.fb.kind).not.toBe('pass');
  });

  it('süre dolunca sıra iki ekranda da geçer', () => {
    const { host, guest, ht, gt, tick } = setup();
    ht.connect(); gt.connect();
    const turn = host.getState().match.game.turn;
    tick(30_000 + 400);
    expect(guest.getState().match.game.turn).toBe(other(turn));
    expect(guest.getState().last).toMatchObject({ seat: turn, fb: { kind: 'timeout' } });
  });

  it('oyun bitince ikisi de hazır olunca yeni tahta; maç sonunda rövanş', () => {
    const { host, guest, ht, gt, bus, sessionOf } = setup({ target: 1 });
    ht.connect(); gt.connect();
    const st = host.getState().match.game.turn;
    for (const cell of [0, 1, 2]) {
      const a = goodAnswer(host.full(), cell);
      sessionOf(st).send({ type: 'answer', seat: 0, cell, text: a.text, pickedId: a.id }); bus.flush();
      if (cell !== 2) { sessionOf(other(st)).send({ type: 'pass', seat: 0 }); bus.flush(); }
    }
    expect(guest.getState()).toMatchObject({ phase: 'over', winner: st });
    expect(guest.getNet().live).toBe(false);
    host.rematch(); bus.flush();
    guest.rematch(); bus.flush();
    expect(guest.getNet().game).toBe(2);
    expect(guest.getState()).toMatchObject({ phase: 'play', round: 1 });
    expect(guest.getState().match.score).toEqual([0, 0]);
  });

  it('iki oyunluk maçta sonuç ekranından ikisi de hazır olunca sonraki oyuna geçilir', () => {
    const { host, guest, ht, gt, bus, tick, sessionOf } = setup({ target: 2 });
    ht.connect(); gt.connect();
    const st = host.getState().match.game.turn;
    for (const cell of [0, 4, 8]) {
      const a = goodAnswer(host.full(), cell);
      sessionOf(st).send({ type: 'answer', seat: 0, cell, text: a.text, pickedId: a.id }); bus.flush();
      if (cell !== 8) { sessionOf(other(st)).send({ type: 'pass', seat: 0 }); bus.flush(); }
    }
    expect(guest.getState().phase).toBe('result');
    guest.send({ type: 'next' }); bus.flush();
    expect(host.getNet().ready).toEqual([false, true]);
    host.send({ type: 'next' }); bus.flush();
    expect(guest.getState()).toMatchObject({ phase: 'play', round: 2 });
    expect(guest.getState().match.game.starter).toBe(other(st));
    // Kimse hazır demezse de süre dolunca geçilir
    tick(200);
  });

  it('rakip düşünce oyun durur; dönmezse hükmen kazanılır', () => {
    const { host, guest, ht, gt, tick } = setup();
    ht.connect(); gt.connect();
    const before = host.getState().deadline;
    gt.drop();
    tick(10_000);
    expect(host.getNet().pausedSince).not.toBeNull();
    gt.connect();
    tick(400);
    expect(host.getState().deadline).toBeGreaterThanOrEqual(before + 10_000);
    expect(guest.getState().phase).toBe('play');
    gt.drop();
    tick(RECONNECT_MS + 1000);
    expect(host.getNet().ended).toBe('opponent-left');
    expect(host.getState()).toMatchObject({ phase: 'over', winner: 0, forfeit: 1 });
  });

  it('farklı veri sürümüyle maç başlamaz', () => {
    const { host, guest, ht, gt } = setup({ guestVersion: 'xox:eski' });
    ht.connect(); gt.connect();
    expect(host.getNet().ended).toBe('version');
    expect(guest.hasState()).toBe(false);
  });
});
