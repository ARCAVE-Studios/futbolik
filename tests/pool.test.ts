import { describe, it, expect } from 'vitest';
import { getPool, playedFor, teammates, careerLine, POOL_INFO } from '../src/data/players/pool';
import { normName } from '../src/lib/names';
import { MYSTERY_PLAYERS, MYSTERY_BY_ID } from '../src/data/mystery';
import { judgeGuess } from '../src/lib/mysteryGuess';

const pool = getPool();
const top = (q: string) => pool.search.query(q, 5).map((h) => h.player.name);
const firstId = (q: string) => pool.search.query(q, 1)[0]?.player.id;
const club = (name: string) => [...pool.clubs.values()].find((c) => c.focus && (c.nameTr === name || c.name === name))!;

describe('havuz bütünlüğü', () => {
  it('on binlerce futbolcu, benzersiz kimlik', () => {
    expect(pool.players.length).toBeGreaterThan(30000);
    expect(new Set(pool.players.map((p) => p.id)).size).toBe(pool.players.length);
    expect(POOL_INFO.players).toBe(pool.players.length);
  });
  it('mükerrer kayıt yok: aynı ad + aynı doğum tarihi + ortak kulüp taşıyan iki kayıt bulunmaz', () => {
    const seen = new Map<string, string[]>();
    const dups: string[] = [];
    for (const p of pool.players) {
      if (!p.birth || p.birth.length !== 10) continue;
      const k = normName(p.name) + '|' + p.birth;
      const clubs = p.clubs.map((s) => s.clubId);
      const prev = seen.get(k);
      if (prev && clubs.some((c) => prev.includes(c))) dups.push(k);
      seen.set(k, [...(prev || []), ...clubs]);
    }
    expect(dups).toEqual([]);
  });
  it('her kayıtta kaynak ve doğrulama tarihi var', () => {
    for (const p of pool.players) {
      expect(p.sources[0].url).toBe(`https://www.wikidata.org/wiki/${p.id}`);
      expect(p.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (p.birth) expect(p.birth).toMatch(/^\d{4}(-\d{2}(-\d{2})?)?$/);
    }
  });
  it('Gizemli Futbolcu bankasındaki 128 futbolcunun hepsi havuzda', () => {
    const missing = MYSTERY_PLAYERS.filter((m) => !pool.byId.has(m.qid)).map((m) => m.id);
    expect(missing).toEqual([]);
  });
  it('ana kulüplerin her biri yüzlerce futbolcuyla temsil ediliyor', () => {
    for (const n of ['Real Madrid', 'Barcelona', 'Galatasaray', 'Fenerbahçe', 'Beşiktaş', 'Manchester United', 'Juventus', 'Bayern Münih']) {
      expect(pool.byClub.get(club(n).id)!.length, n).toBeGreaterThan(300);
    }
  });
  it('aktif ve emekli futbolcular var; kadın futbolcular şimdilik kapsam dışı', () => {
    expect(pool.players.filter((p) => p.status === 'active').length).toBeGreaterThan(2500);
    expect(pool.players.filter((p) => p.status === 'retired').length).toBeGreaterThan(10000);
    expect(pool.players.filter((p) => p.female).length).toBe(0);
  });
});

describe('arama', () => {
  const cases: [string, string][] = [
    ['Hagi', 'Gheorghe Hagi'],
    ['gheorghe hagi', 'Gheorghe Hagi'],
    ['Metin Oktay', 'Metin Oktay'],
    ['hakan sukur', 'Hakan Şükür'],
    ['HAKAN ŞÜKÜR', 'Hakan Şükür'],
    ['rustu recber', 'Rüştü Reçber'],
    ['Puskas', 'Ferenc Puskás'],
    ['Eusebio', 'Eusébio'],
    ['cruyff', 'Johan Cruyff'],
    ['Paolo Maldini', 'Paolo Maldini'],
    ['gerd muller', 'Gerd Müller'],
    ['Zinedine Zidane', 'Zinedine Zidane'],
    ['zidan', 'Zinedine Zidane'],
    ['Lionel Messi', 'Lionel Messi'],
    ['Arda Güler', 'Arda Güler'],
    ['arda guler', 'Arda Güler'],
    ['Suarez', 'Luis Suárez'],
    ['Salah', 'Mohamed Salah'],
    ['Mane', 'Sadio Mané'],
    ['Lefter', 'Lefter Küçükandonyadis'],
    ['alex de souza', 'Alex de Souza'],
    ['Maradona', 'Diego Maradona'],
    ['Tanju', 'Tanju Çolak'],
    ['kaka', 'Kaká'],
    ['pele', 'Pelé'],
  ];
  for (const [q, name] of cases) it(`"${q}" → ${name}`, () => expect(top(q)[0]).toBe(name));
  it('aynı kelimeyi taşıyan birden fazla futbolcu listede birlikte çıkar', () => {
    expect(top('Taffarel')).toContain('Cláudio Taffarel'); // Emiliano Sala'nın tam adı da "… Sala Taffarel"
    expect(top('Laudrup').slice(0, 2).sort()).toEqual(['Brian Laudrup', 'Michael Laudrup']);
  });
  it('büyük/küçük harf ve Türkçe karakter duyarsız', () => {
    expect(firstId('ALEX DE SOUZA')).toBe(firstId('alex de souza'));
    expect(firstId('SERGEN YALCIN')).toBe(firstId('Sergen Yalçın'));
  });
  it('binlerce oyuncuda hızlı (200 sorgu < 1 sn)', () => {
    const t = performance.now();
    for (let i = 0; i < 20; i++) for (const q of ['ro', 'mes', 'hag', 'ali', 'muller', 'van ', 'de jong', 'kaka', 'sneijder', 'ronaldo']) pool.search.query(q, 8);
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

describe('Gizemli Futbolcu tahmin değerlendirmesi (havuz)', () => {
  const messi = MYSTERY_BY_ID.get('messi')!;
  it('doğru cevap farklı yazımlarla kabul edilir', () => {
    for (const s of ['Lionel Messi', 'messi', 'LEO MESSI', 'Lionel Andrés Messi', 'Lionel Mesi']) expect(judgeGuess(s, messi, pool).kind, s).toBe('correct');
  });
  it('havuzdaki başka bir futbolcu yanlış tahmin olarak adıyla gösterilir', () => {
    const v = judgeGuess('hakan sukur', messi, pool);
    expect(v).toMatchObject({ kind: 'wrong', shown: 'Hakan Şükür' });
  });
  it('öneri listesinden seçim kimlikle değerlendirilir', () => {
    expect(judgeGuess('x', messi, pool, 'Q615').kind).toBe('correct');
    expect(judgeGuess('x', messi, pool, 'Q11571').kind).toBe('wrong');
  });
  it('bankadaki her futbolcu kendi adıyla bulunur', () => {
    for (const m of MYSTERY_PLAYERS) expect(judgeGuess(m.name, m, pool).kind, m.id).toBe('correct');
  });
  it('tek kelimelik soyadı: en tanınmış kişi cevapsa doğru, değilse belirsiz ya da o kişi', () => {
    const luis = { ...messi, id: 'x', qid: pool.search.query('Luis Suárez', 1)[0].player.id, name: 'Luis Suárez', aliases: [] };
    expect(judgeGuess('Suarez', luis, pool).kind).toBe('correct');
    expect(judgeGuess('Suarez', messi, pool).kind).not.toBe('correct');
  });
  it('bilinmeyen metin yanlış tahmin olarak işlenir (önceki davranış)', () => {
    expect(judgeGuess('qqqqqq zzzz', messi, pool)).toEqual({ kind: 'wrong', shown: 'qqqqqq zzzz' });
  });
});

describe('gelecek modlar için sorgular', () => {
  it('playedFor / teammates / careerLine', () => {
    const messi = pool.byId.get('Q615')!, neymar = pool.byId.get('Q142794')!;
    expect(playedFor(messi, club('Barcelona').id)).toBe(true);
    expect(teammates(messi, neymar)).toContain(club('Barcelona').id);
    expect(careerLine(pool, messi)).toMatch(/Barcelona/);
  });
});
