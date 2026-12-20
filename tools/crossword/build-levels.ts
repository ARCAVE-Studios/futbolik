/**
 * Çengel Bulmaca: seviyelerin bulmacalarını üretir ve src/data/crosswordLevels.ts'e yazar.
 * Çalıştırma: npx vite-node tools/crossword/build-levels.ts
 *
 * Var olan bulmacalar KORUNUR: dosyada zaten olan seviyeler aynen yazılır (oyuncuların ilerlemesi ve yarım
 * kalan bulmacaları bozulmasın), yalnızca eksik seviyeler (ör. 61–MAX_LEVEL) üretilir. Korunan seviyelerdeki
 * kelimeler kullanım sayısına eklenir, böylece yeni seviyeler onları tekrar etmekten kaçınır.
 * Hepsini baştan üretmek için: CW_FROM=1 (o zaman CROSSWORD_BANK_VERSION da artırılmalı).
 * Bankada var olan bir kelimeye ipucu eklenebilir (sona); ipucu silinir ya da sırası değişirse korunan seviyeler bozulur.
 *
 * Çeşitlilik kuralları (seviyeler sırayla üretilir, kullanım sayısı taşınır):
 *  - Son RECENT seviyede çıkan kelime neredeyse hiç seçilmez (3-4 harfli dolgu kelimelerinde bu kural gevşek).
 *  - Bir kelime ne kadar çok kullanıldıysa ağırlığı o kadar düşer (USE_DECAY ^ kullanım) ve ızgara puanından ceza düşülür.
 *  - Tekrar gelen kelimede en az kullanılmış ipucu seçilir.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CROSSWORD_BANK, CROSSWORD_BANK_VERSION, type CwEntry } from '../../src/data/crosswordBank';
import { MAX_LEVEL, decodePuzzle, encodePuzzle, generatePuzzle, levelSpec } from '../../src/lib/crossword';
import { CW_LEVELS } from '../../src/data/crosswordLevels';

const RECENT = 8;
/** Bir kelime 100 bulmacada en çok bu kadar kez çıkar */
const MAX_USES = 4;
const USE_DECAY = 0.3;
const ATTEMPTS = Number(process.env.CW_ATTEMPTS || 120);
const ATTEMPTS_NEW = Number(process.env.CW_ATTEMPTS_NEW || 500);
const CANDIDATES_NEW = Number(process.env.CW_CANDIDATES_NEW || 260);
const WORD_BONUS = Number(process.env.CW_WORD_BONUS || 8);
const CANDIDATES = 150;
/** Bu seviyeden itibaren üretilir; öncekiler dosyadan aynen alınır */
const FROM = Number(process.env.CW_FROM || CW_LEVELS.length + 1);

const uses = new Map<string, number>();
const lastLevel = new Map<string, number>();
const clueUses = new Map<string, number>();
const out: string[] = [];
const report: string[] = [];

for (let level = 1; level <= MAX_LEVEL; level++) {
  const spec = levelSpec(level);
  const kept = level < FROM && CW_LEVELS[level - 1];
  // Kısa kelimeler (3-4 harf) ızgarayı bağlayan dolgu: az sayıda oldukları için biraz daha sık gelebilirler
  const short = (e: CwEntry) => e.answer.length <= 4;
  const recent = (e: CwEntry) => level - (lastLevel.get(e.answer) ?? -99) <= RECENT;
  const p = kept ? decodePuzzle(level, kept) : generatePuzzle(level, {
    attempts: level > 60 ? ATTEMPTS_NEW : ATTEMPTS,
    candidates: level > 60 ? CANDIDATES_NEW : CANDIDATES,
    weight: (e) => (uses.get(e.answer) || 0) >= MAX_USES ? 0 : spec.weights[e.difficulty - 1] * Math.pow(USE_DECAY, uses.get(e.answer) || 0) * (recent(e) ? (short(e) ? 0.2 : 0.002) : 1),
    extraScore: (ws) => ws.length * WORD_BONUS - ws.reduce((t, e) => t + (uses.get(e.answer) || 0) * 2 + (recent(e) ? (short(e) ? 3 : 10) : 0), 0),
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
  report.push(`${level}${kept ? '' : '*'}\t${p.cols}x${p.rows}\twords=${p.words.length}\tfill=${fill.toFixed(2)}\trepeats=${rep}\td=${[1, 2, 3].map((d) => p.words.filter((w) => w.difficulty === d).length).join('/')}`);
  out.push(encodePuzzle(p));
}

const used = [...uses.values()];
report.push(`distinct=${uses.size}/${CROSSWORD_BANK.length} slots=${used.reduce((a, b) => a + b, 0)} max=${Math.max(...used)} hist=${JSON.stringify(used.reduce((h: Record<number, number>, n) => ((h[n] = (h[n] || 0) + 1), h), {}))}`);
console.log(report.join('\n'));

const file = `/**
 * Çengel Bulmaca: ${MAX_LEVEL} hazır bulmaca. ELLE DÜZENLEMEYİN.
 * Üretim: npx vite-node tools/crossword/build-levels.ts (banka sürümü ${CROSSWORD_BANK_VERSION}; var olan seviyeler korunur)
 * Biçim: decodePuzzle (src/lib/crossword.ts) açıklamasına bakın.
 */
export const CW_LEVELS: string[] = [
${out.map((s) => `  ${JSON.stringify(s)},`).join('\n')}
];
`;
writeFileSync(resolve(import.meta.dirname ?? '.', '../../src/data/crosswordLevels.ts'), file);
