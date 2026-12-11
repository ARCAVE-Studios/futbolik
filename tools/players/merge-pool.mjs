#!/usr/bin/env node
/**
 * Mevcut havuza yeni kulüplerin futbolcularını ekler (bütün havuzu yeniden çekmeden).
 *
 *   node tools/players/build-pool.mjs <yeni-ham-klasör> --out /tmp/add.ts --report /tmp/add-report.json
 *   node tools/players/merge-pool.mjs src/data/players/poolData.ts /tmp/add.ts
 *
 * Kurallar:
 *  - Mevcut kayıtlar değişmez; aynı Q-numarası ikinci kez eklenmez.
 *  - Aynı normalize ad + aynı tam doğum tarihi + ortak kulüp kaydı taşıyan yeni öğe, mevcut kayda birleştirilir
 *    (build-pool.mjs'deki mükerrer kuralıyla aynı).
 *  - clubs.json'daki bütün kulüpler "ana kulüp" (focus) olarak işaretlenir.
 * Çıktı: src/data/players/poolData.ts (yerinde) ve tools/players/merge-report.json
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [baseFile, addFile] = process.argv.slice(2);
const decode = (f) => {
  const src = fs.readFileSync(f, 'utf8');
  const m = src.match(/POOL_B64 = "([^"]+)"/);
  return JSON.parse(zlib.gunzipSync(Buffer.from(m[1], 'base64')).toString());
};
function normName(s) {
  return s.replace(/[İI]/g, (c) => (c === 'İ' ? 'i' : 'ı')).toLocaleLowerCase('tr').replace(/ı/g, 'i')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/đ/g, 'd').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ł/g, 'l').replace(/þ/g, 'th').replace(/ð/g, 'd')
    .replace(/[’'`´‘.\-_]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const base = decode(baseFile);
const add = decode(addFile);
const clubsCfg = JSON.parse(fs.readFileSync(path.join(HERE, 'clubs.json'), 'utf8'));
const focus = new Set(clubsCfg.flatMap((c) => [c.q, ...(c.alt || [])]));
const trOverride = new Map(clubsCfg.flatMap((c) => [[c.q, c.tr], ...(c.alt || []).map((a) => [a, c.tr])]));

/** Sözlük birleştirme: QID'e göre; yeni öğeler sona eklenir. Dönen dizi: ek sözlükteki indeks → birleşik indeks. */
function mergeDict(B, Aa, onAdd) {
  const idx = new Map(B.map((r, i) => [r[0], i]));
  return Aa.map((r) => {
    if (idx.has(r[0])) return idx.get(r[0]);
    const row = onAdd ? onAdd(r) : r;
    idx.set(r[0], B.length); B.push(row); return B.length - 1;
  });
}
const clubsBefore = base.C.length;
const nMap = mergeDict(base.N, add.N);
const cMap = mergeDict(base.C, add.C, (r) => [r[0], r[1], r[2], r[3] >= 0 ? nMap[r[3]] : -1, r[4]]);
const psMap = mergeDict(base.PS, add.PS);
const aMap = mergeDict(base.A, add.A);
for (const c of base.C) {
  if (focus.has(c[0])) { c[4] |= 4; if (trOverride.get(c[0])) c[2] = trOverride.get(c[0]); }
}

const report = { added: 0, skippedExisting: 0, merged: [], newClubs: 0 };
const have = new Map(base.P.map((p) => [p[0], p]));
const dupKey = new Map();
for (const p of base.P) if (p[5] && p[5].length === 10) dupKey.set(normName(p[1]) + '|' + p[5], p);
const clubQ = (p) => { const s = new Set(); for (let i = 0; i < p[10].length; i += 5) s.add(base.C[p[10][i]][0]); return s; };

for (const r of add.P) {
  if (have.has(r[0])) { report.skippedExisting++; continue; }
  const st = [];
  for (let i = 0; i < r[10].length; i += 5) st.push(cMap[r[10][i]], r[10][i + 1], r[10][i + 2], r[10][i + 3], r[10][i + 4]);
  const aw = [];
  for (let i = 0; i < r[11].length; i += 2) aw.push(aMap[r[11][i]], r[11][i + 1]);
  const p = [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8].map((i) => nMap[i]), r[9].map((i) => psMap[i]), st, aw, r[12], r[13], r[14], r[15], r[16], r[17], r[18]];
  if (p[5] && p[5].length === 10) {
    const prev = dupKey.get(normName(p[1]) + '|' + p[5]);
    if (prev) {
      const pq = clubQ(prev);
      const share = [...clubQ(p)].some((q) => pq.has(q));
      if (share) {
        // Aynı kişi: yeni kariyer kayıtlarını ve adları mevcut kayda ekle.
        for (let i = 0; i < st.length; i += 5) {
          let dup = false;
          for (let j = 0; j < prev[10].length; j += 5) if (prev[10][j] === st[i] && prev[10][j + 1] === st[i + 1]) dup = true;
          if (!dup) prev[10].push(...st.slice(i, i + 5));
        }
        const al = prev[4] ? prev[4].split('|') : [];
        for (const a of [p[1], ...(p[4] ? p[4].split('|') : [])]) if (a && !al.includes(a) && normName(a) !== normName(prev[1])) al.push(a);
        prev[4] = al.join('|');
        report.merged.push([prev[0], p[0], p[1], p[5]]);
        continue;
      }
    }
  }
  have.set(p[0], p);
  base.P.push(p);
  report.added++;
}
base.P.sort((a, b) => b[15] - a[15] || a[1].localeCompare(b[1]));
if (add.asOf > base.asOf) base.asOf = add.asOf;

const json = JSON.stringify(base);
const b64 = zlib.gzipSync(Buffer.from(json), { level: 9 }).toString('base64');
const info = {
  asOf: base.asOf, players: base.P.length, focusClubs: clubsCfg.length, clubs: base.C.length,
  active: base.P.filter((p) => p[16] === 1).length, retired: base.P.filter((p) => p[16] === 2).length,
  female: base.P.filter((p) => p[7] & 1).length, birthVerified: base.P.filter((p) => p[18] & 1).length,
};
report.newClubs = base.C.length - clubsBefore;
report.info = info;
report.b64Bytes = b64.length;
fs.writeFileSync(baseFile,
  `/* Otomatik üretildi: tools/players/build-pool.mjs + merge-pool.mjs — elle düzenleme. Kaynak: Wikidata (CC0) + Wikipedia doğrulaması, ${base.asOf}. */\n` +
  `export const POOL_INFO = ${JSON.stringify(info)} as const;\n` +
  `export const POOL_B64 = ${JSON.stringify(b64)};\n`);
fs.writeFileSync(path.join(HERE, 'merge-report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, merged: report.merged.length }, null, 1));
