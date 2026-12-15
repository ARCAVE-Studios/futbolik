/**
 * 2 kişilik düello modlarının oyun motoru (arayüzden ve ağdan bağımsız, saf fonksiyonlar).
 *
 * Modlar:
 *  - 'teams'   → "2 Takım, 1 Futbolcu": iki oyuncu sırayla birer takım seçer; iki takımda da forma giymiş futbolcu aranır.
 *  - 'teamNat' → "1 Takım, 1 Milliyet, 1 Futbolcu": biri takım, diğeri milliyet seçer; o takımda oynamış o milliyetten futbolcu aranır.
 *
 * Tasarım:
 *  - Durum (DuelState) düz, JSON'a çevrilebilir bir nesnedir. İleride çevrimiçi oyunda tek bir "ev sahibi" (sunucu ya da
 *    oyunculardan biri) bu durumu tutar, oyunculardan gelen niyetleri (DuelIntent) `reduce` ile uygular ve yeni durumu
 *    iki tarafa yayınlar. Yerel test modunda aynı işi src/lib/duel/local.ts yapar.
 *  - Zaman, eyleme eklenen `now` (ms) ile gelir; motor saat okumaz. Bu yüzden sayaçlar iki ekranda aynı bitiş anını
 *    (deadline) gösterir ve testlerde zaman elle ilerletilebilir.
 *  - Seçimler GİZLİDİR: bir oyuncu, rakibinin takımını/milliyetini kendi seçimini yapmadan göremez (ikinci seçenin
 *    avantajı olmasın diye). Çevrimiçide iki oyuncu aynı anda seçer ('together'); aynı cihazda sırayla seçerler ('turns'),
 *    ama ikinci oyuncuya ilkinin seçimi gösterilmez. Seçimler ikisi de bitince birlikte açılır. Seçimler birbirine
 *    göre daraltılmadığı için ortak futbolcusu olmayan bir eşleşme çıkabilir: o zaman iki seçim de gösterilir ve
 *    oyuncular yeniden seçer (PICK_TRIES); son denemede de uymazsa sistem rastgele bir seçimi uyumlu bir seçenekle değiştirir.
 *  - Takım/milliyet seçeneklerinin hangilerinin geçerli olduğu ve doğru cevapların listesi motorun dışında, `DuelWorld`
 *    üzerinden sorulur (gerçek oyunda futbolcu havuzu: src/lib/duel/world.ts).
 */

import { applyFreeze, canFreeze, clearFreeze, type Freezable } from '../jokers';

export type DuelMode = 'teams' | 'teamNat';
export type Seat = 0 | 1;
export type PickKind = 'team' | 'nat';

export const PICK_MS = 10_000;
export const GUESS_MS = 30_000;
export const RESULT_MS = 6_000;
export const TARGET_SCORE = 3;
/** Bir rauntta en fazla kaç gizli seçim turu yapılır; sonuncusu da uymazsa sistem eşleşmeyi düzeltir. */
export const PICK_TRIES = 2;
/** Bir oyunun sonsuza dek sürmemesi için üst sınır: bu kadar raund üst üste kimse bilemezse oyun berabere biter. */
export const MAX_ROUNDS = 40;

export const MODE_TITLE: Record<DuelMode, string> = {
  teams: '2 Takım, 1 Futbolcu',
  teamNat: '1 Takım, 1 Milliyet, 1 Futbolcu',
};

/**
 * Bir seçim. `auto`: süre dolduğu için sistem seçti. `fixed`: oyuncunun seçimiyle ortak futbolcu çıkmadığı için sistem
 * değiştirdi. `hidden`: çevrimiçi yayında rakibin henüz açılmamış seçimi (değeri boş gelir).
 */
export interface Pick { kind: PickKind; value: string; by: Seat; auto: boolean; fixed?: boolean; hidden?: boolean }
/** Seçimler nasıl yapılır: 'together' = aynı anda (çevrimiçi), 'turns' = sırayla ama gizli (aynı cihaz) */
export type PickStyle = 'together' | 'turns';
/** Ortak futbolcusu çıkmayan (ya da aynı takımı içeren) eşleşme; oyunculara gösterilir */
export interface PickClash { picks: Pick[]; reason: 'none' | 'same' }
export interface PickTurn { seat: Seat; kind: PickKind }

export type GuessVerdict =
  | { kind: 'empty' }
  | { kind: 'correct'; playerId: string; name: string }
  | { kind: 'wrong'; shown: string; playerId?: string; unknown?: boolean }
  | { kind: 'ambiguous'; shown: string };

export interface GuessRec { seat: Seat; text: string; at: number; verdict: GuessVerdict }

export interface RoundResult {
  round: number;
  picks: Pick[];
  winner: Seat | null;
  reason: 'correct' | 'timeout';
  answerId?: string;
  answerName?: string;
  /** Bu raunt için doğru sayılacak futbolcu sayısı */
  answerCount: number;
  /** Raunt sonunda gösterilen örnek doğru cevaplar (en tanınmış birkaç futbolcu) */
  examples: string[];
}

export interface DuelState extends Freezable {
  mode: DuelMode;
  names: [string, string];
  scores: [number, number];
  round: number;
  phase: 'pick' | 'guess' | 'result' | 'over';
  /** Bu raunttaki seçimler */
  picks: Pick[];
  /** Bu rauntta henüz yapılmamış seçimler ('turns' biçiminde ilki şu an seçim yapan) */
  queue: PickTurn[];
  pickStyle: PickStyle;
  /** Bu raunttaki seçim denemesi (1'den başlar) */
  pickTry: number;
  /** Bir önceki denemede uymayan eşleşme (yeni denemede gösterilir); yoksa null */
  clash: PickClash | null;
  /** Geçerli aşamanın bittiği an (ms) */
  deadline: number;
  /** Bu raunttaki tahminler (iki oyuncu ayrı ayrı) */
  guesses: GuessRec[];
  answerCount: number;
  last: RoundResult | null;
  history: RoundResult[];
  /** Kazanan; berabere bittiyse null */
  winner: Seat | null;
  /** Çevrimiçi maçta hükmen biten maçı kaybeden (oyundan çıktı ya da bağlantısı dönmedi) */
  forfeit?: Seat | null;
  /** Otomatik seçim için tekrarlanabilir rastgelelik */
  seed: number;
  /** Her durum değişikliğinde artar; çevrimiçi yayında eski durumları elemek için */
  rev: number;
}

/** Oyuncu niyetleri: çevrimiçi sürümde ağdan gelen mesajlar da bunlardır. */
export type DuelIntent =
  | { type: 'pick'; seat: Seat; value: string }
  | { type: 'guess'; seat: Seat; text: string; pickedId?: string | null }
  /** Süre Dondur jokeri: tahmin süresini 15 sn dondurur (oyuncu başına raunt başına bir kez) */
  | { type: 'freeze'; seat: Seat }
  | { type: 'next' };

export type DuelAction = (DuelIntent | { type: 'tick' }) & { now: number };

export interface DuelWorld {
  /**
   * Seçilebilecek değerler. `picks` boşsa (gizli seçimde her zaman böyle sorulur) futbolcusu olan bütün değerler;
   * doluysa yalnızca o seçimlerle en az bir ortak futbolcu verenler (sistemin otomatik/düzeltme seçimleri için).
   */
  options(kind: PickKind, picks: Pick[]): string[];
  /** Seçimlere uyan bütün futbolcuların kimlikleri */
  answers(picks: Pick[]): string[];
  judge(text: string, pickedId: string | null | undefined, answers: string[]): GuessVerdict;
  /** Örnek doğru cevaplar (tanınırlık sırasıyla) */
  examples(answers: string[], n: number): string[];
}

/* ------------------------------ Sıra sistemi ------------------------------ */

/**
 * Raunt başına seçim sırası.
 *  - 'teams': 1. raunt 1. oyuncu önce seçer, 2. raunt 2. oyuncu önce seçer… (ikisi de her rauntta birer takım seçer)
 *  - 'teamNat': 1. raunt 1. oyuncu takım / 2. oyuncu milliyet, 2. raunt tersi… Takım önce seçilir; milliyet listesi
 *    seçilen takımda oynamış futbolcuların ülkelerine göre daraltılır.
 * Her iki modda da her oyuncu her rauntta tam bir seçim yapar; görevler raunttan raunda yer değiştirir.
 * Seçimler gizli olduğu için sıra yalnızca aynı cihazda kimin önce seçeceğini ve takım/milliyet görevini belirler.
 */
export function pickOrder(mode: DuelMode, round: number): PickTurn[] {
  const a: Seat = (round - 1) % 2 === 0 ? 0 : 1;
  const b: Seat = a === 0 ? 1 : 0;
  return mode === 'teams' ? [{ seat: a, kind: 'team' }, { seat: b, kind: 'team' }] : [{ seat: a, kind: 'team' }, { seat: b, kind: 'nat' }];
}

/* ------------------------------ Yardımcılar ------------------------------ */

function rand(seed: number): [number, number] {
  // mulberry32
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [r, (seed + 0x6d2b79f5) | 0];
}

function startRound(s: DuelState, round: number, now: number): DuelState {
  return { ...clearFreeze(s), round, phase: 'pick', picks: [], queue: pickOrder(s.mode, round), pickTry: 1, clash: null, deadline: now + PICK_MS, guesses: [], answerCount: 0, rev: s.rev + 1 };
}

export function newDuel(mode: DuelMode, names: [string, string], now: number, seed = (now % 2147483647) | 0, pickStyle: PickStyle = 'together'): DuelState {
  const base: DuelState = {
    mode, names, scores: [0, 0], round: 0, phase: 'pick', picks: [], queue: [], pickStyle, pickTry: 1, clash: null, deadline: now, guesses: [], answerCount: 0,
    last: null, history: [], winner: null, seed, rev: 0,
  };
  return startRound(base, 1, now);
}

/** Seçimlerin geçerli bir eşleşme verip vermediği ('same': iki oyuncu aynı takımı seçti, 'none': ortak futbolcu yok) */
function clashOf(picks: Pick[], w: DuelWorld): PickClash['reason'] | null {
  const vals = picks.map((p) => `${p.kind}:${p.value}`);
  if (new Set(vals).size !== vals.length) return 'same';
  return w.answers(picks).length ? null : 'none';
}

/** Son denemede de uymayan eşleşmede rastgele bir oyuncunun seçimini, diğeriyle ortak futbolcu veren bir seçenekle değiştirir. */
function fixPicks(s: DuelState, w: DuelWorld, picks: Pick[]): { picks: Pick[]; seed: number } | null {
  let seed = s.seed;
  let r: number;
  [r, seed] = rand(seed);
  const order = r < 0.5 ? [0, 1] : [1, 0];
  for (const i of order) {
    const others = picks.filter((_, j) => j !== i);
    const opts = w.options(picks[i].kind, others);
    if (!opts.length) continue;
    [r, seed] = rand(seed);
    const out = picks.slice();
    out[i] = { ...picks[i], value: opts[Math.floor(r * opts.length)], fixed: true };
    return { picks: out, seed };
  }
  return null;
}

function toGuess(s: DuelState, w: DuelWorld, picks: Pick[], now: number): DuelState {
  return { ...clearFreeze(s), picks, queue: [], clash: null, phase: 'guess', deadline: now + GUESS_MS, guesses: [], answerCount: w.answers(picks).length, rev: s.rev + 1 };
}

/** Bütün seçimler tamamlandığında: eşleşme uyuyorsa tahmin aşaması, uymuyorsa yeniden seçim ya da sistem düzeltmesi. */
function settlePicks(s: DuelState, w: DuelWorld, picks: Pick[], now: number): DuelState {
  // Seçimler kuyruk sırasına göre dizilir (ekranda hep aynı düzende görünsün)
  const order = pickOrder(s.mode, s.round);
  const sorted = order.map((t) => picks.find((p) => p.by === t.seat)!).filter(Boolean);
  const reason = clashOf(sorted, w);
  if (!reason) return toGuess(s, w, sorted, now);
  if (s.pickTry < PICK_TRIES) {
    return { ...s, picks: [], queue: order, pickTry: s.pickTry + 1, clash: { picks: sorted, reason }, deadline: now + PICK_MS, rev: s.rev + 1 };
  }
  const fixed = fixPicks(s, w, sorted);
  if (!fixed) return { ...s, picks: [], queue: order, pickTry: s.pickTry + 1, clash: { picks: sorted, reason }, deadline: now + PICK_MS, rev: s.rev + 1 };
  return toGuess({ ...s, seed: fixed.seed }, w, fixed.picks, now);
}

function applyPick(s: DuelState, w: DuelWorld, seat: Seat, value: string, auto: boolean, now: number): DuelState {
  const turn = s.queue.find((q) => q.seat === seat)!;
  const picks = [...s.picks, { kind: turn.kind, value, by: seat, auto }];
  const queue = s.queue.filter((q) => q !== turn);
  if (queue.length) {
    // Sırayla seçimde sıradaki oyuncunun süresi baştan başlar; aynı anda seçimde ortak süre sürer
    return { ...s, picks, queue, deadline: s.pickStyle === 'turns' ? now + PICK_MS : s.deadline, rev: s.rev + 1 };
  }
  return settlePicks(s, w, picks, now);
}

/** Süre dolduğunda sistemin seçimi: bu raunttaki diğer seçimlerle ortak futbolcu veren bir değer (yoksa herhangi biri) */
function autoValue(s: DuelState, w: DuelWorld, kind: PickKind): { value: string; seed: number } | null {
  let opts = w.options(kind, s.picks);
  if (!opts.length) opts = w.options(kind, []);
  if (!opts.length) return null;
  const [r, seed] = rand(s.seed);
  return { value: opts[Math.floor(r * opts.length)], seed };
}

/** Bu oyuncu şu an seçim yapabilir mi? */
export function canPick(s: DuelState, seat: Seat): boolean {
  if (s.phase !== 'pick') return false;
  return s.pickStyle === 'turns' ? s.queue[0]?.seat === seat : s.queue.some((q) => q.seat === seat);
}

/** Bu oyuncunun bu turdaki seçim görevi (seçimini yaptıysa ya da sırası yoksa null) */
export const pickTurnOf = (s: DuelState, seat: Seat): PickTurn | null => (s.phase === 'pick' ? s.queue.find((q) => q.seat === seat) || null : null);

/** Bu oyuncunun bu turda yaptığı seçim */
export const myPick = (s: DuelState, seat: Seat): Pick | null => (s.phase === 'pick' ? s.picks.find((p) => p.by === seat) || null : null);

/**
 * Seçim aşamasında `viewer` dışındaki oyuncuların seçimlerini gizler (çevrimiçi yayında kullanılır: rakip yalnızca
 * "seçti" bilgisini görür, değerini görmez). Diğer aşamalarda durum aynen döner.
 */
export function hidePicksFrom(s: DuelState, viewer: Seat): DuelState {
  if (s.phase !== 'pick' || !s.picks.some((p) => p.by !== viewer)) return s;
  return { ...s, picks: s.picks.map((p) => (p.by === viewer ? p : { ...p, value: '', hidden: true })) };
}

/** Gizlenmiş seçimler içeren bir durum geri yüklenirken o seçimleri yeniden yapılacak hale getirir. */
export function dropHiddenPicks(s: DuelState): DuelState {
  if (s.phase !== 'pick' || !s.picks.some((p) => p.hidden || !p.value)) return s;
  const picks = s.picks.filter((p) => !p.hidden && p.value);
  const queue = pickOrder(s.mode, s.round).filter((t) => !picks.some((p) => p.by === t.seat));
  return { ...s, picks, queue, rev: s.rev + 1 };
}

function endRound(s: DuelState, w: DuelWorld, winner: Seat | null, now: number, answer?: { id: string; name: string }): DuelState {
  const answers = w.answers(s.picks);
  const res: RoundResult = {
    round: s.round, picks: s.picks, winner, reason: winner === null ? 'timeout' : 'correct',
    answerId: answer?.id, answerName: answer?.name, answerCount: answers.length,
    examples: w.examples(answer ? answers.filter((id) => id !== answer.id) : answers, 5),
  };
  const scores: [number, number] = [...s.scores];
  if (winner !== null) scores[winner] += 1;
  const over = scores[0] >= TARGET_SCORE || scores[1] >= TARGET_SCORE || s.round >= MAX_ROUNDS;
  return {
    ...clearFreeze(s), scores, last: res, history: [...s.history, res], phase: 'result', deadline: now + RESULT_MS, rev: s.rev + 1,
    winner: over ? (scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1) : null,
  };
}

/** Oyun bitti mi? (son raunt sonucu gösterilirken de true döner) */
export const isDecided = (s: DuelState) => s.scores[0] >= TARGET_SCORE || s.scores[1] >= TARGET_SCORE || (s.phase !== 'pick' && s.phase !== 'guess' && s.round >= MAX_ROUNDS);

/* ------------------------------ İndirgeyici ------------------------------ */

export function reduce(s: DuelState, a: DuelAction, w: DuelWorld): DuelState {
  if (s.phase === 'over') return s;
  switch (a.type) {
    case 'pick': {
      if (!canPick(s, a.seat) || a.now > s.deadline) return s;
      const turn = s.queue.find((q) => q.seat === a.seat)!;
      // Gizli seçim: seçenekler rakibin seçimine göre daraltılmaz (daraltma rakibin seçimini ele verirdi)
      if (!w.options(turn.kind, []).includes(a.value)) return s;
      return applyPick(s, w, a.seat, a.value, false, a.now);
    }
    case 'guess': {
      if (s.phase !== 'guess' || a.now > s.deadline) return s;
      const answers = w.answers(s.picks);
      const verdict = w.judge(a.text, a.pickedId, answers);
      if (verdict.kind === 'empty') return s;
      const rec: GuessRec = { seat: a.seat, text: a.text.trim(), at: a.now, verdict };
      const next = { ...s, guesses: [...s.guesses, rec], rev: s.rev + 1 };
      if (verdict.kind === 'correct') return endRound(next, w, a.seat, a.now, { id: verdict.playerId, name: verdict.name });
      return next;
    }
    case 'freeze': {
      if (s.phase !== 'guess' || a.now > s.deadline || (a.seat !== 0 && a.seat !== 1) || !canFreeze(s, a.seat)) return s;
      return applyFreeze(s, a.seat, a.now);
    }
    case 'next': {
      if (s.phase !== 'result') return s;
      if (isDecided(s)) return { ...s, phase: 'over', rev: s.rev + 1 };
      return startRound(s, s.round + 1, a.now);
    }
    case 'tick': {
      if (a.now < s.deadline) return s;
      if (s.phase === 'pick') {
        // Süre doldu: sistem, henüz seçmeyen oyuncu(lar) adına rastgele seçer (sırayla seçimde yalnızca sıradaki).
        let cur = s;
        const pending = s.pickStyle === 'turns' ? s.queue.slice(0, 1) : s.queue.slice();
        for (const t of pending) {
          const v = autoValue(cur, w, t.kind);
          if (!v) return s;
          cur = applyPick({ ...cur, seed: v.seed }, w, t.seat, v.value, true, a.now);
        }
        return cur;
      }
      if (s.phase === 'guess') return endRound(s, w, null, a.now);
      if (s.phase === 'result') return reduce(s, { type: 'next', now: a.now }, w);
      return s;
    }
  }
}

/** Kalan süre (saniye, yukarı yuvarlanmış) */
export const secondsLeft = (s: DuelState, now: number) => Math.max(0, Math.ceil((s.deadline - now) / 1000));

/* ------------------------------ Çevrimiçi oyun için yardımcılar ------------------------------ */

/** Duraklatmadan sonra (rakip bağlantısı koptuğunda geçen süre kadar) geçerli aşamanın bitiş anını ileri kaydırır. */
export function shiftDeadline(s: DuelState, ms: number): DuelState {
  if (ms <= 0 || s.phase === 'over') return s;
  return { ...s, deadline: s.deadline + ms, frozenUntil: s.frozenUntil === undefined ? undefined : s.frozenUntil + ms, rev: s.rev + 1 };
}

/** Kaydedilmiş bir oyun geri yüklenirken geçerli aşamanın süresini baştan başlatır (donma biter, kullanılan jokerler sayılı kalır). */
export function restartTimer(s: DuelState, now: number): DuelState {
  if (s.phase === 'over') return s;
  if (s.phase === 'pick') s = dropHiddenPicks(s);
  const total = s.phase === 'pick' ? PICK_MS : s.phase === 'guess' ? GUESS_MS : RESULT_MS;
  return { ...s, deadline: now + total, frozenUntil: undefined, rev: s.rev + 1 };
}
