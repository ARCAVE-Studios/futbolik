/**
 * Hazır profil avatarları (SVG). Yalnızca futbol temalı nesneler: futbolcu fotoğrafı, yüz, silüet, arma ya da forma YOK.
 * Avatar seçilmemişse (ya da bilinmeyen kimlikse) adın baş harfleri gösterilir.
 */
import { useId, type ReactElement } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useEconomy } from '../contexts/EconomyContext';
import { avatarById, favoriteTeamName } from '../data/profileOptions';
import { NO_LOOK, type Look } from '../data/shop';
import { Badge, Framed, FxName } from './Cosmetics';

const INK = '#1f3447';

function starPoints(cx: number, cy: number, R: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (-90 + i * 36) * Math.PI / 180;
    const rad = i % 2 === 0 ? R : r;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** 40×40 kutuda çizimler (arka plan dairesi ayrı çizilir). */
const ART: Record<string, ReactElement> = {
  top: (
    <g>
      <circle cx="20" cy="20" r="11.5" fill="#fff" stroke={INK} strokeWidth="1.5" />
      <polygon points="20,15.5 24.28,18.61 22.65,23.64 17.35,23.64 15.72,18.61" fill={INK} />
      <path d="M20 15.5V9M24.28 18.61l6.1-2M22.65 23.64l3.8 5.2M17.35 23.64l-3.8 5.2M15.72 18.61l-6.1-2" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
    </g>
  ),
  kupa: (
    <g>
      <path d="M13 13h-3a3.5 3.5 0 0 0 3.6 5.2M27 13h3a3.5 3.5 0 0 1-3.6 5.2" fill="none" stroke="#ffd43b" strokeWidth="2" strokeLinecap="round" />
      <path d="M12.5 10h15v6a7.5 7.5 0 0 1-15 0z" fill="#ffd43b" />
      <rect x="18.4" y="22.5" width="3.2" height="4.5" fill="#fab005" />
      <rect x="14" y="27" width="12" height="3.5" rx="1.2" fill="#fab005" />
      <path d="M16 12.5v3.5a4 4 0 0 0 2 3.4" stroke="#fff6" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </g>
  ),
  duduk: (
    <g>
      <circle cx="12" cy="14.5" r="2.6" fill="none" stroke="#fff" strokeWidth="1.6" />
      <rect x="16" y="14.5" width="15" height="6.5" rx="2" fill="#e9eef4" stroke={INK} strokeWidth="1.3" />
      <circle cx="17.5" cy="22" r="7.5" fill="#e9eef4" stroke={INK} strokeWidth="1.3" />
      <circle cx="17.5" cy="22" r="2.4" fill={INK} />
    </g>
  ),
  kale: (
    <g>
      <g stroke="#ffffffaa" strokeWidth="0.9">
        <path d="M13 12v16M16.5 12v16M20 12v16M23.5 12v16M27 12v16M9 16h22M9 20h22M9 24h22" />
      </g>
      <path d="M9 29V12h22v17" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M6 29.5h28" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="20" cy="26" r="3" fill="#fff" stroke={INK} strokeWidth="1" />
    </g>
  ),
  kronometre: (
    <g>
      <rect x="17.5" y="7.5" width="5" height="3.2" rx="1" fill="#fff" />
      <circle cx="20" cy="22" r="10.5" fill="#fff" stroke={INK} strokeWidth="1.5" />
      <path d="M20 22v-6.5M20 22l4.5 2.5" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="20" cy="22" r="1.4" fill="#ee5267" />
    </g>
  ),
  kaptan: (
    <g>
      <rect x="7" y="13.5" width="26" height="13" rx="3.5" fill="#ffd43b" />
      <path d="M7 16.5h26M7 23.5h26" stroke="#fab005" strokeWidth="1" />
      <text x="20" y="24.2" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="11" fill={INK}>C</text>
    </g>
  ),
  korner: (
    <g>
      <path d="M21 31.5a7 7 0 0 0-7-7" fill="none" stroke="#fff" strokeWidth="1.6" />
      <path d="M14 8v23.5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M15 8.5l14 4.5-14 4.5z" fill="#ffd43b" />
      <path d="M15 8.5l14 4.5-7 2.2z" fill="#ee5267" />
    </g>
  ),
  yildiz: <polygon points={starPoints(20, 21, 12.5, 5.2)} fill="#fff" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />,
  simsek: <polygon points="23,6 11,22.5 19,22.5 16.5,34 29.5,16.5 21.5,16.5 25,6" fill="#ffd43b" stroke="#fab005" strokeWidth="1" strokeLinejoin="round" />,
  alev: (
    <g>
      <path d="M20 7c4 6 9 9.5 8.5 16.5a8.5 8.5 0 0 1-17 0c-.4-5 3.4-7.5 4.6-12.3 1.7 3.6 2.6 4.8 3.6 5.8.9-3.2.8-6.4.3-10z" fill="#ff922b" />
      <path d="M20 19.5c3.2 3.2 4.3 5.3 3.6 7.6a3.8 3.8 0 0 1-7.2 0c-.6-2.3 1.4-4.6 3.6-7.6z" fill="#ffd43b" />
    </g>
  ),
  tac: (
    <g>
      <path d="M9 27L10.5 13.5l5.5 6.5L20 10.5l4 9.5 5.5-6.5L31 27z" fill="#ffd43b" stroke="#fab005" strokeWidth="1" strokeLinejoin="round" />
      <rect x="9" y="27" width="22" height="3.6" rx="1" fill="#fab005" />
      <circle cx="20" cy="23" r="1.8" fill="#fff" />
    </g>
  ),
  hedef: (
    <g>
      <circle cx="20" cy="20" r="12" fill="#fff" />
      <circle cx="20" cy="20" r="8.5" fill="#ee5267" />
      <circle cx="20" cy="20" r="5" fill="#fff" />
      <circle cx="20" cy="20" r="2" fill="#ee5267" />
    </g>
  ),
  madalya: (
    <g>
      <path d="M13 6h5.5l3.5 10.5h-5.5z" fill="#2f80ed" />
      <path d="M27 6h-5.5L18 16.5h5.5z" fill="#ee5267" />
      <circle cx="20" cy="24" r="8.5" fill="#ffd43b" stroke="#fab005" strokeWidth="1.2" />
      <polygon points={starPoints(20, 24.3, 4.4, 1.9)} fill="#fab005" />
    </g>
  ),
  saha: (
    <g fill="none" stroke="#fff" strokeWidth="1.4">
      <rect x="7.5" y="11" width="25" height="18" rx="1.5" fill="#2fb36a" />
      <path d="M20 11v18" />
      <circle cx="20" cy="20" r="3.8" />
      <rect x="7.5" y="15.5" width="4.5" height="9" />
      <rect x="28" y="15.5" width="4.5" height="9" />
    </g>
  ),
  'on-numara': (
    <text x="20" y="26.5" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="17" fill="#fff" stroke={INK} strokeWidth="0.6" letterSpacing="-0.5">10</text>
  ),
  kartlar: (
    <g>
      <rect x="9" y="10" width="12" height="16.5" rx="2" fill="#ffd43b" transform="rotate(-12 15 18)" />
      <rect x="19" y="13" width="12" height="16.5" rx="2" fill="#fa5252" transform="rotate(10 25 21)" />
    </g>
  ),
};

/** Mağazadaki futbol topu deseni (merkez beşgen + dikişler), r yarıçapında */
function Ball({ cx, cy, r, fill = '#fff', ink = INK }: { cx: number; cy: number; r: number; fill?: string; ink?: string }) {
  const k = r / 11.5;
  const p = (x: number, y: number) => `${(cx + x * k).toFixed(2)},${(cy + y * k).toFixed(2)}`;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={fill} stroke={ink} strokeWidth={1.3 * k} />
      <polygon points={[p(0, -4.5), p(4.28, -1.39), p(2.65, 3.64), p(-2.65, 3.64), p(-4.28, -1.39)].join(' ')} fill={ink} />
      <path d={`M${p(0, -4.5)}L${p(0, -11)}M${p(4.28, -1.39)}L${p(10.38, -3.39)}M${p(2.65, 3.64)}L${p(6.45, 8.84)}M${p(-2.65, 3.64)}L${p(-6.45, 8.84)}M${p(-4.28, -1.39)}L${p(-10.38, -3.39)}`} stroke={ink} strokeWidth={1.2 * k} strokeLinecap="round" />
    </g>
  );
}
const spark = (x: number, y: number, s: number, fill = '#fff') => <path d={`M${x} ${y - s}L${x + s * 0.28} ${y - s * 0.28}L${x + s} ${y}L${x + s * 0.28} ${y + s * 0.28}L${x} ${y + s}L${x - s * 0.28} ${y + s * 0.28}L${x - s} ${y}L${x - s * 0.28} ${y - s * 0.28}z`} fill={fill} />;

/**
 * Mağaza avatarları (src/data/shop.ts). Arka planı kendileri çizer; `u` aynı sayfadaki birden çok kopyanın gradyan
 * kimlikleri çakışmasın diye her örneğe özgü önektir. Hareketli olanlar CSS sınıflarıyla döner (styles.css "shop"
 * bölümü); "hareketi azalt" ayarında durur.
 */
const SHOP_ART: Record<string, (u: string) => ReactElement> = {
  'altin-top': (u) => (
    <g>
      <defs>
        <radialGradient id={`${u}b`} cx="50%" cy="35%" r="70%"><stop offset="0" stopColor="#ffe8a3" /><stop offset="1" stopColor="#c77d00" /></radialGradient>
        <radialGradient id={`${u}g`} cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#fff6cf" /><stop offset=".45" stopColor="#ffd43b" /><stop offset="1" stopColor="#b8860b" /></radialGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <Ball cx={20} cy={20.5} r={12} fill={`url(#${u}g)`} ink="#7a4f00" />
      <ellipse cx="15.5" cy="14.5" rx="3.6" ry="2" fill="#fff" opacity=".75" transform="rotate(-35 15.5 14.5)" />
      {spark(31.5, 9, 2.6)}{spark(8.5, 30, 1.8, '#fff6cf')}
    </g>
  ),
  'ates-topu': (u) => (
    <g>
      <defs>
        <linearGradient id={`${u}b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd43b" /><stop offset=".5" stopColor="#fd7e14" /><stop offset="1" stopColor="#c92a2a" /></linearGradient>
        <linearGradient id={`${u}f`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#ffd43b" stopOpacity="0" /><stop offset=".6" stopColor="#ffd43b" /><stop offset="1" stopColor="#fff3bf" /></linearGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <path d="M3 35C9 29 12 26 17 24.5L24 17C18 16 12 19 7 24c2-6 6-10 12-13C12 11 6 16 3 23z" fill={`url(#${u}f)`} opacity=".95" />
      <path d="M6 33c5-5 8-7 12-8.5l-2.5-3.5C11 23 8 27 6 33z" fill="#fff3bf" opacity=".8" />
      <Ball cx={24.5} cy={16.5} r={9} />
    </g>
  ),
  'buz-kupa': (u) => (
    <g>
      <defs>
        <linearGradient id={`${u}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a5d8ff" /><stop offset="1" stopColor="#1864ab" /></linearGradient>
        <linearGradient id={`${u}c`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".5" stopColor="#c5f6fa" /><stop offset="1" stopColor="#66d9e8" /></linearGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <path d="M13 12h-3a3.5 3.5 0 0 0 3.6 5.2M27 12h3a3.5 3.5 0 0 1-3.6 5.2" fill="none" stroke="#e3fafc" strokeWidth="2" strokeLinecap="round" />
      <path d="M12.5 9h15v6.5a7.5 7.5 0 0 1-15 0z" fill={`url(#${u}c)`} stroke="#e3fafc" strokeWidth=".8" />
      <path d="M15 9.5l3 6-3 3.5M25 9.5l-3 6 3 3.5M18 15.5h4" stroke="#3bc9db" strokeWidth=".8" fill="none" opacity=".8" />
      <rect x="18.4" y="22" width="3.2" height="4.5" fill="#99e9f2" />
      <rect x="14" y="26.5" width="12" height="3.8" rx="1.2" fill={`url(#${u}c)`} stroke="#e3fafc" strokeWidth=".6" />
      {spark(8, 9, 2.2)}{spark(32.5, 28, 2)}{spark(31, 7, 1.3)}
    </g>
  ),
  'yildirim-gol': (u) => (
    <g>
      <defs>
        <radialGradient id={`${u}b`} cx="50%" cy="45%" r="65%"><stop offset="0" stopColor="#364fc7" /><stop offset="1" stopColor="#0b1430" /></radialGradient>
        <filter id={`${u}gl`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.4" /></filter>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <polygon points="24,3 12,20 19,20 15,36 29,16 21.5,16 27,3" fill="#ffd43b" filter={`url(#${u}gl)`} opacity=".9" />
      <polygon points="24,3 12,20 19,20 15,36 29,16 21.5,16 27,3" fill="#fff3bf" stroke="#fab005" strokeWidth=".8" strokeLinejoin="round" />
      <Ball cx={28} cy={28} r={6.5} />
    </g>
  ),
  'gece-stadi': (u) => (
    <g>
      <defs>
        <linearGradient id={`${u}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b1d3a" /><stop offset=".62" stopColor="#1c3d6e" /><stop offset=".63" stopColor="#2b8a3e" /><stop offset="1" stopColor="#2f9e44" /></linearGradient>
        <linearGradient id={`${u}l`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3bf" stopOpacity=".85" /><stop offset="1" stopColor="#fff3bf" stopOpacity="0" /></linearGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <path d="M8 9L3 26h12zM32 9l-7 17h12z" fill={`url(#${u}l)`} />
      <rect x="6.5" y="6" width="3.5" height="2.6" rx=".6" fill="#fff9db" /><rect x="7.6" y="8.6" width="1.3" height="17" fill="#adb5bd" />
      <rect x="30" y="6" width="3.5" height="2.6" rx=".6" fill="#fff9db" /><rect x="31.1" y="8.6" width="1.3" height="17" fill="#adb5bd" />
      <path d="M2 30h36M20 25v12" stroke="#fff" strokeWidth=".8" opacity=".7" />
      <ellipse cx="20" cy="31" rx="4" ry="1.6" fill="none" stroke="#fff" strokeWidth=".8" opacity=".7" />
      <Ball cx={20} cy={18} r={5} />
      {spark(14, 5, 1)}{spark(25, 4, 1.2)}
    </g>
  ),
  'kral-taci': (u) => (
    <g>
      <defs>
        <radialGradient id={`${u}b`} cx="50%" cy="40%" r="70%"><stop offset="0" stopColor="#9775fa" /><stop offset="1" stopColor="#3b1f8a" /></radialGradient>
        <linearGradient id={`${u}c`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3bf" /><stop offset=".5" stopColor="#ffd43b" /><stop offset="1" stopColor="#e67700" /></linearGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <path d="M8 28L9.5 12.5l6 7L20 9l4.5 10.5 6-7L32 28z" fill={`url(#${u}c)`} stroke="#b8860b" strokeWidth=".9" strokeLinejoin="round" />
      <rect x="8" y="27.5" width="24" height="4" rx="1.2" fill="#e67700" />
      <circle cx="9.5" cy="12" r="1.6" fill="#fff3bf" /><circle cx="20" cy="8.5" r="1.8" fill="#fff3bf" /><circle cx="30.5" cy="12" r="1.6" fill="#fff3bf" />
      <circle cx="14" cy="29.5" r="1.2" fill="#e03131" /><circle cx="20" cy="29.5" r="1.4" fill="#1c7ed6" /><circle cx="26" cy="29.5" r="1.2" fill="#2f9e44" />
      <path d="M20 17.5l2 3.2-2 3.2-2-3.2z" fill="#e64980" stroke="#fff" strokeWidth=".5" />
      {spark(33, 33, 1.6)}{spark(6.5, 6.5, 1.4)}
    </g>
  ),
  'elmas-top': (u) => (
    <g>
      <defs>
        <linearGradient id={`${u}b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#99e9f2" /><stop offset="1" stopColor="#0b7285" /></linearGradient>
        <clipPath id={`${u}k`}><circle cx="20" cy="20" r="12" /></clipPath>
        <linearGradient id={`${u}s`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".9" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <g clipPath={`url(#${u}k)`}>
        <circle cx="20" cy="20" r="12" fill="#c5f6fa" />
        <polygon points="20,8 26,14 20,20 14,14" fill="#e3fafc" />
        <polygon points="26,14 32,20 26,26 20,20" fill="#66d9e8" />
        <polygon points="14,14 20,20 14,26 8,20" fill="#99e9f2" />
        <polygon points="20,20 26,26 20,32 14,26" fill="#3bc9db" />
        <polygon points="20,8 26,14 32,8" fill="#99e9f2" /><polygon points="8,8 14,14 20,8" fill="#c5f6fa" />
        <polygon points="32,20 26,26 32,32" fill="#22b8cf" /><polygon points="8,20 14,26 8,32" fill="#66d9e8" />
        <path d="M8 8l24 24M32 8L8 32M20 8v24M8 20h24" stroke="#fff" strokeWidth=".5" opacity=".7" />
        <rect className="sa-shine" x="-14" y="2" width="9" height="36" fill={`url(#${u}s)`} transform="rotate(20 20 20)" />
      </g>
      <circle cx="20" cy="20" r="12" fill="none" stroke="#e3fafc" strokeWidth="1.2" />
      <g className="sa-twinkle">{spark(32, 8, 2.4)}{spark(8, 31, 1.8)}</g>
    </g>
  ),
  'kuyruklu-yildiz': (u) => (
    <g>
      <defs>
        <radialGradient id={`${u}b`} cx="70%" cy="30%" r="80%"><stop offset="0" stopColor="#4c3fa8" /><stop offset="1" stopColor="#120f33" /></radialGradient>
        <linearGradient id={`${u}t`} x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".6" stopColor="#a5d8ff" stopOpacity=".7" /><stop offset="1" stopColor="#fff" /></linearGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <g className="sa-twinkle">{spark(9, 10, 1.3)}{spark(30, 31, 1.1)}{spark(14, 33, .9)}{spark(33, 13, .9)}</g>
      <g className="sa-bob">
        <path d="M35 4L17 19.5l5 5L36 6z" fill={`url(#${u}t)`} />
        <path d="M31 3L16 17.5l2 2L32 5z" fill="#fff" opacity=".35" />
        <Ball cx={17} cy={23} r={7.5} />
      </g>
    </g>
  ),
  'galaksi-top': (u) => (
    <g>
      <defs>
        <radialGradient id={`${u}b`} cx="50%" cy="50%" r="60%"><stop offset="0" stopColor="#c77dff" /><stop offset=".55" stopColor="#5a189a" /><stop offset="1" stopColor="#10002b" /></radialGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <g className="sa-twinkle">{spark(7, 12, 1)}{spark(33, 29, 1.2)}{spark(12, 34, .8)}{spark(30, 6, .8)}</g>
      <ellipse cx="20" cy="20" rx="16" ry="6" fill="none" stroke="#e0aaff" strokeWidth=".8" opacity=".6" transform="rotate(-20 20 20)" />
      <Ball cx={20} cy={20} r={8} />
      <g className="sa-spin">{spark(20, 4.5, 2.2, '#ffd43b')}{spark(35, 22, 1.6, '#fff')}{spark(7, 27, 1.8, '#a5d8ff')}</g>
    </g>
  ),
  'efsane-kupa': (u) => (
    <g>
      <defs>
        <radialGradient id={`${u}b`} cx="50%" cy="45%" r="60%"><stop offset="0" stopColor="#ffd43b" /><stop offset=".6" stopColor="#d9480f" /><stop offset="1" stopColor="#5c2600" /></radialGradient>
        <linearGradient id={`${u}c`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff9db" /><stop offset=".4" stopColor="#ffd43b" /><stop offset="1" stopColor="#c77d00" /></linearGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill={`url(#${u}b)`} />
      <g className="sa-spin slow" opacity=".45">
        {Array.from({ length: 12 }, (_, i) => <path key={i} d="M20 20L18.4 0h3.2z" fill="#fff3bf" transform={`rotate(${i * 30} 20 20)`} />)}
      </g>
      <path d="M13 12h-3a3.5 3.5 0 0 0 3.6 5.2M27 12h3a3.5 3.5 0 0 1-3.6 5.2" fill="none" stroke="#ffe066" strokeWidth="2" strokeLinecap="round" />
      <path d="M12.5 9h15v6.5a7.5 7.5 0 0 1-15 0z" fill={`url(#${u}c)`} stroke="#8a5a00" strokeWidth=".7" />
      <rect x="18.4" y="22" width="3.2" height="4.5" fill="#e8a400" />
      <rect x="13.5" y="26.5" width="13" height="4" rx="1.2" fill={`url(#${u}c)`} stroke="#8a5a00" strokeWidth=".6" />
      <polygon points={starPoints(20, 14.3, 3.2, 1.4)} fill="#fff" />
      <g className="sa-twinkle">{spark(31, 26, 1.8)}{spark(9, 8, 1.5)}</g>
    </g>
  ),
};

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toLocaleUpperCase('tr')).join('') || '?';

interface Props { id: string | null | undefined; name?: string; size?: number; className?: string; title?: string }

/** Avatar dairesi: seçili avatar ya da adın baş harfleri. */
export function Avatar({ id, name = '', size = 28, className = '', title }: Props) {
  const def = avatarById(id);
  const u = 'sa' + useId().replace(/[^a-zA-Z0-9]/g, '');
  if (!def) {
    return (
      <span className={`av av-ini ${className}`} style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.4)) }} aria-hidden={title ? undefined : true} title={title}>
        {initials(name)}
      </span>
    );
  }
  return (
    <svg className={`av ${className}`} width={size} height={size} viewBox="0 0 40 40" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} data-avatar={def.id} data-tier={def.tier ?? 'free'}>
      <circle cx="20" cy="20" r="20" fill={def.bg} />
      {SHOP_ART[def.id] ? SHOP_ART[def.id](u) : ART[def.id]}
    </svg>
  );
}

/** Liderlik tablosu hücresi: avatar + ad (+ çevrimiçi tabloda tutulan takım, çerçeve, rozet ve isim efekti). */
export function PlayerCell({ name, avatar, team, me, online, look }: { name: string; avatar?: string | null; team?: string | null; me?: boolean; online?: boolean; look?: Look | null }) {
  const teamName = online ? favoriteTeamName(team) : null;
  const l = online && look ? look : NO_LOOK;
  return (
    <span className="pc">
      <Framed frame={l.frame}><Avatar id={avatar} name={name} size={30} /></Framed>
      <span className="pc-text">
        <span className="pc-name"><FxName fx={l.fx}>{name}</FxName><Badge id={l.badge} size={15} />{me && <small className="sk-you">SEN</small>}</span>
        {teamName && <small className="pc-team">{teamName}</small>}
      </span>
    </span>
  );
}

/** Çevrimiçi maçta koltuk başına avatar + takım + görünüm: kendi profilimiz ve rakibin "hello" ile gönderdiği. */
export function useSeatProfiles(net: { seat: 0 | 1; opponent: { avatar: string | null; team: string | null; look?: Look } | null } | null): [SeatProfile, SeatProfile] | null {
  const { profile } = useAuth();
  const { look } = useEconomy();
  if (!net) return null;
  const mine: SeatProfile = { avatar: profile?.avatar ?? null, team: profile?.team ?? null, look };
  const opp: SeatProfile = { avatar: net.opponent?.avatar ?? null, team: net.opponent?.team ?? null, look: net.opponent?.look ?? NO_LOOK };
  return net.seat === 0 ? [mine, opp] : [opp, mine];
}
export interface SeatProfile { avatar: string | null; team: string | null; look?: Look }

/** Skor tabelasındaki oyuncu adı (çevrimiçide avatar, takım ve görünümle). */
export function SeatName({ name, p, side }: { name: string; p: SeatProfile | null | undefined; side: 'left' | 'right' }) {
  if (!p) return <span className="sb-name">{name}</span>;
  const team = favoriteTeamName(p.team);
  const l = p.look ?? NO_LOOK;
  return (
    <span className={`sb-who sb-who-${side}`}>
      <Framed frame={l.frame} className="sb-av-fr"><Avatar id={p.avatar} name={name} size={34} className="sb-av" /></Framed>
      <span className="sb-who-text">
        <span className="sb-name"><FxName fx={l.fx}>{name}</FxName><Badge id={l.badge} size={14} /></span>
        {team && <small className="sb-team-fav">{team}</small>}
      </span>
    </span>
  );
}
