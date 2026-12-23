import { describe, it, expect } from 'vitest';
import { GUESS_MS, PICK_MS, type DuelWorld } from '../src/lib/duel/engine';
import { OnlineDuelSession, normalizeRoomCode, RECONNECT_MS, type DuelMsg, type DuelTransport, type LinkStatus } from '../src/lib/duel/online';

/* ------------------------------ Sahte dünya (duel.test.ts ile aynı) ------------------------------ */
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

/* ------------------------------ Bellek içi kanal ------------------------------ */
class Bus {
  members = new Set<MemTransport>();
  queue: { to: MemTransport; msg: DuelMsg }[] = [];
  /** Bekleyen mesajları teslim eder (ağ gecikmesi yerine elle) */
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
  msgFns: ((m: DuelMsg) => void)[] = [];
  presFns: ((ids: string[]) => void)[] = [];
  statFns: ((s: LinkStatus) => void)[] = [];
  sent: DuelMsg[] = [];
  constructor(private bus: Bus, readonly selfId: string) { bus.members.add(this); }
  send(msg: DuelMsg) {
    if (!this.up) return;
    this.sent.push(msg);
    for (const m of this.bus.members) if (m !== this && m.up) this.bus.queue.push({ to: m, msg });
  }
  onMessage(f: (m: DuelMsg) => void) { this.msgFns.push(f); }
  onPresence(f: (ids: string[]) => void) { this.presFns.push(f); }
  onStatus(f: (s: LinkStatus) => void) { this.statFns.push(f); }
  connect() { this.up = true; this.statFns.forEach((f) => f('online')); this.bus.presence(); this.bus.flush(); }
  drop() { this.up = false; this.statFns.forEach((f) => f('offline')); this.bus.presence(); this.bus.flush(); }
  close() { this.up = false; this.bus.members.delete(this); this.bus.presence(); }
}

const memStore = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };

/** Ev sahibi saati H; konuğun cihaz saati 5 sn geride. */
function setup(opts: { store?: ReturnType<typeof memStore>; guestVer?: string } = {}) {
  const clock = { h: 1_000_000 };
  const SKEW = 5000;
  const bus = new Bus();
  const store = opts.store || memStore();
  const ht = new MemTransport(bus, 'host-id');
  const gt = new MemTransport(bus, 'guest-id');
  const host = new OnlineDuelSession({ role: 'host', code: 'ABCDE', mode: 'teams', selfName: 'Ali', selfAvatar: 'kupa', selfTeam: 'Q495299', selfLook: { frame: 'altin', badge: 'kral', fx: 'gokkusagi' }, transport: ht, world: fake, version: 'v1', clock: () => clock.h, autoTick: false, storage: store });
  const guest = new OnlineDuelSession({ role: 'guest', code: 'ABCDE', mode: 'teams', selfName: 'Ece', selfAvatar: '../evil', selfTeam: 'Q1', selfLook: { frame: 'evil', badge: null, fx: '<b>' } as never, transport: gt, world: fake, version: opts.guestVer || 'v1', clock: () => clock.h - SKEW, autoTick: false, storage: null });
  const tick = (ms: number) => {
    for (let t = 0; t < ms; t += 200) { clock.h += Math.min(200, ms - t); host.tick(); guest.tick(); bus.flush(); }
  };
  return { clock, SKEW, bus, ht, gt, host, guest, tick, store };
}

describe('oda kodu', () => {
  it('yazılan kodu düzeltir, karışan karakterleri reddeder', () => {
    expect(normalizeRoomCode(' ab-cd e ')).toBe('ABCDE');
    expect(normalizeRoomCode('k7m2q')).toBe('K7M2Q');
    expect(normalizeRoomCode('ABCD')).toBeNull();
    expect(normalizeRoomCode('ABCD0')).toBeNull(); // 0 alfabede yok
    expect(normalizeRoomCode('ABCDO')).toBeNull(); // O alfabede yok
    expect(normalizeRoomCode('ABCŞE')).toBeNull();
    expect(normalizeRoomCode(null)).toBeNull();
  });
});

describe('çevrimiçi düello oturumu', () => {
  it('konuk katılınca maç başlar; iki taraf aynı durumu ve aynı bitiş anını görür', () => {
    const { host, guest, ht, gt, tick, SKEW } = setup();
    ht.connect();
    expect(host.hasState()).toBe(false);
    expect(host.getNet().opponent).toBeNull();
    gt.connect();
    expect(host.hasState()).toBe(true);
    expect(guest.hasState()).toBe(true);
    expect(host.getState().names).toEqual(['Ali', 'Ece']);
    expect(guest.getNet().opponent).toEqual({ name: 'Ali', present: true, avatar: 'kupa', team: 'Q495299', look: { frame: 'altin', badge: 'kral', fx: 'gokkusagi' } });
    // Bilinmeyen avatar/takım/görünüm kimlikleri yok sayılır
    expect(host.getNet().opponent).toEqual({ name: 'Ece', present: true, avatar: null, team: null, look: { frame: null, badge: null, fx: null } });
    expect(host.seats).toEqual([0]);
    expect(guest.seats).toEqual([1]);
    tick(1200); // ping/pong ile saat farkı ölçülür
    // Konuğun gördüğü bitiş anı kendi saatine çevrilmiştir: aynı gerçek an
    expect(guest.getState().deadline).toBe(host.getState().deadline - SKEW);
  });

  it('konuğun hamleleri ev sahibinde uygulanır; konuk başkası adına hamle yapamaz', () => {
    const { host, guest, ht, gt, bus } = setup();
    ht.connect(); gt.connect();
    // Seçimler aynı anda ve gizli: konuk "0. koltuk" diye seçse de kendi (1.) koltuğu sayılır
    guest.send({ type: 'pick', seat: 0, value: 'B' }); bus.flush();
    expect(host.getState().picks.map((p) => [p.by, p.value])).toEqual([[1, 'B']]);
    host.send({ type: 'pick', seat: 0, value: 'A' }); bus.flush();
    expect(host.getState().phase).toBe('guess');
    expect(guest.getState().phase).toBe('guess');
    expect(guest.getState().picks.map((p) => [p.by, p.value])).toEqual([[0, 'A'], [1, 'B']]);
    // Konuk "0. koltuk" diye tahmin gönderse de 1. koltuk sayılır
    guest.send({ type: 'guess', seat: 0, text: 'y' }); bus.flush();
    expect(host.getState().scores).toEqual([0, 1]);
    expect(guest.getState().last?.winner).toBe(1);
  });

  it('sonraki raunda iki oyuncu da hazır olunca (ya da süre dolunca) geçilir', () => {
    const { host, guest, ht, gt, bus, tick } = setup();
    ht.connect(); gt.connect();
    host.send({ type: 'pick', seat: 0, value: 'A' }); bus.flush();
    guest.send({ type: 'pick', seat: 1, value: 'B' }); bus.flush();
    host.send({ type: 'guess', seat: 0, text: 'y' }); bus.flush();
    expect(host.getState().phase).toBe('result');
    host.send({ type: 'next' }); bus.flush();
    expect(host.getState().phase).toBe('result');
    expect(guest.getNet().ready).toEqual([true, false]);
    guest.send({ type: 'next' }); bus.flush();
    expect(host.getState().round).toBe(2);
    expect(guest.getState().round).toBe(2);
    expect(host.getNet().ready).toEqual([false, false]);
    // 2. rauntta kimse seçmezse süre dolunca sistem ikisi adına da seçer
    expect(host.getState().queue[0].seat).toBe(1);
    tick(PICK_MS + 400);
    expect(host.getState().phase).toBe('guess');
    expect(host.getState().picks.map((p) => [p.by, p.auto])).toEqual([[1, true], [0, true]]);
  });

  it('rakip düşünce oyun durur, dönünce kalan süre korunur', () => {
    const { host, guest, ht, gt, bus, tick } = setup();
    ht.connect(); gt.connect();
    host.send({ type: 'pick', seat: 0, value: 'A' }); bus.flush();
    guest.send({ type: 'pick', seat: 1, value: 'B' }); bus.flush();
    const d0 = host.getState().deadline;
    tick(10_000); // 20 sn kaldı
    gt.drop();
    expect(host.getNet().pausedSince).not.toBeNull();
    expect(host.getNet().opponent?.present).toBe(false);
    tick(GUESS_MS + 5000); // süre normalde biterdi
    expect(host.getState().phase).toBe('guess');
    host.send({ type: 'guess', seat: 0, text: 'y' }); bus.flush(); // duraklamadayken hamle yok
    expect(host.getState().phase).toBe('guess');
    gt.connect();
    expect(host.getNet().pausedSince).toBeNull();
    expect(host.getState().deadline - (d0 + GUESS_MS + 5000)).toBeLessThanOrEqual(200);
    expect(host.getState().deadline).toBeGreaterThan(d0 + GUESS_MS);
    expect(guest.getState().phase).toBe('guess');
    guest.send({ type: 'guess', seat: 1, text: 'y' }); bus.flush();
    expect(host.getState().scores).toEqual([0, 1]);
  });

  it(`rakip ${RECONNECT_MS / 1000} sn içinde dönmezse maç biter; bilerek çıkış hemen bildirilir`, () => {
    const a = setup();
    a.ht.connect(); a.gt.connect();
    a.gt.drop();
    a.tick(RECONNECT_MS + 1000);
    expect(a.host.getNet().ended).toBe('opponent-left');

    const b = setup();
    b.ht.connect(); b.gt.connect();
    b.host.leave(); b.bus.flush();
    expect(b.guest.getNet().ended).toBe('opponent-quit');
    expect(b.host.getNet().ended).toBe('left');
  });

  it('maç sürerken "Oyundan çık" diyen hükmen kaybeder, rakibi kazanır', () => {
    const a = setup();
    a.ht.connect(); a.gt.connect();
    expect(a.guest.getNet().live).toBe(true);
    a.guest.leave(); a.bus.flush();
    expect(a.host.getNet().ended).toBe('opponent-quit');
    expect(a.host.getNet().live).toBe(false);
    expect(a.host.getNet().byForfeit).toBe(true);
    expect(a.host.getState()).toMatchObject({ phase: 'over', winner: 0, forfeit: 1 });

    const b = setup();
    b.ht.connect(); b.gt.connect();
    b.host.leave(); b.bus.flush();
    expect(b.guest.getState()).toMatchObject({ phase: 'over', winner: 1, forfeit: 0 });
  });

  it(`bağlantısı kopan ${RECONNECT_MS / 1000} sn içinde dönerse maç sürer, dönmezse hükmen kaybeder`, () => {
    const a = setup();
    a.ht.connect(); a.gt.connect();
    a.gt.drop();
    a.tick(RECONNECT_MS - 5000);
    expect(a.host.getNet().ended).toBeNull();
    a.gt.connect(); a.tick(400);
    expect(a.host.getState().phase).not.toBe('over');
    expect(a.guest.getNet().live).toBe(true);

    a.gt.drop();
    a.tick(RECONNECT_MS + 1000);
    expect(a.host.getNet().ended).toBe('opponent-left');
    expect(a.host.getState()).toMatchObject({ phase: 'over', winner: 0, forfeit: 1 });
    expect(a.guest.getNet().ended).toBe('lost');
    expect(a.guest.getState()).toMatchObject({ phase: 'over', winner: 0, forfeit: 1 });
    // Geç dönen konuk maçı yeniden başlatamaz
    a.gt.connect(); a.tick(400);
    expect(a.host.getState()).toMatchObject({ phase: 'over', forfeit: 1 });
    expect(a.guest.getState()).toMatchObject({ phase: 'over', forfeit: 1 });
  });

  it('maç bittikten sonra çıkmak sonucu değiştirmez', () => {
    const a = setup();
    a.ht.connect(); a.gt.connect();
    const s = a.host.getState();
    // Maçı ev sahibi lehine bitmiş say
    (a.host as unknown as { state: unknown }).state = { ...s, phase: 'over', winner: 0, rev: s.rev + 1 };
    a.guest.leave(); a.bus.flush();
    expect(a.host.getState()).toMatchObject({ phase: 'over', winner: 0 });
    expect(a.host.getState().forfeit).toBeUndefined();
  });

  it('ev sahibi sayfayı yenilerse oyun kayıttan sürer (süre baştan başlar)', () => {
    const s = setup();
    s.ht.connect(); s.gt.connect();
    s.host.send({ type: 'pick', seat: 0, value: 'A' }); s.bus.flush();
    s.guest.send({ type: 'pick', seat: 1, value: 'B' }); s.bus.flush();
    s.guest.send({ type: 'guess', seat: 1, text: 'x' }); s.bus.flush(); // yanlış deneme
    const rev = s.host.getState().rev;
    // Ev sahibi düşer ve yeni bir oturumla geri gelir
    s.ht.close(); s.host.dispose();
    s.tick(3000);
    expect(s.guest.getNet().pausedSince).not.toBeNull();
    const ht2 = new MemTransport(s.bus, 'host-id');
    const host2 = new OnlineDuelSession({ role: 'host', code: 'ABCDE', mode: 'teams', selfName: 'Ali', transport: ht2, world: fake, version: 'v1', clock: () => s.clock.h, autoTick: false, storage: s.store });
    expect(host2.hasState()).toBe(true);
    ht2.connect();
    const st = host2.getState();
    expect(st.phase).toBe('guess');
    expect(st.guesses).toHaveLength(1);
    expect(st.rev).toBeGreaterThan(rev);
    expect(st.deadline - s.clock.h).toBeGreaterThan(GUESS_MS - 1000);
    expect(s.guest.getState().rev).toBe(st.rev);
    expect(s.guest.getNet().pausedSince).toBeNull();
  });

  it('kaydı olmayan ev sahibi, konuğun elindeki son durumu devralır', () => {
    const s = setup();
    s.ht.connect(); s.gt.connect();
    s.host.send({ type: 'pick', seat: 0, value: 'A' }); s.bus.flush();
    s.guest.send({ type: 'pick', seat: 1, value: 'B' }); s.bus.flush();
    s.ht.close(); s.host.dispose();
    const ht2 = new MemTransport(s.bus, 'host-id');
    const host2 = new OnlineDuelSession({ role: 'host', code: 'ABCDE', mode: 'teams', selfName: 'Ali', transport: ht2, world: fake, version: 'v1', clock: () => s.clock.h, autoTick: false, storage: memStore() });
    ht2.connect();
    expect(host2.getState().phase).toBe('guess');
    expect(host2.getState().picks.map((p) => p.value)).toEqual(['A', 'B']);
    expect(s.guest.getState().picks).toHaveLength(2);
  });

  it('seçim aşamasında ev sahibinin seçimi konuğa gönderilmez; ikisi de seçince birlikte açılır', () => {
    const s = setup();
    s.ht.connect(); s.gt.connect();
    s.host.send({ type: 'pick', seat: 0, value: 'A' }); s.bus.flush();
    const seen = s.guest.getState();
    expect(seen.phase).toBe('pick');
    expect(seen.picks).toEqual([{ kind: 'team', value: '', by: 0, auto: false, hidden: true }]);
    expect(JSON.stringify(seen)).not.toContain('"A"');
    s.guest.send({ type: 'pick', seat: 1, value: 'B' }); s.bus.flush();
    expect(s.guest.getState().phase).toBe('guess');
    expect(s.guest.getState().picks.map((p) => [p.by, p.value])).toEqual([[0, 'A'], [1, 'B']]);
  });

  it('kaydı olmayan ev sahibi konuğun durumunu devralırsa kendi gizli seçimini yeniden yapar', () => {
    const s = setup();
    s.ht.connect(); s.gt.connect();
    s.host.send({ type: 'pick', seat: 0, value: 'A' }); s.bus.flush();
    s.ht.close(); s.host.dispose();
    const ht2 = new MemTransport(s.bus, 'host-id');
    const host2 = new OnlineDuelSession({ role: 'host', code: 'ABCDE', mode: 'teams', selfName: 'Ali', transport: ht2, world: fake, version: 'v1', clock: () => s.clock.h, autoTick: false, storage: memStore() });
    ht2.connect();
    expect(host2.getState().phase).toBe('pick');
    expect(host2.getState().picks).toHaveLength(0);
    expect(host2.getState().queue.map((q) => q.seat)).toEqual([0, 1]);
  });

  it('rövanş iki oyuncu da isteyince başlar', () => {
    const { host, guest, ht, gt, bus } = setup();
    ht.connect(); gt.connect();
    const round = (first: 0 | 1) => {
      const [a, b] = first === 0 ? [host, guest] : [guest, host];
      a.send({ type: 'pick', seat: first, value: 'A' }); bus.flush();
      b.send({ type: 'pick', seat: first === 0 ? 1 : 0, value: 'B' }); bus.flush();
      host.send({ type: 'guess', seat: 0, text: 'y' }); bus.flush();
      host.send({ type: 'next' }); guest.send({ type: 'next' }); bus.flush();
    };
    round(0); round(1); round(0);
    expect(host.getState().phase).toBe('over');
    expect(guest.getState().winner).toBe(0);
    guest.rematch(); bus.flush();
    expect(host.getNet().rematch).toEqual([false, true]);
    expect(host.getState().phase).toBe('over');
    host.rematch(); bus.flush();
    expect(host.getNet().game).toBe(2);
    expect(guest.getState().phase).toBe('pick');
    expect(guest.getState().scores).toEqual([0, 0]);
  });

  it('farklı veri tabanı sürümleri eşleşmez', () => {
    const { host, guest, ht, gt } = setup({ guestVer: 'v2' });
    ht.connect(); gt.connect();
    expect(host.hasState()).toBe(false);
    expect(host.getNet().ended).toBe('version');
    expect(guest.getNet().ended).toBe('version');
  });
});

describe('eşleşme anında kaybolan mesajlar', () => {
  it('ilk selamlar kaybolsa da selam yinelenir ve maç başlar', () => {
    let now = 1_000_000;
    const bus = new Bus();
    const mk = (role: 'host' | 'guest', id: string) => {
      const t = new MemTransport(bus, id);
      return { t, s: new OnlineDuelSession({ mode: 'teams', role, code: 'ABCDE', selfName: id, transport: t, world: fake, version: 'v', clock: () => now, autoTick: false, storage: null }) };
    };
    const h = mk('host', 'H'), g = mk('guest', 'G');
    // İki taraf bağlanır ama o anki bütün mesajlar kaybolur
    for (const x of [h, g]) { x.t.up = true; x.t.statFns.forEach((f) => f('online')); }
    bus.queue = [];
    expect(h.s.hasState()).toBe(false);
    now += 3000;
    h.s.tick(); g.s.tick(); bus.flush();
    expect(h.s.hasState()).toBe(true);
    expect(g.s.hasState()).toBe(true);
    expect(h.s.getState().phase).toBe('pick');
    expect(g.s.getState().phase).toBe('pick');
    expect(g.s.getNet().live).toBe(true);
  });
});
