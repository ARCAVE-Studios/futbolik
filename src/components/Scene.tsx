/**
 * Sahne şablonu: her oyun modunun kendi tanıtım ekranı.
 * Renkli üst görsel alan (geri + isteğe bağlı sağ düğme, mod görseli, başlık, tek cümle), kişisel durum kutuları,
 * kısa "Nasıl oynanır?", mod seçenekleri ve altta yapışık büyük başlat düğmesi.
 *
 * Sahne ya da alt sayfa (liderlik, kurallar) açıkken App'teki ince oyun çubuğu gizlenir: geri düğmesi sahnenin kendisinde.
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, arma veya forma görseli YOKTUR.
 */
import { createContext, useContext, useEffect, type CSSProperties, type ReactNode } from 'react';

interface SceneApi { goHome: () => void; register: (delta: 1 | -1) => void }
export const SceneContext = createContext<SceneApi>({ goHome: () => {}, register: () => {} });

/** Sahne/alt sayfa ekrandayken App'e haber verir (oyun çubuğu gizlensin). */
function useRegister() {
  const { register } = useContext(SceneContext);
  useEffect(() => { register(1); return () => register(-1); }, [register]);
}

export type Tone = 'blue' | 'violet' | 'amber' | 'teal' | 'coral' | 'navy' | 'steel' | 'magenta' | 'pitch' | 'ember';

const BackIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12.5 4l-6 6 6 6" /></svg>
);
export const TrophyIcon = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M6 3h8v5a4 4 0 0 1-8 0z" /><path d="M6 5H3a3 3 0 0 0 3 4M14 5h3a3 3 0 0 1-3 4M10 12v3M7 17h6" /></svg>
);
export const PlayIcon = () => <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5l8 5.5-8 5.5z" fill="currentColor" /></svg>;

export function Scene({ tone, visual, title, tagline, action, onBack, cta, children, testid }: {
  tone: Tone; visual: ReactNode; title: string; tagline: ReactNode;
  /** Sağ üstteki düğme (ör. Liderlik) */
  action?: { label: string; onClick: () => void; icon?: ReactNode; testid?: string };
  /** Varsayılan: ana sayfaya dön */
  onBack?: () => void;
  cta?: ReactNode; children?: ReactNode; testid?: string;
}) {
  useRegister();
  const { goHome } = useContext(SceneContext);
  return (
    <div className={`scene tone-${tone}`} data-testid={testid}>
      <section className="scene-hero">
        <svg className="scene-pitch" viewBox="0 0 390 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke="#fff" strokeWidth="2"><circle cx="195" cy="150" r="70" /><line x1="-200" y1="150" x2="590" y2="150" /><circle cx="195" cy="150" r="4" fill="#fff" /></svg>
        <div className="scene-top">
          <button type="button" className="scene-round" onClick={onBack || goHome} aria-label="Geri" data-testid="scene-back"><BackIcon /></button>
          {action && <button type="button" className="scene-pill" onClick={action.onClick} data-testid={action.testid}>{action.icon ?? <TrophyIcon />}{action.label}</button>}
        </div>
        <div className="scene-art" aria-hidden="true">{visual}</div>
        <h1>{title}</h1>
        <p className="scene-tag">{tagline}</p>
      </section>
      <div className="scene-body">{children}</div>
      {cta && <div className="scene-cta">{cta}</div>}
    </div>
  );
}

/** Sahneden açılan alt sayfa (liderlik tablosu, kurallar…): ince başlık + geri. */
export function SubPage({ title, onBack, children, tone = 'navy' }: { title: string; onBack: () => void; children: ReactNode; tone?: Tone }) {
  useRegister();
  return (
    <div className={`subpage tone-${tone}`}>
      <div className="subpage-bar">
        <button type="button" className="scene-round" onClick={onBack} aria-label="Geri" data-testid="subpage-back"><BackIcon /></button>
        <h1>{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function SceneStats({ items }: { items: { v: ReactNode; l: string; c?: 'gold' | 'blue' | 'green' | 'red' | 'violet' }[] }) {
  return (
    <div className="scene-stats" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } as CSSProperties}>
      {items.map((s) => <div key={s.l}><b className={s.c ? `c-${s.c}` : ''}>{s.v}</b><span>{s.l}</span></div>)}
    </div>
  );
}

/** "!" ile başlayan adım uyarı (kırmızı) olarak çizilir. */
export function SceneSteps({ steps, title = 'Nasıl oynanır?' }: { steps: ReactNode[]; title?: string }) {
  let n = 0;
  return (
    <section className="scene-card scene-steps">
      <h2>{title}</h2>
      <ol>
        {steps.map((s, i) => {
          const warn = typeof s === 'string' && s.startsWith('!');
          if (!warn) n += 1;
          return <li key={i} className={warn ? 'warn' : ''}><span aria-hidden="true">{warn ? '!' : n}</span><div>{warn ? (s as string).slice(1) : s}</div></li>;
        })}
      </ol>
    </section>
  );
}

export function SceneSeg<T extends string | number>({ label, options, value, onChange, testid }: {
  label: string; options: { v: T; l: ReactNode }[]; value: T; onChange: (v: T) => void; testid?: (v: T) => string;
}) {
  return (
    <div className="scene-field">
      <span className="scene-label" id={`seg-${label}`}>{label}</span>
      <div className="scene-seg" role="radiogroup" aria-labelledby={`seg-${label}`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button key={String(o.v)} type="button" role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)} data-testid={testid?.(o.v)}>{o.l}</button>
        ))}
      </div>
    </div>
  );
}

/** Büyük seçenek listesi (ör. Aynı cihazda / Rakip bul / Arkadaşınla) */
export function SceneChoices<T extends string>({ label, options, value, onChange }: {
  label: string; options: { v: T; l: string; sub?: string; testid?: string }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div className="scene-field">
      <span className="scene-label" id={`ch-${label}`}>{label}</span>
      <div className="scene-choices" role="radiogroup" aria-labelledby={`ch-${label}`}>
        {options.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)} data-testid={o.testid}>
            <i aria-hidden="true" />
            <span><b>{o.l}</b>{o.sub && <small>{o.sub}</small>}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Altta yapışık büyük başlat düğmesi */
export function SceneButton({ children, onClick, disabled, type = 'button', testid, secondary }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit'; testid?: string; secondary?: boolean;
}) {
  return (
    <button type={type} className={secondary ? 'scene-btn2' : 'scene-btn'} onClick={onClick} disabled={disabled} data-testid={testid}>
      {!secondary && <PlayIcon />}{children}
    </button>
  );
}

export function SceneLink({ children, onClick, testid }: { children: ReactNode; onClick: () => void; testid?: string }) {
  return <button type="button" className="scene-link" onClick={onClick} data-testid={testid}>{children}</button>;
}

/** Liderlik tablolarında görünen kullanıcı adı: kısa alan + bu cihazdaki oyuncular */
export function SceneName({ id, value, onChange, known, valid }: {
  id: string; value: string; onChange: (s: string) => void; valid: boolean;
  known?: { key: string; name: string; best: number; on: boolean }[];
}) {
  return (
    <div className="scene-card scene-name">
      <label htmlFor={id}>Oyuncu adın <small>(liderlik tablosunda görünür)</small></label>
      <input id={id} value={value} maxLength={18} onChange={(e) => onChange(e.target.value)} placeholder="ör. Eyüp" autoComplete="nickname" />
      {known && known.length > 1 && (
        <div className="chips" aria-label="Bu cihazdaki oyuncular">
          {known.map((p) => <button type="button" key={p.key} className={`chip${p.on ? ' on' : ''}`} aria-pressed={p.on} onClick={() => onChange(p.name)}>{p.name} <small className="muted">· {p.best}</small></button>)}
        </div>
      )}
      {!valid && <span className="err">Kullanıcı adı en az 2 karakter olmalı.</span>}
    </div>
  );
}
