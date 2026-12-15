#!/usr/bin/env node
/**
 * X-O-X modundaki kupa/ödül kategorilerini (src/data/xoxTrophies.ts) üretir.
 *
 *   node tools/xox/build-trophies.mjs
 *
 * Girdi: tools/xox/cat-a.json + cat-b.json. Her biri İngilizce Vikipedi'deki bir kategorinin üyelerinin Wikidata
 * Q-numaraları (sıralı, base36 fark kodlu: "adet:fark,fark,…"). Aralık 2026'da en.wikipedia.org API'sinden alındı:
 *   action=query&generator=categorymembers&gcmtitle=Category:<ad>&gcmnamespace=0&prop=pageprops&ppprop=wikibase_item
 * Kategoriler (TROPHIES içinde `cat`) Vikipedi editörlerinin kaynaklı biçimde tuttuğu kazanan listeleridir.
 *
 * Çıktı yalnızca futbolcu havuzunda (src/data/players/poolData.ts) bulunan oyuncuları içerir; havuzda olmayan bir
 * futbolcu zaten oyunda yazılamaz.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const src = fs.readFileSync(path.join(ROOT, 'src/data/players/poolData.ts'), 'utf8');
const raw = JSON.parse(zlib.gunzipSync(Buffer.from(src.match(/POOL_B64 = "([^"]+)"/)[1], 'base64')).toString());
const inPool = new Set(raw.P.map((p) => p[0]));

export const TROPHIES = [
  { id: 'wc', cat: 'FIFA World Cup–winning players' },
  { id: 'ucl', cat: 'UEFA Champions League–winning players' },
  { id: 'uel', cat: 'UEFA Europa League–winning players' },
  { id: 'euro', cat: 'UEFA European Championship–winning players' },
  { id: 'copa', cat: 'Copa América–winning players' },
  { id: 'bdo', cat: "Ballon d'Or winners" },
];

const cats = {
  ...JSON.parse(fs.readFileSync(path.join(HERE, 'cat-a.json'), 'utf8')),
  ...JSON.parse(fs.readFileSync(path.join(HERE, 'cat-b.json'), 'utf8')),
};
const decode = (v) => { const [n, s] = v.split(':'); let p = 0; const a = s.split(',').map((x) => (p += parseInt(x, 36))); if (a.length !== +n) throw new Error('sayı tutmuyor'); return a; };
const encode = (a) => { let p = 0; return a.map((x) => { const d = (x - p).toString(36); p = x; return d; }).join(','); };

const out = {};
const report = [];
for (const t of TROPHIES) {
  const all = decode(cats[t.id]);
  const kept = all.filter((n) => inPool.has('Q' + n));
  out[t.id] = encode(kept);
  report.push(`${t.id}: ${all.length} kategori üyesi, ${kept.length} havuzda`);
}
const file = `/* Otomatik üretildi: tools/xox/build-trophies.mjs — elle düzenleme.
 * Kaynak: İngilizce Vikipedi kategorileri (Aralık 2026), Wikidata Q-numarasıyla havuza bağlandı.
${report.map((r) => ` *   ${r}`).join('\n')}
 * Biçim: sıralı Q-numaralarının base36 farkları. */
export const TROPHY_CATS: Record<string, string> = ${JSON.stringify(Object.fromEntries(TROPHIES.map((t) => [t.id, t.cat])), null, 2)};
export const TROPHY_QIDS: Record<string, string> = ${JSON.stringify(out, null, 2)};
`;
fs.writeFileSync(path.join(ROOT, 'src/data/xoxTrophies.ts'), file);
console.log(report.join('\n'));
