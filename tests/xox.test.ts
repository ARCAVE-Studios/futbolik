import { describe, it, expect } from 'vitest';
import { getPool } from '../src/data/players/pool';
import { PoolWorld } from '../src/lib/duel/world';
import { ALL_TEAMS } from '../src/data/leagues';
import {
  LINES, STUCK_TURNS, XoxWorld, answer, catKey, cellOk, generateBoard, isMatchOver, matchWinner, mulberry32, newMatch, nextGame, pass, tick,
  type XoxBoard, type XoxCat, type XoxSettings,
} from '../src/lib/xox';

const pool = getPool();
const w = new XoxWorld(new PoolWorld(pool));
const team = (name: string): XoxCat => ({ kind: 'team', id: ALL_TEAMS.find((t) => t.name === name)!.id });
const S: XoxSettings = { names: ['A', 'B'], difficulty: 'easy', turnSec: 30, target: 2 };
const qid = (name: string) => pool.players.filter((p) => p.name === name).sort((a, b) => b.popularity - a.popularity)[0].id;

/** Elle kurulmuş tahta: satırlar Barcelona/Real Madrid/Juventus, sütunlar Dünya Kupası/Arjantin/Kaleci */
function fixedBoard(): XoxBoard {
  const rows = [team('Barcelona'), team('Real Madrid'), team('Juventus')];
  const cols: XoxCat[] = [{ kind: 'trophy', id: 'wc' }, { kind: 'nation', name: 'Arjantin' }, { kind: 'pos', g: 'K' }];
  const answers: string[][] = [];
  for (const r of rows) for (const c of cols) answers.push(w.answers(r, c));
  return { kind: 'attrs', difficulty: 'easy', rows, cols, answers };
}

describe('X-O-X zorluk havuzları', () => {
  it('az bilinen / alt lig kulüpleri hiçbir seviyede çıkmaz; seviyeler iç içe', () => {
    const name = (id: string) => ALL_TEAMS.find((t) => t.id === id)!.name;
    const hard = w.teamTier('hard').map(name);
    for (const n of ['Elversberg', 'Telstar', 'Kocaelispor', 'Samsunspor', 'Cambuur']) expect(hard).not.toContain(n);
    const normal = w.teamTier('normal').map(name);
    for (const n of ['Hull City', 'Anderlecht', 'Bologna']) expect(normal).not.toContain(n);
    expect(w.teamTier('easy').length).toBeLessThan(normal.length);
    expect(normal.length).toBeLessThan(hard.length);
    for (const id of w.teamTier('easy')) expect(w.teamTier('normal')).toContain(id);
  });
});

describe('X-O-X kategorileri', () => {
  it('kupa listeleri havuza bağlı ve bilinen kazananları içeriyor', () => {
    const has = (id: 'wc' | 'ucl' | 'uel' | 'euro' | 'copa' | 'bdo', name: string) => w.fits(qid(name), { kind: 'trophy', id });
    expect(has('wc', 'Lionel Messi')).toBe(true);
    expect(has('bdo', 'Lionel Messi')).toBe(true);
    expect(has('ucl', 'Cristiano Ronaldo')).toBe(true);
    expect(has('euro', 'Cristiano Ronaldo')).toBe(true);
    expect(has('wc', 'Cristiano Ronaldo')).toBe(false);
    expect(has('copa', 'Lionel Messi')).toBe(true);
    expect(has('ucl', 'Zlatan Ibrahimović')).toBe(false);
    for (const id of ['wc', 'ucl', 'uel', 'euro', 'copa', 'bdo'] as const) expect(w.set({ kind: 'trophy', id }).size).toBeGreaterThan(40);
  });
  it('mevki: oyuncunun mevkilerinden herhangi biri sayılır', () => {
    expect(w.fits(qid('Lionel Messi'), { kind: 'pos', g: 'F' })).toBe(true);
    expect(w.fits(qid('Gianluigi Buffon'), { kind: 'pos', g: 'K' })).toBe(true);
    expect(w.fits(qid('Lionel Messi'), { kind: 'pos', g: 'K' })).toBe(false);
  });
  it('kulüp × kulüp kesişimi düello kuralıyla aynı', () => {
    const ids = w.answers(team('Barcelona'), team('Real Madrid'));
    expect(ids).toContain(qid('Luís Figo'));
    expect(ids).not.toContain(qid('Lionel Messi'));
  });
});

describe('tahta üretimi', () => {
  it('her zorlukta ve her türde geçerli tahta kurar; her karede yeterli cevap var, başlık tekrarı yok', () => {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      for (const kind of ['teams', 'mixed', 'attrs'] as const) {
        for (let seed = 1; seed <= 6; seed++) {
          const b = generateBoard(w, d, mulberry32(seed * 31 + d.length), kind);
          expect(b.rows.every((r) => r.kind === 'team')).toBe(true);
          const keys = [...b.rows, ...b.cols].map(catKey);
          expect(new Set(keys).size).toBe(6);
          if (b.kind === 'teams') expect(b.cols.every((c) => c.kind === 'team')).toBe(true);
          if (b.kind === 'attrs') expect(b.cols.every((c) => c.kind !== 'team')).toBe(true);
          expect(b.cols.filter((c) => c.kind === 'pos').length).toBeLessThanOrEqual(1);
          b.answers.forEach((ids, i) => {
            expect(cellOk(w, ids, d), `${d} ${kind} ${seed} kare ${i}`).toBe(true);
            const r = b.rows[Math.floor(i / 3)], c = b.cols[i % 3];
            for (const id of ids.slice(0, 5)) { expect(w.fits(id, r)).toBe(true); expect(w.fits(id, c)).toBe(true); }
          });
        }
      }
    }
  });
  it('aynı tohumla aynı tahta', () => {
    const a = generateBoard(w, 'normal', mulberry32(42));
    const b = generateBoard(w, 'normal', mulberry32(42));
    expect(a.rows.map(catKey)).toEqual(b.rows.map(catKey));
    expect(a.cols.map(catKey)).toEqual(b.cols.map(catKey));
  });
});

describe('oyun akışı', () => {
  it('doğru cevap kareyi alır, sıra geçer; yanlış cevapta kare boş kalır ve sıra geçer', () => {
    let m = newMatch(S, fixedBoard(), 0, 0);
    // Barcelona × Dünya Kupası: Messi doğru
    let r = answer(m, w, 0, 'Messi', null, 1000);
    expect(r.fb.kind).toBe('correct');
    m = r.match;
    expect(m.game.cells[0]).toEqual({ seat: 0, playerId: qid('Lionel Messi') });
    expect(m.game.turn).toBe(1);
    expect(m.game.deadline).toBe(1000 + 30000);
    // Real Madrid × Kaleci: Messi yanlış, açıklamalı
    r = answer(m, w, 5, 'Lionel Messi', null, 2000);
    expect(r.fb).toMatchObject({ kind: 'wrong', fitsRow: false, fitsCol: false });
    m = r.match;
    expect(m.game.cells[5]).toBeNull();
    expect(m.game.turn).toBe(0);
  });
  it('kullanılmış futbolcu ve belirsiz ad sırayı geçirmez', () => {
    let m = newMatch(S, fixedBoard(), 0, 0);
    m = answer(m, w, 1, 'Lionel Messi', null, 0).match; // Barcelona × Arjantin
    const before = m.game.turn;
    const r = answer(m, w, 0, 'Lionel Messi', null, 0); // Barcelona × Dünya Kupası: doğru ama kullanıldı
    expect(r.fb.kind).toBe('used');
    expect(r.match).toBe(m);
    expect(r.match.game.turn).toBe(before);
    // Dolu kareye cevap verilemez
    expect(answer(m, w, 1, 'Maradona', null, 0).fb.kind).toBe('invalid');
  });
  it('listeden seçilen oyuncu kimliğiyle değerlendirilir', () => {
    const m = newMatch(S, fixedBoard(), 0, 0);
    const r = answer(m, w, 8, 'buffon', qid('Gianluigi Buffon'), 0); // Juventus × Kaleci
    expect(r.fb.kind).toBe('correct');
  });
  it('üçlü dizilen kazanır; maç hedef galibiyete ulaşınca biter, sonraki oyunu öbür oyuncu başlatır', () => {
    const b = fixedBoard();
    let m = newMatch({ ...S, target: 2 }, b, 0, 0);
    // X: 0,4,8 köşegeni; O: 1,2 — doğrudan havuzdan cevapları kullan
    const pick = (cell: number) => b.answers[cell].find((id) => !m.game.cells.some((c) => c?.playerId === id))!;
    for (const cell of [0, 1, 4, 2, 8]) m = answer(m, w, cell, 'x', pick(cell), 0).match;
    expect(m.game.result).toMatchObject({ winner: 0, line: [0, 4, 8], reason: 'line' });
    expect(m.score).toEqual([1, 0]);
    expect(isMatchOver(m)).toBe(false);
    m = nextGame(m, fixedBoard(), 0);
    expect(m.game.starter).toBe(1);
    expect(m.game.turn).toBe(1);
    expect(m.number).toBe(2);
    // O kazansın: 3,4,5 satırı
    for (const cell of [3, 0, 4, 1, 5]) m = answer(m, w, cell, 'x', pick(cell), 0).match;
    expect(m.game.result?.winner).toBe(1);
    expect(m.score).toEqual([1, 1]);
    expect(matchWinner(m)).toBeNull();
  });
  it('süre dolunca ve pas geçince sıra geçer; üst üste işaretsiz hamlelerde berabere biter', () => {
    let m = newMatch(S, fixedBoard(), 0, 0);
    expect(tick(m, 29999)).toBe(m);
    m = tick(m, 30000);
    expect(m.game.turn).toBe(1);
    expect(m.game.moves.at(-1)?.kind).toBe('timeout');
    for (let i = 1; i < STUCK_TURNS; i++) m = pass(m, 0);
    expect(m.game.result).toMatchObject({ winner: null, reason: 'stuck' });
    expect(m.draws).toBe(1);
  });
  it('süresiz oyunda süre yok', () => {
    const m = newMatch({ ...S, turnSec: 0 }, fixedBoard(), 0, 0);
    expect(m.game.deadline).toBeNull();
    expect(tick(m, 1e12)).toBe(m);
  });
  it('8 kazanma çizgisi', () => {
    expect(LINES).toHaveLength(8);
  });
});
