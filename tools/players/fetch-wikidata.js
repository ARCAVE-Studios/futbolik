/**
 * Futbolcu havuzu için ham veri çekme betiği (Wikidata SPARQL + Wikipedia API).
 *
 * Çalıştırma: (a) Node 18+:  node tools/players/fetch-wikidata.js tools/players/raw
 *             (b) Tarayıcı: https://query.wikidata.org sayfasında konsola yapıştır, `await FDB_FETCH()` çağır;
 *                 dosyalar indirme klasörüne fdb_*.json adıyla iner.
 * Ardından: node tools/players/build-pool.mjs <klasör>
 *
 * Kaynaklar ve kurallar:
 * - Wikidata (CC0 lisanslı açık veri) — kulüp kariyeri P54 (+P580/P582/P1350/P1351), doğum P569, ölüm P570,
 *   ülke P1532/P27, mevki P413, ödül P166 (+P585), doğum adı P1477, lakap P1449, Transfermarkt kimliği P2446,
 *   kariyer bitişi P2032. Transfermarkt'tan veri çekilmez; yalnızca Wikidata'daki profil numarası saklanır.
 * - Wikipedia (EN) giriş paragrafı: doğum tarihini ikinci kaynaktan doğrulamak için.
 * - Kapsam: clubs.json'daki kulüplerde forma giymiş ve en az 3 Wikipedia dilinde maddesi olan futbolcular
 *   (Türk kulüpleri ve kadın takımlarında sınır yok) + mysteryIds.
 */
const CLUBS = typeof require !== 'undefined' ? require('./clubs.json') : window.FDB_CLUBS;
const MIN_SITELINKS = 3;
const NO_MIN = new Set(['TUR']);
const SPARQL = 'https://query.wikidata.org/sparql?format=json&query=';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (u) => (u.startsWith('http://www.wikidata.org/entity/') ? u.slice(31) : u);

async function sp(q) {
  for (let a = 0; a < 5; a++) {
    try {
      const r = await fetch(SPARQL + encodeURIComponent(q), { headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'fdb-builder/1.0 (open-data football quiz)' } });
      if (r.ok) return (await r.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.type === 'uri' ? short(v.value) : v.value])));
    } catch { /* yeniden dene */ }
    await sleep(3000 * (a + 1));
  }
  throw new Error('SPARQL başarısız: ' + q.slice(0, 120));
}

const vals = (ids) => ids.map((x) => 'wd:' + x).join(' ');
const Q = {
  basic: (v) => `SELECT ?p ?sl ?en ?tr ?enw ?trw ?b ?bp ?d ?sex ?tm ?we ?bn WHERE { VALUES ?p {${v}} ?p wikibase:sitelinks ?sl. OPTIONAL{?p rdfs:label ?en FILTER(lang(?en)='en')} OPTIONAL{?p rdfs:label ?tr FILTER(lang(?tr)='tr')} OPTIONAL{?e schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?enw} OPTIONAL{?t schema:about ?p; schema:isPartOf <https://tr.wikipedia.org/>; schema:name ?trw} OPTIONAL{?p p:P569/psv:P569 [wikibase:timeValue ?b; wikibase:timePrecision ?bp]} OPTIONAL{?p wdt:P570 ?d} OPTIONAL{?p wdt:P21 ?sex} OPTIONAL{?p wdt:P2446 ?tm} OPTIONAL{?p wdt:P2032 ?we} OPTIONAL{?p wdt:P1477 ?bn} }`,
  teams: (v) => `SELECT ?p ?t ?s ?e ?m ?g WHERE { VALUES ?p {${v}} ?p p:P54 ?st. ?st ps:P54 ?t. OPTIONAL{?st pq:P580 ?s} OPTIONAL{?st pq:P582 ?e} OPTIONAL{?st pq:P1350 ?m} OPTIONAL{?st pq:P1351 ?g} }`,
  nat: (v) => `SELECT ?p ?x ?k WHERE { VALUES ?p {${v}} { ?p wdt:P1532 ?x BIND('s' AS ?k) } UNION { ?p wdt:P27 ?x BIND('c' AS ?k) } UNION { ?p wdt:P413 ?x BIND('pos' AS ?k) } }`,
  aw: (v) => `SELECT ?p ?x ?y WHERE { VALUES ?p {${v}} ?p p:P166 ?st. ?st ps:P166 ?x. OPTIONAL{?st pq:P585 ?y} }`,
  al: (v) => `SELECT ?p ?x WHERE { VALUES ?p {${v}} ?p skos:altLabel ?x FILTER(lang(?x) IN ('en','tr','es','pt','it','de','fr','nl')) }`,
  nick: (v) => `SELECT ?p ?x WHERE { VALUES ?p {${v}} ?p wdt:P1449 ?x FILTER(lang(?x) IN ('en','tr','es','pt','it','de','fr','nl','mul')) }`,
  team: (v) => `SELECT ?t ?en ?tr ?c ?nat ?w WHERE { VALUES ?t {${v}} OPTIONAL{?t rdfs:label ?en FILTER(lang(?en)='en')} OPTIONAL{?t rdfs:label ?tr FILTER(lang(?tr)='tr')} OPTIONAL{?t wdt:P17 ?c} BIND(EXISTS{?t wdt:P31/wdt:P279* wd:Q1194951} AS ?nat) BIND(EXISTS{?t wdt:P31/wdt:P279* wd:Q28140340} AS ?w) }`,
  label: (v) => `SELECT ?x ?en ?tr WHERE { VALUES ?x {${v}} OPTIONAL{?x rdfs:label ?en FILTER(lang(?en)='en')} OPTIONAL{?x rdfs:label ?tr FILTER(lang(?tr)='tr')} }`,
};

async function pool(jobs, n, fn) { const q = jobs.slice(); const res = []; await Promise.all(Array.from({ length: n }, async () => { while (q.length) res.push(await fn(q.shift())); })); return res; }
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function fetchAll(extraIds = []) {
  // 1) Kulüp başına futbolcu listesi
  const found = new Map();
  for (const c of CLUBS) {
    const rows = await sp(`SELECT ?p ?sl WHERE { VALUES ?c { ${vals([c.q, ...(c.alt || [])])} } ?p wdt:P54 ?c; wdt:P106 wd:Q937857; wikibase:sitelinks ?sl. }`);
    for (const r of rows) {
      const ok = Number(r.sl) >= MIN_SITELINKS || NO_MIN.has(c.country) || c.women;
      if (ok) found.set(r.p, true);
    }
  }
  for (const id of extraIds) found.set(id, true);
  const ids = [...found.keys()];
  // 2) Oyuncu ayrıntıları
  const players = { asOf: new Date().toISOString().slice(0, 10), basic: [], teams: [], nat: [], aw: [], al: [], nick: [] };
  const jobs = [];
  for (const ch of chunks(ids, 200)) for (const k of Object.keys(players).filter((k) => k !== 'asOf')) jobs.push([k, ch]);
  await pool(jobs, 3, async ([k, ch]) => { players[k].push(...(await sp(Q[k](vals(ch))))); });
  // 3) Takım sözlüğü ve etiketler
  const teamIds = [...new Set(players.teams.map((r) => r.t))];
  const teams = [];
  await pool(chunks(teamIds, 250), 3, async (ch) => { teams.push(...(await sp(Q.team(vals(ch))))); });
  const lab = async (qs) => { const o = {}; await pool(chunks([...new Set(qs)].filter((x) => /^Q\d+$/.test(x)), 300), 3, async (ch) => { for (const r of await sp(Q.label(vals(ch)))) o[r.x] = { en: r.en || '', tr: r.tr || '' }; }); return o; };
  const labels = {
    countries: await lab([...players.nat.filter((r) => r.k !== 'pos').map((r) => r.x), ...teams.map((t) => t.c).filter(Boolean)]),
    positions: await lab(players.nat.filter((r) => r.k === 'pos').map((r) => r.x)),
    awards: await lab(players.aw.map((r) => r.x)),
  };
  // 4) Wikipedia (EN) giriş paragrafından doğum tarihi (ikinci kaynak doğrulaması)
  const wpcheck = await wikipediaBirths(players.basic);
  return { players, teams, labels, wpcheck };
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** Giriş paragrafındaki "(born 24 June 1987)" / "(June 24, 1987 – …)" kalıplarından ISO tarihleri çıkarır. */
function datesIn(text) {
  const out = new Set();
  const t = text.slice(0, 600);
  for (const m of t.matchAll(/(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})/gi)) out.add(`${m[3]}-${String(MONTHS.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  for (const m of t.matchAll(/(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})/gi)) out.add(`${m[3]}-${String(MONTHS.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`);
  return [...out];
}
async function wikipediaBirths(basic) {
  const titleToId = new Map();
  for (const r of basic) if (r.enw) titleToId.set(r.enw, r.p);
  const out = {};
  await pool(chunks([...titleToId.keys()], 20), 4, async (ch) => {
    for (let a = 0; a < 4; a++) {
      try {
        const u = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=extracts&exintro=1&explaintext=1&exlimit=20&redirects=1&titles=' + encodeURIComponent(ch.join('|'));
        const j = await (await fetch(u)).json();
        const back = new Map();
        for (const n of j.query.normalized || []) back.set(n.to, n.from);
        for (const r of j.query.redirects || []) back.set(r.to, back.get(r.from) || r.from);
        for (const pg of Object.values(j.query.pages)) {
          const title = back.get(pg.title) || pg.title;
          const id = titleToId.get(title);
          if (id && pg.extract) out[id] = datesIn(pg.extract);
        }
        return;
      } catch { await sleep(2000 * (a + 1)); }
    }
  });
  return out;
}

if (typeof module !== 'undefined' && require.main === module) {
  const fs = require('fs'); const path = require('path');
  const dir = process.argv[2] || path.join(__dirname, 'raw');
  fs.mkdirSync(dir, { recursive: true });
  const extra = require('./mysteryIds.json');
  fetchAll(extra).then((r) => { for (const [k, v] of Object.entries(r)) fs.writeFileSync(path.join(dir, `${k === 'teams' ? 'teams' : k}.json`), JSON.stringify(v)); console.log('tamam', r.players.basic.length); });
} else if (typeof window !== 'undefined') {
  window.FDB_FETCH = fetchAll; window.FDB_SP = sp; window.FDB_Q = Q; window.FDB_WPB = wikipediaBirths;
}
