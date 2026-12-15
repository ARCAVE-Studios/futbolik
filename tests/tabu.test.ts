import { describe, it, expect, beforeEach } from 'vitest';

class MemStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; } setItem(k: string, v: string) { this.m.set(k, String(v)); } removeItem(k: string) { this.m.delete(k); } clear() { this.m.clear(); } }
(globalThis as any).localStorage = new MemStorage();

import { TABU_CARDS, TABU_CATEGORY_LABEL } from '../src/data/tabu';
import {
  act, buildDeck, currentCard, currentTeam, fixPlay, leaders, newGame, nextTurn, passesLeft, scores, shownCards, startTurn, timeUp, totalTurns, undo,
  type TabuGame, type TabuSettings,
} from '../src/lib/tabu';
import { addGame, loadTabu, markSeen, saveTabu } from '../src/data/tabuStore';

const norm = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
const tokens = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((t) => t.length >= 4);

describe('tabu kart destesi', () => {
  it('en az 150 kart, id ve kelimeler tekil', () => {
    expect(TABU_CARDS.length).toBeGreaterThanOrEqual(150);
    expect(new Set(TABU_CARDS.map((c) => c.id)).size).toBe(TABU_CARDS.length);
    expect(new Set(TABU_CARDS.map((c) => norm(c.word))).size).toBe(TABU_CARDS.length);
  });
  it('her kartta 5 farklı, boş olmayan yasak kelime', () => {
    for (const c of TABU_CARDS) {
      expect(c.taboo, c.word).toHaveLength(5);
      expect(new Set(c.taboo.map(norm)).size, c.word).toBe(5);
      for (const t of c.taboo) expect(t.trim(), c.word).not.toBe('');
      expect(TABU_CATEGORY_LABEL[c.cat]).toBeTruthy();
    }
  });
  it('yasak kelimeler anlatılan kelimenin bir parçasını içermez', () => {
    const bad: string[] = [];
    for (const c of TABU_CARDS) {
      const w = new Set(tokens(c.word));
      for (const t of c.taboo) if (tokens(t).some((k) => w.has(k))) bad.push(`${c.word} → ${t}`);
    }
    expect(bad).toEqual([]);
  });
  it('her kategoride kart var', () => {
    for (const cat of Object.keys(TABU_CATEGORY_LABEL)) expect(TABU_CARDS.some((c) => c.cat === cat), cat).toBe(true);
  });
});

const S2: TabuSettings = { teams: ['A', 'B'], seconds: 60, turns: 2, passes: 2 };
const seq = (n: number) => { let x = n; return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; }; };

describe('tabu oyun akışı', () => {
  let g: TabuGame;
  beforeEach(() => { g = newGame(S2, buildDeck(TABU_CARDS, [], seq(1))); });

  it('deste: görülmeyenler önce, görülenler en eskiden başlayarak sonda', () => {
    const seen = [TABU_CARDS[3].id, TABU_CARDS[0].id];
    const d = buildDeck(TABU_CARDS, seen, seq(2));
    expect(d).toHaveLength(TABU_CARDS.length);
    expect(d.slice(-2)).toEqual(seen);
  });

  it('puanlar: doğru +1, tabu −1, pas 0; takımlar sırayla', () => {
    expect(currentTeam(g)).toBe(0);
    g = startTurn(g);
    const first = currentCard(g);
    g = act(g, 'correct'); g = act(g, 'correct'); g = act(g, 'taboo'); g = act(g, 'pass');
    expect(currentCard(g)).not.toBe(first);
    g = timeUp(g);
    expect(g.phase).toBe('summary');
    expect(scores(g)).toEqual([1, 0]);
    g = nextTurn(g);
    expect(g.phase).toBe('ready');
    expect(currentTeam(g)).toBe(1);
    g = startTurn(g); g = act(g, 'correct'); g = timeUp(g);
    expect(scores(g)).toEqual([1, 1]);
  });

  it('pas hakkı bitince pas işlemez', () => {
    g = startTurn(g);
    g = act(g, 'pass'); g = act(g, 'pass');
    expect(passesLeft(g)).toBe(0);
    const pos = g.pos;
    g = act(g, 'pass');
    expect(g.pos).toBe(pos);
    const unl = startTurn(newGame({ ...S2, passes: -1 }, g.deck));
    expect(passesLeft(act(act(act(unl, 'pass'), 'pass'), 'pass'))).toBe(Infinity);
  });

  it('geri al: son kart geri gelir', () => {
    g = startTurn(g);
    const c = currentCard(g);
    g = act(g, 'taboo');
    g = undo(g);
    expect(currentCard(g)).toBe(c);
    expect(scores(g)).toEqual([0, 0]);
  });

  it('süre bitince eldeki kart atlanır ve görülenlere girer', () => {
    g = startTurn(g);
    g = act(g, 'correct');
    const held = currentCard(g);
    g = timeUp(g);
    expect(shownCards(g)).toContain(held);
    g = startTurn(nextTurn(g));
    expect(currentCard(g)).not.toBe(held);
  });

  it('özet ekranında sonuç düzeltilebilir', () => {
    g = timeUp(act(startTurn(g), 'taboo'));
    expect(scores(g)).toEqual([-1, 0]);
    g = fixPlay(g, 0, 'correct');
    expect(scores(g)).toEqual([1, 0]);
  });

  it('tüm turlar bitince oyun biter; kazanan ve beraberlik', () => {
    expect(totalTurns(g)).toBe(4);
    const pts = [2, 1, 0, 1];
    for (const p of pts) {
      g = startTurn(g);
      for (let i = 0; i < p; i++) g = act(g, 'correct');
      g = nextTurn(timeUp(g));
    }
    expect(g.phase).toBe('end');
    expect(scores(g)).toEqual([2, 2]);
    expect(leaders(g)).toEqual([0, 1]);
  });

  it('tek takım modu', () => {
    let s = newGame({ teams: ['Biz'], seconds: 45, turns: 2, passes: 3 }, g.deck);
    s = nextTurn(timeUp(act(startTurn(s), 'correct')));
    expect(s.phase).toBe('ready');
    expect(currentTeam(s)).toBe(0);
    s = nextTurn(timeUp(startTurn(s)));
    expect(s.phase).toBe('end');
    expect(scores(s)).toEqual([1]);
  });
});

describe('tabu kaydı (fsg.tabu.v1)', () => {
  beforeEach(() => localStorage.clear());
  it('ayarlar, görülen kartlar ve oyunlar saklanır', () => {
    let s = loadTabu();
    expect(s.settings.teams).toHaveLength(2);
    s = markSeen(s, ['a', 'b'], 10);
    s = addGame(s, { date: 'x', teams: ['A', 'B'], scores: [3, 2] });
    saveTabu({ ...s, settings: { teams: ['X'], seconds: 90, turns: 5, passes: -1 } });
    expect(localStorage.getItem('fsg.tabu.v1')).toBeTruthy();
    const r = loadTabu();
    expect(r.seen).toEqual(['a', 'b']);
    expect(r.games).toHaveLength(1);
    expect(r.settings).toEqual({ teams: ['X'], seconds: 90, turns: 5, passes: -1 });
  });
  it('deste bitince görülenler sıfırlanır', () => {
    const s = markSeen({ ...loadTabu(), seen: ['a', 'b'] }, ['c'], 3);
    expect(s.seen).toEqual(['c']);
  });
});
