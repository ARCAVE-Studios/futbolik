import { useEffect, useRef, useState } from 'react';
import { onFxChange, setSound, soundOn } from '../lib/fx';
import type { Question } from '../types';
import { CATEGORY_LABEL, DIFFICULTY_LABEL } from '../types';

export function Badges({ q }: { q: Question }) {
  return (
    <div className="badges">
      <span className={`badge cat-${q.category}`}>{CATEGORY_LABEL[q.category]}</span>
      <span className={`badge diff diff-${q.difficulty}`}>{DIFFICULTY_LABEL[q.difficulty]}</span>
    </div>
  );
}

export function Scoreboard({ names, scores, round, total }: { names: [string, string]; scores: [number, number]; round: number; total: number }) {
  return (
    <div className="scoreboard" aria-label="Skor tabelası">
      <div className="sb-team sb-left"><span className="sb-name">{names[0]}</span></div>
      <div className="sb-center">
        <div className="sb-digits"><Digit v={scores[0]} /><span className="sb-sep">-</span><Digit v={scores[1]} /></div>
        <div className="sb-round">Raund {Math.min(round, total)} / {total}</div>
      </div>
      <div className="sb-team sb-right"><span className="sb-name">{names[1]}</span></div>
    </div>
  );
}

export function Digit({ v }: { v: number }) {
  const [flash, setFlash] = useState(false);
  const shown = useCountUp(v);
  const prev = useRef(v);
  useEffect(() => {
    if (prev.current !== v) { setFlash(true); const t = setTimeout(() => setFlash(false), 900); prev.current = v; return () => clearTimeout(t); }
  }, [v]);
  return <span className={`sb-digit${flash ? ' flash' : ''}`}>{shown}</span>;
}

/** Tam sayıyı önceki değerden yeni değere yumuşakça sayarak gösterir. */
export function useCountUp(v: number, ms = 600, start = v): number {
  const [n, setN] = useState(start);
  const from = useRef(start);
  useEffect(() => {
    const a = from.current;
    if (a === v) return;
    if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = v; setN(v); return; }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const cur = Math.round(a + (v - a) * e);
      from.current = cur; setN(cur);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v, ms]);
  return n;
}

/** Ekrandaki sayıyı sayarak gösteren küçük bileşen. */
export function Counter({ v, className, from = 0, ms = 900 }: { v: number; className?: string; from?: number; ms?: number }) {
  const n = useCountUp(v, ms, from);
  return <span className={className}>{n.toLocaleString('tr-TR')}</span>;
}

/** Üst çubuktaki ses aç/kapa düğmesi. */
export function SoundToggle() {
  const [on, setOn] = useState(soundOn);
  useEffect(() => onFxChange(() => setOn(soundOn())), []);
  return (
    <button type="button" className={`btn ghost sm sound-btn${on ? ' on' : ''}`} onClick={() => setSound(!on)}
      aria-pressed={on} aria-label={on ? 'Sesi kapat' : 'Sesi aç'} title={on ? 'Sesi kapat' : 'Sesi aç'} data-testid="sound-toggle">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none" />
        {on ? <><path d="M16 8.5a5 5 0 0 1 0 7" /><path d="M18.5 6a8.5 8.5 0 0 1 0 12" /></> : <><path d="M17 9l5 6" /><path d="M22 9l-5 6" /></>}
      </svg>
    </button>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel, danger, onConfirm, onCancel }: {
  open: boolean; title: string; body?: string; confirmLabel: string; danger?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    btn.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div className="modal-back" onClick={onCancel}>
      <div className="modal small" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {body && <p className="muted">{body}</p>}
        <div className="row end">
          <button className="btn ghost" onClick={onCancel}>Vazgeç</button>
          <button ref={btn} className={`btn ${danger ? 'danger' : 'primary'}`} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export function PitchArt() {
  return (
    <svg className="pitch-art" viewBox="0 0 600 380" aria-hidden="true">
      <defs>
        <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0f5f35" /><stop offset="1" stopColor="#0a3f24" />
        </linearGradient>
        <radialGradient id="light" cx="0.5" cy="0" r="0.9">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".22" /><stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="600" height="380" rx="18" fill="url(#grass)" />
      {Array.from({ length: 10 }, (_, i) => <rect key={i} x={i * 60} y="0" width="30" height="380" fill="#ffffff" opacity=".035" />)}
      <g fill="none" stroke="#e9fff1" strokeOpacity=".75" strokeWidth="3">
        <rect x="24" y="24" width="552" height="332" rx="4" />
        <line x1="300" y1="24" x2="300" y2="356" />
        <circle cx="300" cy="190" r="52" />
        <rect x="24" y="110" width="80" height="160" /><rect x="24" y="152" width="30" height="76" />
        <rect x="496" y="110" width="80" height="160" /><rect x="546" y="152" width="30" height="76" />
        <path d="M104 160 a40 40 0 0 1 0 60" /><path d="M496 160 a40 40 0 0 0 0 60" />
      </g>
      <circle cx="300" cy="190" r="4" fill="#e9fff1" />
      <rect x="0" y="0" width="600" height="380" rx="18" fill="url(#light)" />
      <g className="ball-float">
        <ellipse cx="370" cy="236" rx="22" ry="6" fill="#000" opacity=".3" />
        <circle cx="370" cy="206" r="24" fill="#f8fafc" />
        <path d="M370 192 l10 7 -4 12 h-12 l-4 -12z" fill="#0b1220" />
        <path d="M370 182 v10 M380 199 l12 -3 M376 211 l7 10 M364 211 l-7 10 M360 199 l-12 -3" stroke="#0b1220" strokeWidth="2" />
      </g>
    </svg>
  );
}
