import type { Difficulty } from '../types';
import { STAT_SETS, type CmpGroup } from '../data/compare';
import { allPairs, type HLQuestion } from './higherLower';

/**
 * Sonsuz seri modu için soru destesi.
 *
 * Herkes için aynı kurallar (liderlik tablosunda adalet):
 *  - Zorluk: her 10 soruluk blokta 3 kolay, 4 orta, 3 zor (blok içinde sıra rastgele).
 *  - Kategori grubu: futbolcu / kulüp / turnuva grupları sırayla dönen bir torbadan gelir (eşit pay).
 *  - Grup içinde en az kullanılmış istatistik seti seçilir.
 *  - Bir oyunda aynı çift, havuz tükenene kadar ASLA tekrar gelmez.
 *  - Son ENTITY_WINDOW sorudaki futbolcu/kulüp/turnuva ve son SET_WINDOW sorudaki set tekrar edilmez.
 *  - Önceki oyunlarda yakın zamanda gelen çiftler (avoid) mümkün olduğunca tercih edilmez.
 *  - Havuzun tamamı bir oyunda kullanılırsa (yeni tur), en son sorulan RECYCLE_KEEP çift yine
 *    dışarıda tutularak baştan başlanır; bu durum `cycle` ile arayüze bildirilir.
 *
 * Havuzu büyütmek: src/data/compare.ts içindeki STAT_SETS'e yeni doğrulanmış set ya da satır eklemek
 * yeterlidir; çiftler ve zorluklar otomatik üretilir, deste yeni çiftleri kendiliğinden kullanır.
 */
export const DIFF_BAG: Difficulty[] = ['easy', 'easy', 'easy', 'medium', 'medium', 'medium', 'medium', 'hard', 'hard', 'hard'];
export const ENTITY_WINDOW = 6;
export const SET_WINDOW = 2;
export const RECYCLE_KEEP = 200;

type Rng = () => number;

function shuffle<T>(arr: T[], rnd: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export interface DeckOptions { setIds?: string[]; avoid?: string[]; rnd?: Rng }

export class StreakDeck {
  readonly pool: HLQuestion[];
  private rnd: Rng;
  private avoid: Set<string>;
  private used = new Set<string>();
  /** Bu oyunda sorulan çiftlerin sırası (döngüde son sorulanları dışarıda tutmak için). */
  private order: string[] = [];
  private recent: HLQuestion[] = [];
  private setUse = new Map<string, number>();
  private diffBag: Difficulty[] = [];
  private groupBag: CmpGroup[] = [];
  private groups: CmpGroup[];
  /** 0 = ilk tur; havuz bir kez tamamen bittiğinde 1 olur. */
  cycle = 0;

  constructor(opts: DeckOptions = {}) {
    this.rnd = opts.rnd ?? Math.random;
    const sets = opts.setIds && opts.setIds.length ? STAT_SETS.filter((s) => opts.setIds!.includes(s.id)) : STAT_SETS;
    this.pool = allPairs(sets);
    this.avoid = new Set(opts.avoid ?? []);
    this.groups = Array.from(new Set(sets.map((s) => s.group)));
  }

  get asked(): number { return this.order.length; }
  get remaining(): number { return this.pool.length - this.used.size; }

  private refill() {
    if (!this.diffBag.length) this.diffBag = shuffle(DIFF_BAG, this.rnd);
    if (!this.groupBag.length) this.groupBag = shuffle(this.groups, this.rnd);
  }

  next(): HLQuestion {
    if (!this.pool.length) throw new Error('Soru havuzu boş');
    this.refill();
    const d = this.diffBag[0];
    const g = this.groupBag[0];
    const tail = (n: number) => (n > 0 ? this.recent.slice(-n) : []);
    const recentEnt = (n: number) => new Set(tail(n).flatMap((q) => [q.left.entity.key, q.right.entity.key]));
    const recentSets = (n: number) => new Set(tail(n).map((q) => q.set.id));

    // Gevşetme seviyeleri: [grup zorunlu, zorluk zorunlu, eski oyunlardan kaçın, varlık penceresi, set penceresi]
    const levels: [boolean, boolean, boolean, number, number][] = [
      [true, true, true, ENTITY_WINDOW, SET_WINDOW],
      [true, true, false, ENTITY_WINDOW, SET_WINDOW],
      [true, false, false, ENTITY_WINDOW, SET_WINDOW],
      [false, true, false, ENTITY_WINDOW, SET_WINDOW],
      [false, false, false, ENTITY_WINDOW, SET_WINDOW],
      [false, false, false, 2, 1],
      [false, false, false, 0, 0],
    ];

    let picked: HLQuestion | null = null;
    for (let attempt = 0; attempt < 2 && !picked; attempt++) {
      for (const [needG, needD, avoidOld, entW, setW] of levels) {
        const ents = recentEnt(entW), sets = recentSets(setW);
        const cands = this.pool.filter((q) => !this.used.has(q.id)
          && (!needG || q.set.group === g)
          && (!needD || q.difficulty === d)
          && (!avoidOld || !this.avoid.has(q.id))
          && !sets.has(q.set.id)
          && !ents.has(q.left.entity.key) && !ents.has(q.right.entity.key));
        if (!cands.length) continue;
        // Kategori dengesi: en az kullanılmış set(ler)den seç.
        let min = Infinity;
        for (const q of cands) min = Math.min(min, this.setUse.get(q.set.id) || 0);
        const best = cands.filter((q) => (this.setUse.get(q.set.id) || 0) === min);
        picked = best[Math.floor(this.rnd() * best.length)];
        break;
      }
      if (!picked) this.startNewCycle();
    }
    if (!picked) throw new Error('Uygun soru bulunamadı');

    this.used.add(picked.id);
    this.order.push(picked.id);
    this.recent = [...this.recent.slice(-(ENTITY_WINDOW + 2)), picked];
    this.setUse.set(picked.set.id, (this.setUse.get(picked.set.id) || 0) + 1);
    const di = this.diffBag.indexOf(picked.difficulty);
    this.diffBag.splice(di >= 0 ? di : 0, 1);
    const gi = this.groupBag.indexOf(picked.set.group);
    this.groupBag.splice(gi >= 0 ? gi : 0, 1);
    return this.rnd() < 0.5 ? picked : { ...picked, left: picked.right, right: picked.left };
  }

  /** Havuz tükendi: en son sorulan çiftler dışında hepsi yeniden kullanılabilir. */
  private startNewCycle() {
    const keep = Math.min(RECYCLE_KEEP, Math.floor(this.pool.length / 2));
    this.used = new Set(keep > 0 ? this.order.slice(-keep) : []);
    this.avoid = new Set();
    this.cycle++;
  }
}
