/**
 * Hazır profil avatarları (SVG). Yalnızca futbol temalı nesneler: futbolcu fotoğrafı, yüz, silüet, arma ya da forma YOK.
 * Avatar seçilmemişse (ya da bilinmeyen kimlikse) adın baş harfleri gösterilir.
 */
import type { ReactElement } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { avatarById, favoriteTeamName } from '../data/profileOptions';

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

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toLocaleUpperCase('tr')).join('') || '?';

interface Props { id: string | null | undefined; name?: string; size?: number; className?: string; title?: string }

/** Avatar dairesi: seçili avatar ya da adın baş harfleri. */
export function Avatar({ id, name = '', size = 28, className = '', title }: Props) {
  const def = avatarById(id);
  if (!def) {
    return (
      <span className={`av av-ini ${className}`} style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.4)) }} aria-hidden={title ? undefined : true} title={title}>
        {initials(name)}
      </span>
    );
  }
  return (
    <svg className={`av ${className}`} width={size} height={size} viewBox="0 0 40 40" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} data-avatar={def.id}>
      <circle cx="20" cy="20" r="20" fill={def.bg} />
      {ART[def.id]}
    </svg>
  );
}

/** Liderlik tablosu hücresi: avatar + ad (+ çevrimiçi tabloda tutulan takım). */
export function PlayerCell({ name, avatar, team, me, online }: { name: string; avatar?: string | null; team?: string | null; me?: boolean; online?: boolean }) {
  const teamName = online ? favoriteTeamName(team) : null;
  return (
    <span className="pc">
      <Avatar id={avatar} name={name} size={30} />
      <span className="pc-text">
        <span className="pc-name">{name}{me && <small className="sk-you">SEN</small>}</span>
        {teamName && <small className="pc-team">{teamName}</small>}
      </span>
    </span>
  );
}

/** Çevrimiçi maçta koltuk başına avatar + takım: kendi profilimiz ve rakibin "hello" ile gönderdiği. */
export function useSeatProfiles(net: { seat: 0 | 1; opponent: { avatar: string | null; team: string | null } | null } | null): [SeatProfile, SeatProfile] | null {
  const { profile } = useAuth();
  if (!net) return null;
  const mine: SeatProfile = { avatar: profile?.avatar ?? null, team: profile?.team ?? null };
  const opp: SeatProfile = { avatar: net.opponent?.avatar ?? null, team: net.opponent?.team ?? null };
  return net.seat === 0 ? [mine, opp] : [opp, mine];
}
export interface SeatProfile { avatar: string | null; team: string | null }

/** Skor tabelasındaki oyuncu adı (çevrimiçide avatar ve takımla). */
export function SeatName({ name, p, side }: { name: string; p: SeatProfile | null | undefined; side: 'left' | 'right' }) {
  if (!p) return <span className="sb-name">{name}</span>;
  const team = favoriteTeamName(p.team);
  return (
    <span className={`sb-who sb-who-${side}`}>
      <Avatar id={p.avatar} name={name} size={34} className="sb-av" />
      <span className="sb-who-text">
        <span className="sb-name">{name}</span>
        {team && <small className="sb-team-fav">{team}</small>}
      </span>
    </span>
  );
}
