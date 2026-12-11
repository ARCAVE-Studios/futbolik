import { describe, it, expect } from 'vitest';
import {
  buildClues, applyGuess, skip, newRound, pointsFor, squares, dailyShareText, dailyPlayer, dailyNumber, pickGame, gameShareText, summarize, roundSummary,
  GAME_SIZE, MAX_CLUES, MIN_CLUES, type CareerPlayer,
} from '../src/lib/career';
import { CAREER_PLAYERS, CAREER_COUNTS } from '../src/data/careerPath';
import { getPool } from '../src/data/players/pool';
import { judgeGuess } from '../src/lib/mysteryGuess';
import { dailyStats } from '../src/data/careerStore';
import { addDays } from '../src/lib/daily';

const st = (club: string, fame: number, order: number, years = '', loan = false) => ({ club, key: club, years, loan, fame, order });

describe('ipucu sırası', () => {
  it('az tanınan kulüp önce, en tanınan en son; eşitlikte kariyer sırası', () => {
    const c = buildClues([st('Big', 200, 0), st('Small', 10, 1), st('Mid', 50, 2), st('Small2', 10, 3)]);
    expect(c.map((x) => x.club)).toEqual(['Small', 'Small2', 'Mid', 'Big']);
  });
  it('aynı kulübün dönemleri birleşir; kiralık yalnızca hepsi kiralıksa', () => {
    const c = buildClues([st('A', 5, 0, '2000–2003'), st('B', 9, 1, '2003–2009'), st('A', 5, 2, '2014', true)]);
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ club: 'A', years: '2000–2003, 2014', loan: false });
  });
  it(`${MAX_CLUES}'den fazla kulüpte en ünlü kulüp yine son ipucu`, () => {
    const c = buildClues(Array.from({ length: 12 }, (_, i) => st(`K${i}`, i * 10, i)));
    expect(c).toHaveLength(MAX_CLUES);
    expect(c[c.length - 1].club).toBe('K11');
    expect(c[0].club).toBe('K0');
  });
});

describe('raund kuralları ve puan', () => {
  const p: CareerPlayer = { qid: 'Q1', name: 'X', wiki: 'X', level: 'easy', clues: buildClues([st('a', 1, 0), st('b', 2, 1), st('c', 3, 2), st('d', 4, 3)]) };
  it('puanlar 5-4-3-2-1', () => { expect([0, 1, 2, 3, 4, 7].map(pointsFor)).toEqual([5, 4, 3, 2, 1, 1]); });
  it('yanlış → sonraki kulüp; doğru → puan', () => {
    let r = newRound(p);
    r = applyGuess(r, 'Y', false);
    r = skip(r);
    expect(r.clue).toBe(2);
    r = applyGuess(r, 'X', true);
    expect(r).toMatchObject({ status: 'won', foundAt: 2, points: 3 });
    expect(squares(r)).toBe('🟥⬛🟩⬜');
    expect(dailyShareText(r, '2026-12-12')).toContain('Kariyer Yolu #3: 3/4 ipucunda bildim!');
  });
  it('son kulüpten sonra kaybedilir', () => {
    let r = newRound(p);
    for (let i = 0; i < 4; i++) r = skip(r);
    expect(r).toMatchObject({ status: 'lost', foundAt: null, points: 0 });
    expect(dailyShareText(r, '2026-12-10')).toContain('X/4');
  });
  it('oyun özeti ve paylaşım', () => {
    const r = applyGuess(newRound(p), 'X', true);
    const rs = [roundSummary(r, 'X'), roundSummary(skip(skip(skip(skip(newRound(p))))), 'X')];
    expect(summarize(rs)).toMatchObject({ total: 5, max: 10, correct: 1 });
    expect(gameShareText(rs, 'Kolay')).toContain('5/10 puan');
  });
});

describe('veri', () => {
  const pool = getPool();
  it('yüzlerce futbolcu, hepsi havuzda, en az 4 kulüp', () => {
    expect(CAREER_PLAYERS.length).toBeGreaterThan(500);
    for (const p of CAREER_PLAYERS) {
      expect(pool.byId.has(p.qid)).toBe(true);
      expect(p.clues.length).toBeGreaterThanOrEqual(MIN_CLUES);
      for (let i = 1; i < p.clues.length; i++) expect(p.clues[i].fame).toBeGreaterThanOrEqual(p.clues[i - 1].fame);
    }
    expect(CAREER_COUNTS.easy).toBeGreaterThanOrEqual(GAME_SIZE);
    expect(CAREER_COUNTS.hard).toBeGreaterThanOrEqual(GAME_SIZE);
  });
  it('Kaká: Wikipedia bilgi kutusundan (Milan var, Inter yok), en ünlü kulüp son', () => {
    const k = CAREER_PLAYERS.find((p) => p.qid === 'Q531814')!;
    expect(k).toBeTruthy();
    const names = k.clues.map((c) => c.club);
    expect(names.some((n) => /Milan/.test(n))).toBe(true);
    expect(names.some((n) => /^Inter/.test(n))).toBe(false);
    expect(['Real Madrid', 'Milan', 'AC Milan']).toContain(names[names.length - 1]);
  });
  it('cevap havuz araması ile değerlendirilir', () => {
    const k = CAREER_PLAYERS.find((p) => p.qid === 'Q531814')!;
    expect(judgeGuess('kaka', { qid: k.qid, name: k.name, aliases: [] }, pool).kind).toBe('correct');
    expect(judgeGuess('Lionel Messi', { qid: k.qid, name: k.name, aliases: [] }, pool).kind).toBe('wrong');
  });
  it('günün futbolcusu: herkese aynı, ardışık günlerde farklı, zor seviye yok', () => {
    const a = dailyPlayer('2026-12-10', CAREER_PLAYERS);
    expect(dailyPlayer('2026-12-10', CAREER_PLAYERS).qid).toBe(a.qid);
    expect(dailyNumber('2026-12-10')).toBe(1);
    const seen = new Set(Array.from({ length: 60 }, (_, i) => dailyPlayer(addDays('2026-12-10', i), CAREER_PLAYERS).qid));
    expect(seen.size).toBe(60);
    expect(a.level).not.toBe('hard');
  });
  it('10 futbolculuk oyun: tekrar yok, karışıkta 3/4/3', () => {
    const g = pickGame(CAREER_PLAYERS, 'mixed', []);
    expect(g).toHaveLength(GAME_SIZE);
    expect(new Set(g.map((p) => p.qid)).size).toBe(GAME_SIZE);
    expect(g.filter((p) => p.level === 'medium')).toHaveLength(4);
  });
});

describe('günlük istatistik', () => {
  it('seri dünden geriye sayılır', () => {
    const rec = (date: string, foundAt: number | null) => ({ date, qid: 'Q', foundAt, total: 5, marks: [], at: '' });
    const s = dailyStats([rec('2026-12-11', 1), rec('2026-12-10', 0), rec('2026-12-09', null)], '2026-12-12', (k) => addDays(k, -1));
    expect(s).toMatchObject({ played: 3, won: 2, streak: 2 });
  });
});
