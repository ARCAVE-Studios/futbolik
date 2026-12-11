#!/usr/bin/env node
/**
 * Merkezî futbolcu havuzunu ham Wikidata çıktısından üretir.
 *
 *   node tools/players/build-pool.mjs <ham-veri-klasörü> [--with-women]
 *   (Kadın futbolcular şimdilik kapsam dışı — Eyüp'ün isteği, Aralık 2026. --with-women ile clubs-women.json eklenir.)
 *
 * Girdi klasörü (tools/players/fetch-wikidata.js ile üretilir):
 *   players.json   – {basic, teams, nat, aw, al, nick} satırları (SPARQL sonuçları)
 *   teams.json     – kulüp/millî takım sözlüğü satırları
 *   labels.json    – ülke, mevki ve ödül etiketleri
 *   wpcheck.json   – (isteğe bağlı) Wikipedia giriş metninden okunan doğum tarihleri
 * Ayrıca tools/players/clubs.json (kapsama alınan kulüpler) ve tools/players/manual.json (elle eklemeler/düzeltmeler).
 *
 * Çıktı: src/data/players/poolData.ts (gzip+base64) ve tools/players/report.json (istatistik, mükerrer listesi).
 * Kurallar: Hiçbir alan tahminle doldurulmaz. Kaynakta olmayan alan boş kalır. Çelişkili doğum tarihleri boş bırakılır
 * (Wikidata içinde ya da Wikidata ile Wikipedia arasında çelişki varsa yalnızca ortak yıl tutulur).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const RAW = path.resolve(process.argv[2] || path.join(HERE, 'raw'));
const read = (f) => JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8'));
const readOpt = (f, d) => (fs.existsSync(path.join(RAW, f)) ? read(f) : d);

const players = read('players.json');
const teams = read('teams.json');
const labels = read('labels.json');
const wpcheck = readOpt('wpcheck.json', {});
const clubsCfg = JSON.parse(fs.readFileSync(path.join(HERE, 'clubs.json'), 'utf8'));
const manual = JSON.parse(fs.readFileSync(path.join(HERE, 'manual.json'), 'utf8'));
const WITH_WOMEN = process.argv.includes('--with-women');
const argVal = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT_TS = argVal('--out') || path.join(ROOT, 'src/data/players/poolData.ts');
const OUT_REPORT = argVal('--report') || path.join(HERE, 'report.json');
if (WITH_WOMEN) clubsCfg.push(...JSON.parse(fs.readFileSync(path.join(HERE, 'clubs-women.json'), 'utf8')));
const AS_OF = players.asOf || new Date().toISOString().slice(0, 10);
const CUR = Number(AS_OF.slice(0, 4));

/* ---------------------------- isim normalizasyonu ---------------------------- */
// src/lib/names.ts ile aynı kural
function normName(s) {
  return s.replace(/[İI]/g, (c) => (c === 'İ' ? 'i' : 'ı')).toLocaleLowerCase('tr').replace(/ı/g, 'i')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/đ/g, 'd').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ł/g, 'l').replace(/þ/g, 'th').replace(/ð/g, 'd')
    .replace(/[’'`´‘.\-_]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
const stripParen = (t) => t.replace(/\s*\(.*\)\s*$/, '');
const year = (d) => (d ? Number(d.slice(0, d.startsWith('-') ? 5 : 4)) : 0);
const group = (rows) => { const m = new Map(); for (const r of rows) { const l = m.get(r.p); if (l) l.push(r); else m.set(r.p, [r]); } return m; };

/* ---------------------------- sözlükler ---------------------------- */
const focus = new Set(clubsCfg.flatMap((c) => [c.q, ...(c.alt || [])]));
const womenFocus = new Set(clubsCfg.filter((c) => c.women).flatMap((c) => [c.q, ...(c.alt || [])]));
const trOverride = new Map(clubsCfg.flatMap((c) => [[c.q, c.tr], ...(c.alt || []).map((a) => [a, c.tr])]));

const N = []; const nIdx = new Map();
const country = (q) => { if (!q) return -1; if (nIdx.has(q)) return nIdx.get(q); const l = labels.countries[q] || {}; nIdx.set(q, N.length); N.push([q, l.tr || '', l.en || q]); return N.length - 1; };

const teamInfo = new Map(teams.map((t) => [t.t, t]));
const C = []; const cIdx = new Map();
const club = (q) => {
  if (cIdx.has(q)) return cIdx.get(q);
  const t = teamInfo.get(q) || {};
  let flags = 0;
  if (t.nat === 'true' || t.nat === true) flags |= 1;
  if (t.w === 'true' || t.w === true || womenFocus.has(q)) flags |= 2;
  if (focus.has(q)) flags |= 4;
  cIdx.set(q, C.length);
  C.push([q, t.en || t.tr || q, trOverride.get(q) || (t.tr && t.tr !== t.en ? t.tr : ''), country(t.c), flags]);
  return C.length - 1;
};

const GROUP = (en) => { const s = (en || '').toLowerCase(); if (/goalkeeper/.test(s)) return 'K'; if (/back|defender|sweeper|libero/.test(s)) return 'D'; if (/midfield|playmaker|regista|mezzala/.test(s)) return 'O'; if (/forward|striker|winger|centre-forward|attack/.test(s)) return 'F'; return ''; };
const PS = []; const pIdx = new Map();
const pos = (q) => { if (pIdx.has(q)) return pIdx.get(q); const l = labels.positions[q] || {}; if (!l.en && !l.tr) return -1; pIdx.set(q, PS.length); PS.push([q, l.tr || l.en, GROUP(l.en)]); return PS.length - 1; };

const A = []; const aIdx = new Map();
const award = (q) => { if (aIdx.has(q)) return aIdx.get(q); const l = labels.awards[q] || {}; if (!l.en && !l.tr) return -1; aIdx.set(q, A.length); A.push([q, l.en || '', l.tr && l.tr !== l.en ? l.tr : '']); return A.length - 1; };

/* ---------------------------- oyuncular ---------------------------- */
const basic = group(players.basic), tms = group(players.teams), nat = group(players.nat), aw = group(players.aw), al = group(players.al), nick = group(players.nick || []);
const report = { asOf: AS_OF, skipped: [], birthConflicts: [], duplicates: [], manual: [] };

const out = [];
for (const [id, rows] of basic) {
  const r0 = rows[0];
  const pick = (f) => rows.find((r) => r[f])?.[f] || '';
  const en = pick('en'), tr0 = pick('tr'), enw = pick('enw'), trw = pick('trw');
  // Etikette Latin dışı harf karışmışsa (ör. Yunanca "Α" ile yazılmış "Αrda") Wikipedia başlığı tercih edilir.
  const tr = /[\u0370-\u03ff\u0400-\u04ff]/.test(tr0) && /[a-z]/i.test(tr0) ? '' : tr0;
  const mixed = (s) => /[\u0370-\u03ff\u0400-\u04ff]/.test(s) && /[a-z]/i.test(s);
  const cands = [en, enw && stripParen(enw), tr, trw && stripParen(trw)].filter((x) => x && !mixed(x));
  const name = cands[0] || '';
  if (!name || !normName(name)) { report.skipped.push(id); continue; }
  // Doğum: tüm değerler aynı günü gösteriyorsa yaz; yalnızca yıl aynıysa yıl; çelişkiliyse boş.
  const births = [...new Set(rows.filter((r) => r.b).map((r) => { const pr = Number(r.bp); const d = r.b.slice(0, 10); return pr >= 11 ? d : pr === 10 ? d.slice(0, 7) : pr === 9 ? d.slice(0, 4) : ''; }).filter(Boolean))];
  let birth = '';
  if (births.length === 1) birth = births[0];
  else if (births.length > 1) { const ys = new Set(births.map((b) => b.slice(0, 4))); if (ys.size === 1) birth = [...ys][0]; report.birthConflicts.push([id, births]); }
  const death = pick('d') ? pick('d').slice(0, 10) : '';
  const female = rows.some((r) => r.sex === 'Q6581072' || r.sex === 'Q1052281');
  if (female && !WITH_WOMEN) { report.skippedWomen = (report.skippedWomen || 0) + 1; continue; }
  const sl = Number(r0.sl) || 0;
  const tm = pick('tm');
  const we = pick('we');
  const fullName = pick('bn');

  // Kariyer
  const seen = new Set();
  const stints = [];
  for (const t of tms.get(id) || []) {
    const key = `${t.t}|${t.s || ''}|${t.e || ''}`;
    if (seen.has(key)) continue; seen.add(key);
    stints.push({ c: club(t.t), q: t.t, s: year(t.s), e: year(t.e), m: t.m != null && t.m !== '' ? Number(t.m) : -1, g: t.g != null && t.g !== '' ? Number(t.g) : -1 });
  }
  // aynı kulüp+yıllar için farklı maç/gol satırları geldiyse ilkini tut
  stints.sort((a, b) => (a.s || 9999) - (b.s || 9999) || a.c - b.c);
  const clubSt = stints.filter((s) => !(C[s.c][4] & 1));

  // Ülke / mevki / ödül
  const nr = nat.get(id) || [];
  const sport = nr.filter((r) => r.k === 's').map((r) => r.x), cit = nr.filter((r) => r.k === 'c').map((r) => r.x);
  const natI = [...new Set((sport.length ? sport : cit).map(country))].filter((i) => i >= 0 && N[i][1] + N[i][2] !== '');
  const posI = [...new Set(nr.filter((r) => r.k === 'pos').map((r) => pos(r.x)))].filter((i) => i >= 0);
  const awFlat = [];
  const aseen = new Set();
  for (const a of aw.get(id) || []) { const i = award(a.x); if (i < 0) continue; const y = year(a.y); const k = `${i}|${y}`; if (aseen.has(k)) continue; aseen.add(k); awFlat.push(i, y); }

  // Durum (yalnızca kaynaktaki kayıtlardan çıkarım; dayanağı saklanır)
  let status = 0, basis = 0;
  const maxYear = Math.max(0, ...stints.map((s) => Math.max(s.s, s.e)));
  const openRecent = clubSt.some((s) => !s.e && s.s >= CUR - 8);
  if (death) { status = 2; basis = 1; }
  else if (we) { status = 2; basis = 2; }
  else if (openRecent) { status = 1; basis = 4; }
  else if (maxYear && maxYear <= CUR - 5) { status = 2; basis = 3; }

  // Diğer adlar
  const names = new Map();
  const addName = (s) => { if (!s || mixed(s)) return; const n = normName(s); if (n.length < 2 || names.has(n)) return; names.set(n, s); };
  [name, tr, enw && stripParen(enw), trw && stripParen(trw), fullName].forEach(addName);
  const base = new Set(names.keys());
  for (const r of nick.get(id) || []) addName(r.x);
  for (const r of al.get(id) || []) addName(r.x);
  const aliases = [...names.entries()].filter(([n]) => !base.has(n)).map(([, s]) => s).slice(0, 10);

  // Doğrulama: Wikipedia giriş metnindeki doğum tarihi Wikidata ile aynı mı?
  // Çelişki: Wikipedia'da tarih var ama Wikidata'dakiyle aynı değilse tam tarih yazılmaz;
  // yıl iki kaynakta da aynıysa yalnızca yıl tutulur, değilse doğum alanı boş bırakılır.
  let chk = 0;
  const w = wpcheck[id];
  if (w && birth && birth.length === 10) {
    if (w.includes(birth)) chk |= 1;
    else if (w.length) {
      report.birthMismatch = report.birthMismatch || [];
      report.birthMismatch.push([id, birth, w.slice(0, 3)]);
      birth = w.some((d) => d.slice(0, 4) === birth.slice(0, 4)) ? birth.slice(0, 4) : '';
    }
  }

  out.push({ id, name, tr: tr && tr !== name ? tr : '', fullName: fullName && fullName !== name ? fullName : '', aliases, birth, death, female, natI, posI, stints, awFlat, tm, enw: enw ? (enw === name ? '' : enw) : '-', trw: trw ? (trw === name ? '=' : trw) : '', sl, status, basis, chk });
}

/* ---------------------------- elle eklemeler / düzeltmeler ---------------------------- */
// manual.json: [{ id: "Q…", aliases?: [], status?: 'active'|'retired', source: "https://…", note: "…" }] — yalnızca kaynağı olan düzeltmeler.
const byId = new Map(out.map((p) => [p.id, p]));
for (const m of manual.players || []) {
  if (!m.source || !/^https:\/\//.test(m.source)) { report.manual.push([m.id, 'kaynak yok, atlandı']); continue; }
  const p = byId.get(m.id);
  if (!p) { report.manual.push([m.id, 'havuzda yok']); continue; }
  if (m.status === 'active' || m.status === 'retired') { p.status = m.status === 'active' ? 1 : 2; p.basis = 5; }
  for (const a of m.aliases || []) if (!p.aliases.some((x) => normName(x) === normName(a)) && normName(a) !== normName(p.name)) p.aliases.push(a);
  report.manual.push([m.id, 'uygulandı']);
}

/* ---------------------------- mükerrer kontrolü ---------------------------- */
// Aynı Q-numarası zaten tek kayıttır (Map). Ayrıca: aynı normalize ad + aynı tam doğum tarihi = olası mükerrer Wikidata öğesi.
const dupKey = new Map();
const merged = new Set();
for (const p of out.sort((a, b) => b.sl - a.sl)) {
  if (p.birth.length !== 10) continue;
  const k = normName(p.name) + '|' + p.birth;
  const prev = dupKey.get(k);
  if (!prev) { dupKey.set(k, p); continue; }
  // İkisi de aynı kişi mi? Ortak kulüp kaydı varsa evet kabul edilir ve birleştirilir; yoksa yalnızca raporlanır.
  const share = p.stints.some((s) => prev.stints.some((t) => t.q === s.q));
  report.duplicates.push({ keep: prev.id, other: p.id, name: p.name, birth: p.birth, merged: share });
  if (share) {
    merged.add(p.id);
    for (const s of p.stints) if (!prev.stints.some((t) => t.q === s.q && t.s === s.s)) prev.stints.push(s);
    for (const a of [p.name, ...p.aliases]) if (!prev.aliases.includes(a) && normName(a) !== normName(prev.name)) prev.aliases.push(a);
  }
}
const final = out.filter((p) => !merged.has(p.id)).sort((a, b) => b.sl - a.sl || a.name.localeCompare(b.name));

const P = final.map((p) => [
  p.id, p.name, p.tr, p.fullName, p.aliases.join('|').replace(/\|+$/, ''), p.birth, p.death, p.female ? 1 : 0, p.natI, p.posI,
  p.stints.flatMap((s) => [s.c, s.s, s.e, s.m, s.g]), p.awFlat, p.tm, p.enw, p.trw, p.sl, p.status, p.basis, p.chk,
]);
const pool = { v: 1, asOf: AS_OF, C, N, PS, A, P };
const json = JSON.stringify(pool);
const gz = zlib.gzipSync(Buffer.from(json), { level: 9 });
const b64 = gz.toString('base64');

/* ---------------------------- rapor ---------------------------- */
const focusIdx = new Set(C.map((c, i) => (c[4] & 4 ? i : -1)).filter((i) => i >= 0));
const perClub = {};
for (const p of final) for (const s of new Set(p.stints.map((s) => s.c))) if (focusIdx.has(s)) perClub[C[s][2] || C[s][1]] = (perClub[C[s][2] || C[s][1]] || 0) + 1;
const stats = {
  players: final.length,
  female: final.filter((p) => p.female).length,
  active: final.filter((p) => p.status === 1).length,
  retired: final.filter((p) => p.status === 2).length,
  unknownStatus: final.filter((p) => p.status === 0).length,
  withBirth: final.filter((p) => p.birth).length,
  withFullBirth: final.filter((p) => p.birth.length === 10).length,
  birthVerified: final.filter((p) => p.chk & 1).length,
  birthMismatchReduced: (report.birthMismatch || []).length,
  withEnwiki: final.filter((p) => p.enw !== '-').length,
  withTrwiki: final.filter((p) => p.trw).length,
  withClubs: final.filter((p) => p.stints.some((s) => !(C[s.c][4] & 1))).length,
  withNational: final.filter((p) => p.stints.some((s) => C[s.c][4] & 1)).length,
  withStintYears: final.filter((p) => p.stints.some((s) => s.s)).length,
  withAppsGoals: final.filter((p) => p.stints.some((s) => s.m >= 0)).length,
  withPosition: final.filter((p) => p.posI.length).length,
  withNationality: final.filter((p) => p.natI.length).length,
  withAwards: final.filter((p) => p.awFlat.length).length,
  withTm: final.filter((p) => p.tm).length,
  clubsInDict: C.length,
  focusClubs: clubsCfg.length,
  rawJsonBytes: json.length,
  gzBytes: gz.length,
  b64Bytes: b64.length,
};
report.stats = stats;
report.perFocusClub = Object.fromEntries(Object.entries(perClub).sort((a, b) => b[1] - a[1]));
fs.writeFileSync(OUT_REPORT, JSON.stringify(report, null, 1));
const info = { asOf: AS_OF, players: stats.players, focusClubs: stats.focusClubs, clubs: C.length, active: stats.active, retired: stats.retired, female: stats.female, birthVerified: stats.birthVerified };
fs.writeFileSync(OUT_TS,
  `/* Otomatik üretildi: tools/players/build-pool.mjs — elle düzenleme. Kaynak: Wikidata (CC0) + Wikipedia doğrulaması, ${AS_OF}. */\n` +
  `export const POOL_INFO = ${JSON.stringify(info)} as const;\n` +
  `export const POOL_B64 = ${JSON.stringify(b64)};\n`);
console.log(JSON.stringify(stats, null, 1));
