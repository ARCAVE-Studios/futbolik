import { describe, expect, test } from 'vitest';
import { CROSSWORD_BANK, CW_LETTERS } from '../src/data/crosswordBank';
import { generateLevel, levelSpec, normalizeKey, starsFor, type CwPuzzle } from '../src/lib/crossword';

/** Izgaradaki her 2+ harfli yatay/dikey dizi tam olarak bir yerleşik kelime olmalı. */
function runs(p: CwPuzzle) {
  const out: string[] = [];
  for (const dir of ['across', 'down'] as const) {
    const lines = dir === 'across' ? p.rows : p.cols;
    const len = dir === 'across' ? p.cols : p.rows;
    for (let l = 0; l < lines; l++) {
      let start = -1;
      for (let i = 0; i <= len; i++) {
        const cell = i < len ? (dir === 'across' ? l * p.cols + i : i * p.cols + l) : -1;
        const has = cell >= 0 && p.solution[cell] !== null;
        if (has && start < 0) start = i;
        if (!has && start >= 0) {
          if (i - start >= 2) out.push(`${dir}:${dir === 'across' ? l * p.cols + start : start * p.cols + l}:${i - start}`);
          start = -1;
        }
      }
    }
  }
  return out.sort();
}

describe('çengel bankası', () => {
  test('cevaplar yalnızca klavyedeki harflerden oluşur ve tekildir', () => {
    const seen = new Set<string>();
    for (const e of CROSSWORD_BANK) {
      expect([...e.answer].every((ch) => CW_LETTERS.includes(ch)), e.answer).toBe(true);
      expect(seen.has(e.answer), e.answer).toBe(false);
      seen.add(e.answer);
      expect(e.clues.length).toBeGreaterThan(0);
      for (const c of e.clues) expect(c.length, c).toBeLessThanOrEqual(34);
    }
    expect(CROSSWORD_BANK.length).toBeGreaterThan(250);
  });
  test('her zorlukta yeterli kelime var', () => {
    for (const d of [1, 2, 3]) expect(CROSSWORD_BANK.filter((e) => e.difficulty === d).length).toBeGreaterThan(30);
  });
});

describe('bulmaca üretimi', () => {
  const levels = [1, 2, 5, 6, 12, 13, 25, 26, 40, 41, 60, 61, 99];
  const puzzles = levels.map((l) => generateLevel(l));

  test('aynı seviye her zaman aynı bulmacadır', () => {
    expect(generateLevel(7).sig).toBe(generateLevel(7).sig);
    expect(generateLevel(7).sig).not.toBe(generateLevel(8).sig);
  });

  test.each(levels.map((l, i) => [l, i]))('seviye %i geçerli bir çengel', (level, i) => {
    const p = puzzles[i];
    const spec = levelSpec(level);
    expect(p.rows).toBe(spec.rows);
    expect(p.cols).toBe(spec.cols);
    expect(p.words.length).toBeGreaterThanOrEqual(5);
    // Aynı bulmacada aynı cevap iki kez yok
    expect(new Set(p.words.map((w) => w.answer)).size).toBe(p.words.length);
    // Dizilerin hepsi kelime; kelimelerin hepsi dizi
    expect(runs(p)).toEqual(p.words.map((w) => `${w.dir}:${w.cells[0]}:${w.cells.length}`).sort());
    // Doluluk
    const used = p.solution.filter(Boolean).length + Object.keys(p.clueCells).length;
    expect(used / (p.rows * p.cols)).toBeGreaterThan(0.5);
    for (const w of p.words) {
      // Harfler çözümle aynı
      expect(w.cells.map((c) => p.solution[c]).join('')).toBe(w.answer);
      // İpucu hücresi harf değil ve okun gösterdiği yerden kelime başlıyor
      expect(p.solution[w.clueCell]).toBeNull();
      const [r, c] = [Math.floor(w.clueCell / p.cols), w.clueCell % p.cols];
      const start = { right: [r, c + 1, 'across'], down: [r + 1, c, 'down'], rightDown: [r, c + 1, 'down'], downRight: [r + 1, c, 'across'] }[w.arrow];
      expect(start[0] * p.cols + (start[1] as number)).toBe(w.cells[0]);
      expect(start[2]).toBe(w.dir);
      // Zorluk seviyeye uygun
      expect(spec.weights[w.difficulty - 1]).toBeGreaterThan(0);
    }
    // İpucu hücresi en çok 2 ipucu
    for (const ids of Object.values(p.clueCells)) expect(ids.length).toBeLessThanOrEqual(2);
    // Her kelime en az bir başka kelimeyle kesişir (tek parça bulmaca)
    if (p.words.length > 1) for (const w of p.words) expect(p.words.some((o) => o !== w && o.cells.some((c) => w.cells.includes(c)))).toBe(true);
  });

  test('ilk seviyeler yalnızca kolay kelimelerden', () => {
    for (let l = 1; l <= 5; l++) expect(generateLevel(l).words.every((w) => w.difficulty === 1)).toBe(true);
  });
});

test('yıldızlar ve klavye', () => {
  expect([starsFor(0), starsFor(1), starsFor(2), starsFor(3)]).toEqual([3, 2, 2, 1]);
  expect(normalizeKey('i')).toBe('İ');
  expect(normalizeKey('ı')).toBe('I');
  expect(normalizeKey('ş')).toBe('Ş');
  expect(normalizeKey('w')).toBe('W');
  expect(normalizeKey('1')).toBeNull();
  expect(normalizeKey('Enter')).toBeNull();
});
