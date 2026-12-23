/**
 * Oda kodlu çevrimiçi düello oturumu (iki arkadaş, rastgele eşleşme yok).
 *
 * Mimari: "ev sahibi yetkili" (host-authoritative).
 *  - Odayı kuran oyuncu (ev sahibi, 1. koltuk) oyunun tek doğru kopyasını tutar. Kendi niyetlerini ve konuktan gelen
 *    niyetleri motorun `reduce` fonksiyonuyla uygular, süreleri (tick) o işletir ve her değişiklikte durumu yayınlar.
 *  - Konuk (2. koltuk) yalnızca kendi niyetlerini gönderir ve gelen durumu gösterir. Kendi başına durum değiştirmez.
 *    Ev sahibi gelen niyetteki koltuğu her zaman 1 yapar: konuk başkası adına hamle yapamaz.
 *  - Saat: durumdaki bitiş anları (deadline) ev sahibinin saatine göredir. Konuk ping/pong ile saat farkını ölçer
 *    (en kısa gidiş-dönüş örneği) ve ekrana verirken bitiş anlarını kendi saatine çevirir. Böylece iki ekrandaki sayaçlar
 *    aynı anda biter; cihaz saatleri farklı olsa bile.
 *  - Bağlantı kopması: rakip kanaldan düşünce (presence) oyun duraklar. Ev sahibi süreyi işletmez; rakip
 *    RECONNECT_MS içinde dönerse bitiş anı geçen süre kadar kaydırılır ve oyun kaldığı yerden sürer. Dönmezse maçı
 *    hükmen kaybeder (kalan oyuncu kazanır).
 *  - Oyundan çıkmak (leave → 'bye'): süren maçta çıkan oyuncu maçı hükmen kaybeder, rakibi hemen kazanır. Ev sahibi sayfayı yenilerse durum localStorage'dan (ya da konuğun elindeki son
 *    durumdan, `offer`) geri yüklenir ve geçerli aşamanın süresi baştan başlar.
 *
 * Oturum oyundan bağımsızdır: kurallar `OnlineGame` bağdaştırıcısından gelir. Düello modları için `OnlineDuelSession`
 * (bu dosya), "Yakın Olan Kazanır" için `OnlineQuizSession` (src/lib/quiz/online.ts) aynı oda/kanal altyapısını kullanır.
 *
 * Taşıma katmanı (DuelTransport) soyuttur: gerçek oyunda Supabase Realtime kanalı (src/lib/duel/room.ts), testlerde
 * bellek içi sahte kanal.
 */
import { hidePicksFrom, newDuel, reduce, restartTimer, shiftDeadline, type DuelAction, type DuelIntent, type DuelMode, type DuelState, type DuelWorld, type Seat } from './engine';
import type { DuelSession, OnlineControls } from './local';
import { cleanAvatarId, cleanTeamId } from '../../data/profileOptions';
import { NO_LOOK, cleanLook, type Look } from '../../data/shop';
import { validFreezeFields } from '../jokers';

/**
 * Oda modları: iki düello modu + "Yakın Olan Kazanır" (sayı tahmini) + Futbol X-O-X + Saatli Bomba. Veri tabanındaki
 * duel_rooms.mode ile aynı (xox: supabase/migrations/008_xox_rooms.sql, bomba: 011_bomba_rooms.sql).
 */
export type RoomMode = DuelMode | 'yakin' | 'xox' | 'bomba';
export const ROOM_MODES: readonly RoomMode[] = ['teams', 'teamNat', 'yakin', 'xox', 'bomba'];

/** Çevrimiçi oturumun her oyundan beklediği en temel durum alanları */
export interface NetGameState {
  names: [string, string];
  round: number;
  /** 'result' = raunt sonucu (iki oyuncu hazır olunca 'next'), 'over' = maç bitti; diğerleri oyuna özel */
  phase: string;
  /** Geçerli aşamanın bittiği an (ev sahibi saati) */
  deadline: number;
  winner: Seat | null;
  /** Maçı hükmen kaybeden koltuk (çıktı / bağlantısı dönmedi) */
  forfeit?: Seat | null;
  rev: number;
}

/** Süren maçı `loser` aleyhine hükmen bitirir (iki oyun motoru için ortak) */
export function forfeitState<S extends NetGameState>(s: S, loser: Seat, now: number): S {
  if (s.phase === 'over') return s;
  return { ...s, phase: 'over', winner: loser === 0 ? 1 : 0, forfeit: loser, deadline: now, rev: s.rev + 1 };
}

export type GameAction<I> = (I | { type: 'tick' } | { type: 'next' }) & { now: number };

/** Bir oyunun kurallarını çevrimiçi oturuma bağlar (motorun kendisi saf ve ağdan habersiz kalır). */
export interface OnlineGame<S extends NetGameState, I extends { type: string }> {
  readonly mode: RoomMode;
  /** Ev sahibinin oyunu localStorage'a kaydettiği anahtar */
  readonly saveKey: string;
  /** Konuğun gönderebileceği niyet türleri ('next' ayrıca işlenir) */
  readonly intentTypes: readonly string[];
  start(names: [string, string], now: number): S;
  reduce(s: S, a: GameAction<I>): S;
  restartTimer(s: S, now: number): S;
  shiftDeadline(s: S, ms: number): S;
  validate(v: unknown): v is S;
  /** Kanala gönderilmeden önce rakibin görmemesi gereken bilgileri gizler (ör. henüz açıklanmamış tahminler) */
  publicView?(s: S): S;
}

/* ------------------------------ Oda kodu ------------------------------ */

/** Karıştırılabilen I, O, 0, 1 yok. Veri tabanındaki create_duel_room ile aynı alfabe olmalı. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LEN = 5;

/** Kullanıcının yazdığı kodu düzeltir (boşluk/tire atılır, Türkçe i/ı harfleri, küçük harf); geçersizse null. */
export function normalizeRoomCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.replace(/[\s-]/g, '').replace(/[iıİ]/g, 'I').toUpperCase();
  if (s.length !== ROOM_CODE_LEN) return null;
  for (const ch of s) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return s;
}

/* ------------------------------ Protokol ------------------------------ */

/** 2: düello seçimleri gizli ve aynı anda (eski sürümle eşleşmesin) */
export const PROTOCOL = 2;
/** Rakip bu kadar süre geri dönmezse maç biter */
export const RECONNECT_MS = 60_000;
const TICK_MS = 200;
/** Maç başlamadıysa selam bu aralıkla, en çok HELLO_TRIES kez yinelenir (ilk selam/durum mesajı kaybolduysa) */
const HELLO_RETRY_MS = 2500;
const HELLO_TRIES = 8;
const SAVE_KEY = 'fsg.duelroom.v1';
/** Kayıtlı oyun bu kadar eskiyse geri yüklenmez */
const SAVE_MAX_AGE = 10 * 60_000;

export type Role = 'host' | 'guest';
export type LinkStatus = 'connecting' | 'online' | 'offline';

export type NetMsg<S = unknown, I = unknown> =
  | { t: 'hello'; from: string; role: Role; name: string; ver: string; proto: number; reply?: boolean; avatar?: string | null; team?: string | null; look?: Look }
  | { t: 'state'; from: string; game: number; state: S; hostNow: number; ready: [boolean, boolean]; rematch: [boolean, boolean]; paused: boolean }
  | { t: 'intent'; from: string; intent: I }
  | { t: 'ready'; from: string; what: 'next' | 'rematch'; game: number; round: number }
  | { t: 'ping'; from: string; id: number; t0: number }
  | { t: 'pong'; from: string; id: number; t0: number; hostNow: number }
  | { t: 'offer'; from: string; game: number; state: S }
  | { t: 'bye'; from: string };

export type DuelMsg = NetMsg<DuelState, DuelIntent>;

/** Oyuncular arasındaki kanal. `presence` bu kanalda şu an bağlı olan kullanıcı kimlikleridir (kendisi dahil olabilir). */
export interface DuelTransport {
  readonly selfId: string;
  send(msg: NetMsg): void;
  onMessage(fn: (m: NetMsg) => void): void;
  onPresence(fn: (ids: string[]) => void): void;
  onStatus(fn: (s: LinkStatus) => void): void;
  /** Kanalı kapatıp yeniden bağlanır (isteğe bağlı) */
  reconnect?(): void;
  close(): void;
}

export interface NetState {
  role: Role;
  seat: Seat;
  code: string;
  mode: RoomMode;
  /** Bu cihazın kanal bağlantısı */
  link: LinkStatus;
  /** Rakip odaya hiç katılmadıysa null */
  opponent: { name: string; present: boolean; avatar: string | null; team: string | null; look: Look } | null;
  /** Oyun duraklatıldıysa başladığı an (bu cihazın saati); duraklama yoksa null */
  pausedSince: number | null;
  /** Maç bağlantı yüzünden bittiyse nedeni */
  /**
   * opponent-quit = rakip "Oyundan çık" dedi; opponent-left = rakip RECONNECT_MS içinde dönmedi (ikisinde de maç
   * sürüyorduysa bu oyuncu hükmen kazanır); lost = kendi bağlantımız RECONNECT_MS içinde dönmedi (hükmen yenilgi).
   */
  ended: null | 'opponent-quit' | 'opponent-left' | 'left' | 'lost' | 'version';
  ready: [boolean, boolean];
  rematch: [boolean, boolean];
  /** Kaçıncı maç (rövanşlarda artar) */
  game: number;
  /** Maç başladı ve henüz bitmedi (bu sırada çıkmak hükmen yenilgidir) */
  live: boolean;
  /** `ended` maçı hükmen bitirdi (false: maç zaten bitmişken ayrılındı) */
  byForfeit: boolean;
}

export interface OnlineSessionOptions {
  role: Role;
  code: string;
  selfName: string;
  /** Profildeki hazır avatar ve tutulan takım (rakibe "hello" ile gönderilir; yalnızca görünüm) */
  selfAvatar?: string | null;
  selfTeam?: string | null;
  /** Takılı çerçeve / rozet / isim efekti (yalnızca görünüm) */
  selfLook?: Look;
  transport: DuelTransport;
  /** İki tarafın aynı veri tabanını kullandığını doğrulamak için sürüm dizgesi */
  version: string;
  clock?: () => number;
  autoTick?: boolean;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
}

export interface OnlineDuelOptions extends OnlineSessionOptions {
  mode: DuelMode;
  world: DuelWorld;
}

type Listener<T> = (v: T) => void;

/** Oyundan bağımsız, ev sahibi yetkili iki kişilik çevrimiçi oturum */
export class OnlineSession<S extends NetGameState, I extends { type: string }> implements OnlineControls {
  readonly seats: Seat[];
  readonly online: OnlineControls = this;
  private readonly role: Role;
  private readonly seat: Seat;
  private readonly t: DuelTransport;
  private readonly g: OnlineGame<S, I>;
  private readonly clock: () => number;
  private readonly storage: OnlineSessionOptions['storage'];
  private readonly opts: OnlineSessionOptions;

  /** Ev sahibi saatine göre gerçek durum */
  private state: S | null = null;
  private game = 0;
  /** Konuk için: ev sahibi saati − bu cihazın saati */
  private offset = 0;
  private bestRtt = Infinity;
  private bestRttAt = 0;
  private pingId = 0;
  private pings = 0;
  private view: { src: S; offset: number; out: S } | null = null;

  private oppId: string | null = null;
  private oppName: string | null = null;
  private oppAvatar: string | null = null;
  private oppTeam: string | null = null;
  private oppLook: Look = NO_LOOK;
  private oppPresent = false;
  private link: LinkStatus = 'connecting';
  private pauseStart: number | null = null;
  private linkLostAt: number | null = null;
  private oppGoneAt: number | null = null;
  private ended: NetState['ended'] = null;
  private ready: [boolean, boolean] = [false, false];
  private rematchReq: [boolean, boolean] = [false, false];
  private hostPaused = false;
  private lastSave = 0;

  private subs = new Set<Listener<S>>();
  private netSubs = new Set<Listener<NetState>>();
  private net: NetState;
  private timer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

  constructor(opts: OnlineSessionOptions, game: OnlineGame<S, I>) {
    this.opts = opts;
    this.g = game;
    this.role = opts.role;
    this.seat = opts.role === 'host' ? 0 : 1;
    this.seats = [this.seat];
    this.t = opts.transport;
    this.clock = opts.clock || (() => Date.now());
    this.storage = opts.storage === undefined ? (typeof localStorage !== 'undefined' ? localStorage : null) : opts.storage;
    if (this.role === 'host') this.restoreSaved();
    this.net = this.buildNet();
    this.t.onMessage((m) => this.onMessage(m as NetMsg<S, I>));
    this.t.onPresence((ids) => this.onPresence(ids));
    this.t.onStatus((s) => this.onLink(s));
    if (opts.autoTick !== false) this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  /* ---------------- DuelSession ---------------- */

  /** Maç başladı mı? (rakip katılmadan önce false) */
  hasState(): boolean { return !!this.state; }

  getState(): S {
    const s = this.state;
    if (!s) throw new Error('Maç henüz başlamadı');
    if (this.role === 'host' || !this.offset) return s;
    if (this.view && this.view.src === s && this.view.offset === this.offset) return this.view.out;
    // Donma bitişi de ev sahibi saatiyle gelir (Süre Dondur jokeri)
    const fz = (s as { frozenUntil?: number }).frozenUntil;
    const out = { ...s, deadline: s.deadline - this.offset, ...(typeof fz === 'number' ? { frozenUntil: fz - this.offset } : {}) };
    this.view = { src: s, offset: this.offset, out };
    return out;
  }

  subscribe(fn: Listener<S>) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }

  send(intent: I | { type: 'next' }) {
    if (!this.state || this.ended) return;
    if (intent.type === 'next') { this.markReady(this.seat); return; }
    const own = { ...intent, seat: this.seat } as I;
    if (this.role === 'host') { if (!this.isPaused()) this.apply({ ...own, now: this.clock() } as GameAction<I>); }
    else this.t.send({ t: 'intent', from: this.t.selfId, intent: own });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.t.close();
    this.subs.clear();
    this.netSubs.clear();
  }

  /* ---------------- OnlineControls ---------------- */

  getNet(): NetState { return this.net; }
  subscribeNet(fn: Listener<NetState>) { this.netSubs.add(fn); return () => { this.netSubs.delete(fn); }; }

  rematch() {
    if (!this.state || this.state.phase !== 'over' || this.ended) return;
    if (this.role === 'host') this.markRematch(0);
    else { this.rematchReq = [this.rematchReq[0], true]; this.emitNet(); this.t.send({ t: 'ready', from: this.t.selfId, what: 'rematch', game: this.game, round: this.state.round }); }
  }

  reconnect() {
    if (this.ended === 'lost') { this.ended = null; this.linkLostAt = null; }
    this.t.reconnect?.();
    this.emitNet();
  }

  /** Bilerek çıkış: rakibe 'bye' gider; maç sürüyorsa rakip hükmen kazanır. */
  leave() {
    if (!this.disposed) this.t.send({ t: 'bye', from: this.t.selfId });
    this.clearSaved();
    this.ended = 'left';
    this.emitNet();
    this.dispose();
  }

  /* ---------------- Zaman ---------------- */

  tick() {
    if (this.disposed) return;
    const now = this.clock();
    if (this.ended) return;
    // Kendi bağlantımız uzun süre gelmezse
    if (this.link !== 'online' && this.linkLostAt !== null && now - this.linkLostAt > RECONNECT_MS) { this.endByForfeit('lost', this.seat); return; }
    // Rakip uzun süre dönmezse hükmen kazanırız
    if (this.oppId && !this.oppPresent && this.oppGoneAt !== null && now - this.oppGoneAt > RECONNECT_MS && this.state && this.state.phase !== 'over') {
      this.endByForfeit('opponent-left', this.seat === 0 ? 1 : 0); return;
    }
    if (!this.state && this.link === 'online' && this.helloTries < HELLO_TRIES && now - this.lastHelloAt >= HELLO_RETRY_MS) {
      this.helloTries++;
      this.sendHello(false);
    }
    if (this.role === 'guest') {
      // Saat farkını ilk saniyelerde sık, sonra seyrek ölç
      const every = this.pings < 5 ? 1000 : 10_000;
      if (this.link === 'online' && this.oppPresent && now - (this.lastPingAt || 0) >= every) this.sendPing(now);
      return;
    }
    this.updatePause(now);
    if (!this.state || this.isPaused()) return;
    this.apply({ type: 'tick', now });
    if (now - this.lastSave > 2000) this.save(now);
  }
  private lastPingAt = 0;
  private lastHelloAt = 0;
  private helloTries = 0;

  private sendPing(now: number) {
    this.lastPingAt = now;
    this.pings++;
    this.t.send({ t: 'ping', from: this.t.selfId, id: ++this.pingId, t0: now });
  }

  /* ---------------- Gelen mesajlar ---------------- */

  private onMessage(m: NetMsg<S, I>) {
    if (this.disposed || !m || m.from === this.t.selfId) return;
    if (this.oppId && m.from !== this.oppId && m.t !== 'hello') return;
    switch (m.t) {
      case 'hello': return this.onHello(m);
      case 'bye':
        if (m.from !== this.oppId) return;
        if (this.ended) { this.oppPresent = false; return this.emitNet(); }
        this.oppPresent = false;
        this.oppGoneAt = this.clock();
        return this.endByForfeit('opponent-quit', this.seat === 0 ? 1 : 0);
      case 'ping':
        if (this.role === 'host') this.t.send({ t: 'pong', from: this.t.selfId, id: m.id, t0: m.t0, hostNow: this.clock() });
        return;
      case 'pong': return this.onPong(m);
      case 'intent': {
        if (this.role !== 'host' || !this.state || this.ended || this.isPaused()) return;
        const i = m.intent as { type?: unknown } | null;
        if (!i || typeof i !== 'object' || typeof i.type !== 'string') return;
        if (i.type === 'next') return this.markReady(1);
        if (!this.g.intentTypes.includes(i.type)) return;
        return this.apply({ ...i, seat: 1, now: this.clock() } as GameAction<I>);
      }
      case 'ready':
        if (this.role !== 'host' || !this.state || m.game !== this.game) return;
        if (m.what === 'next') { if (m.round === this.state.round) this.markReady(1); }
        else this.markRematch(1);
        return;
      case 'offer':
        if (this.role !== 'host' || this.ended || !this.g.validate(m.state)) return;
        if (!this.state || m.game > this.game || (m.game === this.game && m.state.rev > this.state.rev)) {
          this.game = m.game;
          this.state = this.g.restartTimer(m.state, this.clock());
          this.ready = [false, false];
          this.afterChange(true);
        }
        return;
      case 'state': return this.onState(m);
    }
  }

  private onHello(m: Extract<NetMsg<S, I>, { t: 'hello' }>) {
    if (m.role === this.role) return; // aynı rolde ikinci sekme: yoksay
    if (this.oppId && m.from !== this.oppId) return; // odada zaten başka bir rakip var
    this.oppId = m.from;
    this.oppName = (m.name || 'Rakip').slice(0, 40);
    // Rakipten gelen değer güvenilmez: yalnızca bilinen avatar/takım kimlikleri kabul edilir
    this.oppAvatar = cleanAvatarId(m.avatar);
    this.oppTeam = cleanTeamId(m.team);
    this.oppLook = cleanLook(m.look);
    this.setOppPresent(true);
    if (m.ver !== this.opts.version || m.proto !== PROTOCOL) {
      this.ended = 'version';
      if (!m.reply) this.sendHello(true);
      return this.emitNet();
    }
    if (!m.reply) this.sendHello(true);
    if (this.role === 'host') {
      if (!this.state) {
        this.game = 1;
        this.state = this.g.start([this.opts.selfName, this.oppName], this.clock());
        this.afterChange(true);
      } else {
        // İsim değiştiyse güncelle (ör. konuk yeniden girdi)
        if (this.state.names[1] !== this.oppName) this.state = { ...this.state, names: [this.state.names[0], this.oppName], rev: this.state.rev + 1 };
        this.updatePause(this.clock());
        this.broadcast();
      }
    } else if (this.state) {
      // Ev sahibi (yeniden) geldi: elimizdeki son durumu sun; onunki daha yeniyse yoksayar.
      this.t.send({ t: 'offer', from: this.t.selfId, game: this.game, state: this.state } as NetMsg);
    }
    this.emitNet();
  }

  private onPong(m: Extract<NetMsg<S, I>, { t: 'pong' }>) {
    if (this.role !== 'guest') return;
    const now = this.clock();
    const rtt = now - m.t0;
    if (rtt < 0 || rtt > 10_000) return;
    // En kısa gidiş-dönüş en doğru ölçümdür; eski ölçümler bir dakika sonra yenilenir.
    if (rtt <= this.bestRtt || now - this.bestRttAt > 60_000) {
      this.bestRtt = rtt;
      this.bestRttAt = now;
      const off = Math.round(m.hostNow + rtt / 2 - now);
      if (Math.abs(off - this.offset) > 30) { this.offset = off; if (this.state) this.emitState(); }
    }
  }

  private onState(m: Extract<NetMsg<S, I>, { t: 'state' }>) {
    if (this.role !== 'guest' || !this.g.validate(m.state)) return;
    // Maç bizde hükmen bittiyse (rakip çıktı / dönmedi) aynı maçın süren hâli geri getirilmez
    if (this.ended && this.state?.phase === 'over' && m.game === this.game && m.state.phase !== 'over') return;
    this.oppId = m.from;
    if (!this.oppPresent) this.setOppPresent(true);
    const newer = !this.state || m.game > this.game || (m.game === this.game && m.state.rev >= this.state.rev);
    if (!this.state && !this.pings) {
      // İlk durum: saat farkını kabaca hemen al (ping sonucu gelince düzelir)
      this.offset = Math.round(m.hostNow - this.clock());
    }
    this.hostPaused = m.paused;
    this.ready = m.ready;
    if (m.game !== this.game || newer) this.rematchReq = m.rematch;
    if (newer) {
      const changed = this.state !== m.state && (!this.state || this.game !== m.game || this.state.rev !== m.state.rev);
      this.game = m.game;
      this.state = m.state;
      if (changed) this.emitState();
    }
    this.emitNet();
  }

  /* ---------------- Varlık / bağlantı ---------------- */

  private onPresence(ids: string[]) {
    if (this.disposed) return;
    const others = ids.filter((id) => id !== this.t.selfId);
    if (!this.oppId) {
      // Rakibi kimliğiyle henüz tanımıyoruz; selam mesajını bekle, ama varlığını görünce selam gönder.
      if (others.length) this.sendHello(false);
      return;
    }
    const present = others.includes(this.oppId);
    if (present && !this.oppPresent) this.sendHello(false);
    this.setOppPresent(present);
  }

  private setOppPresent(p: boolean) {
    if (p === this.oppPresent) return;
    this.oppPresent = p;
    this.oppGoneAt = p ? null : this.clock();
    if (this.role === 'host') { this.updatePause(this.clock()); this.broadcast(); }
    this.emitNet();
  }

  private onLink(s: LinkStatus) {
    if (this.disposed || s === this.link) return;
    this.link = s;
    const now = this.clock();
    if (s === 'online') {
      this.linkLostAt = null;
      this.helloTries = 0;
      this.sendHello(false);
    } else if (this.linkLostAt === null) this.linkLostAt = now;
    if (this.role === 'host') this.updatePause(now);
    this.emitNet();
  }

  private sendHello(reply: boolean) {
    if (this.link !== 'online') return;
    this.lastHelloAt = this.clock();
    this.t.send({ t: 'hello', from: this.t.selfId, role: this.role, name: this.opts.selfName, ver: this.opts.version, proto: PROTOCOL, reply, avatar: this.opts.selfAvatar ?? null, team: this.opts.selfTeam ?? null, look: this.opts.selfLook ?? NO_LOOK });
  }

  /* ---------------- Ev sahibi: duraklatma, hazır, rövanş ---------------- */

  private isPaused(): boolean {
    return this.role === 'host' ? this.pauseStart !== null : this.hostPaused;
  }

  /** Ev sahibi: rakip yoksa ya da kendi bağlantımız yoksa oyunu duraklat; ikisi de dönünce süreleri kaydırıp devam et. */
  private updatePause(now: number) {
    if (this.role !== 'host' || !this.state) return;
    const shouldPause = this.state.phase !== 'over' && (!this.oppPresent || this.link !== 'online');
    if (shouldPause && this.pauseStart === null) { this.pauseStart = now; this.save(now); this.emitNet(); }
    else if (!shouldPause && this.pauseStart !== null) {
      const away = now - this.pauseStart;
      this.pauseStart = null;
      this.state = this.g.shiftDeadline(this.state, away);
      this.afterChange(true);
    }
  }

  /**
   * Maçı bağlantı/çıkış yüzünden bitirir. Maç sürüyorsa `loser` hükmen kaybeder: durum 'over' olur, kazanan yazılır.
   * Ev sahibi bu son durumu kaydetmez (geri yüklenmesin) ama yayınlar: rakip geri gelirse sonucu görür.
   */
  private endByForfeit(why: 'opponent-quit' | 'opponent-left' | 'lost', loser: Seat) {
    this.ended = why;
    this.pauseStart = null;
    if (this.state && this.state.phase !== 'over') {
      this.state = forfeitState(this.state, loser, this.clock());
      this.ready = [false, false];
      this.broadcast();
      this.emitState();
    }
    this.clearSaved();
    this.emitNet();
  }

  private markReady(seat: Seat) {
    const s = this.state;
    if (!s || s.phase !== 'result') return;
    if (this.role === 'guest') {
      this.ready = [this.ready[0], true];
      this.emitNet();
      this.t.send({ t: 'ready', from: this.t.selfId, what: 'next', game: this.game, round: s.round });
      return;
    }
    if (this.isPaused()) return;
    const r: [boolean, boolean] = [...this.ready];
    r[seat] = true;
    this.ready = r;
    if (r[0] && r[1]) this.apply({ type: 'next', now: this.clock() });
    else { this.broadcast(); this.emitNet(); }
  }

  private markRematch(seat: Seat) {
    if (!this.state || this.state.phase !== 'over') return;
    const r: [boolean, boolean] = [...this.rematchReq];
    r[seat] = true;
    this.rematchReq = r;
    if (r[0] && r[1]) {
      this.game += 1;
      this.rematchReq = [false, false];
      this.ready = [false, false];
      this.state = this.g.start(this.state.names, this.clock());
      this.afterChange(true);
    } else { this.broadcast(); this.emitNet(); }
  }

  private apply(a: GameAction<I>) {
    const s = this.state;
    if (!s) return;
    const next = this.g.reduce(s, a);
    if (next === s) return;
    const resetReady = next.phase !== s.phase || next.round !== s.round;
    this.state = next;
    if (resetReady) this.ready = [false, false];
    this.afterChange(true);
  }

  private afterChange(emit: boolean) {
    this.save(this.clock());
    this.broadcast();
    if (emit) this.emitState();
    this.emitNet();
  }

  private broadcast() {
    if (this.role !== 'host' || !this.state || this.link !== 'online') return;
    const state = this.g.publicView ? this.g.publicView(this.state) : this.state;
    this.t.send({ t: 'state', from: this.t.selfId, game: this.game, state, hostNow: this.clock(), ready: this.ready, rematch: this.rematchReq, paused: this.pauseStart !== null });
  }

  /* ---------------- Kayıt (yalnızca ev sahibi) ---------------- */

  private save(now: number) {
    if (this.role !== 'host' || !this.storage || !this.state) return;
    this.lastSave = now;
    try { this.storage.setItem(this.g.saveKey, JSON.stringify({ code: this.opts.code, game: this.game, state: this.state, at: now })); } catch { /* yoksay */ }
  }

  private restoreSaved() {
    if (!this.storage) return;
    try {
      const v = JSON.parse(this.storage.getItem(this.g.saveKey) || 'null');
      const now = this.clock();
      if (v && v.code === this.opts.code && this.g.validate(v.state) && v.state.phase !== 'over' && typeof v.at === 'number' && now - v.at < SAVE_MAX_AGE) {
        this.game = Number(v.game) || 1;
        this.state = this.g.restartTimer(v.state, now);
        this.oppName = v.state.names[1];
      }
    } catch { /* yoksay */ }
  }

  private clearSaved() {
    try { if (this.role === 'host') this.storage?.removeItem(this.g.saveKey); } catch { /* yoksay */ }
  }

  /* ---------------- Yayın ---------------- */

  private buildNet(): NetState {
    return {
      role: this.role, seat: this.seat, code: this.opts.code, mode: this.g.mode, link: this.link,
      opponent: this.oppName === null ? null : { name: this.oppName, present: this.oppPresent, avatar: this.oppAvatar, team: this.oppTeam, look: this.oppLook },
      pausedSince: this.role === 'host' ? this.pauseStart : this.guestPauseSince(),
      ended: this.ended, ready: this.ready, rematch: this.rematchReq, game: this.game,
      live: !!this.state && this.state.phase !== 'over' && !this.ended,
      byForfeit: !!this.ended && this.state?.forfeit != null,
    };
  }

  private guestPauseAt: number | null = null;
  private guestPauseSince(): number | null {
    const paused = !!this.state && this.state.phase !== 'over' && (this.hostPaused || (!!this.oppId && !this.oppPresent));
    if (!paused) this.guestPauseAt = null;
    else if (this.guestPauseAt === null) this.guestPauseAt = this.oppGoneAt ?? this.clock();
    return this.guestPauseAt;
  }

  private emitNet() {
    if (this.disposed) return;
    const n = this.buildNet();
    const o = this.net;
    if (o && JSON.stringify(o) === JSON.stringify(n)) return;
    this.net = n;
    for (const fn of this.netSubs) fn(n);
  }

  private emitState() {
    if (this.disposed || !this.state) return;
    const s = this.getState();
    for (const fn of this.subs) fn(s);
  }
}

/* ------------------------------ Düello bağdaştırıcısı ------------------------------ */

export function duelGame(mode: DuelMode, world: DuelWorld): OnlineGame<DuelState, DuelIntent> {
  return {
    mode,
    saveKey: SAVE_KEY,
    intentTypes: ['pick', 'guess', 'freeze'],
    start: (names, now) => newDuel(mode, names, now),
    reduce: (s, a) => reduce(s, a as DuelAction, world),
    restartTimer,
    shiftDeadline,
    validate: validState,
    // Ev sahibi 0. koltuk: seçim aşamasında kendi seçiminin değeri konuğa gönderilmez, yalnızca "seçti" bilgisi gider
    publicView: (s) => hidePicksFrom(s, 1),
  };
}

/** Oda kodlu çevrimiçi düello ("2 Takım, 1 Futbolcu" / "1 Takım, 1 Milliyet, 1 Futbolcu") */
export class OnlineDuelSession extends OnlineSession<DuelState, DuelIntent> implements DuelSession {
  constructor(opts: OnlineDuelOptions) { super(opts, duelGame(opts.mode, opts.world)); }
}

/** Ağdan gelen durumun en temel biçim denetimi (bozuk/eski sürüm mesajlarına karşı) */
function validState(s: unknown): s is DuelState {
  const x = s as DuelState;
  return !!x && typeof x === 'object' && (x.mode === 'teams' || x.mode === 'teamNat') && Array.isArray(x.names) && Array.isArray(x.scores)
    && typeof x.rev === 'number' && typeof x.deadline === 'number' && typeof x.round === 'number' && Array.isArray(x.picks) && Array.isArray(x.queue)
    && (x.pickStyle === 'together' || x.pickStyle === 'turns') && typeof x.pickTry === 'number'
    && ['pick', 'guess', 'result', 'over'].includes(x.phase) && validFreezeFields(x);
}
