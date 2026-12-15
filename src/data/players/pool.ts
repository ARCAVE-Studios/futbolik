/**
 * Merkezî futbolcu havuzu: sıkıştırılmış veriyi açar, oyuncu/kulüp nesnelerini ve arama dizinini kurar.
 *
 * - Veri ilk ihtiyaç anında (tembel) açılır; ana ekran açılışını yavaşlatmaz.
 * - Tüm modlar `getPool()` ile aynı nesneye erişir; aynı futbolcu için ayrı kayıt tutulmaz.
 * - Veri dosyası `src/data/players/poolData.ts` elle düzenlenmez; `tools/players/build-pool.mjs` üretir.
 */
import { gunzipSync, strFromU8 } from 'fflate';
import { POOL_B64, POOL_INFO } from './poolData';
import { STATUS_BASIS, type Club, type PoolPlayer, type RawPool, type Stint, type PosGroup, type SourceRef } from './schema';
import { PlayerSearch } from './search';

export interface PlayerPool {
  asOf: string;
  players: PoolPlayer[];
  byId: Map<string, PoolPlayer>;
  clubs: Map<string, Club>;
  /** Kulüp kimliği → o kulüpte oynamış futbolcular */
  byClub: Map<string, PoolPlayer[]>;
  search: PlayerSearch;
}

export { POOL_INFO };

function b64ToBytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Node (testler)
  return new Uint8Array((globalThis as any).Buffer.from(b64, 'base64'));
}

export function decodeRaw(b64 = POOL_B64): RawPool {
  return JSON.parse(strFromU8(gunzipSync(b64ToBytes(b64)))) as RawPool;
}

const wpUrl = (lang: string, title: string) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%28/g, '(').replace(/%29/g, ')')}`;

export function materialize(raw: RawPool): PlayerPool {
  const countries = raw.N.map((n) => n[1] || n[2]);
  const clubs = new Map<string, Club>();
  const clubIds = raw.C.map((c) => {
    const club: Club = { id: c[0], name: c[1], nameTr: c[2] || undefined, country: c[3] >= 0 ? countries[c[3]] : undefined, national: !!(c[4] & 1), women: !!(c[4] & 2), focus: !!(c[4] & 4) };
    clubs.set(club.id, club);
    return club.id;
  });
  const players: PoolPlayer[] = [];
  for (const r of raw.P) {
    const [id, name, nameTr, fullName, aliases, birth, death, flags, nat, pos, st, aw, tm, enw, trw, sl, status, basis, chk] = r;
    const clubsSt: Stint[] = [];
    const national: Stint[] = [];
    for (let i = 0; i < st.length; i += 5) {
      const s: Stint = { clubId: clubIds[st[i]] };
      if (st[i + 1]) s.from = st[i + 1];
      if (st[i + 2]) s.to = st[i + 2];
      if (st[i + 3] >= 0) s.apps = st[i + 3];
      if (st[i + 4] >= 0) s.goals = st[i + 4];
      (clubs.get(s.clubId)!.national ? national : clubsSt).push(s);
    }
    const awards = [];
    for (let i = 0; i < aw.length; i += 2) { const a = raw.A[aw[i]]; awards.push({ id: a[0], name: a[2] || a[1], year: aw[i + 1] || undefined }); }
    const wiki: PoolPlayer['wiki'] = {};
    if (enw !== '-') wiki.en = enw || name;
    if (trw) wiki.tr = trw === '=' ? name : trw;
    const sources: SourceRef[] = [{ name: 'Wikidata', url: `https://www.wikidata.org/wiki/${id}` }];
    if (wiki.en) sources.push({ name: 'Wikipedia (EN)', url: wpUrl('en', wiki.en) });
    if (wiki.tr) sources.push({ name: 'Vikipedi (TR)', url: wpUrl('tr', wiki.tr) });
    const st2 = (['unknown', 'active', 'retired'] as const)[status];
    const open = clubsSt.filter((s) => !s.to);
    const lastSorted = [...clubsSt].sort((a, b) => (b.to ?? 9999) - (a.to ?? 9999) || (b.from ?? 0) - (a.from ?? 0));
    const p: PoolPlayer = {
      id, name, nameTr: nameTr || undefined, fullName: fullName || undefined, aliases: aliases ? aliases.split('|') : [],
      birth: birth || undefined, death: death || undefined, female: !!(flags & 1),
      nationalities: nat.map((i) => countries[i]), positions: pos.map((i) => raw.PS[i][1]),
      posGroup: (pos.map((i) => raw.PS[i][2]).find(Boolean) as PosGroup | undefined) || undefined,
      posGroups: [...new Set(pos.map((i) => raw.PS[i][2]).filter(Boolean))] as PosGroup[],
      clubs: clubsSt, national, awards, status: st2, statusBasis: STATUS_BASIS[basis] || '',
      currentClubId: st2 === 'active' ? (open.sort((a, b) => (b.from ?? 0) - (a.from ?? 0))[0]?.clubId) : undefined,
      lastClubId: lastSorted[0]?.clubId,
      wiki, tmId: tm || undefined, popularity: sl,
      verified: chk & 1 ? ['birth'] : [], sources, checkedAt: raw.asOf,
    };
    players.push(p);
  }
  const byId = new Map(players.map((p) => [p.id, p]));
  const byClub = new Map<string, PoolPlayer[]>();
  for (const p of players) for (const s of [...p.clubs, ...p.national]) {
    const l = byClub.get(s.clubId) || (byClub.set(s.clubId, []).get(s.clubId)!);
    if (l[l.length - 1] !== p) l.push(p);
  }
  return { asOf: raw.asOf, players, byId, clubs, byClub, search: new PlayerSearch(players) };
}

let cached: PlayerPool | null = null;
/** Havuzu (ilk çağrıda açarak) döndürür. */
export function getPool(): PlayerPool {
  if (!cached) cached = materialize(decodeRaw());
  return cached;
}

/* ------------------------- Modlar için ortak sorgular ------------------------- */

export const clubName = (pool: PlayerPool, id: string) => { const c = pool.clubs.get(id); return c ? c.nameTr || c.name : id; };

/** Futbolcu bu kulüpte oynadı mı? */
export const playedFor = (p: PoolPlayer, clubId: string) => p.clubs.some((s) => s.clubId === clubId) || p.national.some((s) => s.clubId === clubId);

/** İki futbolcu aynı kulüpte, kesişen yıllarda oynadı mı? (yıllar bilinmiyorsa sayılmaz) */
export function teammates(a: PoolPlayer, b: PoolPlayer): string[] {
  const out = new Set<string>();
  for (const x of a.clubs) for (const y of b.clubs) {
    if (x.clubId !== y.clubId || !x.from || !y.from) continue;
    const xe = x.to ?? 9999, ye = y.to ?? 9999;
    if (x.from <= ye && y.from <= xe) out.add(x.clubId);
  }
  return [...out];
}

/** Kariyer özeti: "Barcelona (2004–2021), Paris Saint-Germain (2021–2023)…" */
export function careerLine(pool: PlayerPool, p: PoolPlayer, max = 8): string {
  const yrs = (s: Stint) => (s.from ? `${s.from}–${s.to ?? (p.status === 'active' ? '' : '?')}` : '');
  const list = [...p.clubs].sort((a, b) => (a.from ?? 9999) - (b.from ?? 9999));
  const parts = list.slice(0, max).map((s) => { const y = yrs(s); return y ? `${clubName(pool, s.clubId)} (${y})` : clubName(pool, s.clubId); });
  if (list.length > max) parts.push(`+${list.length - max}`);
  return parts.join(', ');
}
