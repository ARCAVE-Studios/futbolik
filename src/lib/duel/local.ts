/**
 * Düello oturumu: oyun durumunu tutan "ev sahibi" ile oyuncu ekranları arasındaki bağlantı.
 *
 * Arayüz yalnızca `DuelSession` arayüzünü bilir: durumu okur/abone olur ve oyuncu niyetlerini (seçim, tahmin) gönderir.
 *  - Yerel test modu (bugün): `LocalDuelSession` aynı cihazda iki oyuncuyu da barındırır; niyetler doğrudan motora gider.
 *  - Çevrimiçi (oda kodlu): `OnlineDuelSession` (src/lib/duel/online.ts) aynı arayüzü uygular. Odayı kuran oyuncu ev
 *    sahibidir: `reduce` ile durumu ilerletir ve her değişiklikte durumu (rev numarasıyla) yayınlar; konuk yalnızca kendi
 *    koltuğu adına niyet gönderir ve gelen durumu gösterir. Motor değişmez; arayüz `online` alanına bakarak ek bilgileri
 *    (rakip bağlantısı, rövanş isteği) gösterir.
 */
import { newDuel, reduce, type DuelIntent, type DuelMode, type DuelState, type DuelWorld } from './engine';
import type { NetState } from './online';

/** Yalnızca çevrimiçi oturumlarda bulunan ek denetimler */
export interface OnlineControls {
  getNet(): NetState;
  subscribeNet(fn: (n: NetState) => void): () => void;
  /** Maç bitince rövanş isteği (iki oyuncu da isteyince yeni maç başlar) */
  rematch(): void;
  /** Bağlantı koptuysa kanala yeniden bağlanmayı dener */
  reconnect(): void;
  /** Odadan bilerek çıkış (rakibe haber verilir) */
  leave(): void;
}

export interface DuelSession {
  getState(): DuelState;
  subscribe(fn: (s: DuelState) => void): () => void;
  send(intent: DuelIntent): void;
  /** Bu ekranın kontrol ettiği koltuklar (yerelde ikisi, çevrimiçinde biri) */
  readonly seats: (0 | 1)[];
  /** Çevrimiçi oturumda dolu; yerelde yok */
  readonly online?: OnlineControls;
  dispose(): void;
}

export class LocalDuelSession implements DuelSession {
  readonly seats: (0 | 1)[] = [0, 1];
  private state: DuelState;
  private subs = new Set<(s: DuelState) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(mode: DuelMode, names: [string, string], private world: DuelWorld, private clock: () => number = () => Date.now(), autoTick = true) {
    // Aynı cihazda seçimler sırayla yapılır; ikinci oyuncuya ilkinin seçimi gösterilmez (bkz. engine.ts)
    const now = clock();
    this.state = newDuel(mode, names, now, (now % 2147483647) | 0, 'turns');
    if (autoTick) this.timer = setInterval(() => this.tick(), 200);
  }

  getState() { return this.state; }
  subscribe(fn: (s: DuelState) => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
  send(intent: DuelIntent) { this.apply({ ...intent, now: this.clock() }); }
  tick() { this.apply({ type: 'tick', now: this.clock() }); }
  dispose() { if (this.timer) clearInterval(this.timer); this.timer = null; this.subs.clear(); }

  private apply(a: Parameters<typeof reduce>[1]) {
    const next = reduce(this.state, a, this.world);
    if (next === this.state) return;
    this.state = next;
    for (const fn of this.subs) fn(next);
  }
}
