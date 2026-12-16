/**
 * Çengel Bulmaca: 60 seviyenin bulmacalarını üretir ve src/data/crosswordLevels.ts'e yazar.
 * Çalıştırma: npx vite-node tools/crossword/build-levels.ts
 * (Kelime bankası değişince CROSSWORD_BANK_VERSION artırılıp bu betik yeniden çalıştırılır.)
 *
 * Çeşitlilik kuralları (seviyeler sırayla üretilir, kullanım sayısı taşınır):
 *  - Son RECENT seviyede çıkan kelime neredeyse hiç seçilmez (3-4 harfli dolgu kelimelerinde bu kural gevşek).
 *  - Bir kelime ne kadar çok kullanıldıysa ağırlığı o kadar düşer (USE_DECAY ^ kullanım) ve ızgara puanından ceza düşülür.
 *  - Tekrar gelen kelimede en az kullanılmış ipucu seçilir.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CROSSWORD_BANK, CROSSWORD_BANK_VERSION, type CwEntry } from '../../src/data/crosswordBank';
import { MAX_LEVEL, encodePuzzle, generatePuzzle, levelSpec } from '../../src/lib/crossword';

const RECENT = 8;
const USE_DECAY = 0.3;
const ATTEMPTS = Number(process.env.CW_ATTEMPTS || 120);
const CANDIDATES = 150;

const uses = new Map<string, number>();
const lastLevel = new Map<string, number>();
const clueUses = new Map<string, number>();
const out: string[] = [];
const report: string[] = [];

for (let level = 1; level <= MAX_LEVEL; level++) {
  const spec = levelSpec(level);
  // Kısa kelimeler (3-4 harf) ızgarayı bağlayan dolgu: az sayıda oldukları için biraz daha sık gelebilirler
  const short = (e: CwEntry) => e.answer.length <= 4;
  const recent = (e: CwEntry) => level - (lastLevel.get(e.answer) ?? -99) <= RECENT;
  const p = generatePuzzle(level, {
    attempts: ATTEMPTS,
    candidates: CANDIDATES,
    weight: (e) => spec.weights[e.difficulty - 1] * Math.pow(USE_DECAY, uses.get(e.answer) || 0) * (recent(e) ? (short(e) ? 0.2 : 0.002) : 1),
    extraScore: (ws) => -ws.reduce((t, e) => t + (uses.get(e.answer) || 0) * 2 + (recent(e) ? (short(e) ? 3 : 10) : 0), 0),
    pickClue: (e, rng) => {
      const counts = e.clues.map((c) => clueUses.get(`${e.answer}|${c}`) || 0);
      const min = Math.min(...counts);
      const opts = counts.map((n, i) => (n === min ? i : -1)).filter((i) => i >= 0);
      return opts[Math.floor(rng() * opts.length)];
    },
  });
  for (const w of p.words) {
    uses.set(w.answer, (uses.get(w.answer) || 0) + 1);
    lastLevel.set(w.answer, level);
    clueUses.set(`${w.answer}|${w.clue}`, (clueUses.get(`${w.answer}|${w.clue}`) || 0) + 1);
  }
  const fill = (p.solution.filter(Boolean).length + Object.keys(p.clueCells).length) / (p.rows * p.cols);
  const rep = p.words.filter((w) => (uses.get(w.answer) || 0) > 1).length;
  report.push(`${level}\t${p.cols}x${p.rows}\twords=${p.words.length}\tfill=${fill.toFixed(2)}\trepeats=${rep}\td=${[1, 2, 3].map((d) => p.words.filter((w) => w.difficulty === d).length).join('/')}`);
  out.push(encodePuzzle(p));
}

const used = [...uses.values()];
report.push(`distinct=${uses.size}/${CROSSWORD_BANK.length} slots=${used.reduce((a, b) => a + b, 0)} max=${Math.max(...used)} hist=${JSON.stringify(used.reduce((h: Record<number, number>, n) => ((h[n] = (h[n] || 0) + 1), h), {}))}`);
console.log(report.join('\n'));

const file = `/**
 * Çengel Bulmaca: 60 hazır bulmaca. ELLE DÜZENLEMEYİN.
 * Üretim: npx vite-node tools/crossword/build-levels.ts (banka sürümü ${CROSSWORD_BANK_VERSION})
 * Biçim: decodePuzzle (src/lib/crossword.ts) açıklamasına bakın.
 */
export const CW_LEVELS: string[] = [
${out.map((s) => `  ${JSON.stringify(s)},`).join('\n')}
];
`;
writeFileSync(resolve(import.meta.dirname ?? '.', '../../src/data/crosswordLevels.ts'), file);
