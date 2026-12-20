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
 * 100 sabit seviye vardır. Bulmacalar oyunda üretilmez: tools/crossword/build-levels.ts aşağıdaki algoritmayla
 * hepsini sırayla üretir (önceki seviyelerde çıkan kelimeleri cezalandırarak) ve src/data/crosswordLevels.ts'e yazar.
 * Kademe ilerledikçe ızgara büyür (7×7 → 10 sütun × 16 satır), kelime sayısı ve zor kelime oranı artar.
 * İlk 60 seviye Aralık 2026'daki hâliyle sabittir (oyuncuların ilerlemesi bozulmasın); 61–100 sonradan eklendi.
 *
 * Algoritma (açgözlü yerleştirme + birçok deneme):
 *  1. Seviyenin zorluk ağırlıklarına göre bankadan kelimeler çekilir.
 *  2. İlk kelime serbestçe yerleşir; sonraki her kelime en az bir harfte mevcut kelimelerle kesişmek zorundadır.
 *  3. Her adayda yerleşim geçerliliği denetlenir: harfler çakışmamalı, kelimenin başında bir ipucu hücresi
 *     bulunabilmeli ve ızgaradaki her yatay/dikey harf dizisi (2+ harf) tam olarak bir yerleşik kelime olmalı
 *     (yani kazara anlamsız kelime oluşmaz).
 *  4. En çok kesişen yerleşim seçilir (daha sık örgü, daha çok kelime). Kelime bulunamayınca deneme biter.
 *  5. Aynı seviye için onlarca deneme yapılır, ızgarayı en dolu ve en çok kelimeyle kullanan seçilir.
 * Üretim seviye numarasından türetilen tohumla yapılır: aynı seviye herkes için aynı bulmacadır.
 */
import { CROSSWORD_BANK, CROSSWORD_BANK_VERSION, type CwDifficulty, type CwEntry } from '../data/crosswordBank';
import { CW_LEVELS } from '../data/crosswordLevels';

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

/** Bulmaca sayısı: 100 sabit seviye. Bulmacalar önceden üretilip src/data/crosswordLevels.ts'e yazılır. */
export const MAX_LEVEL = 100;

/** rows = yükseklik, cols = genişlik. Telefonda okunabilsin diye genişlik en çok 10; büyüme aşağı doğru. */
export interface LevelSpec { rows: number; cols: number; weights: [number, number, number]; tier: number }
export const TIERS = ['Isınma Turu', 'Amatör Lig', '1. Lig', 'Süper Lig', 'Avrupa Kupaları', 'Şampiyonlar Ligi', 'Dünya Kupası', 'Altın Top', 'Efsaneler'] as const;
/** Her kademenin ilk seviyesi (son eleman: MAX_LEVEL + 1). İlk altı kademenin sınırları ve ızgaraları değişmemeli. */
export const TIER_START = [1, 9, 19, 31, 43, 53, 61, 73, 87, MAX_LEVEL + 1];

const TIER_SPECS: Omit<LevelSpec, 'tier'>[] = [
  { rows: 7, cols: 7, weights: [1, 0, 0] },
  { rows: 8, cols: 8, weights: [0.8, 0.2, 0] },
  { rows: 10, cols: 8, weights: [0.55, 0.4, 0.05] },
  { rows: 11, cols: 9, weights: [0.35, 0.5, 0.15] },
  { rows: 12, cols: 10, weights: [0.2, 0.5, 0.3] },
  { rows: 13, cols: 10, weights: [0.1, 0.45, 0.45] },
  { rows: 14, cols: 10, weights: [0.05, 0.4, 0.55] },
  { rows: 15, cols: 10, weights: [0.03, 0.35, 0.62] },
  { rows: 16, cols: 10, weights: [0, 0.25, 0.75] },
];

export function levelSpec(level: number): LevelSpec {
  const tier = Math.min(TIER_SPECS.length - 1, TIER_START.reduce((t, s, i) => (level >= s ? i : t), 0));
  return { ...TIER_SPECS[tier], tier };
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
  /** Hücrede hangi yönde kelime var (1 yatay, 2 dikey): aynı yönde iki kelime üst üste binmesin (KALE + KALECİ) */
  occ: number[];
  constructor(readonly rows: number, readonly cols: number) {
    this.letters = new Array(rows * cols).fill('');
    this.occ = new Array(rows * cols).fill(0);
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
    if (b.occ[cell] & (dir === 'across' ? 1 : 2)) return null;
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
  cand.cells.forEach((c, i) => { b.letters[c] = entry.answer[i]; b.occ[c] |= cand.dir === 'across' ? 1 : 2; });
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

function attempt(rows: number, cols: number, pool: CwEntry[], weight: (e: CwEntry) => number, rng: () => number, candidates: number): Board {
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
    const order = weightedOrder(fits.filter((e) => !used.has(e.answer)), weight, rng).slice(0, candidates);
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
            const score = cand.crossings * 10 + straight * 1.5 + weight(e) * 2 + rng() * 3;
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
  return used * 100 + crossings * 1.5 + b.placed.length * 4;
}

export interface GenerateOptions {
  attempts?: number;
  /** Her adımda denenecek en çok aday kelime */
  candidates?: number;
  bank?: CwEntry[];
  /** Kelime ağırlığı (varsayılan: seviyenin zorluk ağırlığı). 0 = kullanılmaz. */
  weight?: (e: CwEntry) => number;
  /** Izgara puanına eklenecek değer (ör. tekrar eden kelimeler için ceza) */
  extraScore?: (words: CwEntry[]) => number;
  /** Kelimenin ipucunu seçer (varsayılan: rastgele) */
  pickClue?: (e: CwEntry, rng: () => number) => number;
}

/**
 * Seviyenin bulmacasını algoritmayla üretir (aynı seviye + aynı seçenekler = aynı bulmaca).
 * Oyunda kullanılmaz: tools/crossword/build-levels.ts bununla bulmacaları üretip dosyaya yazar.
 */
export function generatePuzzle(level: number, opts: GenerateOptions = {}): CwPuzzle {
  const spec = levelSpec(level);
  const bank = opts.bank || CROSSWORD_BANK;
  const rng = mulberry32(hashStr(`cengel:${CROSSWORD_BANK_VERSION}:${level}`));
  const tierWeight = (e: CwEntry) => spec.weights[e.difficulty - 1];
  const weight = opts.weight ? (e: CwEntry) => (tierWeight(e) > 0 ? opts.weight!(e) : 0) : tierWeight;
  const pool = bank.filter((e) => weight(e) > 0 && e.answer.length >= 3);
  const attempts = opts.attempts ?? 60;
  let best: Board | null = null;
  let bestScore = -Infinity;
  for (let a = 0; a < attempts; a++) {
    const b = attempt(spec.rows, spec.cols, pool, weight, rng, opts.candidates ?? 70);
    const s = boardScore(b) + (opts.extraScore ? opts.extraScore(b.placed.map((p) => p.entry)) : 0);
    if (s > bestScore) { best = b; bestScore = s; }
  }
  return finalize(level, best as Board, rng, opts.pickClue);
}

function finalize(level: number, b: Board, rng: () => number, pickClue?: GenerateOptions['pickClue']): CwPuzzle {
  const order = [...b.placed].sort((x, y) => x.clueCell - y.clueCell || x.cells[0] - y.cells[0]);
  return assemble(level, b.rows, b.cols, order.map((p) => ({
    entry: p.entry,
    clueIdx: pickClue ? pickClue(p.entry, rng) : Math.floor(rng() * p.entry.clues.length),
    dir: p.dir, start: p.cells[0], clueCell: p.clueCell, arrow: p.arrow,
  })));
}

interface WordSpec { entry: CwEntry; clueIdx: number; dir: WordDir; start: number; clueCell: number; arrow: ArrowDir }

function assemble(level: number, rows: number, cols: number, specs: WordSpec[]): CwPuzzle {
  const solution: (string | null)[] = new Array(rows * cols).fill(null);
  const words: CwWord[] = specs.map((s, id) => {
    const step = s.dir === 'across' ? 1 : cols;
    const cells = [...s.entry.answer].map((_, i) => s.start + i * step);
    cells.forEach((c, i) => { solution[c] = s.entry.answer[i]; });
    return {
      id, answer: s.entry.answer, display: s.entry.display, clue: s.entry.clues[s.clueIdx], difficulty: s.entry.difficulty,
      dir: s.dir, cells, clueCell: s.clueCell, arrow: s.arrow,
    };
  });
  const clueCells: Record<number, number[]> = {};
  for (const w of words) (clueCells[w.clueCell] ||= []).push(w.id);
  // Bir hücrede iki ipucu varsa: sağa giden üstte, aşağı giden altta (gazete düzeni)
  const rank = (a: ArrowDir) => (a === 'right' || a === 'rightDown' ? 0 : 1);
  for (const k of Object.keys(clueCells)) clueCells[+k].sort((x, y) => rank(words[x].arrow) - rank(words[y].arrow));
  const sig = `${CROSSWORD_BANK_VERSION}:${level}:${hashStr(words.map((w) => `${w.answer}@${w.cells[0]}${w.dir[0]}`).join('|')).toString(36)}`;
  return { level, rows, cols, solution, clueCells, words, sig };
}

// ——— Hazır bulmacalar ———

const ARROW_CODE: Record<ArrowDir, string> = { right: 'r', down: 'd', rightDown: 'R', downRight: 'D' };
const CODE_ARROW: Record<string, ArrowDir> = { r: 'right', d: 'down', R: 'rightDown', D: 'downRight' };

/**
 * Bulmacayı kısa metne çevirir: "satır×sütun|CEVAP.ipucuNo.yön.başlangıç.ipucuHücresi.ok|…"
 * (yön a = yatay, d = dikey; ok r/d düz, R/D kırık)
 */
export function encodePuzzle(p: CwPuzzle): string {
  const ws = p.words.map((w) => {
    const e = BANK_BY_ANSWER.get(w.answer)!;
    return [w.answer, e.clues.indexOf(w.clue), w.dir === 'across' ? 'a' : 'd', w.cells[0], w.clueCell, ARROW_CODE[w.arrow]].join('.');
  });
  return `${p.rows}x${p.cols}|${ws.join('|')}`;
}

export function decodePuzzle(level: number, code: string): CwPuzzle {
  const [size, ...ws] = code.split('|');
  const [rows, cols] = size.split('x').map(Number);
  return assemble(level, rows, cols, ws.map((s) => {
    const [answer, clueIdx, dir, start, clueCell, arrow] = s.split('.');
    const entry = BANK_BY_ANSWER.get(answer);
    if (!entry) throw new Error(`Çengel: bankada olmayan kelime ${answer}`);
    return { entry, clueIdx: +clueIdx, dir: dir === 'a' ? 'across' : 'down', start: +start, clueCell: +clueCell, arrow: CODE_ARROW[arrow] };
  }));
}

const BANK_BY_ANSWER = new Map(CROSSWORD_BANK.map((e) => [e.answer, e]));
const levelCache = new Map<number, CwPuzzle>();

/** Seviyenin hazır bulmacası (1…MAX_LEVEL). */
export function generateLevel(level: number): CwPuzzle {
  const n = Math.min(Math.max(1, Math.floor(level)), CW_LEVELS.length);
  let p = levelCache.get(n);
  if (!p) { p = decodePuzzle(n, CW_LEVELS[n - 1]); levelCache.set(n, p); }
  return p;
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
