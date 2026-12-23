import { describe, it, expect } from 'vitest';
import { getPool } from '../src/data/players/pool';
import { PoolWorld } from '../src/lib/duel/world';
import { ALL_TEAMS } from '../src/data/leagues';
import { XoxWorld, type XoxCat } from '../src/lib/xox';
import {
  BOMBA_BANK_MS, BOMBA_INC_MS, BOMBA_TARGET, MIN_KNOWN, BombaWorld, answer, critKey, critKind, critText, generateCrit, isMatchOver, matchWinner, mulberry32,
  newMatch, nextRound, sampleAnswers, tick, timeLeft, whyWrong, type BombaCrit, type BombaMatch, type Seat,
} from '../src/lib/bomba';

const pool = getPool();
const w = new BombaWorld(new XoxWorld(new PoolWorld(pool)));
const team = (name: string): XoxCat => ({ kind: 'team', id: ALL_TEAMS.find((t) => t.name === name)!.id });
const qid = (name: string) => pool.players.filter((p) => p.name === name).sort((a, b) => b.popularity - a.popularity)[0].id;
const other = (s: Seat): Seat => (s === 0 ? 1 : 0);

/** Elle seçilmiş kriter: Hem Milan hem Real Madrid */
const MILAN_REAL: BombaCrit = { a: team('Milan'), b: team('Real Madrid') };
const start = (crit = MILAN_REAL, starter: Seat = 0): BombaMatch => newMatch(w, { names: ['A', 'B'] }, crit, 0, starter);
const say = (m: BombaMatch, name: string, now: number) => answer(m, w, name, qid(name), now);

describe('Saatli Bomba kriterleri', () => {
  it('kriterin cevapları veri tabanından gelir (Milan + Real Madrid)', () => {
    const ids = w.answers(MILAN_REAL);
    for (const n of ['Kaká', 'Clarence Seedorf', 'Ronaldo', 'David Beckham', 'Luka Modrić']) expect(ids).toContain(qid(n));
    expect(ids).not.toContain(qid('Lionel Messi'));
    expect(w.fits(qid('Kaká'), MILAN_REAL)).toBe(true);
    expect(critText(MILAN_REAL)).toBe('Hem Milan hem Real Madrid formasını giymiş futbolcular');
  });

  it('üretilen kriterler kolay: hepsinde en az MIN_KNOWN tanınmış cevap, türler karışık, Türkçe cümle', () => {
    const rng = mulberry32(42);
    const kinds = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const c = generateCrit(w, rng);
      expect(w.playable(c)).toBe(true);
      expect(w.known(c)).toBeGreaterThanOrEqual(MIN_KNOWN);
      expect(w.answers(c).length).toBeGreaterThanOrEqual(MIN_KNOWN);
      expect(critText(c)).toMatch(/futbolcular$|kaleciler$|oyuncuları$|forvetler$/);
      kinds.add(critKind(c));
    }
    expect(kinds.size).toBeGreaterThanOrEqual(5);
    // 2. revize: en zor tür (milliyet + kulüp) artık gelmez, eşik 30 tanınmış cevap
    expect(kinds.has('TN')).toBe(false);
    expect(MIN_KNOWN).toBe(30);
  });

  it('anlamsız ya da aşırı kolay kriterler seçilmez', () => {
    expect(w.playable({ a: team('Galatasaray'), b: { kind: 'nation', name: 'Türkiye' } })).toBe(false);
    expect(w.playable({ a: team('Milan'), b: team('Milan') })).toBe(false);
    expect(w.playable({ a: { kind: 'trophy', id: 'wc' }, b: null })).toBe(false);
    expect(w.playable({ a: { kind: 'trophy', id: 'bdo' }, b: null })).toBe(true);
  });

  it('aynı maçta aynı kriter tekrar gelmez', () => {
    const rng = mulberry32(5);
    const seen: string[] = [];
    for (let i = 0; i < 25; i++) {
      const c = generateCrit(w, rng, seen);
      expect(seen).not.toContain(critKey(c));
      seen.push(critKey(c));
    }
    expect(critKey({ a: team('Milan'), b: team('Inter') })).toBe(critKey({ a: team('Inter'), b: team('Milan') }));
  });
});

describe('Saatli Bomba oyunu', () => {
  it('doğru cevap süreyi durdurur, kalan süreye artırım ekler ve bombayı rakibe geçirir', () => {
    expect(BOMBA_BANK_MS).toBe(30_000);
    expect(BOMBA_INC_MS).toBe(3_000);
    let m = start();
    expect(m.round.deadline).toBe(BOMBA_BANK_MS);
    const r = say(m, 'Kaká', 4000);
    expect(r.fb).toMatchObject({ kind: 'correct', seat: 0 });
    m = r.match;
    expect(m.round.turn).toBe(1);
    // A 4 sn harcadı, +3 sn artırım: 30 - 4 + 3 = 29 sn
    expect(m.round.bank).toEqual([29_000, BOMBA_BANK_MS]);
    expect(m.round.deadline).toBe(4000 + BOMBA_BANK_MS);
    expect(timeLeft(m.round, 0, 9000)).toBe(29_000);
    expect(timeLeft(m.round, 1, 9000)).toBe(BOMBA_BANK_MS - 5000);
    // B 6 sn düşünür (30 - 6 + 3 = 27), sonra A kalan 29 sn ile devam eder
    m = say(m, 'David Beckham', 10_000).match;
    expect(m.round.turn).toBe(0);
    expect(m.round.bank).toEqual([29_000, 27_000]);
    expect(m.round.deadline).toBe(39_000);
    expect(m.round.chain.map((c) => c.seat)).toEqual([0, 1]);
  });

  it('hızlı cevap veren süre biriktirir: süre başlangıcı aşabilir', () => {
    let m = start();
    m = say(m, 'Kaká', 1000).match; // A: 30 - 1 + 3 = 32
    m = say(m, 'David Beckham', 2000).match; // B: 30 - 1 + 3 = 32
    m = say(m, 'Clarence Seedorf', 3000).match; // A: 32 - 1 + 3 = 34
    expect(m.round.bank).toEqual([34_000, 32_000]);
    expect(timeLeft(m.round, 1, 3000)).toBe(32_000);
    expect(m.round.deadline).toBe(35_000);
  });

  it('süresi biten oyuncuda bomba patlar, rakibi puan alır', () => {
    let m = start(MILAN_REAL, 1);
    expect(tick(m, BOMBA_BANK_MS - 1)).toBe(m);
    m = tick(m, BOMBA_BANK_MS);
    expect(m.round.boom).toMatchObject({ seat: 1, reason: 'timeout' });
    expect(m.score).toEqual([1, 0]);
    expect(m.round.deadline).toBeNull();
    // Patladıktan sonra cevap kabul edilmez
    expect(say(m, 'Kaká', BOMBA_BANK_MS + 1).fb.kind).toBe('invalid');
  });

  it('yanlış cevapta bomba patlar; açıklama kriterin hangi parçasına uyduğunu söyler', () => {
    const r = say(start(), 'Lionel Messi', 1000);
    expect(r.fb).toMatchObject({ kind: 'wrong', seat: 0, name: 'Lionel Messi' });
    expect(r.match.round.boom).toMatchObject({ seat: 0, reason: 'wrong', playerId: qid('Lionel Messi') });
    expect(r.match.score).toEqual([0, 1]);
    const why = whyWrong(w, MILAN_REAL, qid('Andrea Pirlo'));
    expect(why).toEqual([{ label: 'Milan formasını giymiş', ok: true }, { label: 'Real Madrid formasını giymiş', ok: false }]);
    // Veri tabanında olmayan ad da yanlış sayılır
    const u = answer(start(), w, 'Qwxzy Plmnb', null, 1000);
    expect(u.fb).toMatchObject({ kind: 'wrong', unknown: true });
  });

  it('aynı raundda söylenmiş futbolcu ve belirsiz ad bombayı patlatmaz, süre akmaya devam eder', () => {
    let m = say(start(), 'Kaká', 1000).match;
    m = say(m, 'David Beckham', 2000).match;
    const again = say(m, 'Kaká', 3000);
    expect(again.fb).toMatchObject({ kind: 'used', seat: 0 });
    expect(again.match).toBe(m);
    expect(m.round.boom).toBeNull();
  });

  it('ilk 3 puana ulaşan kazanır; her raundda yeni kriter ve başlayan değişir', () => {
    let m = start();
    const rng = mulberry32(11);
    for (let i = 0; i < BOMBA_TARGET; i++) {
      const loser = m.round.turn;
      m = tick(m, (m.round.deadline ?? 0));
      expect(m.round.boom?.seat).toBe(loser);
      if (isMatchOver(m)) break;
      const prevStarter = m.round.starter;
      m = nextRound(m, w, generateCrit(w, rng, m.seen), i * 100_000 + 50_000);
      expect(m.round.starter).toBe(other(prevStarter));
      expect(new Set(m.seen).size).toBe(m.seen.length);
    }
    expect(m.score[0] + m.score[1]).toBe(BOMBA_TARGET);
    expect(isMatchOver(m)).toBe(matchWinner(m) !== null);
  });

  it('raund sonu örnek cevaplarında söylenenler yer almaz', () => {
    let m = say(start(), 'Kaká', 1000).match;
    m = tick(m, 100_000);
    const s = sampleAnswers(w, m.round, 50);
    expect(s).not.toContain('Kaká');
    expect(s.length).toBeGreaterThan(5);
  });
});
