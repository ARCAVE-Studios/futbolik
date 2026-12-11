/**
 * Düello modlarının futbolcu havuzuna bağlanan kısmı (DuelWorld'ün gerçek uygulaması).
 *
 * "Forma giymiş" kuralı: Havuzdaki kulüp kariyeri Wikidata P54 (oynadığı takım) kayıtlarından gelir. Bunlar gerçekleşmiş
 * kadro/kiralık dönemleridir; söylenti, transfer iddiası ya da altyapı/rezerv takımı (ayrı Wikidata öğesi) sayılmaz.
 * Kayıtta maç sayısı açıkça 0 yazıyorsa (kadroda bulunup hiç oynamamışsa) o dönem sayılmaz.
 */
import type { PlayerPool } from '../../data/players/pool';
import type { PoolPlayer } from '../../data/players/schema';
import { ALL_TEAMS, TEAM_BY_ID } from '../../data/leagues';
import { NATIONS, NATION_BY_NAME } from '../../data/nations';
import { normName, lev, typoBudget } from '../names';
import type { DuelWorld, GuessVerdict, Pick, PickKind } from './engine';

/** Kulüpte gerçekten forma giydi mi? (açıkça 0 maç yazan kayıtlar sayılmaz) */
export function playedMatchesFor(p: PoolPlayer, ids: string[]): boolean {
  return p.clubs.some((s) => ids.includes(s.clubId) && s.apps !== 0);
}

export class PoolWorld implements DuelWorld {
  private teamCache = new Map<string, Set<string>>();
  private natCache = new Map<string, Set<string>>();
  private natPlayers = new Map<string, string[]>();
  constructor(readonly pool: PlayerPool) {
    for (const p of pool.players) for (const n of new Set(p.nationalities)) {
      const l = this.natPlayers.get(n); if (l) l.push(p.id); else this.natPlayers.set(n, [p.id]);
    }
  }

  /** Takımda forma giymiş futbolcuların kimlikleri */
  teamSet(teamId: string): Set<string> {
    let s = this.teamCache.get(teamId);
    if (!s) {
      const t = TEAM_BY_ID.get(teamId);
      const ids = t ? [t.id, ...(t.alt || [])] : [teamId];
      s = new Set<string>();
      for (const id of ids) for (const p of this.pool.byClub.get(id) || []) if (playedMatchesFor(p, ids)) s.add(p.id);
      this.teamCache.set(teamId, s);
    }
    return s;
  }

  /** Bu milliyetten (spor için temsil ettiği ülke) futbolcular */
  natSet(nation: string): Set<string> {
    let s = this.natCache.get(nation);
    if (!s) {
      const n = NATION_BY_NAME.get(nation);
      s = new Set<string>();
      for (const name of n ? n.names : [nation]) for (const id of this.natPlayers.get(name) || []) s.add(id);
      this.natCache.set(nation, s);
    }
    return s;
  }

  private setOf(p: Pick) { return p.kind === 'team' ? this.teamSet(p.value) : this.natSet(p.value); }

  answers(picks: Pick[]): string[] {
    if (!picks.length) return [];
    const sets = picks.map((p) => this.setOf(p)).sort((a, b) => a.size - b.size);
    const out: string[] = [];
    for (const id of sets[0]) if (sets.every((s) => s.has(id))) out.push(id);
    return out;
  }

  /** Belirli seçimlerden sonra bir seçeneğin kaç ortak futbolcu verdiği */
  countWith(picks: Pick[], kind: PickKind, value: string): number {
    const s = kind === 'team' ? this.teamSet(value) : this.natSet(value);
    if (!picks.length) return s.size;
    let n = 0;
    const others = picks.map((p) => this.setOf(p));
    for (const id of s) if (others.every((o) => o.has(id))) n++;
    return n;
  }

  options(kind: PickKind, picks: Pick[]): string[] {
    const taken = new Set(picks.filter((p) => p.kind === kind).map((p) => p.value));
    const all = kind === 'team' ? ALL_TEAMS.map((t) => t.id) : NATIONS.map((n) => n.name);
    return all.filter((v) => !taken.has(v) && this.countWith(picks, kind, v) > 0);
  }

  examples(answers: string[], n: number): string[] {
    return answers.map((id) => this.pool.byId.get(id)!).filter(Boolean).sort((a, b) => b.popularity - a.popularity).slice(0, n).map((p) => p.name);
  }

  judge(text: string, pickedId: string | null | undefined, answers: string[]): GuessVerdict {
    return judgeDuelGuess(this.pool, text, pickedId, new Set(answers));
  }
}

/**
 * Tahmin değerlendirme (Gizemli Futbolcu'daki kurallarla aynı mantık, ama tek cevap yerine bir cevap kümesine göre):
 *  1) Öneri listesinden seçilen futbolcu kümedeyse doğru, değilse yanlış.
 *  2) Yazım, kümedeki bir futbolcunun adlarından biriyle (ad, Türkçe ad, tam ad, Wikipedia başlığı, diğer yazımlar) birebir
 *     aynıysa doğru. Türkçe karakter, aksan, büyük/küçük harf ve noktalama farkı yok sayılır (normName).
 *  3) Tek kelime (soyadı/lakap): bu yazımı taşıyanların hepsi kümedeyse ya da en tanınmışı kümedeyse ve açıkça en
 *     tanınmışsa doğru; kümede hiç yoksa yanlış; kararsızsa "belirsiz" (cevap listesi gösterilmez, tam ad istenir).
 *  4) Küçük yazım hatası (≥6 harfte 1, ≥10 harfte 2) kümedeki adlara göre.
 *  5) Havuzda bulunan başka bir futbolcu → yanlış (adıyla); hiçbir futbolcuya uymuyorsa → yanlış ("veri tabanında yok").
 */
export function judgeDuelGuess(pool: PlayerPool, text: string, pickedId: string | null | undefined, answers: Set<string>): GuessVerdict {
  const S = pool.search;
  const ok = (p: PoolPlayer): GuessVerdict => ({ kind: 'correct', playerId: p.id, name: p.name });
  const bad = (p: PoolPlayer): GuessVerdict => ({ kind: 'wrong', shown: p.name, playerId: p.id });
  if (pickedId) {
    const p = pool.byId.get(pickedId);
    if (p) return answers.has(p.id) ? ok(p) : bad(p);
  }
  const n = normName(text);
  if (!n) return { kind: 'empty' };
  const byPop = (ids: number[]) => [...new Set(ids)].map((i) => S.players[i]).sort((a, b) => b.popularity - a.popularity);

  const exact = byPop(S.exact.get(n) || []);
  const exactHit = exact.find((p) => answers.has(p.id));
  if (exactHit) return ok(exactHit);
  if (!n.includes(' ')) {
    const cands = byPop([...(S.exact.get(n) || []), ...(S.surname.get(n) || [])]);
    if (cands.length) {
      const valid = cands.filter((p) => answers.has(p.id));
      if (valid.length === cands.length) return ok(valid[0]);
      if (!valid.length) return cands.length === 1 || cands[0].popularity >= 2 * cands[1].popularity ? bad(cands[0]) : { kind: 'wrong', shown: text.trim() };
      if (answers.has(cands[0].id) && cands[0].popularity >= 2 * cands[1].popularity) return ok(cands[0]);
      return { kind: 'ambiguous', shown: text.trim() };
    }
  } else if (exact.length) {
    return exact.length === 1 || exact[0].popularity >= 2 * exact[1].popularity ? bad(exact[0]) : { kind: 'wrong', shown: text.trim() };
  }
  const max = typoBudget(n);
  if (max) {
    for (const id of answers) {
      const p = pool.byId.get(id);
      if (p && S.keysOf(p).some((k) => lev(n, k, max) <= max)) return ok(p);
    }
    const r = S.resolve(text);
    if (r.kind === 'player') return bad(r.player);
    if (r.kind === 'ambiguous') return { kind: 'wrong', shown: text.trim() };
  }
  return { kind: 'wrong', shown: text.trim(), unknown: true };
}
