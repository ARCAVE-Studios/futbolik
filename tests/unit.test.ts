import { describe, it, expect, beforeEach } from 'vitest';

// Basit localStorage taklidi (node ortamı)
class MemStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } clear() { this.m.clear(); } }
(globalThis as any).localStorage = new MemStorage();

import { roundPoints, scoreRound, totals, pickQuestions } from '../src/lib/game';
import { DEFAULT_QUESTIONS, V1_IDS, V2_IDS, SEED_VERSION } from '../src/data/questions';
import { CATEGORIES, DIFFICULTIES, type Question } from '../src/types';
import { dailyQuestions, istanbulDateKey, msUntilNextDay, addDays, dayIndex } from '../src/lib/daily';
import { saveDaily, loadDaily, streakOf, playerDailyStats, type DailyRecord } from '../src/data/dailyStore';
import { loadQuestions, migrateBank } from '../src/data/repository';
import { shareText } from '../src/lib/share';
import { normalize } from '../src/data/importers';

const q = (answer: number): Question => ({ id: 'x', text: 't', answer, unit: 'gol', category: 'player', difficulty: 'easy', sourceName: 's', sourceUrl: 'https://a.b', validAsOf: 'v', explanation: '' });

describe('puanlama', () => {
  it('tam isabet 2, diğeri 0', () => { expect(roundPoints(0, 5)).toEqual([2, 0]); expect(roundPoints(3, 0)).toEqual([0, 2]); });
  it('ikisi de tam isabet: ikisine 2', () => { expect(roundPoints(0, 0)).toEqual([2, 2]); });
  it('en yakın yanlış tahmin 1', () => { expect(roundPoints(1, 4)).toEqual([1, 0]); expect(roundPoints(9, 2)).toEqual([0, 1]); });
  it('eşit uzaklık: puan yok', () => { expect(roundPoints(3, 3)).toEqual([0, 0]); });
  it('ondalık ve kayan nokta', () => {
    const r = scoreRound(1, q(7.69), 7.69, 7.7);
    expect(r.points).toEqual([2, 0]);
    const t = scoreRound(1, q(10), 9.9, 10.1); // ikisi de 0,1 uzak
    expect(t.points).toEqual([0, 0]); expect(t.winner).toBeNull();
  });
  it('iki yana eşit uzaklık (altında/üstünde)', () => { expect(scoreRound(1, q(100), 90, 110).points).toEqual([0, 0]); });
  it('toplamlar', () => {
    const rs = [scoreRound(1, q(10), 10, 10), scoreRound(2, q(10), 11, 13), scoreRound(3, q(10), 12, 8), scoreRound(4, q(10), 5, 10)];
    expect(totals(rs)).toEqual([2 + 1 + 0 + 0, 2 + 0 + 0 + 2]);
  });
  it('eski kayıtlar (points yok) eski kuralla toplanır', () => {
    const old = [{ ...scoreRound(1, q(10), 9, 12), points: undefined as any }];
    expect(totals(old)).toEqual([1, 0]);
  });
});

describe('soru bankası', () => {
  it('en az 150 soru, en az 100 yeni, mevcutlar korunmuş', () => {
    expect(DEFAULT_QUESTIONS.length).toBeGreaterThanOrEqual(150);
    expect(V2_IDS.length).toBeGreaterThanOrEqual(100);
    expect(V1_IDS.length).toBe(88);
    expect(SEED_VERSION).toBe(2);
  });
  it('benzersiz kimlik ve benzersiz soru metni', () => {
    expect(new Set(DEFAULT_QUESTIONS.map((x) => x.id)).size).toBe(DEFAULT_QUESTIONS.length);
    expect(new Set(DEFAULT_QUESTIONS.map((x) => x.text)).size).toBe(DEFAULT_QUESTIONS.length);
  });
  it('her soruda kaynak adı, https bağlantı, ölçüm tanımı, veri tarihi', () => {
    for (const x of DEFAULT_QUESTIONS) {
      expect(x.sourceName, x.id).toBeTruthy();
      expect(x.sourceUrl.startsWith('https://'), x.id).toBe(true);
      expect((x.measure || '').length, x.id).toBeGreaterThan(10);
      expect(x.validAsOf, x.id).toBeTruthy();
      expect(Number.isFinite(x.answer), x.id).toBe(true);
      expect(normalize(x as any, x.id).error, x.id).toBeUndefined();
    }
  });
  it('kategori ve zorluk dengesi', () => {
    for (const c of CATEGORIES) expect(DEFAULT_QUESTIONS.filter((x) => x.category === c).length, c).toBeGreaterThanOrEqual(30);
    for (const d of DIFFICULTIES) expect(DEFAULT_QUESTIONS.filter((x) => x.difficulty === d).length, d).toBeGreaterThanOrEqual(50);
  });
  it('klasik oyunda tekrar yok', () => {
    for (let i = 0; i < 50; i++) {
      const p = pickQuestions(DEFAULT_QUESTIONS, { names: ['a', 'b'], rounds: 15, categories: CATEGORIES, difficulties: DIFFICULTIES });
      expect(new Set(p.map((x) => x.id)).size).toBe(15);
    }
  });
  it('eski banka göçü: yeni sorular eklenir, silinenler geri gelmez, turnuva kategorisi taşınır', () => {
    const v1Bank = DEFAULT_QUESTIONS.filter((x) => V1_IDS.includes(x.id)).map((x) => ({ ...x, category: x.id.startsWith('l_') ? 'league' as const : x.category, measure: undefined }));
    const edited = v1Bank.map((x) => (x.id === 'p_klose' ? { ...x, text: 'Kullanıcı düzenledi' } : x)).filter((x) => x.id !== 't_figo');
    const out = migrateBank(edited, ['t_figo', 't2_havertz']);
    expect(out.find((x) => x.id === 't_figo')).toBeUndefined();
    expect(out.find((x) => x.id === 't2_havertz')).toBeUndefined();
    expect(out.find((x) => x.id === 'p_klose')!.text).toBe('Kullanıcı düzenledi');
    expect(out.find((x) => x.id === 'l_wc22_goals')!.category).toBe('tournament');
    expect(out.find((x) => x.id === 'l_pl2324_goals')!.category).toBe('league');
    expect(out.every((x) => x.measure)).toBe(true);
    expect(out.length).toBe(DEFAULT_QUESTIONS.length - 2);
  });
  it('localStorage üzerinden v1 → v2 yükleme', () => {
    localStorage.clear();
    localStorage.setItem('fsg.questions.v1', JSON.stringify({ seedVersion: 1, questions: DEFAULT_QUESTIONS.filter((x) => V1_IDS.includes(x.id)), deletedIds: [] }));
    expect(loadQuestions().length).toBe(DEFAULT_QUESTIONS.length);
  });
});

describe('günün meydan okuması', () => {
  it('İstanbul gün sınırı 21:00 UTC', () => {
    expect(istanbulDateKey(new Date('2026-12-08T20:59:59Z'))).toBe('2026-12-08');
    expect(istanbulDateKey(new Date('2026-12-08T21:00:00Z'))).toBe('2026-12-09');
    expect(istanbulDateKey(new Date('2026-06-30T21:30:00Z'))).toBe('2026-07-01'); // yaz aylarında da UTC+3
  });
  it('gece yarısına kalan süre', () => {
    expect(msUntilNextDay(new Date('2026-12-08T20:59:00Z'))).toBe(60000);
    expect(msUntilNextDay(new Date('2026-12-08T21:00:00Z'))).toBe(86400000);
  });
  it('aynı gün = aynı 5 soru (deterministik), her kategoriden bir', () => {
    const a = dailyQuestions('2026-12-08', DEFAULT_QUESTIONS).map((x) => x.id);
    const b = dailyQuestions('2026-12-08', [...DEFAULT_QUESTIONS].reverse()).map((x) => x.id);
    expect(a).toEqual(b);
    expect(a.length).toBe(5);
    const cats = dailyQuestions('2026-12-08', DEFAULT_QUESTIONS).map((x) => x.category);
    expect(new Set(cats).size).toBe(5);
  });
  it('farklı günler farklı sorular; bir kategori turunda tekrar yok', () => {
    expect(dailyQuestions('2026-12-08', DEFAULT_QUESTIONS)).not.toEqual(dailyQuestions('2026-12-09', DEFAULT_QUESTIONS));
    const minCat = Math.min(...CATEGORIES.map((c) => DEFAULT_QUESTIONS.filter((x) => x.category === c).length));
    // Her kategori için: aynı tur içindeki günlerde soru tekrar etmez.
    for (const c of CATEGORIES) {
      const n = DEFAULT_QUESTIONS.filter((x) => x.category === c).length;
      for (const from of ['2026-12-08', '2027-03-15', '2028-02-27']) {
        const ids = Array.from({ length: n }, (_, i) => dailyQuestions(addDays(from, i), DEFAULT_QUESTIONS).find((x) => x.category === c)!.id);
        expect(new Set(ids).size, c + from).toBe(n);
      }
      expect(dayIndex('2026-01-01')).toBe(0);
    }
    // Ardışık 30 gün içinde aynı soru iki kez gelmez
    const seen = new Set<string>(); let dup = 0;
    for (let i = 0; i < Math.min(30, minCat); i++) for (const x of dailyQuestions(addDays('2026-12-08', i), DEFAULT_QUESTIONS)) { if (seen.has(x.id)) dup++; seen.add(x.id); }
    expect(dup).toBe(0);
  });
  it('seri ve oyuncu istatistikleri', () => {
    localStorage.clear();
    const rec = (date: string, names: [string, string], scores: [number, number]): DailyRecord => ({ date, names, scores, winner: scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1, marks: [[2, 0]], completedAt: '' });
    saveDaily(rec('2026-12-06', ['Ali', 'Veli'], [5, 3]));
    saveDaily(rec('2026-12-07', ['Ali', 'Veli'], [4, 2]));
    saveDaily(rec('2026-12-08', ['ali', 'Ayşe'], [1, 6]));
    saveDaily(rec('2026-12-08', ['Ali', 'Veli'], [9, 0])); // aynı gün ikinci kayıt yok sayılır
    const all = loadDaily();
    expect(all.length).toBe(3);
    expect(streakOf(all.map((r) => r.date), '2026-12-08')).toEqual({ current: 3, best: 3 });
    expect(streakOf(all.map((r) => r.date), '2026-12-09').current).toBe(3); // bugün oynanmadıysa seri sürer
    expect(streakOf(all.map((r) => r.date), '2026-12-10').current).toBe(0);
    const st = playerDailyStats(all, '2026-12-08');
    const ali = st.find((p) => p.name.toLocaleLowerCase('tr') === 'ali')!;
    expect(ali.played).toBe(3); expect(ali.wins).toBe(2); expect(ali.winStreak).toBe(0); expect(ali.bestWinStreak).toBe(2); expect(ali.playStreak).toBe(3);
  });
  it('paylaşım metni cevap ve soru içermez', () => {
    const qs = dailyQuestions('2026-12-08', DEFAULT_QUESTIONS);
    const r: DailyRecord = { date: '2026-12-08', names: ['Ali', 'Veli'], scores: [5, 3], winner: 0, marks: [[2, 0], [1, 0], [0, 1], [2, 2], [0, 0]], completedAt: '' };
    const t = shareText(r);
    expect(t).toContain('Ali'); expect(t).toContain('Veli'); expect(t).toContain('5 - 3');
    for (const x of qs) { expect(t).not.toContain(x.text); expect(t).not.toContain(x.unit + ' '); }
    expect(t.split('\n').slice(1).join('\n')).not.toMatch(/\d{2,}/); // tarih satırı dışında cevap olabilecek sayı yok
  });
});
