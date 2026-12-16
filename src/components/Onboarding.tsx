/**
 * İlk açılış tanıtımı: oyun modları kaydırmalı kartlarla, birer birer. "Geç" ile atlanabilir.
 * Görseller sahne sisteminden (SceneArt); futbolcu fotoğrafı, arma ya da forma yok.
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { SceneArt } from './ModeArt';
import { Logo } from './Home';
import { completeOnboarding, slidesFor, swipeTarget, type OnbSlide } from '../lib/onboarding';

function Art({ s }: { s: OnbSlide }) {
  if (s.id === 'welcome') {
    return (
      <div className="onb-welcome bob">
        <Logo />
        <small>ARCAVE Studios</small>
      </div>
    );
  }
  return <SceneArt id={s.id} />;
}

export function Onboarding({ online, uid, onDone }: { online: boolean; uid?: string | null; onDone: () => void }) {
  const slides = slidesFor(online);
  const [i, setI] = useState(0);
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; t: number; id: number; axis: 'x' | 'y' | null } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const last = i === slides.length - 1;

  const finish = (how: 'finish' | 'skip') => { completeOnboarding(how, uid); onDone(); };
  const go = (n: number) => setI(Math.min(slides.length - 1, Math.max(0, n)));

  // Alttaki sayfa kaymasın
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((n) => Math.min(slides.length - 1, n + 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slides.length]);

  const down = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, axis: null };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const mx = e.clientX - d.x, my = e.clientY - d.y;
    if (!d.axis) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      d.axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
      if (d.axis === 'x') (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    if (d.axis !== 'x') return;
    // Baştaki ve sondaki kartta lastik gibi direnç
    const edge = (i === 0 && mx > 0) || (last && mx < 0);
    setDx(edge ? mx / 3 : mx);
  };
  const up = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.axis === 'x') {
      const w = viewport.current?.clientWidth || window.innerWidth;
      go(swipeTarget(i, slides.length, e.clientX - d.x, w, performance.now() - d.t));
    }
    setDx(0);
  };

  const s = slides[i];
  return (
    <div className={`onb tone-${s.tone}`} role="dialog" aria-modal="true" aria-label="futbolik tanıtımı" data-testid="onboarding">
      <div className="onb-top">
        <span className="onb-count" aria-hidden="true">{i + 1} / {slides.length}</span>
        {!last && <button type="button" className="onb-skip" onClick={() => finish('skip')} data-testid="onb-skip">Geç</button>}
      </div>

      <div className="onb-viewport" ref={viewport} aria-roledescription="carousel"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className={`onb-track${dx ? ' dragging' : ''}`} style={{ transform: `translateX(calc(${-i * 100}% + ${dx}px))` }}>
          {slides.map((sl, k) => (
            <section key={sl.id} className={`onb-slide tone-${sl.tone}`} aria-roledescription="slide" aria-label={`${k + 1} / ${slides.length}: ${sl.title}`}
              aria-hidden={k !== i} data-testid={`onb-slide-${sl.id}`}>
              <div className="onb-hero">
                <svg className="scene-pitch" viewBox="0 0 390 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke="#fff" strokeWidth="2"><circle cx="195" cy="150" r="70" /><line x1="-200" y1="150" x2="590" y2="150" /><circle cx="195" cy="150" r="4" fill="#fff" /></svg>
                <span className="onb-chip">{sl.chip}</span>
                <div className="scene-art onb-art" aria-hidden="true">{Math.abs(k - i) <= 1 && <Art s={sl} />}</div>
              </div>
              <h2>{sl.id === 'welcome' ? <>futbolik'e<br />hoş geldin</> : sl.title}</h2>
              <p>{sl.text}</p>
            </section>
          ))}
        </div>
      </div>

      <div className="onb-foot">
        <div className="onb-dots" role="tablist" aria-label="Tanıtım kartları">
          {slides.map((sl, k) => (
            <button key={sl.id} type="button" role="tab" aria-selected={k === i} aria-label={sl.title} className={k === i ? 'on' : ''} onClick={() => go(k)} />
          ))}
        </div>
        <div className="onb-actions">
          {i > 0 && (
            <button type="button" className="onb-back" onClick={() => go(i - 1)} aria-label="Önceki" data-testid="onb-prev">
              <svg width="22" height="22" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M13 4l-6 6 6 6" /></svg>
            </button>
          )}
          <button type="button" className="scene-btn onb-next" onClick={() => (last ? finish('finish') : go(i + 1))} data-testid="onb-next">
            {last ? 'Oynamaya başla' : i === 0 ? 'Modları gör' : 'İleri'}
          </button>
        </div>
      </div>
    </div>
  );
}
