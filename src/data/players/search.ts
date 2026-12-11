/**
 * Futbolcu arama dizini (binlerce oyuncuda anında sonuç).
 *
 * - Her futbolcunun bütün yazımları (yaygın ad, Türkçe ad, tam ad, Wikipedia başlığı, diğer diller,
 *   lakaplar) normalize edilip tek bir anahtar listesine konur.
 * - Kelime dizini sıralı bir dizidir; yazılan her kelime için ikili arama ile önek aralığı bulunur,
 *   en dar aralıktan aday çıkarılır, diğer kelimeler aday üzerinde kontrol edilir.
 * - Sıralama: eşleşme türü (tam ad > baştan > soyadı/kelime başı) + tanınırlık (Wikipedia dil sayısı).
 * - Kulüp filtresi yoktur: bir futbolcu hangi dönemde hangi kulüpte oynamış olursa olsun bulunur.
 */
import { normName, lev, typoBudget } from '../../lib/names';
import type { PoolPlayer } from './schema';

export interface SearchHit { player: PoolPlayer; label: string; score: number }

export class PlayerSearch {
  readonly players: PoolPlayer[];
  /** oyuncu indeksi → normalize yazımlar (ilk eleman ana ad) */
  readonly variants: string[][];
  /** normalize tam yazım → oyuncu indeksleri */
  readonly exact = new Map<string, number[]>();
  /** normalize kelime (≥3 harf, yazımların son kelimesi) → oyuncu indeksleri; soyadıyla arama için */
  readonly surname = new Map<string, number[]>();
  private words: string[] = [];
  private indexOf = new Map<string, number>();
  private wordOwner: Int32Array;

  constructor(players: PoolPlayer[]) {
    this.players = players;
    players.forEach((p, i) => this.indexOf.set(p.id, i));
    this.variants = players.map((p) => {
      const set = new Set<string>();
      for (const s of [p.name, p.nameTr, p.wiki.en && stripParen(p.wiki.en), p.wiki.tr && stripParen(p.wiki.tr), p.fullName, ...p.aliases]) {
        if (!s) continue;
        const n = normName(s);
        if (n.length >= 2) set.add(n);
      }
      return [...set];
    });
    const pairs: [string, number][] = [];
    this.variants.forEach((vs, i) => {
      const ws = new Set<string>();
      for (const v of vs) {
        push(this.exact, v, i);
        const parts = v.split(' ');
        for (const w of parts) ws.add(w);
        if (parts.length > 1 && parts[parts.length - 1].length >= 3) push(this.surname, parts[parts.length - 1], i);
      }
      for (const w of ws) pairs.push([w, i]);
    });
    pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
    this.words = pairs.map((p) => p[0]);
    this.wordOwner = Int32Array.from(pairs.map((p) => p[1]));
  }

  /** Öneki `pre` olan kelimelerin [başlangıç, bitiş) aralığı */
  private range(pre: string): [number, number] {
    let lo = 0, hi = this.words.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.words[m] < pre) lo = m + 1; else hi = m; }
    const start = lo;
    hi = this.words.length;
    const end = pre + '￿';
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.words[m] < end) lo = m + 1; else hi = m; }
    return [start, lo];
  }

  /** Otomatik tamamlama. */
  query(input: string, limit = 8): SearchHit[] {
    const n = normName(input);
    if (n.length < 2) return [];
    const toks = n.split(' ').filter(Boolean);
    let best: [number, number] | null = null;
    for (const t of toks) { const r = this.range(t); if (!best || r[1] - r[0] < best[1] - best[0]) best = r; }
    if (!best) return [];
    const cand = new Set<number>();
    for (let k = best[0]; k < best[1]; k++) cand.add(this.wordOwner[k]);
    const hits: SearchHit[] = [];
    for (const i of cand) {
      let score = -1, label = '';
      for (const v of this.variants[i]) {
        let s = -1;
        if (v === n) s = 500;
        else if (v.startsWith(n)) s = 320;
        else {
          const ws = v.split(' ');
          if (toks.every((t) => ws.some((w) => w.startsWith(t)))) s = toks.length > 1 ? 300 : (ws[ws.length - 1].startsWith(toks[0]) ? 300 : 120);
        }
        if (s > score) { score = s; label = v; }
      }
      if (score < 0) continue;
      const p = this.players[i];
      // Tanınırlık (Wikipedia dil sayısı) güçlü bir ağırlıkla eklenir: "Suárez" yazınca önce Luis Suárez gelir.
      hits.push({ player: p, label, score: score + Math.min(750, p.popularity * 3) });
    }
    hits.sort((a, b) => b.score - a.score || a.player.name.localeCompare(b.player.name));
    return hits.slice(0, limit);
  }

  /**
   * Yazılan bir adı futbolcuya çevirir.
   * - Tam yazım tek kişiye aitse o; birden fazlaysa 'ambiguous'.
   * - Tek kelimede (ad/soyadı/lakap) o yazımı ya da soyadını taşıyan herkes adaydır.
   * - Küçük yazım hatası (≥6 harfte 1, ≥10 harfte 2) yalnızca tek kişiye uyuyorsa.
   */
  resolve(input: string): { kind: 'empty' } | { kind: 'player'; player: PoolPlayer } | { kind: 'ambiguous'; options: PoolPlayer[] } | { kind: 'unknown' } {
    const n = normName(input);
    if (!n) return { kind: 'empty' };
    const one = (ids: number[]) => (ids.length === 1 ? { kind: 'player' as const, player: this.players[ids[0]] } : { kind: 'ambiguous' as const, options: this.rank(ids) });
    if (!n.includes(' ')) {
      const ids = [...new Set([...(this.exact.get(n) || []), ...(this.surname.get(n) || [])])];
      if (ids.length) return one(ids);
    } else {
      const ex = this.exact.get(n);
      if (ex) return one(ex);
    }
    const max = typoBudget(n);
    if (max) {
      const hits = new Set<number>();
      for (const [k, ids] of this.exact) if (lev(n, k, max) <= max) ids.forEach((i) => hits.add(i));
      if (hits.size) return one([...hits]);
    }
    return { kind: 'unknown' };
  }

  /** Bir futbolcunun bütün normalize yazımları. */
  keysOf(p: PoolPlayer): string[] { const i = this.indexOf.get(p.id); return i !== undefined ? this.variants[i] : [normName(p.name)]; }

  private rank(ids: number[]): PoolPlayer[] { return ids.map((i) => this.players[i]).sort((a, b) => b.popularity - a.popularity); }
}

const stripParen = (t: string) => t.replace(/\s*\(.*\)\s*$/, '');
function push(m: Map<string, number[]>, k: string, i: number) { const l = m.get(k); if (!l) m.set(k, [i]); else if (l[l.length - 1] !== i) l.push(i); }
