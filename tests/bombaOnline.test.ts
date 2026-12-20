import { describe, it, expect } from 'vitest';
import { getPool } from '../src/data/players/pool';
import { PoolWorld } from '../src/lib/duel/world';
import { ROOM_MODES, RECONNECT_MS, type NetMsg, type DuelTransport, type LinkStatus } from '../src/lib/duel/online';
import { parseRoom } from '../src/lib/duel/room';
import { XoxWorld } from '../src/lib/xox';
import { BOMBA_BANK_MS, BOMBA_INC_MS, BombaWorld, mulberry32, type Seat } from '../src/lib/bomba';
import {
  BOMBA_RESULT_MS, OnlineBombaSession, bombaDataVersion, newBombaState, reduceBomba, restartBombaTimer, shiftBombaDeadline, stripBomba, validBombaState,
  type BombaNetState,
} from '../src/lib/bombaOnline';

const pool = getPool();
const world = new BombaWorld(new XoxWorld(new PoolWorld(pool)));
const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
/** Kriterin henüz söylenmemiş en tanınmış cevabı */
const good = (s: BombaNetState) => {
  const r = s.match.round;
  const used = new Set(r.chain.map((c) => c.playerId));
  const id = world.answers(r.crit).find((x) => !used.has(x))!;
  return { id, text: pool.byId.get(id)!.name };
};
/** Kritere uymayan tanınmış bir futbolcu */
const bad = (s: BombaNetState) => {
  const ok = new Set(world.answers(s.match.round.crit));
  const p = pool.players.filter((x) => !ok.has(x.id)).sort((a, b) => b.popularity - a.popularity)[0];
  return { id: p.id, text: p.name };
};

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

function setup(opts: { guestVersion?: string; seed?: number } = {}) {
  const clock = { h: 1_000_000 };
  const SKEW = 3000;
  const bus = new Bus();
  const ht = new MemTransport(bus, 'host-id');
  const gt = new MemTransport(bus, 'guest-id');
  const v = bombaDataVersion();
  const host = new OnlineBombaSession({ role: 'host', code: 'ABCDE', selfName: 'Ali', transport: ht, world, version: v, clock: () => clock.h, autoTick: false, storage: null, rnd: mulberry32(opts.seed ?? 7) });
  const guest = new OnlineBombaSession({ role: 'guest', code: 'ABCDE', selfName: 'Ece', transport: gt, world, version: opts.guestVersion ?? v, clock: () => clock.h - SKEW, autoTick: false, storage: null });
  const tick = (ms: number) => { for (let t = 0; t < ms; t += 200) { clock.h += Math.min(200, ms - t); host.tick(); guest.tick(); bus.flush(); } };
  const sessionOf = (seat: Seat) => (seat === 0 ? host : guest);
  return { clock, SKEW, bus, ht, gt, host, guest, tick, sessionOf };
}

describe('Saatli Bomba online kuralları', () => {
  const start = () => newBombaState(world, ['A', 'B'], 0, mulberry32(3));

  it('yalnızca bomba kimdeyse o cevap verir; doğru cevap bombayı geçirir, satranç saati işler', () => {
    const s = start();
    const t = s.match.round.turn;
    expect(s).toMatchObject({ mode: 'bomba', phase: 'play', round: 1, winner: null, deadline: BOMBA_BANK_MS });
    const a = good(s);
    expect(reduceBomba(s, { type: 'answer', seat: other(t), text: a.text, pickedId: a.id, now: 1 }, world)).toBe(s);
    const s1 = reduceBomba(s, { type: 'answer', seat: t, text: a.text, pickedId: a.id, now: 3000 }, world);
    expect(s1.match.round.turn).toBe(other(t));
    expect(s1.match.round.bank[t]).toBe(BOMBA_BANK_MS - 3000 + BOMBA_INC_MS);
    expect(s1.deadline).toBe(3000 + BOMBA_BANK_MS);
    expect(s1.last).toMatchObject({ n: 1, seat: t, fb: { kind: 'correct', playerId: a.id } });
    // Aynı futbolcu tekrar: uyarı, bomba patlamaz, süre değişmez
    const s2 = reduceBomba(s1, { type: 'answer', seat: other(t), text: a.text, pickedId: a.id, now: 4000 }, world);
    expect(s2.last).toMatchObject({ seat: other(t), fb: { kind: 'used' } });
    expect(s2.match).toBe(s1.match);
    expect(s2.deadline).toBe(s1.deadline);
  });

  it('yanlış cevap ya da süre bitince bomba patlar; sonuç ekranından sonra yeni kriter, hedefte maç biter', () => {
    let s = start();
    const t = s.match.round.turn;
    const b = bad(s);
    s = reduceBomba(s, { type: 'answer', seat: t, text: b.text, pickedId: b.id, now: 500 }, world);
    expect(s.phase).toBe('result');
    expect(s.match.score[other(t)]).toBe(1);
    expect(s.match.round.boom).toMatchObject({ seat: t, reason: 'wrong' });
    expect(s.deadline).toBe(500 + BOMBA_RESULT_MS);
    const crit1 = s.match.round.crit;
    s = reduceBomba(s, { type: 'tick', now: s.deadline }, world, mulberry32(9));
    expect(s).toMatchObject({ phase: 'play', round: 2 });
    expect(s.match.round.crit).not.toEqual(crit1);
    expect(s.match.round.starter).toBe(other(t));
    // Süre bitince patlar
    const t2 = s.match.round.turn;
    expect(reduceBomba(s, { type: 'tick', now: s.deadline - 1 }, world)).toBe(s);
    s = reduceBomba(s, { type: 'tick', now: s.deadline }, world);
    expect(s.last).toMatchObject({ seat: t2, fb: { kind: 'timeout' } });
    expect(s.match.round.boom).toMatchObject({ seat: t2, reason: 'timeout' });
    // 3 puana kadar oynat
    for (let i = 0; i < 10 && s.phase !== 'over'; i++) {
      if (s.phase === 'result') s = reduceBomba(s, { type: 'next', now: s.deadline - 1 }, world, mulberry32(i));
      else s = reduceBomba(s, { type: 'tick', now: s.deadline }, world);
    }
    expect(s.phase).toBe('over');
    expect(Math.max(...s.match.score)).toBe(3);
    expect(s.winner).toBe(s.match.score[0] === 3 ? 0 : 1);
    expect(reduceBomba(s, { type: 'next', now: 1 }, world)).toBe(s);
  });

  it('yayında cevap listesi gönderilmez; durum doğrulanır', () => {
    const s = start();
    const pub = stripBomba(s);
    expect(pub.match.round.answers).toEqual([]);
    const back = JSON.parse(JSON.stringify(pub)) as BombaNetState;
    expect(validBombaState(back, world)).toBe(true);
    expect(validBombaState({ ...s, mode: 'xox' })).toBe(false);
    // Artırımla süre başlangıcı aşabilir, ama zincirdeki cevap sayısının izin verdiğinden fazla olamaz
    const withBank = (bank: [number, number], chain: { seat: 0 | 1; playerId: string }[]) => ({ ...s, match: { ...s.match, round: { ...s.match.round, bank, chain } } });
    expect(validBombaState(withBank([BOMBA_BANK_MS + 1, BOMBA_BANK_MS], []))).toBe(false);
    expect(validBombaState(withBank([BOMBA_BANK_MS + BOMBA_INC_MS, BOMBA_BANK_MS], [{ seat: 0, playerId: 'x' }]))).toBe(true);
    expect(validBombaState({ ...s, match: { ...s.match, round: { ...s.match.round, crit: { a: { kind: 'nation', name: 'Atlantis' }, b: null } } } })).toBe(false);
    expect(validBombaState({ ...s, match: { ...s.match, round: { ...s.match.round, chain: [{ seat: 0, playerId: 'Q0' }] } } }, world)).toBe(false);
    // Cevapsız durumla da kurallar çalışır
    const a = good(s);
    const r = reduceBomba(back, { type: 'answer', seat: back.match.round.turn, text: a.text, pickedId: a.id, now: 1 }, world);
    expect(r.match.round.chain[0].playerId).toBe(a.id);
  });

  it('duraklama süreyi kaydırır; geri yüklemede sıradaki oyuncunun kalan süresiyle devam eder', () => {
    const s = start();
    const sh = shiftBombaDeadline(s, 5000);
    expect(sh.deadline).toBe(s.deadline + 5000);
    expect(sh.match.round.deadline).toBe(s.deadline + 5000);
    const t = s.match.round.turn;
    const a = good(s);
    const s1 = reduceBomba(s, { type: 'answer', seat: t, text: a.text, pickedId: a.id, now: 6000 }, world);
    const r = restartBombaTimer(stripBomba(s1), 100);
    expect(r.deadline).toBe(100 + BOMBA_BANK_MS);
  });

  it('bomba oda modu tanınır', () => {
    expect(ROOM_MODES).toContain('bomba');
    expect(parseRoom({ code: 'ABCDE', mode: 'bomba', role: 'host', host_name: 'Ali' })).toMatchObject({ mode: 'bomba', role: 'host' });
    expect(bombaDataVersion()).toMatch(/^bomba:/);
  });
});

describe('Saatli Bomba online oturumu', () => {
  it('konuk katılınca aynı kriter açılır; cevap listesi yayınlanmaz, saat farkı düzeltilir', () => {
    const { host, guest, ht, gt, tick, SKEW } = setup();
    ht.connect(); gt.connect();
    expect(host.hasState() && guest.hasState()).toBe(true);
    expect(host.getNet().mode).toBe('bomba');
    const h = host.full(), g = guest.full();
    expect(g.match.round.crit).toEqual(h.match.round.crit);
    expect(g.match.round.answers).toEqual(h.match.round.answers);
    const sent = ht.sent.filter((m) => m.t === 'state') as NetMsg<BombaNetState>[];
    expect(sent.every((m) => m.t === 'state' && m.state.match.round.answers.length === 0)).toBe(true);
    tick(1200);
    expect(guest.getState().deadline).toBe(host.getState().deadline - SKEW);
  });

  it('cevap iki ekranda aynı anda açılır; sırası olmayan cevap veremez; konuk koltuk taklit edemez', () => {
    const { host, guest, ht, gt, bus, sessionOf } = setup();
    ht.connect(); gt.connect();
    const t = host.getState().match.round.turn;
    const mover = sessionOf(t), watcher = sessionOf(other(t));
    const a = good(host.full());
    watcher.send({ type: 'answer', seat: 0, text: a.text, pickedId: a.id }); bus.flush();
    expect(host.getState().match.round.chain).toEqual([]);
    mover.send({ type: 'answer', seat: 0, text: a.text, pickedId: a.id }); bus.flush();
    for (const s of [host, guest]) {
      expect(s.getState().match.round.chain).toEqual([{ seat: t, playerId: a.id }]);
      expect(s.getState().last).toMatchObject({ seat: t, fb: { kind: 'correct' } });
    }
    expect(guest.getState().rev).toBe(host.getState().rev);
  });

  it('süre dolunca bomba iki ekranda da patlar; ikisi hazır olunca sonraki raund', () => {
    const { host, guest, ht, gt, bus, tick } = setup();
    ht.connect(); gt.connect();
    const t = host.getState().match.round.turn;
    tick(BOMBA_BANK_MS + 400);
    expect(guest.getState()).toMatchObject({ phase: 'result' });
    expect(guest.getState().match.round.boom).toMatchObject({ seat: t, reason: 'timeout' });
    expect(guest.getState().match.score[other(t)]).toBe(1);
    guest.send({ type: 'next' }); bus.flush();
    host.send({ type: 'next' }); bus.flush();
    expect(guest.getState()).toMatchObject({ phase: 'play', round: 2 });
  });

  it('rakip düşünce saat durur; dönmezse hükmen kazanılır', () => {
    const { host, ht, gt, tick } = setup();
    ht.connect(); gt.connect();
    const before = host.getState().deadline;
    gt.drop();
    tick(5000);
    expect(host.getNet().pausedSince).not.toBeNull();
    gt.connect();
    tick(400);
    expect(host.getState().deadline).toBeGreaterThanOrEqual(before + 5000);
    expect(host.getState().phase).toBe('play');
    gt.drop();
    tick(RECONNECT_MS + 1000);
    expect(host.getNet().ended).toBe('opponent-left');
    expect(host.getState()).toMatchObject({ phase: 'over', winner: 0, forfeit: 1 });
  });

  it('farklı sürümle maç başlamaz', () => {
    const { host, guest, ht, gt } = setup({ guestVersion: 'bomba:eski' });
    ht.connect(); gt.connect();
    expect(host.getNet().ended).toBe('version');
    expect(guest.hasState()).toBe(false);
  });
});
