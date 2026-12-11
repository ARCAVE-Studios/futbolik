#!/usr/bin/env node
/**
 * Kariyer Yolu verisini üretir.
 *
 *   node tools/players/build-career.mjs <fdb_career.json> [--as-of YYYY-MM-DD]
 *
 * Girdi (tarayıcı panelinde en.wikipedia.org API'sinden çekilir, bkz. README):
 *   { players: { [qid]: { t: wiki başlığı, n: Wikidata dil sayısı, rows: [[link, görünen ad, yıllar, kiralık, maç, gol], ...] } },
 *     clubs:   { [link başlığı]: { q: kulüp QID, n: kulübün Wikidata dil sayısı } } }
 * Kurallar:
 *  - Yalnızca merkezî havuzda (poolData.ts) bulunan futbolcular alınır; ad havuzdakiyle aynıdır.
 *  - Kulüpler bilgi kutusunun A takım kariyerinden (years/clubs) gelir; altyapı alanları kullanılmaz.
 *  - Aynı kulüp QID'i tek kulüp sayılır. En az 4 farklı kulübü olan futbolcular alınır.
 *  - Kulüp adı: havuzdaki ana kulüplerde Türkçe ad, diğerlerinde bilgi kutusundaki görünen ad.
 *  - Seviye: futbolcunun Wikidata dil sayısı ≥ 62 kolay, ≥ 48 orta, diğerleri zor.
 * Çıktı: src/data/careerData.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const args = process.argv.slice(2);
const inFile = args[0];
const asOf = args.includes('--as-of') ? args[args.indexOf('--as-of') + 1] : new Date().toISOString().slice(0, 10);
const MIN_CLUBS = 4;

const src = fs.readFileSync(path.join(ROOT, 'src/data/players/poolData.ts'), 'utf8');
const pool = JSON.parse(zlib.gunzipSync(Buffer.from(src.match(/POOL_B64 = "([^"]+)"/)[1], 'base64')).toString());
const poolPlayers = new Map(pool.P.map((p) => [p[0], p]));
const poolClubs = new Map(pool.C.map((c) => [c[0], c]));

const data = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const clubIdx = new Map();
const C = [];
const P = [];
const report = { candidates: 0, notInPool: 0, female: 0, noInfobox: 0, fewClubs: 0, kept: 0, levels: [0, 0, 0] };

const tidy = (s) => s.replace(/\s+/g, ' ').replace(/^[→\s]+/, '').replace(/\s*\((?:loan|on loan)\)\s*$/i, '').trim();
const isTotal = (s) => /^total$/i.test(s) || !s;

for (const [qid, rec] of Object.entries(data.players)) {
  report.candidates++;
  const pp = poolPlayers.get(qid);
  if (!pp) { report.notInPool++; continue; }
  if (pp[7] & 1) { report.female++; continue; }
  if (!rec.rows || !rec.rows.length) { report.noInfobox++; continue; }
  const flat = [];
  const distinct = new Set();
  for (const [link, shown, years, loan] of rec.rows) {
    const disp = tidy(shown || '');
    if (isTotal(disp)) continue;
    const cl = link ? data.clubs[link] : null;
    const key = cl?.q || `T:${link || disp}`;
    if (!clubIdx.has(key)) {
      const pc = cl?.q ? poolClubs.get(cl.q) : null;
      const focus = pc && (pc[4] & 4);
      if (pc && (pc[4] & 1)) continue; // millî takım (olmamalı)
      const name = focus ? (pc[2] || pc[1]) : disp;
      clubIdx.set(key, C.length);
      C.push([name, cl?.n ?? 0]);
    }
    const ci = clubIdx.get(key);
    distinct.add(ci);
    flat.push(ci, (years || '').replace(/\s*[-–—]\s*/g, '–').trim(), loan ? 1 : 0);
  }
  if (distinct.size < MIN_CLUBS) { report.fewClubs++; continue; }
  const lvl = rec.n >= 62 ? 0 : rec.n >= 48 ? 1 : 2;
  report.levels[lvl]++;
  report.kept++;
  P.push([qid, pp[1], rec.t === pp[1] ? '' : rec.t, lvl, flat]);
}
P.sort((a, b) => (a[0] < b[0] ? -1 : 1));

const out = `/* Otomatik üretildi: tools/players/build-career.mjs — elle düzenleme. Kaynak: en.wikipedia.org bilgi kutuları (A takım kariyeri) + Wikidata dil sayıları, ${asOf}. */
export const CAREER_RAW = ${JSON.stringify({ asOf, C, P })};
`;
fs.writeFileSync(path.join(ROOT, 'src/data/careerData.ts'), out);
fs.writeFileSync(path.join(HERE, 'career-report.json'), JSON.stringify(report, null, 2));
console.log(report, `${(out.length / 1024).toFixed(0)} KB`);
