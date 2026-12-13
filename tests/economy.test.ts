import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

class MemStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } clear() { this.m.clear(); } }
(globalThis as any).localStorage = new MemStorage();

import {
  DAILY_LOGIN_GOLD, GAME_GOLD, GAME_GOLD_DAILY_CAP, START_GOLD, STREAK_DAYS, STREAK_GEMS,
  awardGuest, capGameGold, loadGuestEconomy, loginGuest, nextLogin, parseServerEconomy, saveGuestEconomy, scoreOutcome,
  spendGuest, startGuest, streakOutcome, streakProgress,
} from '../src/lib/economy';
import { SHOP_ITEMS, SHOP_SECTIONS, cleanLook, isShopAvatar, shopItem } from '../src/data/shop';
import { AVATARS, avatarById, cleanAvatarId } from '../src/data/profileOptions';

beforeEach(() => localStorage.clear());

describe('giriş serisi', () => {
  it('ilk giriş 1, ertesi gün 2, gün atlanırsa 1', () => {
    expect(nextLogin(null, 0, '2026-12-13')).toEqual({ streak: 1, gold: DAILY_LOGIN_GOLD, gems: 0 });
    expect(nextLogin('2026-12-12', 1, '2026-12-13')?.streak).toBe(2);
    expect(nextLogin('2026-12-10', 5, '2026-12-13')?.streak).toBe(1);
    expect(nextLogin('2026-12-13', 3, '2026-12-13')).toBeNull();
  });
  it('7., 14. günde elmas', () => {
    expect(nextLogin('2026-12-12', STREAK_DAYS - 1, '2026-12-13')?.gems).toBe(STREAK_GEMS);
    expect(nextLogin('2026-12-12', STREAK_DAYS, '2026-12-13')?.gems).toBe(0);
    expect(nextLogin('2026-12-12', 2 * STREAK_DAYS - 1, '2026-12-13')?.gems).toBe(STREAK_GEMS);
  });
  it('ay ve yıl sınırı', () => {
    expect(nextLogin('2026-12-31', 3, '2027-01-01')?.streak).toBe(4);
  });
  it('gösterge', () => {
    expect(streakProgress('2026-12-13', 9, '2026-12-13')).toBe(2);
    expect(streakProgress('2026-12-12', 7, '2026-12-13')).toBe(7);
    expect(streakProgress('2026-12-10', 7, '2026-12-13')).toBe(0);
    expect(streakProgress(null, 0, '2026-12-13')).toBe(0);
  });
});

describe('misafir bakiyesi', () => {
  it('başlangıç altını bir kez', () => {
    const a = startGuest(loadGuestEconomy());
    expect(a.gold).toBe(START_GOLD);
    expect(startGuest(a)).toBe(a);
  });
  it('günlük giriş günde bir kez', () => {
    const a = startGuest(loadGuestEconomy());
    const r = loginGuest(a, '2026-12-13')!;
    expect(r.s.gold).toBe(START_GOLD + DAILY_LOGIN_GOLD);
    expect(loginGuest(r.s, '2026-12-13')).toBeNull();
  });
  it('7 gün üst üste giriş elmas verir', () => {
    let s = loadGuestEconomy();
    for (let d = 1; d <= 7; d++) s = loginGuest(s, `2026-12-0${d}`)!.s;
    expect(s.gems).toBe(STREAK_GEMS);
    expect(s.streak).toBe(7);
  });
  it('oyun ödülü günlük sınırla', () => {
    let s = loadGuestEconomy();
    let total = 0;
    for (let i = 0; i < 30; i++) { const r = awardGuest(s, 'online-win', '2026-12-13'); s = r.s; total += r.gold; }
    expect(total).toBe(GAME_GOLD_DAILY_CAP);
    expect(awardGuest(s, 'win', '2026-12-13').gold).toBe(0);
    expect(awardGuest(s, 'win', '2026-12-14').gold).toBe(GAME_GOLD.win);
  });
  it('sınır kısmi verir', () => { expect(capGameGold(35, GAME_GOLD_DAILY_CAP - 10)).toBe(10); });
  it('harcama', () => {
    const s = { ...loadGuestEconomy(), gold: 100, gems: 5 };
    expect(spendGuest(s, 'gold', 60)?.gold).toBe(40);
    expect(spendGuest(s, 'gold', 101)).toBeNull();
    expect(spendGuest(s, 'gem', 6)).toBeNull();
    expect(spendGuest(s, 'gem', 5)?.gems).toBe(0);
  });
  it('bozuk kayıt temizlenir', () => {
    localStorage.setItem('fsg.economy.v1', JSON.stringify({ v: 1, gold: -5, gems: 'x', streak: 2.7, loginDay: 'dün' }));
    const s = loadGuestEconomy();
    expect([s.gold, s.gems, s.streak, s.loginDay]).toEqual([0, 0, 2, null]);
    saveGuestEconomy({ ...s, gold: 7 });
    expect(loadGuestEconomy().gold).toBe(7);
  });
});

describe('galibiyet eşikleri', () => {
  it('seri ve puan', () => {
    expect(streakOutcome(4)).toBe('lose');
    expect(streakOutcome(5)).toBe('win');
    expect(scoreOutcome(20, 40)).toBe('win');
    expect(scoreOutcome(19, 40)).toBe('lose');
  });
  it('çevrimiçi kazanç tekliden fazla', () => {
    expect(GAME_GOLD['online-win']).toBeGreaterThan(GAME_GOLD.win);
    expect(GAME_GOLD['online-lose']).toBeGreaterThan(0);
    expect(GAME_GOLD.lose).toBeLessThan(GAME_GOLD.win);
  });
});

describe('sunucu yanıtı', () => {
  it('doğrulanır', () => {
    const p = parseServerEconomy({ gold: '120', gems: 3, login_day: '2026-12-13', login_streak: 4, game_day: 'x', game_gold: 999, owned: ['frame:altin', 5], frame_id: 'altin', started: true })!;
    expect(p).toMatchObject({ gold: 120, gems: 3, loginDay: '2026-12-13', streak: 4, gameDay: null, gameGold: GAME_GOLD_DAILY_CAP, owned: ['frame:altin'], started: true });
    expect(parseServerEconomy({ gold: 1 })).toBeNull();
    expect(parseServerEconomy(null)).toBeNull();
  });
  it('görünüm yalnızca katalogdaki kimlikleri kabul eder', () => {
    expect(cleanLook({ frame: 'altin', badge: 'kral', fx: 'gokkusagi' })).toEqual({ frame: 'altin', badge: 'kral', fx: 'gokkusagi' });
    expect(cleanLook({ frame: 'yok', badge: '<script>', fx: 3 })).toEqual({ frame: null, badge: null, fx: null });
    expect(cleanLook('x')).toEqual({ frame: null, badge: null, fx: null });
  });
});

describe('mağaza kataloğu', () => {
  it('kimlikler benzersiz ve biçimi doğru', () => {
    const ids = SHOP_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of SHOP_ITEMS) {
      expect(i.id).toBe(`${i.kind}:${i.ref}`);
      expect(i.ref).toMatch(/^[a-z0-9-]{1,24}$/);
      expect(i.price).toBeGreaterThan(0);
      expect(shopItem(i.id)).toBe(i);
    }
  });
  it('pay-to-win değil: jokerler yalnızca altınla, elmas yalnızca görünüm', () => {
    for (const i of SHOP_ITEMS) {
      if (i.kind === 'joker') { expect(i.cur).toBe('gold'); expect(i.joker && i.qty).toBeTruthy(); }
      if (i.cur === 'gem') expect(['avatar', 'namefx']).toContain(i.kind);
    }
    expect(SHOP_SECTIONS.flatMap((s) => s.items).length).toBe(SHOP_ITEMS.length);
  });
  it('mağaza avatarları ücretsizlerden ayrı ve tanınıyor', () => {
    for (const i of SHOP_ITEMS.filter((x) => x.kind === 'avatar')) {
      expect(AVATARS.some((a) => a.id === i.ref)).toBe(false);
      expect(avatarById(i.ref)?.tier).toBe(i.cur);
      expect(cleanAvatarId(i.ref)).toBe(i.ref);
      expect(isShopAvatar(i.ref)).toBe(true);
    }
    expect(isShopAvatar('top')).toBe(false);
  });
  it('SQL kataloğu ile aynı fiyatlar', () => {
    const sql = readFileSync(new URL('../supabase/migrations/007_economy.sql', import.meta.url), 'utf8');
    const rows = [...sql.matchAll(/\('([a-z]+:[a-z0-9-]+)', '([a-z]+)', '([a-z0-9-]+)', '(gold|gem)', (\d+), (?:'(\w+)'|null), (\d+|null)\)/g)];
    expect(rows.length).toBe(SHOP_ITEMS.length);
    for (const [, id, kind, ref, cur, price, jk, qty] of rows) {
      const i = shopItem(id)!;
      expect(i, id).toBeTruthy();
      expect([i.kind, i.ref, i.cur, i.price]).toEqual([kind, ref, cur, Number(price)]);
      expect(i.joker ?? undefined).toBe(jk ?? undefined);
      expect(i.qty ?? null).toBe(qty === 'null' ? null : Number(qty));
    }
  });
  it('SQL ödül miktarları istemciyle aynı', () => {
    const sql = readFileSync(new URL('../supabase/migrations/007_economy.sql', import.meta.url), 'utf8');
    for (const [k, v] of Object.entries(GAME_GOLD)) expect(sql).toContain(`when '${k}' then ${v}`);
    expect(sql).toContain(`least(amt, ${GAME_GOLD_DAILY_CAP} - earned)`);
    expect(sql).toContain(`gold + ${START_GOLD}`);
    expect(sql).toContain(`gold + ${DAILY_LOGIN_GOLD}`);
    expect(sql).toContain(`s % ${STREAK_DAYS} = 0 then g := ${STREAK_GEMS}`);
  });
});
