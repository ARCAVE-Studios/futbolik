import { describe, expect, it } from 'vitest';
import { boardFor, parseXoxRows, winPct } from '../src/lib/xoxBoard';

const row = (id: string, o: Record<string, unknown>) => ({ user_id: id, display_name: id.toUpperCase(), wins: 0, losses: 0, draws: 0, w_wins: 0, w_losses: 0, w_draws: 0, d_wins: 0, d_losses: 0, d_draws: 0, last_at: '2026-12-16T10:00:00Z', ...o });

describe('X-O-X online liderlik', () => {
  it('sunucu satırlarını doğrular', () => {
    const rows = parseXoxRows([row('a', { wins: 3, losses: '1', draws: -2, rank_all: 1, display_name: '' }), null, { display_name: 'kimliksiz' }, 'x']);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ key: 'a', name: 'Oyuncu', all: { w: 3, l: 1, d: 0 }, ranks: { all: 1 } });
    expect(parseXoxRows('bozuk')).toEqual([]);
  });

  it('dönem tablosu: o dönemde maçı olmayan çıkar, kullanıcı ilk sıralarda değilse sona eklenir', () => {
    const rows = parseXoxRows([
      row('a', { wins: 5, w_wins: 1, rank_all: 1, rank_week: 2 }),
      row('b', { wins: 2, w_wins: 2, rank_all: 2, rank_week: 1 }),
      row('c', { wins: 1, losses: 4, rank_all: 3 }),
      row('me', { losses: 1, w_losses: 1, rank_all: 4, rank_week: 3 }),
    ]);
    expect(boardFor(rows, 'week', null).map((r) => r.key)).toEqual(['b', 'a', 'me']);
    expect(boardFor(rows, 'day', null)).toEqual([]);
    const top = boardFor(rows, 'all', 'me', 2);
    expect(top.map((r) => [r.key, r.rank])).toEqual([['a', 1], ['b', 2], ['me', 4]]);
  });

  it('galibiyet oranı', () => {
    expect(winPct({ w: 2, l: 1, d: 1 })).toBe(50);
    expect(winPct({ w: 0, l: 0, d: 0 })).toBeNull();
  });
});
