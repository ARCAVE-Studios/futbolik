/**
 * Kariyer Yolu: oyun kuralları (saf fonksiyonlar, test edilebilir).
 *
 * - Futbolcunun A takım kulüpleri tek tek ipucu olarak açılır; en az tanınan kulüp önce, en tanınan en son.
 * - Her ipucunda en fazla 1 tahmin. Yanlış tahmin ya da "Yeni kulüp aç" → sıradaki kulüp.
 * - Puan: 1. ipucu 5, 2. 4, 3. 3, 4. 2, 5. ve sonrası 1, bulunamazsa 0.
 * - İki biçim: 10 futbolculuk oyun (en fazla 50 puan) ve herkese aynı futbolcunun geldiği "Günün Kariyer Yolu".
 */
import type { Difficulty } from '../types';
import { dayIndex, hashString, rng, seededShuffle } from './daily';

export interface CareerClue {
  /** Kulübün görünen adı */
  club: string;
  /** Yıllar, Wikipedia bilgi kutusundaki biçimde ("2009–2013", birden fazla dönemse virgülle) */
  years: string;
  loan: boolean;
  /** Tanınırlık: kulübün Wikidata'daki Wikipedia dil sayısı (sıralama için) */
  fame: number;
}

export interface CareerPlayer {
  /** Wikidata Q-numarası (merkezî havuzdaki kimlik) */
  qid: string;
  name: string;
  /** Wikipedia (EN) makale adı: kaynak bağlantısı */
  wiki: string;
  level: Difficulty;
  /** Kulüp ipuçları, açılış sırasına göre (en az tanınan önce) */
  clues: CareerClue[];
}

export const GAME_SIZE = 10;
export const MAX_CLUES = 8;
export const MIN_CLUES = 4;
export const POINTS = [5, 4, 3, 2];
export const MAX_POINTS = POINTS[0];
export const MAX_SCORE = GAME_SIZE * MAX_POINTS;
export type CareerLevel = Difficulty | 'mixed';
export const LEVEL_LABEL: Record<CareerLevel, string> = { easy: 'Kolay', medium: 'Orta', hard: 'Zor', mixed: 'Karışık' };
export const MIXED_SPLIT: Record<Difficulty, number> = { easy: 3, medium: 4, hard: 3 };

/** Bulunduğu ipucuna göre puan (0'dan sayılır). */
export const pointsFor = (clueIndex: number) => (clueIndex < 0 ? 0 : clueIndex < POINTS.length ? POINTS[clueIndex] : 1);

/* ------------------------------ İpucu sırası ------------------------------ */

export interface RawStint { club: string; key: string; years: string; loan: boolean; fame: number; order: number }

/**
 * Kariyer kayıtlarından ipucu listesi kurar:
 * - Aynı kulübün birden fazla dönemi tek ipucunda birleşir (yıllar virgülle, kiralıksa yalnızca hepsi kiralıksa).
 * - Sıra: tanınırlık artan (az tanınan önce); eşitlikte kariyerde önce gelen önce.
 * - MAX_CLUES'tan fazla kulüp varsa en az tanınan 3 kulüp ile en tanınan kulüpler tutulur (en tanınan kulüp hep son ipucudur).
 */
export function buildClues(stints: RawStint[], max = MAX_CLUES): CareerClue[] {
  const by = new Map<string, { club: string; years: string[]; loans: boolean[]; fame: number; order: number }>();
  for (const s of stints) {
    const e = by.get(s.key);
    if (e) { if (s.years) e.years.push(s.years); e.loans.push(s.loan); e.fame = Math.max(e.fame, s.fame); }
    else by.set(s.key, { club: s.club, years: s.years ? [s.years] : [], loans: [s.loan], fame: s.fame, order: s.order });
  }
  let list = [...by.values()].sort((a, b) => a.fame - b.fame || a.order - b.order);
  if (list.length > max) list = [...list.slice(0, 3), ...list.slice(list.length - (max - 3))];
  return list.map((e) => ({ club: e.club, years: e.years.join(', '), loan: e.loans.every(Boolean), fame: e.fame }));
}

/* ------------------------------ Seçim ------------------------------ */

/** 10 futbolculuk oyun: aynı oyunda tekrar yok, son görülenler mümkün olduğunca gelmez. */
export function pickGame(players: CareerPlayer[], level: CareerLevel, recent: string[], rnd: () => number = Math.random, size = GAME_SIZE): CareerPlayer[] {
  const seen = new Set(recent);
  const take = (list: CareerPlayer[], n: number) => {
    const fresh = shuffle(list.filter((p) => !seen.has(p.qid)), rnd);
    const old = shuffle(list.filter((p) => seen.has(p.qid)), rnd);
    return [...fresh, ...old].slice(0, n);
  };
  if (level !== 'mixed') return take(players.filter((p) => p.level === level), size);
  const out: CareerPlayer[] = [];
  for (const d of ['easy', 'medium', 'hard'] as Difficulty[]) out.push(...take(players.filter((p) => p.level === d), MIXED_SPLIT[d]));
  return out;
}

function shuffle<T>(a: T[], rnd: () => number): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

/** Günün Kariyer Yolu'nun ilk günü (#1). */
export const DAILY_EPOCH = '2026-12-10';
export const dailyNumber = (key: string) => dayIndex(key) - dayIndex(DAILY_EPOCH) + 1;

/**
 * Günün futbolcusu: herkes için aynı (İstanbul günü). Kolay + orta futbolcular sabit bir karışık sırada dolaşılır;
 * liste bitmeden aynı futbolcu tekrar gelmez.
 */
export function dailyPlayer(key: string, players: CareerPlayer[]): CareerPlayer {
  const list = players.filter((p) => p.level !== 'hard').sort((a, b) => (a.qid < b.qid ? -1 : 1));
  const order = seededShuffle(list, hashString('kariyer-yolu'));
  const n = order.length;
  const i = ((dailyNumber(key) - 1) % n + n) % n;
  return order[i];
}

/* ------------------------------ Raund durumu ------------------------------ */

export type Mark = 'wrong' | 'skip' | 'hit';
export interface RoundState {
  qid: string;
  total: number;
  /** Açık olan son ipucu (0'dan) */
  clue: number;
  /** Her ipucunda ne oldu (yanlış tahmin / atlandı / bulundu) */
  marks: Mark[];
  guesses: { clue: number; text: string }[];
  status: 'playing' | 'won' | 'lost';
  foundAt: number | null;
  points: number;
}

export const newRound = (p: CareerPlayer): RoundState => ({ qid: p.qid, total: p.clues.length, clue: 0, marks: [], guesses: [], status: 'playing', foundAt: null, points: 0 });

export function applyGuess(r: RoundState, text: string, correct: boolean): RoundState {
  if (r.status !== 'playing') return r;
  if (correct) return { ...r, marks: [...r.marks, 'hit'], status: 'won', foundAt: r.clue, points: pointsFor(r.clue) };
  const next = { ...r, marks: [...r.marks, 'wrong' as Mark], guesses: [...r.guesses, { clue: r.clue, text }] };
  return r.clue + 1 >= r.total ? { ...next, status: 'lost' } : { ...next, clue: r.clue + 1 };
}

export function skip(r: RoundState): RoundState {
  if (r.status !== 'playing') return r;
  const next = { ...r, marks: [...r.marks, 'skip' as Mark] };
  return r.clue + 1 >= r.total ? { ...next, status: 'lost' } : { ...next, clue: r.clue + 1 };
}

/* ------------------------------ Paylaşım ------------------------------ */

const SQ: Record<Mark, string> = { wrong: '🟥', skip: '⬛', hit: '🟩' };

/** Wordle tarzı satır: yanlış 🟥, atlanan ⬛, bulunan 🟩, kullanılmayan ⬜. Cevabı ele vermez. */
export function squares(r: Pick<RoundState, 'marks' | 'total'>): string {
  return r.marks.map((m) => SQ[m]).join('') + '⬜'.repeat(Math.max(0, r.total - r.marks.length));
}

export function dailyShareText(r: Pick<RoundState, 'marks' | 'total' | 'foundAt'>, key: string): string {
  const head = r.foundAt !== null ? `${r.foundAt + 1}/${r.total} ipucunda bildim! ⚽` : `X/${r.total} · bu sefer bulamadım ⚽`;
  return [`Kariyer Yolu #${dailyNumber(key)}: ${head}`, squares(r), 'Sen kaç kulüpte bilirsin? Günün Kariyer Yolu’nu oyna!'].join('\n');
}

export interface RoundSummary { qid: string; name: string; foundAt: number | null; total: number; points: number; marks: Mark[] }
export const roundSummary = (r: RoundState, name: string): RoundSummary => ({ qid: r.qid, name, foundAt: r.foundAt, total: r.total, points: r.points, marks: r.marks });

export interface GameSummary { total: number; max: number; correct: number; avgClue: number | null }
export function summarize(rs: RoundSummary[]): GameSummary {
  const found = rs.filter((r) => r.foundAt !== null);
  return {
    total: rs.reduce((s, r) => s + r.points, 0), max: rs.length * MAX_POINTS, correct: found.length,
    avgClue: found.length ? found.reduce((s, r) => s + (r.foundAt as number) + 1, 0) / found.length : null,
  };
}

export function gameShareText(rs: RoundSummary[], levelLabel: string): string {
  const s = summarize(rs);
  return [
    `Kariyer Yolu · ${levelLabel}: ${s.total}/${s.max} puan, ${s.correct}/${rs.length} futbolcu ⚽`,
    ...rs.map((r) => squares(r)),
    'Kulüplerden futbolcuyu bul, beni geç!',
  ].join('\n');
}

/** Oyun içinde kullanılan sabit tohum (testler için dışa açık). */
export const seeded = (s: string) => rng(hashString(s));
