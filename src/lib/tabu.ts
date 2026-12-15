/**
 * Futbol Tabu oyun mantığı (saf fonksiyonlar; zamanlayıcı bileşende).
 * Akış: ready (telefon anlatıcıya) → play (süre işler) → summary (tur özeti, yanlış basılanlar düzeltilebilir) → sıradaki takım … → end.
 * Puan: Doğru +1, Tabu −1, Pas 0 (pas hakkı ayarlanabilir). Süre bitince elde kalan kart sayılmaz.
 */
import type { TabuCard } from '../data/tabu';

export type TabuOutcome = 'correct' | 'pass' | 'taboo';
export const OUTCOME_POINTS: Record<TabuOutcome, number> = { correct: 1, pass: 0, taboo: -1 };

export interface TabuSettings {
  /** 1 takım = tek takım (alıştırma) modu */
  teams: string[];
  seconds: number;
  /** Her takımın kaç kez anlatacağı */
  turns: number;
  /** Tur başına pas hakkı; -1 = sınırsız */
  passes: number;
}

export interface TabuPlay { id: string; o: TabuOutcome }
export interface TabuTurn { team: number; plays: TabuPlay[] }

export type TabuPhase = 'ready' | 'play' | 'summary' | 'end';

export interface TabuGame {
  settings: TabuSettings;
  /** Kart sırası (id) ve sıradaki kartın konumu */
  deck: string[];
  pos: number;
  /** Oynanmış/oynanmakta olan turlar; sonuncusu güncel tur */
  turns: TabuTurn[];
  phase: TabuPhase;
}

export const TEAM_COLORS = ['blue', 'red', 'amber', 'green'] as const;

/** Karıştır: daha önce görülmeyen kartlar önce gelir, ardından görülenler. */
export function buildDeck(cards: TabuCard[], seen: string[], rnd: () => number = Math.random): string[] {
  const seenSet = new Set(seen);
  const shuffle = (a: string[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fresh = shuffle(cards.filter((c) => !seenSet.has(c.id)).map((c) => c.id));
  // Görülenler, en eski görülen önce gelecek şekilde (seen listesi eskiden yeniye)
  const order = new Map(seen.map((id, i) => [id, i]));
  const old = cards.filter((c) => seenSet.has(c.id)).map((c) => c.id).sort((a, b) => (order.get(a)! - order.get(b)!));
  return [...fresh, ...old];
}

export function newGame(settings: TabuSettings, deck: string[]): TabuGame {
  return { settings, deck, pos: 0, turns: [], phase: 'ready' };
}

export const totalTurns = (g: TabuGame) => g.settings.turns * g.settings.teams.length;
/** Sıradaki (ready) ya da güncel turun takımı */
export const currentTeam = (g: TabuGame) => (g.phase === 'ready' ? g.turns.length : g.turns.length - 1) % g.settings.teams.length;
export const currentTurn = (g: TabuGame): TabuTurn | null => (g.phase === 'ready' ? null : g.turns[g.turns.length - 1] || null);
export const currentCard = (g: TabuGame): string => g.deck[g.pos % g.deck.length];

export const turnPoints = (t: TabuTurn) => t.plays.reduce((s, p) => s + OUTCOME_POINTS[p.o], 0);
export function passesUsed(t: TabuTurn | null) { return t ? t.plays.filter((p) => p.o === 'pass').length : 0; }
export function passesLeft(g: TabuGame): number {
  if (g.settings.passes < 0) return Infinity;
  return Math.max(0, g.settings.passes - passesUsed(currentTurn(g)));
}

export function scores(g: TabuGame): number[] {
  const s = g.settings.teams.map(() => 0);
  for (const t of g.turns) s[t.team] += turnPoints(t);
  return s;
}

export function startTurn(g: TabuGame): TabuGame {
  if (g.phase !== 'ready') return g;
  return { ...g, phase: 'play', turns: [...g.turns, { team: currentTeam(g), plays: [] }] };
}

/** Anlatıcının düğmesi: kart sonucu yazılır, sıradaki kart gelir. Pas hakkı bittiyse pas yok sayılır. */
export function act(g: TabuGame, o: TabuOutcome): TabuGame {
  if (g.phase !== 'play') return g;
  if (o === 'pass' && passesLeft(g) <= 0) return g;
  const turns = g.turns.slice();
  const t = turns[turns.length - 1];
  turns[turns.length - 1] = { ...t, plays: [...t.plays, { id: currentCard(g), o }] };
  return { ...g, turns, pos: g.pos + 1 };
}

/** Son basılan düğmeyi geri al (kart geri gelir). */
export function undo(g: TabuGame): TabuGame {
  const t = currentTurn(g);
  if (g.phase !== 'play' || !t || t.plays.length === 0) return g;
  const turns = g.turns.slice();
  turns[turns.length - 1] = { ...t, plays: t.plays.slice(0, -1) };
  return { ...g, turns, pos: g.pos - 1 };
}

/** Süre doldu: elde kalan kart sayılmaz, bir sonraki turda o kart gelmez (pos ilerler). */
export function timeUp(g: TabuGame): TabuGame {
  if (g.phase !== 'play') return g;
  return { ...g, phase: 'summary', pos: g.pos + 1 };
}

/** Tur özetinde bir kartın sonucunu değiştir (yanlış basılan düğmeyi düzeltmek için). */
export function fixPlay(g: TabuGame, index: number, o: TabuOutcome): TabuGame {
  const t = currentTurn(g);
  if (g.phase !== 'summary' || !t || !t.plays[index]) return g;
  const turns = g.turns.slice();
  turns[turns.length - 1] = { ...t, plays: t.plays.map((p, i) => (i === index ? { ...p, o } : p)) };
  return { ...g, turns };
}

export function nextTurn(g: TabuGame): TabuGame {
  if (g.phase !== 'summary') return g;
  return { ...g, phase: g.turns.length >= totalTurns(g) ? 'end' : 'ready' };
}

/** En yüksek puanlı takım(lar); birden fazlaysa berabere. */
export function leaders(g: TabuGame): number[] {
  const s = scores(g);
  const top = Math.max(...s);
  return s.map((v, i) => (v === top ? i : -1)).filter((i) => i >= 0);
}

/** Bu oyunda ekrana gelen kartlar (görülenler listesine eklenir). */
export function shownCards(g: TabuGame): string[] {
  const n = Math.min(g.pos + (g.phase === 'play' ? 1 : 0), g.deck.length);
  return g.deck.slice(0, n);
}

export interface TabuStats { correct: number; pass: number; taboo: number }
export function teamStats(g: TabuGame, team: number): TabuStats {
  const s: TabuStats = { correct: 0, pass: 0, taboo: 0 };
  for (const t of g.turns) if (t.team === team) for (const p of t.plays) s[p.o] += 1;
  return s;
}
