/**
 * Gizemli Futbolcu: tahmini merkezî futbolcu havuzuna göre değerlendirir.
 *
 * Sıra (önce doğru cevap, sonra havuz):
 *  1) Öneri listesinden seçilen futbolcu (kimlikle) → doğrudan o futbolcu.
 *  2) Yazım, cevabın adlarından biriyle (havuzdaki tüm yazımlar + soru bankasındaki kabul edilen adlar) aynıysa → doğru.
 *  3) Çok kelimeli yazım havuzda tek bir futbolcuya aitse → o futbolcu (yanlış); birden fazlaysa → belirsiz (hak gitmez).
 *  4) Tek kelime (ad/soyadı/lakap): bu yazımı taşıyanlar arasında en tanınmışı cevapsa → doğru; başka biri açıkça
 *     en tanınmışsa → o futbolcu (yanlış); değilse belirsiz (hak gitmez, listeden seçmesi istenir).
 *  5) Küçük yazım hatası (≥6 harfte 1, ≥10 harfte 2): önce cevaba, sonra havuza göre.
 *  6) Hiçbir futbolcuya uymuyorsa → yazılan metinle yanlış tahmin (önceki davranış).
 */
import type { MysteryPlayer } from '../data/mystery';
import type { PlayerPool } from '../data/players/pool';
import type { PoolPlayer } from '../data/players/schema';
import { normName, lev, typoBudget } from './names';

export type GuessVerdict =
  | { kind: 'empty' }
  | { kind: 'correct' }
  | { kind: 'wrong'; shown: string; playerId?: string }
  | { kind: 'ambiguous'; options: string[] };

export type GuessAnswer = Pick<MysteryPlayer, 'qid' | 'name' | 'aliases'>;

export function answerKeys(answer: GuessAnswer, pool: PlayerPool): Set<string> {
  const keys = new Set<string>([answer.name, ...answer.aliases].map(normName).filter((k) => k.length >= 2));
  const p = pool.byId.get(answer.qid);
  if (p) for (const k of pool.search.keysOf(p)) keys.add(k);
  return keys;
}

/** Aynı adı taşıyan futbolcuları ayırt etmek için kısa etiket: "Ronaldo (1976, Brezilya)" */
export function disambig(p: PoolPlayer): string {
  const bits = [p.birth?.slice(0, 4), p.nationalities[0]].filter(Boolean);
  return bits.length ? `${p.name} (${bits.join(', ')})` : p.name;
}

export function judgeGuess(input: string, answer: GuessAnswer, pool: PlayerPool, pickedId?: string | null): GuessVerdict {
  if (pickedId) {
    if (pickedId === answer.qid) return { kind: 'correct' };
    const p = pool.byId.get(pickedId);
    if (p) return { kind: 'wrong', shown: p.name, playerId: p.id };
  }
  const n = normName(input);
  if (!n) return { kind: 'empty' };
  const keys = answerKeys(answer, pool);
  if (keys.has(n)) return { kind: 'correct' };
  const S = pool.search;
  const asPlayers = (ids: number[]) => ids.map((i) => S.players[i]);
  const verdictFor = (list: PoolPlayer[]): GuessVerdict => {
    if (list.some((p) => p.id === answer.qid) && list.length === 1) return { kind: 'correct' };
    if (list.length === 1) return { kind: 'wrong', shown: list[0].name, playerId: list[0].id };
    return { kind: 'ambiguous', options: [...list].sort((a, b) => b.popularity - a.popularity).slice(0, 4).map(disambig) };
  };
  if (!n.includes(' ')) {
    // Tek kelime: hem bu yazımı tam taşıyanlar hem bu soyadını taşıyanlar adaydır.
    const ids = [...new Set([...(S.exact.get(n) || []), ...(S.surname.get(n) || [])])];
    if (ids.length) {
      const list = asPlayers(ids).sort((a, b) => b.popularity - a.popularity);
      if (list[0].id === answer.qid && (list.length === 1 || list[0].popularity > list[1].popularity)) return { kind: 'correct' };
      // Açıkça en tanınmış olan (ikinciden en az 2 kat) kastedilmiş sayılır; değilse belirsiz.
      if (list.length > 1 && list[0].id !== answer.qid && list[0].popularity >= 2 * list[1].popularity && !list.some((p) => p.id === answer.qid)) return verdictFor([list[0]]);
      return verdictFor(list);
    }
  } else {
    const ex = S.exact.get(n);
    if (ex) return verdictFor(asPlayers(ex));
  }
  const max = typoBudget(n);
  if (max) {
    for (const k of keys) if (lev(n, k, max) <= max) return { kind: 'correct' };
    const r = S.resolve(input);
    if (r.kind === 'player') return verdictFor([r.player]);
    if (r.kind === 'ambiguous') return verdictFor(r.options);
  }
  return { kind: 'wrong', shown: input.trim() };
}

/** Öneri satırı için kısa bilgi: "1987 · Arjantin · Barcelona, Paris Saint-Germain" */
export function suggestionMeta(p: PoolPlayer, pool: PlayerPool): string {
  const focus = p.clubs.map((s) => pool.clubs.get(s.clubId)).filter((c) => c && c.focus && !c.national);
  const names = [...new Set(focus.map((c) => c!.nameTr || c!.name))].slice(0, 3);
  return [p.birth?.slice(0, 4), p.nationalities[0], names.join(', ')].filter(Boolean).join(' · ');
}
