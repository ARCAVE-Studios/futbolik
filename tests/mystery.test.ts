import { describe, it, expect, beforeEach } from 'vitest';
class MemStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } clear() { this.m.clear(); } }
(globalThis as any).localStorage = new MemStorage();

import { MYSTERY_PLAYERS, MYSTERY_BY_ID } from '../src/data/mystery';
import {
  advance, applyGuess, buildNameIndex, matchGuess, newRound, normName, pickGame, pointsFor, roundSummary, shareText, suggest, summarize, GAME_SIZE, MAX_SCORE,
} from '../src/lib/mystery';
import { buildMysteryBoard, localProfiles, markSeen, loadMystery, recordMystery, type MysteryGameRec } from '../src/data/mysteryStore';
import { parseMysteryRow } from '../src/lib/mysteryOnline';

function seeded(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
const IDX = buildNameIndex(MYSTERY_PLAYERS);
const who = (s: string) => matchGuess(s, IDX, MYSTERY_BY_ID);

describe('soru bankası', () => {
  it('en az 100 futbolcu, benzersiz kimlik ve ad, her zorlukta en az 10 oyunluk havuz', () => {
    expect(MYSTERY_PLAYERS.length).toBeGreaterThanOrEqual(100);
    expect(new Set(MYSTERY_PLAYERS.map((p) => p.id)).size).toBe(MYSTERY_PLAYERS.length);
    expect(new Set(MYSTERY_PLAYERS.map((p) => normName(p.name))).size).toBe(MYSTERY_PLAYERS.length);
    for (const d of ['easy', 'medium', 'hard'] as const) expect(MYSTERY_PLAYERS.filter((p) => p.difficulty === d).length).toBeGreaterThanOrEqual(GAME_SIZE);
  });
  it('her futbolcuda 4 dolu ipucu, kaynak bağlantısı, geçerlilik tarihi ve doğrulama ifadeleri var', () => {
    for (const p of MYSTERY_PLAYERS) {
      expect(p.clues).toHaveLength(4);
      for (const c of p.clues) {
        expect(c.text.length).toBeGreaterThan(10);
        expect(c.source.url).toMatch(/^https:\/\/en\.wikipedia\.org\/wiki\//);
        expect(c.v && c.v.length).toBeTruthy();
      }
      expect(p.sources.some((s) => s.url.startsWith('https://www.wikidata.org/wiki/Q'))).toBe(true);
      expect(p.sources.some((s) => /transfermarkt\.com\.tr\/[a-z0-9-]+\/profil\/spieler\/\d+$/.test(s.url))).toBe(true);
      expect(p.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
  it('ipuçları futbolcunun adını ya da kendine özgü soyadını ele vermez', () => {
    const leaks: string[] = [];
    for (const p of MYSTERY_PLAYERS) {
      const words = new Set<string>();
      for (const nm of [p.name, ...p.aliases.filter((a) => a.split(' ').length <= 2)]) for (const w of normName(nm).split(' ')) if (w.length >= 4 && !['brezilyali', 'super'].includes(w)) words.add(w);
      for (const c of p.clues) {
        const toks = normName(c.text).split(' ');
        for (const w of words) if (toks.some((t) => t === w || (t.startsWith(w) && t.length - w.length <= 4))) leaks.push(`${p.id}: ${w} ← ${c.text}`);
      }
    }
    expect(leaks).toEqual([]);
  });
  it('aynı futbolcuda aynı ipucu metni tekrar etmez', () => {
    for (const p of MYSTERY_PLAYERS) expect(new Set(p.clues.map((c) => c.text)).size).toBe(4);
  });
});

describe('puanlama ve tahmin hakkı', () => {
  it('1. ipucu 4, 2. 3, 3. 2, 4. 1 puan', () => {
    expect([0, 1, 2, 3].map(pointsFor)).toEqual([4, 3, 2, 1]);
    for (let k = 0; k < 4; k++) {
      let r = newRound('messi');
      for (let i = 0; i < k; i++) r = advance(r);
      r = applyGuess(r, 'Lionel Messi', true);
      expect(r.status).toBe('won');
      expect(r.points).toBe(4 - k);
      expect(r.foundAt).toBe(k);
    }
  });
  it('her seviyede tek tahmin; yanlış tahmin sonraki ipucunu açar ve aynı seviyede tekrar tahmin yapılamaz', () => {
    let r = newRound('messi');
    const before = r;
    r = applyGuess(r, 'Neymar', false);
    expect(r.clue).toBe(1);
    expect(r.usedAtLevel).toBe(false); // yeni seviyede hak var
    expect(before.clue).toBe(0);
    // Aynı seviyede hak kullanılmışsa ikinci tahmin yok sayılır
    const used = { ...r, usedAtLevel: true };
    expect(applyGuess(used, 'Lionel Messi', true)).toBe(used);
  });
  it('tahmin etmeden yeni ipucu açılabilir; 4. ipucundan sonra tur kaybedilir ve 0 puan', () => {
    let r = newRound('messi');
    r = advance(r); r = advance(r); r = advance(r);
    expect(r.clue).toBe(3);
    expect(r.status).toBe('playing');
    r = applyGuess(r, 'Neymar', false);
    expect(r.status).toBe('lost');
    expect(r.points).toBe(0);
    expect(applyGuess(r, 'Lionel Messi', true)).toBe(r);
  });
  it('oyun sonu özeti doğru hesaplanır', () => {
    const rounds = [
      roundSummary(applyGuess(newRound('a'), 'x', true), 'A'), // 4
      roundSummary(applyGuess(applyGuess(newRound('b'), 'y', false), 'x', true), 'B'), // 3, 1 yanlış
      roundSummary(advance(advance(advance(advance(newRound('c'))))), 'C'), // 0, 4 atlama
      roundSummary(applyGuess(advance(advance(newRound('d'))), 'x', true), 'D'), // 2
    ];
    const s = summarize(rounds);
    expect(s.total).toBe(9);
    expect(s.max).toBe(16);
    expect(s.correct).toBe(3);
    expect(s.notFound).toBe(1);
    expect(s.wrongGuesses).toBe(1);
    expect(s.avgClue).toBeCloseTo((1 + 2 + 3) / 3);
    expect(s.best).toEqual({ names: ['A'], clue: 1 });
    expect(shareText({ ...s, correct: 8, total: 29, max: MAX_SCORE }, 'Karışık')).toContain('8/10 FUTBOLCUYU BİLDİM!\nTOPLAM PUAN: 29/40');
  });
});

describe('isim eşleştirme', () => {
  it('Türkçe karakter ve aksan duyarsız', () => {
    expect(who('caglar soyuncu')).toEqual({ kind: 'player', id: 'caglar' });
    expect(who('HAKAN ÇALHANOĞLU')).toEqual({ kind: 'player', id: 'calhanoglu' });
    expect(who('kylian mbappe')).toEqual({ kind: 'player', id: 'mbappe' });
    expect(who('İbrahimoviç')).toEqual({ kind: 'player', id: 'zlatan' });
    expect(who("n'golo kante")).toEqual({ kind: 'player', id: 'kante' });
  });
  it('tek kişiye ait kısa ad kabul edilir; birden çok kişiye uyan ad belirsiz sayılır (hak harcanmaz)', () => {
    expect(who('Messi')).toEqual({ kind: 'player', id: 'messi' });
    expect(who('Cristiano')).toEqual({ kind: 'player', id: 'cristiano' });
    expect(who('Ronaldo Nazario')).toEqual({ kind: 'player', id: 'r9' });
    const r = who('Ronaldo');
    expect(r.kind).toBe('ambiguous');
  });
  it('aynı isimli farklı kişi doğru sayılmaz', () => {
    // "Ronaldinho" Ronaldo değildir; "Arda Turan" Arda Güler değildir.
    expect(who('Ronaldinho')).toEqual({ kind: 'player', id: 'ronaldinho' });
    expect(who('Arda Turan')).toEqual({ kind: 'player', id: 'ardaturan' });
    expect(who('Arda').kind).not.toBe('player');
    expect(who('Torres')).toEqual({ kind: 'player', id: 'torres' });
  });
  it('küçük yazım hatası yalnızca tek futbolcuya uyuyorsa kabul edilir', () => {
    expect(who('Lewandowsky')).toEqual({ kind: 'player', id: 'lewandowski' });
    expect(who('Batistutta')).toEqual({ kind: 'player', id: 'batistuta' });
    expect(who('Pele').kind).toBe('player');
    expect(who('Xyzabc').kind).toBe('unknown');
  });
  it('otomatik tamamlama Türkçe karakter olmadan da öneri verir', () => {
    expect(suggest('cal', IDX)).toContain('Hakan Çalhanoğlu');
    expect(suggest('sukur', IDX)).toContain('Hakan Şükür');
    expect(suggest('a', IDX)).toEqual([]);
  });
});

describe('futbolcu seçimi', () => {
  it('aynı oyunda tekrar yok, 10 futbolcu, seçilen zorlukta', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      for (let s = 1; s <= 30; s++) {
        const g = pickGame(MYSTERY_PLAYERS, level, [], seeded(s));
        expect(g).toHaveLength(10);
        expect(new Set(g.map((p) => p.id)).size).toBe(10);
        expect(g.every((p) => p.difficulty === level)).toBe(true);
      }
    }
  });
  it('karışık modda 3 kolay · 4 orta · 3 zor', () => {
    for (let s = 1; s <= 30; s++) {
      const g = pickGame(MYSTERY_PLAYERS, 'mixed', [], seeded(s));
      expect(new Set(g.map((p) => p.id)).size).toBe(10);
      expect(g.filter((p) => p.difficulty === 'easy')).toHaveLength(3);
      expect(g.filter((p) => p.difficulty === 'medium')).toHaveLength(4);
      expect(g.filter((p) => p.difficulty === 'hard')).toHaveLength(3);
    }
  });
  it('ardışık oyunlarda havuz bitene kadar futbolcu tekrar etmez', () => {
    let recent: string[] = [];
    const seen = new Set<string>();
    const easyCount = MYSTERY_PLAYERS.filter((p) => p.difficulty === 'easy').length;
    const games = Math.floor(easyCount / 10);
    for (let i = 0; i < games; i++) {
      const g = pickGame(MYSTERY_PLAYERS, 'easy', recent, seeded(100 + i));
      for (const p of g) { expect(seen.has(p.id)).toBe(false); seen.add(p.id); }
      recent = [...g.map((p) => p.id), ...recent];
    }
  });
});

describe('kayıtlar ve liderlik tablosu', () => {
  beforeEach(() => localStorage.clear());
  const rec = (player: string, score: number, at: string, day: string): MysteryGameRec => ({ id: at, player, pkey: player.toLowerCase(), level: 'mixed', score, correct: 0, wrong: 0, notFound: 0, at, day });
  it('kişisel rekor ve tablo: en yüksek puana göre, eşit puan aynı sıra', () => {
    recordMystery(rec('Ali', 20, '2026-12-07T10:00:00Z', '2026-12-07'));
    const r2 = recordMystery(rec('Ali', 25, '2026-12-08T10:00:00Z', '2026-12-08'));
    expect(r2.prevBest).toBe(20);
    expect(r2.newRecord).toBe(true);
    recordMystery(rec('Can', 25, '2026-12-08T11:00:00Z', '2026-12-08'));
    recordMystery(rec('Ece', 30, '2026-12-01T11:00:00Z', '2026-12-01'));
    const prof = localProfiles(loadMystery().games);
    const all = buildMysteryBoard(prof, 'all', '2026-12-08');
    expect(all.map((r) => [r.name, r.score, r.rank])).toEqual([['Ece', 30, 1], ['Ali', 25, 2], ['Can', 25, 2]]);
    const day = buildMysteryBoard(prof, 'day', '2026-12-08');
    expect(day.map((r) => r.name)).toEqual(['Ali', 'Can']);
    const week = buildMysteryBoard(prof, 'week', '2026-12-08'); // Pazartesi 7 Aralık
    expect(week.map((r) => [r.name, r.score])).toEqual([['Ali', 25], ['Can', 25]]);
  });
  it('son görülen futbolcular kaydedilir', () => {
    markSeen(['messi', 'neymar']);
    markSeen(['pele']);
    expect(loadMystery().recent.slice(0, 3)).toEqual(['pele', 'messi', 'neymar']);
  });
  it('çevrimiçi satır doğrulanır; puan 40 ile sınırlanır', () => {
    expect(parseMysteryRow('u1', { name: 'X', best: 999, games: 2, days: { '2026-12-08': { best: 55, at: 'a', games: 1 }, bad: {} } }))
      .toEqual({ key: 'u1', name: 'X', best: 40, bestAt: '', games: 2, days: { '2026-12-08': { best: 40, at: 'a', games: 1 } } });
    expect(parseMysteryRow('u1', { name: '' })).toBeNull();
  });
});
