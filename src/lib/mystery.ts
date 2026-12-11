/**
 * Gizemli Futbolcu: oyun kuralları (saf fonksiyonlar, test edilebilir).
 *
 * - Her futbolcu için 4 ipucu; her ipucu seviyesinde EN FAZLA 1 tahmin.
 * - Yanlış tahmin ya da "Yeni İpucu Aç" → sonraki ipucu. 4. ipucunda da bilinemezse kimlik açıklanır.
 * - Puan: 1. ipucunda 4, 2.'de 3, 3.'te 2, 4.'te 1, bulunamazsa 0. 10 futbolcu → en fazla 40.
 */
import type { Difficulty } from '../types';
import type { MysteryPlayer } from '../data/mystery';

export const GAME_SIZE = 10;
export const CLUES = 4;
export const MAX_SCORE = GAME_SIZE * CLUES;
export type MysteryLevel = Difficulty | 'mixed';
export const LEVEL_LABEL: Record<MysteryLevel, string> = { easy: 'Kolay', medium: 'Orta', hard: 'Zor', mixed: 'Karışık' };

/** Bulunduğu ipucu seviyesine göre puan (clueIndex: 0..3). */
export const pointsFor = (clueIndex: number) => (clueIndex >= 0 && clueIndex < CLUES ? CLUES - clueIndex : 0);

/* ------------------------------ İsim eşleştirme ------------------------------ */

import { normName, lev } from './names';
export { normName };

export interface NameIndex {
  /** normalize edilmiş yazım → o yazımı taşıyan futbolcu kimlikleri */
  keys: Map<string, Set<string>>;
  /** Otomatik tamamlama listesi: görünen ad + kimlik */
  display: { label: string; id: string; norm: string }[];
}

/**
 * Tüm bankadan isim dizini kurar. Tam ad, alternatif adlar ve (bankada tek bir kişiye aitse) soyadı eklenir.
 * Aynı yazım birden çok futbolcuya aitse ("Ronaldo" gibi) o yazım belirsiz sayılır ve hiçbirine kabul edilmez.
 */
export function buildNameIndex(players: MysteryPlayer[]): NameIndex {
  const keys = new Map<string, Set<string>>();
  const add = (k: string, id: string) => { const n = normName(k); if (n.length < 2) return; (keys.get(n) || keys.set(n, new Set()).get(n)!).add(id); };
  for (const p of players) {
    add(p.name, p.id);
    for (const a of p.aliases) add(a, p.id);
  }
  // Soyadı ve "ad soyad"ın son kelimesi: yalnızca kimse başka bu kelimeyi taşımıyorsa otomatik eklenir.
  const lastCount = new Map<string, Set<string>>();
  for (const p of players) {
    for (const nm of [p.name, ...p.aliases]) {
      const parts = normName(nm).split(' ');
      if (parts.length > 1) { const l = parts[parts.length - 1]; (lastCount.get(l) || lastCount.set(l, new Set()).get(l)!).add(p.id); }
    }
  }
  for (const [l, ids] of lastCount) if (l.length >= 4) for (const id of ids) add(l, id);
  // Görünen liste: tam ad + alternatif adlar (tek kişiye ait olanlar).
  const display: NameIndex['display'] = [];
  const seen = new Set<string>();
  for (const p of players) {
    for (const nm of [p.name, ...p.aliases]) {
      const n = normName(nm);
      if (seen.has(n)) continue;
      seen.add(n);
      display.push({ label: nm, id: (keys.get(n)?.size ?? 0) === 1 ? p.id : '', norm: n });
    }
  }
  display.sort((a, b) => a.label.localeCompare(b.label, 'tr'));
  return { keys, display };
}

export type MatchResult =
  | { kind: 'empty' }
  | { kind: 'ambiguous'; options: string[] }
  | { kind: 'player'; id: string }
  | { kind: 'unknown' };

/**
 * Tahmini bir futbolcuya çevirir.
 * 1) Tam eşleşme (Türkçe karakter/aksan duyarsız). Yazım birden çok kişiye uyuyorsa → 'ambiguous' (hak harcanmaz).
 * 2) Küçük yazım hatası (≥6 harfte 1, ≥10 harfte 2 harf) — yalnızca TEK bir futbolcuya uyuyorsa kabul edilir.
 */
export function matchGuess(input: string, idx: NameIndex, players: Map<string, MysteryPlayer>): MatchResult {
  const n = normName(input);
  if (!n) return { kind: 'empty' };
  const exact = idx.keys.get(n);
  if (exact) {
    if (exact.size === 1) return { kind: 'player', id: [...exact][0] };
    return { kind: 'ambiguous', options: [...exact].map((id) => players.get(id)?.name || id) };
  }
  if (n.length >= 6) {
    const max = n.length >= 10 ? 2 : 1;
    const hits = new Set<string>();
    let ambiguousKey = false;
    for (const [k, ids] of idx.keys) {
      if (lev(n, k, max) <= max) { if (ids.size > 1) ambiguousKey = true; ids.forEach((id) => hits.add(id)); }
    }
    if (hits.size === 1 && !ambiguousKey) return { kind: 'player', id: [...hits][0] };
    if (hits.size > 1) return { kind: 'ambiguous', options: [...hits].map((id) => players.get(id)?.name || id) };
  }
  return { kind: 'unknown' };
}

/** Otomatik tamamlama önerileri: önce baştan eşleşenler, sonra kelime başı, sonra içerenler. */
export function suggest(input: string, idx: NameIndex, limit = 6): string[] {
  const n = normName(input);
  if (n.length < 2) return [];
  const a: string[] = [], b: string[] = [], c: string[] = [];
  for (const d of idx.display) {
    if (d.norm.startsWith(n)) a.push(d.label);
    else if (d.norm.split(' ').some((w) => w.startsWith(n))) b.push(d.label);
    else if (n.length >= 3 && d.norm.includes(n)) c.push(d.label);
  }
  return [...a, ...b, ...c].slice(0, limit);
}

/* ------------------------------ Oyun destesi ------------------------------ */

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Karışık modda 10 futbolcunun zorluk dağılımı (3 kolay, 4 orta, 3 zor). */
export const MIXED_SPLIT: Record<Difficulty, number> = { easy: 3, medium: 4, hard: 3 };

/**
 * Bir oyunun 10 futbolcusunu seçer.
 * - Aynı oyun içinde tekrar yok.
 * - `recent` (son oynananlar, en yenisi başta) mümkün olduğunca kaçınılır: önce hiç görülmemişler, sonra en eskiler.
 * - Karışık: 3/4/3 dengeli dağılım, sıralama kolaydan zora doğru karışık.
 */
export function pickGame(players: MysteryPlayer[], level: MysteryLevel, recent: string[], rnd: () => number = Math.random, size = GAME_SIZE): MysteryPlayer[] {
  const recency = new Map(recent.map((id, i) => [id, i]));
  const order = (pool: MysteryPlayer[]) => {
    const fresh = shuffle(pool.filter((p) => !recency.has(p.id)), rnd);
    // Görülmüşler: en uzun süredir görülmeyen önce (recent'te en sonda olan).
    const seen = shuffle(pool.filter((p) => recency.has(p.id)), rnd).sort((x, y) => recency.get(y.id)! - recency.get(x.id)!);
    return [...fresh, ...seen];
  };
  if (level !== 'mixed') return order(players.filter((p) => p.difficulty === level)).slice(0, size);
  const picked: MysteryPlayer[] = [];
  const used = new Set<string>();
  const want = { ...MIXED_SPLIT };
  if (size !== GAME_SIZE) { want.easy = Math.round(size * 0.3); want.hard = Math.round(size * 0.3); want.medium = size - want.easy - want.hard; }
  for (const d of ['easy', 'medium', 'hard'] as Difficulty[]) {
    for (const p of order(players.filter((x) => x.difficulty === d)).slice(0, want[d])) { picked.push(p); used.add(p.id); }
  }
  // Bir zorlukta yeterli futbolcu yoksa kalan yer diğerlerinden doldurulur.
  if (picked.length < size) for (const p of order(players.filter((x) => !used.has(x.id)))) { if (picked.length >= size) break; picked.push(p); used.add(p.id); }
  return shuffle(picked, rnd);
}

/* ------------------------------ Tur durumu ------------------------------ */

export interface GuessLog { clue: number; text: string; correct: boolean }

export interface RoundState {
  playerId: string;
  /** Şu an açık olan en yüksek ipucu (0..3). */
  clue: number;
  /** Bu ipucu seviyesinde tahmin hakkı kullanıldı mı? */
  usedAtLevel: boolean;
  guesses: GuessLog[];
  status: 'playing' | 'won' | 'lost';
  /** Bulunduğu ipucu (0..3) — yalnızca kazanıldıysa. */
  foundAt: number | null;
  points: number;
}

export const newRound = (playerId: string): RoundState => ({ playerId, clue: 0, usedAtLevel: false, guesses: [], status: 'playing', foundAt: null, points: 0 });

/** Bir tahmini uygular. Seviyedeki hak kullanılmışsa ya da tur bittiyse hiçbir şey değişmez. */
export function applyGuess(r: RoundState, text: string, correct: boolean): RoundState {
  if (r.status !== 'playing' || r.usedAtLevel) return r;
  const guesses = [...r.guesses, { clue: r.clue, text, correct }];
  if (correct) return { ...r, guesses, usedAtLevel: true, status: 'won', foundAt: r.clue, points: pointsFor(r.clue) };
  return advance({ ...r, guesses, usedAtLevel: true });
}

/** Sonraki ipucunu açar (yanlış tahminden sonra otomatik ya da "Yeni İpucu Aç" ile). Son ipucundan sonra tur kaybedilir. */
export function advance(r: RoundState): RoundState {
  if (r.status !== 'playing') return r;
  if (r.clue >= CLUES - 1) return { ...r, status: 'lost', points: 0, foundAt: null };
  return { ...r, clue: r.clue + 1, usedAtLevel: false };
}

/* ------------------------------ Oyun sonu özeti ------------------------------ */

export interface RoundSummary { playerId: string; name: string; foundAt: number | null; points: number; wrong: number; skipped: number }

export interface GameSummary {
  total: number; max: number; correct: number; notFound: number; wrongGuesses: number; skips: number;
  /** Doğru bilinenlerde ortalama ipucu numarası (1–4) */
  avgClue: number | null;
  /** En az ipucuyla bilinen futbolcu(lar) */
  best: { names: string[]; clue: number } | null;
}

export function summarize(rounds: RoundSummary[]): GameSummary {
  const won = rounds.filter((r) => r.foundAt !== null);
  const total = rounds.reduce((s, r) => s + r.points, 0);
  const minClue = won.length ? Math.min(...won.map((r) => r.foundAt as number)) : null;
  return {
    total, max: rounds.length * CLUES, correct: won.length, notFound: rounds.length - won.length,
    wrongGuesses: rounds.reduce((s, r) => s + r.wrong, 0), skips: rounds.reduce((s, r) => s + r.skipped, 0),
    avgClue: won.length ? won.reduce((s, r) => s + (r.foundAt as number) + 1, 0) / won.length : null,
    best: minClue === null ? null : { names: won.filter((r) => r.foundAt === minClue).map((r) => r.name), clue: minClue + 1 },
  };
}

export function roundSummary(r: RoundState, name: string): RoundSummary {
  const wrong = r.guesses.filter((g) => !g.correct).length;
  // Atlanan ipucu: tahmin yapılmadan geçilen seviyeler.
  const levelsSeen = r.status === 'won' ? (r.foundAt as number) + 1 : CLUES;
  const guessedLevels = new Set(r.guesses.map((g) => g.clue)).size;
  return { playerId: r.playerId, name, foundAt: r.foundAt, points: r.points, wrong, skipped: Math.max(0, levelsSeen - guessedLevels) };
}

export function shareText(s: GameSummary, levelLabel: string): string {
  return [
    'GİZEMLİ FUTBOLCU',
    `${s.correct}/${GAME_SIZE} FUTBOLCUYU BİLDİM!`,
    `TOPLAM PUAN: ${s.total}/${s.max}`,
    `Zorluk: ${levelLabel}`,
    'Futbol bilgine güveniyor musun?',
    'ARKADAŞINA MEYDAN OKU!',
  ].join('\n');
}
