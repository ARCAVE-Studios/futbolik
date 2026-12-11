#!/usr/bin/env node
/**
 * Düello modundaki milliyet listesini (src/data/nations.ts) futbolcu havuzundan üretir.
 *
 *   node tools/players/build-nations.mjs <kıtalar.json>
 *
 * kıtalar.json: [[ülke QID, "Q46+Q48" (Wikidata P30 kıta), 1 = tarihî/dağılmış devlet (P576)], …]
 * (query.wikidata.org'da havuzdaki ülke kimlikleriyle tek SPARQL sorgusu: P30 ve P576.)
 *
 * Kurallar: Havuzda en az bir futbolcusu olan, bugün var olan (P576'sı olmayan) ve kıtası bilinen ülkeler listelenir.
 * Birden çok kıtadaysa (Türkiye, Rusya…) Avrupa varsa Avrupa, yoksa ilk kıta. Ad: havuzdaki Türkçe ad.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const cont = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const src = fs.readFileSync(path.join(ROOT, 'src/data/players/poolData.ts'), 'utf8');
const raw = JSON.parse(zlib.gunzipSync(Buffer.from(src.match(/POOL_B64 = "([^"]+)"/)[1], 'base64')).toString());

const NAME = { Q46: 'Avrupa', Q15: 'Afrika', Q48: 'Asya', Q18: 'Güney Amerika', Q49: 'Kuzey ve Orta Amerika', Q55643: 'Okyanusya', Q538: 'Okyanusya' };
const ORDER = ['Avrupa', 'Afrika', 'Asya', 'Güney Amerika', 'Kuzey ve Orta Amerika', 'Okyanusya'];
// Elle ayarlar (gerekçeleriyle):
// - Wikidata'da Türkçe/İngilizce etiketi boş gelen ya da uzun resmî adıyla gelen ülkeler için kısa ad.
const RENAME = { Q916: 'Angola', Q148: 'Çin' };
// - Aynı ülkenin ikinci öğesi (ör. "Hollanda Krallığı", "Danimarka Krallığı") ana öğeye katılır.
const MERGE_INTO = { Q29999: 'Q55', Q756617: 'Q35' };
// - Ülke olmayan ya da FIFA/kıta federasyonu üyesi olmayan bölgesel takımlar listelenmez.
const EXCLUDE = new Set(['Bağımsız Devletler Topluluğu', 'Bask Ülkesi', 'Katalonya', 'Granada', 'Jersey', 'Kuzey Kıbrıs', 'Galiçya']);
const info = new Map(cont.map(([q, c, d]) => [q, { conts: c ? c.split('+') : [], dissolved: !!d }]));
const count = new Array(raw.N.length).fill(0);
for (const p of raw.P) for (const i of new Set(p[8])) count[i]++;

const out = [];
const skipped = [];
const byQ = new Map();
const nameOf = (n) => RENAME[n[0]] || n[1] || n[2];
raw.N.forEach((n, i) => {
  if (MERGE_INTO[n[0]]) return;
  const name = nameOf(n);
  if (EXCLUDE.has(name)) { if (count[i]) skipped.push([n[0], name, 'ülke değil / federasyon üyesi değil']); return; }
  const inf = info.get(n[0]);
  if (!count[i]) return;
  if (!inf) { skipped.push([n[0], name, 'kıta bilgisi alınmadı']); return; }
  if (inf.dissolved) { skipped.push([n[0], name, 'tarihî devlet']); return; }
  const cs = inf.conts.map((c) => NAME[c]).filter(Boolean);
  if (!cs.length) { skipped.push([n[0], name, 'kıtası yok']); return; }
  const rec = { qid: n[0], name, names: [n[1] || n[2]], continent: cs.includes('Avrupa') ? 'Avrupa' : cs[0], players: count[i] };
  byQ.set(n[0], rec);
  out.push(rec);
});
raw.N.forEach((n, i) => {
  const t = byQ.get(MERGE_INTO[n[0]]);
  if (t && count[i]) { const nm = n[1] || n[2]; if (!t.names.includes(nm)) t.names.push(nm); t.players += count[i]; }
});
for (const r of out) if (!r.names.includes(r.name) && !(r.qid in RENAME)) r.names.unshift(r.name);
out.sort((a, b) => ORDER.indexOf(a.continent) - ORDER.indexOf(b.continent) || a.name.localeCompare(b.name, 'tr'));

const body = `/* Otomatik üretildi: tools/players/build-nations.mjs — elle düzenleme. Kaynak: futbolcu havuzu (Wikidata P1532/P27) + Wikidata kıta (P30). */
export type Continent = ${ORDER.map((o) => JSON.stringify(o)).join(' | ')};
export const CONTINENTS: Continent[] = ${JSON.stringify(ORDER)};
export interface Nation { qid: string; name: string; /** havuzdaki ülke adları (bazı ülkelerin Wikidata'da iki öğesi var) */ names: string[]; continent: Continent }
export const NATIONS: Nation[] = [
${out.map((n) => `  { qid: ${JSON.stringify(n.qid)}, name: ${JSON.stringify(n.name)}, names: ${JSON.stringify(n.names)}, continent: ${JSON.stringify(n.continent)} },`).join('\n')}
];
export const NATION_BY_NAME = new Map(NATIONS.map((n) => [n.name, n]));
`;
fs.writeFileSync(path.join(ROOT, 'src/data/nations.ts'), body);
console.log(JSON.stringify({ nations: out.length, byContinent: Object.fromEntries(ORDER.map((o) => [o, out.filter((n) => n.continent === o).length])), skipped }, null, 1));
