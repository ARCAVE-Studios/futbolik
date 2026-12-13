/**
 * Görünüm öğeleri: altın ve elmas simgeleri, avatar çerçevesi, ad yanındaki rozet ve isim efekti.
 * Hepsi yalnızca görünümdür (oyunda avantaj sağlamaz). Katalog: src/data/shop.ts · stiller: styles.css "shop" bölümü.
 */
import type { ReactNode } from 'react';
import { cleanBadge, cleanFrame, cleanFx } from '../data/shop';

export function GoldIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="cur-ic gold" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.5" fill="#f5b70a" stroke="#b7791f" strokeWidth="1.3" />
      <circle cx="12" cy="12" r="7.2" fill="#ffd43b" stroke="#e8a400" strokeWidth="1" />
      <path d="M12 7.8l1.25 2.55 2.8.4-2.03 1.98.48 2.8L12 14.2l-2.5 1.33.48-2.8-2.03-1.98 2.8-.4z" fill="#e8a400" />
      <path d="M6.6 9.2a6 6 0 0 1 3.2-3.3" stroke="#fff8" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function GemIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="cur-ic gem" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.5 3.5h11l4 5.5L12 21 2.5 9z" fill="#4dd4f0" stroke="#0b7285" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M2.5 9h19M8.5 3.5L7 9l5 12M15.5 3.5L17 9l-5 12M7 9l5-5.5L17 9" fill="none" stroke="#0b7285" strokeWidth=".9" strokeLinejoin="round" />
      <path d="M7 9l5 12-9.5-12z" fill="#99e9f2" opacity=".7" />
      <path d="M8.6 4.6l-1 3" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

/** Fiyat ya da ödül: simge + sayı */
export function Amount({ cur, n, size = 16 }: { cur: 'gold' | 'gem'; n: number; size?: number }) {
  return <span className={`amt ${cur}`}>{cur === 'gold' ? <GoldIcon size={size} /> : <GemIcon size={size} />}<b>{n.toLocaleString('tr-TR')}</b></span>;
}

/** Avatarın çevresindeki çerçeve; çerçeve yoksa içeriği olduğu gibi döner */
export function Framed({ frame, children, className = '' }: { frame?: string | null; children: ReactNode; className?: string }) {
  const f = cleanFrame(frame);
  if (!f) return <>{children}</>;
  return <span className={`fr fr-${f} ${className}`} data-frame={f}>{children}</span>;
}

/** İsim efekti; efekt yoksa düz metin */
export function FxName({ fx, children, className = '' }: { fx?: string | null; children: ReactNode; className?: string }) {
  const x = cleanFx(fx);
  if (!x) return <>{children}</>;
  return <span className={`nfx nfx-${x} ${className}`} data-fx={x}>{children}</span>;
}

const BADGE_TITLE: Record<string, string> = { kaptan: 'Kaptan', golcu: 'Golcü', duvar: 'Duvar', yildiz: 'Yıldız', kral: 'Kral' };

/** Adın yanındaki küçük rozet */
export function Badge({ id, size = 16 }: { id?: string | null; size?: number }) {
  const b = cleanBadge(id);
  if (!b) return null;
  return (
    <svg className={`badge-ic bd-${b}`} width={size} height={size} viewBox="0 0 20 20" role="img" aria-label={`${BADGE_TITLE[b]} rozeti`} data-badge={b}>
      <title>{BADGE_TITLE[b]} rozeti</title>
      {b === 'kaptan' && (<g><rect x="1.5" y="5" width="17" height="10" rx="2.5" fill="#ffd43b" stroke="#e8a400" /><text x="10" y="13.4" textAnchor="middle" fontFamily="system-ui,sans-serif" fontWeight="900" fontSize="8.5" fill="#1f3447">C</text></g>)}
      {b === 'golcu' && (<g><path d="M1.5 16.5V4h17v12.5" fill="none" stroke="#1f3447" strokeWidth="1.6" /><path d="M5 4v12.5M9 4v12.5M13 4v12.5M1.5 8h17M1.5 12h17" stroke="#1f344755" strokeWidth=".7" /><circle cx="13" cy="11" r="3.6" fill="#fff" stroke="#1f3447" strokeWidth="1.1" /><circle cx="13" cy="11" r="1.2" fill="#1f3447" /></g>)}
      {b === 'duvar' && (<g fill="#e8590c" stroke="#fff" strokeWidth=".8"><rect x="1" y="3" width="8.5" height="4.5" rx=".6" /><rect x="10.5" y="3" width="8.5" height="4.5" rx=".6" /><rect x="-3.5" y="8" width="8.5" height="4.5" rx=".6" /><rect x="5.75" y="8" width="8.5" height="4.5" rx=".6" /><rect x="15" y="8" width="8.5" height="4.5" rx=".6" /><rect x="1" y="13" width="8.5" height="4.5" rx=".6" /><rect x="10.5" y="13" width="8.5" height="4.5" rx=".6" /></g>)}
      {b === 'yildiz' && <path d="M10 1.5l2.6 5.3 5.9.85-4.25 4.15 1 5.85L10 14.9l-5.25 2.75 1-5.85L1.5 7.65l5.9-.85z" fill="#ffd43b" stroke="#e8a400" strokeWidth="1" strokeLinejoin="round" />}
      {b === 'kral' && (<g><path d="M2 15.5L3 5.5l4 4.2L10 3l3 6.7 4-4.2 1 10z" fill="#ffd43b" stroke="#e8a400" strokeWidth="1" strokeLinejoin="round" /><circle cx="10" cy="12.5" r="1.5" fill="#e64980" /></g>)}
    </svg>
  );
}
