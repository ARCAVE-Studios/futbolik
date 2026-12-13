/**
 * Futbol Çengel Bulmaca: seviye ayarları ve bulmaca üretme algoritması.
 *
 * Izgara gazete çengeli gibidir: ipucu hücreleri ipucu metnini ve bir ok taşır, cevap okun gösterdiği
 * komşu hücreden başlar. Bir ipucu hücresinde en çok iki ipucu olabilir. Ok türleri:
 *  - right     → cevap sağdaki hücreden başlar, sağa gider
 *  - down      → cevap alttaki hücreden başlar, aşağı gider
 *  - rightDown → cevap sağdaki hücreden başlar, aşağı gider (kırık ok)
 *  - downRight → cevap alttaki hücreden başlar, sağa gider (kırık ok)
 *
 * Algoritma (açgözlü yerleştirme + birçok deneme):
 *  1. Seviyenin zorluk ağırlıklarına göre bankadan kelimeler çekilir.
 *  2. İlk kelime serbestçe yerleşir; sonraki her kelime en az bir harfte mevcut kelimelerle kesişmek zorundadır.
 *  3. Her adayda yerleşim geçerliliği denetlenir: harfler çakışmamalı, kelimenin başında bir ipucu hücresi
 *     bulunabilmeli ve ızgaradaki her yatay/dikey harf dizisi (2+ harf) tam olarak bir yerleşik kelime olmalı
 *     (yani kazara anlamsız kelime oluşmaz).
 *  4. En çok kesişen, en uzun yerleşim seçilir. Kelime bulunamayınca deneme biter.
 *  5. Aynı seviye için onlarca deneme yapılır, ızgarayı en dolu kullanan seçilir.
 * Üretim seviye numarasından türetilen tohumla yapılır: aynı seviye herkes için ve her açılışta aynı bulmacadır.
 */
import { CROSSWORD_BANK, CROSSWORD_BANK_VERSION, type CwDifficulty, type CwEntry } from '../data/crosswordBank';

export type ArrowDir = 'right' | 'down' | 'rightDown' | 'downRight';
export type WordDir = 'across' | 'down';

export interface CwWord {
  id: number;
  answer: string;
  display: string;
  clue: string;
  difficulty: CwDifficulty;
  dir: WordDir;
  /** Kelimenin hücreleri (satır * sütun sayısı + sütun), baştan sona */
  cells: number[];
  clueCell: number;
  arrow: ArrowDir;
}

export interface CwPuzzle {
  level: number;
  rows: number;
  cols: number;
  /** Her hücrenin doğru harfi; harf hücresi değilse null */
  solution: (string | null)[];
  /** İpucu hücresi → o hücredeki kelimelerin id'leri (en çok 2) */
  clueCells: Record<number, number[]>;
  words: CwWord[];
  /** Bulmacanın imzası: yarım kalan oyunun aynı bulmacaya ait olduğunu doğrulamak için */
  sig: string;
}

// ——— Seviyeler ———

export interface LevelSpec { rows: number; cols: number; weights: [number, number, number]; tier: number }
export const TIERS = ['Isınma Turu', 'Amatör Lig', '1. Lig', 'Süper Lig', 'Avrupa Kupaları', 'Dünya Kupası'] as const;
/** Her kademenin ilk seviyesi */
export const TIER_START = [1, 6, 13, 26, 41, 61];

export function levelSpec(level: number): LevelSpec {
  const tier = TIER_START.reduce((t, s, i) => (level >= s ? i : t), 0);
  switch (tier) {
    case 0: return { rows: 7, cols: 7, weights: [1, 0, 0], tier };
    case 1: return { rows: 7, cols: 7, weights: [0.8, 0.2, 0], tier };
    case 2: return { rows: 8, cols: 8, weights: [0.6, 0.35, 0.05], tier };
    case 3: return { rows: 8, cols: 8, weights: [0.45, 0.45, 0.1], tier };
    case 4: return { rows: 9, cols: 9, weights: [0.35, 0.45, 0.2], tier };
    default: return { rows: 9, cols: 9, weights: [0.25, 0.45, 0.3], tier };
  }
}

export const tierOf = (level: number) => levelSpec(level).tier;

// ——— Tohumlu rastgelelik ———

export function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ——— Üretim ———

interface Placed { entry: CwEntry; dir: WordDir; cells: number[]; clueCell: number; arrow: ArrowDir }

class Board {
  letters: string[];
  clueSlots: number[];
  placed: Placed[] = [];
  /** `${dir}:${ilk hücre}:${uzunluk}` → kelime var */
  keys = new Set<string>();
  constructor(readonly rows: number, readonly cols: number) {
    this.letters = new Array(rows * cols).fill('');
    this.clueSlots = new Array(rows * cols).fill(0);
  }
  idx = (r: number, c: number) => r * this.cols + c;
  inside = (r: number, c: number) => r >= 0 && c >= 0 && r < this.rows && c < this.cols;
}

interface Candidate { dir: WordDir; cells: number[]; crossings: number; clueCell: number; arrow: ArrowDir }

/** Bir satır/sütundaki tüm 2+ harfli dizilerin yerleşik kelime olduğunu denetler. */
function lineOk(b: Board, dir: WordDir, line: number, extraKey: string | null): boolean {
  const len = dir === 'across' ? b.cols : b.rows;
  let start = -1;
  for (let i = 0; i <= len; i++) {
    const cell = i < len ? (dir === 'across' ? b.idx(line, i) : b.idx(i, line)) : -1;
    const has = cell >= 0 && b.letters[cell] !== '';
    if (has && start < 0) start = i;
    if (!has && start >= 0) {
      const runLen = i - start;
      if (runLen >= 2) {
        const first = dir === 'across' ? b.idx(line, start) : b.idx(start, line);
        const key = `${dir}:${first}:${runLen}`;
        if (key !== extraKey && !b.keys.has(key)) return false;
      }
      start = -1;
    }
  }
  return true;
}

function tryPlace(b: Board, word: string, r0: number, c0: number, dir: WordDir, requireCross: boolean): Candidate | null {
  const dr = dir === 'down' ? 1 : 0;
  const dc = dir === 'across' ? 1 : 0;
  const n = word.length;
  const rEnd = r0 + dr * (n - 1);
  const cEnd = c0 + dc * (n - 1);
  if (!b.inside(r0, c0) || !b.inside(rEnd, cEnd)) return null;
  // Kelimenin hemen önü ve arkası harf olmamalı
  if (b.inside(r0 - dr, c0 - dc) && b.letters[b.idx(r0 - dr, c0 - dc)] !== '') return null;
  if (b.inside(rEnd + dr, cEnd + dc) && b.letters[b.idx(rEnd + dr, cEnd + dc)] !== '') return null;
  const cells: number[] = [];
  let crossings = 0;
  for (let i = 0; i < n; i++) {
    const cell = b.idx(r0 + dr * i, c0 + dc * i);
    if (b.clueSlots[cell] > 0) return null;
    const cur = b.letters[cell];
    if (cur !== '') { if (cur !== word[i]) return null; crossings++; }
    cells.push(cell);
  }
  if (crossings === n) return null;
  if (requireCross && crossings === 0) return null;
  // İpucu hücresi: önce düz ok (kelimenin hemen önü), olmazsa kırık ok
  const options: [number, number, ArrowDir][] = dir === 'across'
    ? [[r0, c0 - 1, 'right'], [r0 - 1, c0, 'downRight']]
    : [[r0 - 1, c0, 'down'], [r0, c0 - 1, 'rightDown']];
  let clue: [number, ArrowDir] | null = null;
  for (const [r, c, arrow] of options) {
    if (!b.inside(r, c)) continue;
    const cell = b.idx(r, c);
    if (b.letters[cell] !== '' || b.clueSlots[cell] >= 2) continue;
    clue = [cell, arrow];
    break;
  }
  if (!clue) return null;
  // Geçici olarak yaz ve etkilenen satır/sütunları denetle
  const key = `${dir}:${cells[0]}:${n}`;
  if (b.keys.has(key)) return null;
  const prev = cells.map((c) => b.letters[c]);
  cells.forEach((c, i) => { b.letters[c] = word[i]; });
  let ok = lineOk(b, dir, dir === 'across' ? r0 : c0, key);
  if (ok) {
    for (let i = 0; i < n && ok; i++) {
      if (prev[i] !== '') continue; // zaten kesişen hücre: dik çizgi değişmedi
      ok = dir === 'across' ? lineOk(b, 'down', c0 + i, key) : lineOk(b, 'across', r0 + i, key);
    }
  }
  cells.forEach((c, i) => { b.letters[c] = prev[i]; });
  if (!ok) return null;
  return { dir, cells, crossings, clueCell: clue[0], arrow: clue[1] };
}

function commit(b: Board, entry: CwEntry, cand: Candidate) {
  cand.cells.forEach((c, i) => { b.letters[c] = entry.answer[i]; });
  b.clueSlots[cand.clueCell]++;
  b.keys.add(`${cand.dir}:${cand.cells[0]}:${entry.answer.length}`);
  b.placed.push({ entry, ...cand });
}

/** Ağırlıklara göre (yerine koymadan) rastgele sıralama */
function weightedOrder<T>(items: T[], weight: (t: T) => number, rng: () => number): T[] {
  return items
    .map((t) => ({ t, k: Math.pow(rng(), 1 / Math.max(weight(t), 1e-6)) }))
    .sort((a, b) => b.k - a.k)
    .map((x) => x.t);
}

function attempt(rows: number, cols: number, pool: CwEntry[], weight: (e: CwEntry) => number, rng: () => number): Board {
  const b = new Board(rows, cols);
  const used = new Set<string>();
  const maxLen = Math.max(rows, cols) - 1;
  const fits = pool.filter((e) => e.answer.length <= maxLen);

  // İlk kelime: uzunca bir kelime, ızgaranın üst-orta kısmına yatay
  const firstPool = weightedOrder(fits.filter((e) => e.answer.length >= Math.min(5, maxLen - 1)), weight, rng);
  for (const e of firstPool.slice(0, 8)) {
    const n = e.answer.length;
    const r = 1 + Math.floor(rng() * Math.max(1, Math.floor(rows / 2)));
    const c = 1 + Math.floor(rng() * Math.max(1, cols - n));
    const cand = tryPlace(b, e.answer, r, c, 'across', false);
    if (cand) { commit(b, e, cand); used.add(e.answer); break; }
  }
  if (!b.placed.length) return b;

  let stale = 0;
  while (stale < 3) {
    const order = weightedOrder(fits.filter((e) => !used.has(e.answer)), weight, rng).slice(0, 70);
    let best: { e: CwEntry; cand: Candidate; score: number } | null = null;
    const letterCells: number[] = [];
    b.letters.forEach((l, i) => { if (l) letterCells.push(i); });
    for (const e of order) {
      const w = e.answer;
      for (const cell of letterCells) {
        const L = b.letters[cell];
        const r = Math.floor(cell / cols), c = cell % cols;
        for (let i = 0; i < w.length; i++) {
          if (w[i] !== L) continue;
          for (const dir of ['across', 'down'] as WordDir[]) {
            const r0 = dir === 'down' ? r - i : r;
            const c0 = dir === 'across' ? c - i : c;
            const cand = tryPlace(b, w, r0, c0, dir, true);
            if (!cand) continue;
            const straight = cand.arrow === 'right' || cand.arrow === 'down' ? 1 : 0;
            const score = cand.crossings * 6 + w.length * 1.2 + straight * 1.5 + weight(e) * 2 + rng() * 3;
            if (!best || score > best.score) best = { e, cand, score };
          }
        }
      }
    }
    if (!best) { stale++; continue; }
    stale = 0;
    commit(b, best.e, best.cand);
    used.add(best.e.answer);
  }
  return b;
}

function boardScore(b: Board): number {
  const total = b.rows * b.cols;
  let letters = 0, clues = 0, crossings = 0;
  const count = new Map<number, number>();
  for (const p of b.placed) for (const c of p.cells) count.set(c, (count.get(c) || 0) + 1);
  for (let i = 0; i < total; i++) { if (b.letters[i]) letters++; if (b.clueSlots[i]) clues++; }
  for (const v of count.values()) if (v > 1) crossings++;
  const used = (letters + clues) / total;
  return used * 100 + crossings * 1.5 + b.placed.length;
}

export interface GenerateOptions { attempts?: number; bank?: CwEntry[] }

/** Seviyenin bulmacasını üretir (aynı seviye + aynı banka = her zaman aynı bulmaca). */
export function generateLevel(level: number, opts: GenerateOptions = {}): CwPuzzle {
  const spec = levelSpec(level);
  const bank = opts.bank || CROSSWORD_BANK;
  const rng = mulberry32(hashStr(`cengel:${CROSSWORD_BANK_VERSION}:${level}`));
  const weight = (e: CwEntry) => spec.weights[e.difficulty - 1];
  const pool = bank.filter((e) => weight(e) > 0 && e.answer.length >= 3);
  const attempts = opts.attempts ?? 60;
  let best: Board | null = null;
  let bestScore = -1;
  for (let a = 0; a < attempts; a++) {
    const b = attempt(spec.rows, spec.cols, pool, weight, rng);
    const s = boardScore(b);
    if (s > bestScore) { best = b; bestScore = s; }
  }
  return finalize(level, best as Board, rng);
}

function finalize(level: number, b: Board, rng: () => number): CwPuzzle {
  const order = [...b.placed].sort((x, y) => x.clueCell - y.clueCell || x.cells[0] - y.cells[0]);
  const words: CwWord[] = order.map((p, id) => ({
    id,
    answer: p.entry.answer,
    display: p.entry.display,
    clue: p.entry.clues[Math.floor(rng() * p.entry.clues.length)],
    difficulty: p.entry.difficulty,
    dir: p.dir,
    cells: p.cells,
    clueCell: p.clueCell,
    arrow: p.arrow,
  }));
  const clueCells: Record<number, number[]> = {};
  for (const w of words) (clueCells[w.clueCell] ||= []).push(w.id);
  // Bir hücrede iki ipucu varsa: sağa giden üstte, aşağı giden altta (gazete düzeni)
  const rank = (a: ArrowDir) => (a === 'right' || a === 'rightDown' ? 0 : 1);
  for (const k of Object.keys(clueCells)) clueCells[+k].sort((x, y) => rank(words[x].arrow) - rank(words[y].arrow));
  const solution = b.letters.map((l) => (l ? l : null));
  const sig = `${CROSSWORD_BANK_VERSION}:${level}:${hashStr(words.map((w) => `${w.answer}@${w.cells[0]}${w.dir[0]}`).join('|')).toString(36)}`;
  return { level, rows: b.rows, cols: b.cols, solution, clueCells, words, sig };
}

// ——— Oyun yardımcıları ———

/** Hücreden geçen kelimeler (yatay ve/veya dikey) */
export function wordsAt(p: CwPuzzle, cell: number): CwWord[] {
  return p.words.filter((w) => w.cells.includes(cell));
}

export function isWordSolved(p: CwPuzzle, w: CwWord, entries: string[]): boolean {
  return w.cells.every((c) => entries[c] === p.solution[c]);
}

export function isWordFilled(w: CwWord, entries: string[]): boolean {
  return w.cells.every((c) => !!entries[c]);
}

export function isSolved(p: CwPuzzle, entries: string[]): boolean {
  return p.solution.every((s, i) => s === null || entries[i] === s);
}

/** Yıldız: ipucu (harf açma) kullanmadan 3, en çok 2 harf açarak 2, daha fazlasıyla 1 */
export function starsFor(hints: number): 1 | 2 | 3 {
  return hints === 0 ? 3 : hints <= 2 ? 2 : 1;
}

/** Klavyeden gelen tuşu ızgara harfine çevirir (Türkçe büyük harf: i → İ, ı → I). */
export function normalizeKey(key: string): string | null {
  if (key.length !== 1) return null;
  const up = key.toLocaleUpperCase('tr');
  return /^[A-ZÇĞİÖŞÜ]$/.test(up) || up === 'I' ? up : null;
}
