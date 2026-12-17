/**
 * Ses efektleri (Web Audio API, harici dosya yok) ve konfeti parçacıkları (tek canvas, iş bitince kendini kapatır).
 * Ayar: fsg.fx.v1 = { sound: boolean }.
 */

const KEY = 'fsg.fx.v1';

interface FxPrefs { sound: boolean }
function loadPrefs(): FxPrefs {
  try { const p = JSON.parse(localStorage.getItem(KEY) || 'null'); if (p && typeof p.sound === 'boolean') return p; } catch { /* yoksay */ }
  return { sound: true };
}
let prefs: FxPrefs = typeof localStorage !== 'undefined' ? loadPrefs() : { sound: true };
const listeners = new Set<() => void>();

export function soundOn(): boolean { return prefs.sound; }
export function setSound(on: boolean): void {
  prefs = { ...prefs, sound: on };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* yoksay */ }
  listeners.forEach((f) => f());
  if (on) sfx.tap();
}
export function onFxChange(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- Ses

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function ac(): AudioContext | null {
  if (!prefs.sound || typeof window === 'undefined') return null;
  const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  if (!ctx) {
    try {
      ctx = new C();
      master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
    } catch { ctx = null; return null; }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => { /* yoksay */ });
  return ctx;
}

interface Tone { f: number; f2?: number; t?: number; d: number; type?: OscillatorType; v?: number; a?: number }

/** Tek bir osilatör notası: hızlı atak, üstel sönüm. */
function tone(c: AudioContext, { f, f2, t = 0, d, type = 'sine', v = 0.3, a = 0.005 }: Tone) {
  const at = c.currentTime + t;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, at + d);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(v, at + a);
  g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  o.connect(g); g.connect(master!);
  o.start(at); o.stop(at + d + 0.02);
}

/** Filtrelenmiş beyaz gürültü (whoosh, tık). */
function noise(c: AudioContext, { t = 0, d, v = 0.2, from = 400, to = 3000, q = 1.2 }: { t?: number; d: number; v?: number; from?: number; to?: number; q?: number }) {
  const at = c.currentTime + t;
  const len = Math.ceil(c.sampleRate * d);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
  bp.frequency.setValueAtTime(from, at); bp.frequency.exponentialRampToValueAtTime(to, at + d);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(v, at + d * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  src.connect(bp); bp.connect(g); g.connect(master!);
  src.start(at); src.stop(at + d + 0.02);
}

let lastTap = 0;
const play = (fn: (c: AudioContext) => void) => () => { const c = ac(); if (c) try { fn(c); } catch { /* yoksay */ } };

export const sfx = {
  /** Düğme tıklaması: çok kısa, yumuşak. */
  tap: () => {
    const n = performance.now(); if (n - lastTap < 40) return; lastTap = n;
    play((c) => { tone(c, { f: 1100, f2: 700, d: 0.05, type: 'triangle', v: 0.12, a: 0.002 }); })();
  },
  /** Doğru cevap: iki notalı parlak çan. */
  correct: play((c) => {
    tone(c, { f: 880, d: 0.32, type: 'sine', v: 0.28 });
    tone(c, { f: 1318.5, t: 0.08, d: 0.45, type: 'sine', v: 0.26 });
    tone(c, { f: 2637, t: 0.08, d: 0.25, type: 'sine', v: 0.05 });
  }),
  /** Tam isabet / tam puan: üç notalı arpej. */
  perfect: play((c) => {
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(c, { f, t: i * 0.07, d: 0.4, type: 'triangle', v: 0.2 }));
  }),
  /** Yanlış cevap: yumuşak, inen "bıyt". */
  wrong: play((c) => {
    tone(c, { f: 220, f2: 110, d: 0.32, type: 'sawtooth', v: 0.09 });
    tone(c, { f: 160, f2: 80, d: 0.35, type: 'sine', v: 0.3 });
  }),
  /** Seri kilometre taşı: kısa fanfar. */
  fanfare: play((c) => {
    const seq: [number, number, number][] = [[523.25, 0, 0.14], [659.25, 0.12, 0.14], [783.99, 0.24, 0.14], [1046.5, 0.38, 0.6]];
    seq.forEach(([f, t, d]) => {
      tone(c, { f, t, d, type: 'square', v: 0.07 });
      tone(c, { f, t, d: d + 0.1, type: 'triangle', v: 0.2 });
    });
    [1318.5, 1568].forEach((f) => tone(c, { f, t: 0.38, d: 0.7, type: 'triangle', v: 0.12 }));
    noise(c, { t: 0.38, d: 0.5, v: 0.05, from: 6000, to: 9000, q: 0.6 });
  }),
  /** Oyun başlangıcı: kısa whoosh + yükselen ton. */
  start: play((c) => {
    noise(c, { d: 0.35, v: 0.22, from: 300, to: 4000, q: 0.9 });
    tone(c, { f: 330, f2: 990, t: 0.05, d: 0.3, type: 'triangle', v: 0.1 });
  }),
  /** Yeni soru: çok hafif whoosh. */
  next: play((c) => { noise(c, { d: 0.18, v: 0.08, from: 800, to: 3500, q: 1 }); }),
  /** Saatli Bomba: patlama (alçak gürültü + inen gümbürtü). */
  boom: play((c) => {
    noise(c, { d: 0.9, v: 0.5, from: 1800, to: 60, q: 0.5 });
    tone(c, { f: 120, f2: 30, d: 0.8, type: 'sine', v: 0.55, a: 0.003 });
    tone(c, { f: 70, f2: 25, t: 0.05, d: 1, type: 'triangle', v: 0.35 });
  }),
  /** Geri sayım tıkı. */
  tick: play((c) => { tone(c, { f: 1500, d: 0.04, type: 'square', v: 0.05, a: 0.001 }); }),
  /** Son saniyeler: biraz daha belirgin tık. */
  tickUrgent: play((c) => { tone(c, { f: 1900, d: 0.06, type: 'square', v: 0.08, a: 0.001 }); }),
  /** Oyun sonu / maç kazanıldı. */
  win: play((c) => {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(c, { f, t: i * 0.09, d: 0.5, type: 'triangle', v: 0.18 }));
  }),
  /** Ek ipucu / kulüp açıldı. */
  reveal: play((c) => { tone(c, { f: 600, f2: 900, d: 0.15, type: 'sine', v: 0.12 }); }),
};

// ---------------------------------------------------------------- Konfeti

const COLORS = ['#12b886', '#2f80ed', '#ee5267', '#f5a623', '#ff7a18', '#845ef7', '#f06595', '#15c3d6', '#fcc419', '#51cf66'];

interface P { x: number; y: number; vx: number; vy: number; r: number; w: number; h: number; c: string; rot: number; vr: number; life: number; max: number; shape: 0 | 1 | 2 }

let canvas: HTMLCanvasElement | null = null;
let c2d: CanvasRenderingContext2D | null = null;
let parts: P[] = [];
let raf = 0;
let lastT = 0;

function ensureCanvas() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.className = 'fx-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  c2d = canvas.getContext('2d');
  const resize = () => {
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    c2d?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);
}

function frame(t: number) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  if (!c2d || !canvas) return;
  c2d.clearRect(0, 0, innerWidth, innerHeight);
  const H = innerHeight + 40;
  parts = parts.filter((p) => p.life < p.max && p.y < H);
  for (const p of parts) {
    p.life += dt;
    p.vy += 900 * dt; // yerçekimi
    p.vx *= 1 - 1.6 * dt; p.vy *= 1 - 1.1 * dt; // hava direnci
    p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    const fade = Math.min(1, (p.max - p.life) / 0.5);
    c2d.globalAlpha = Math.max(0, fade);
    c2d.fillStyle = p.c;
    c2d.save();
    c2d.translate(p.x, p.y); c2d.rotate(p.rot);
    if (p.shape === 0) { c2d.scale(1, Math.cos(p.life * 9 + p.r)); c2d.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
    else if (p.shape === 1) { c2d.beginPath(); c2d.arc(0, 0, p.w / 2, 0, Math.PI * 2); c2d.fill(); }
    else { c2d.beginPath(); c2d.moveTo(0, -p.h / 2); c2d.lineTo(p.w / 2, p.h / 2); c2d.lineTo(-p.w / 2, p.h / 2); c2d.closePath(); c2d.fill(); }
    c2d.restore();
  }
  c2d.globalAlpha = 1;
  if (parts.length) raf = requestAnimationFrame(frame);
  else { raf = 0; c2d.clearRect(0, 0, innerWidth, innerHeight); }
}

function emit(x: number, y: number, n: number, speed: number, spread: number, angle: number) {
  for (let i = 0; i < n; i++) {
    const a = angle + (Math.random() - 0.5) * spread;
    const s = speed * (0.45 + Math.random() * 0.75);
    const size = 6 + Math.random() * 6;
    parts.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: Math.random() * 6,
      w: size, h: size * (1.2 + Math.random() * 0.8), c: COLORS[(Math.random() * COLORS.length) | 0],
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, life: 0, max: 1.6 + Math.random() * 1.4,
      shape: (Math.random() < 0.6 ? 0 : Math.random() < 0.5 ? 1 : 2) as 0 | 1 | 2,
    });
  }
  if (parts.length > 700) parts.splice(0, parts.length - 700);
  if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
}

function originOf(el?: Element | null): { x: number; y: number } {
  if (el) { const r = el.getBoundingClientRect(); if (r.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  return { x: innerWidth / 2, y: innerHeight * 0.4 };
}

/** Küçük konfeti patlaması (doğru cevap). */
export function confettiBurst(el?: Element | null, n = 46): void {
  if (typeof document === 'undefined' || reducedMotion()) return;
  ensureCanvas();
  const o = originOf(el);
  emit(o.x, o.y, n, 620, Math.PI * 2, -Math.PI / 2);
}

/** Büyük konfeti gösterisi (seri kilometre taşı, oyun sonu zaferi). */
export function confettiParty(): void {
  if (typeof document === 'undefined' || reducedMotion()) return;
  ensureCanvas();
  const w = innerWidth, h = innerHeight;
  emit(0, h * 0.75, 90, 1300, 0.7, -Math.PI / 3);
  emit(w, h * 0.75, 90, 1300, 0.7, (-2 * Math.PI) / 3);
  setTimeout(() => emit(w / 2, h * 0.35, 120, 900, Math.PI * 2, -Math.PI / 2), 220);
  setTimeout(() => { emit(w * 0.2, -10, 50, 200, 1, Math.PI / 2); emit(w * 0.8, -10, 50, 200, 1, Math.PI / 2); }, 450);
}

/** Bir öğeye CSS sınıfıyla kısa animasyon uygular (yeniden tetiklenebilir). */
export function pulseClass(el: Element | null | undefined, cls: string, ms = 600): void {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}

/** Uygulama genelinde düğme tıklama sesi. */
export function installTapSounds(): () => void {
  const h = (e: PointerEvent) => {
    const t = (e.target as Element | null)?.closest?.('button, .btn, [role="tab"], label.chip, input[type="checkbox"], input[type="radio"]');
    if (t && !(t as HTMLButtonElement).disabled) sfx.tap();
  };
  document.addEventListener('pointerdown', h, { passive: true });
  return () => document.removeEventListener('pointerdown', h);
}
