import { describe, it, expect } from 'vitest';
import { getPool } from '../src/data/players/pool';
import { PoolWorld, judgeDuelGuess } from '../src/lib/duel/world';
import { LEAGUES, ALL_TEAMS } from '../src/data/leagues';
import { NATIONS } from '../src/data/nations';
import { LocalDuelSession } from '../src/lib/duel/local';
import { GUESS_MS, PICK_MS, RESULT_MS, type Pick } from '../src/lib/duel/engine';

const pool = getPool();
const w = new PoolWorld(pool);
const T = (value: string): Pick => ({ kind: 'team', value, by: 0, auto: false });
const N = (value: string): Pick => ({ kind: 'nat', value, by: 1, auto: false });
const id = (name: string) => ALL_TEAMS.find((t) => t.name === name)!.id;
const names = (ids: string[]) => ids.map((x) => pool.byId.get(x)!.name);

describe('lig ve takım listesi', () => {
  it('8 ülkenin en üst ligi, 150 takım, hepsi havuzda ve forma giymiş futbolcusu var', () => {
    expect(LEAGUES.map((l) => l.country)).toEqual(['İngiltere', 'Almanya', 'Türkiye', 'İtalya', 'Fransa', 'İspanya', 'Hollanda', 'Belçika']);
    expect(ALL_TEAMS).toHaveLength(150);
    expect(new Set(ALL_TEAMS.map((t) => t.id)).size).toBe(150);
    for (const t of ALL_TEAMS) {
      expect(pool.clubs.get(t.id)?.focus, t.name).toBe(true);
      expect(w.teamSet(t.id).size, t.name).toBeGreaterThan(5);
    }
  });
  it('her takım en az bir başka takımla ortak futbolcuya sahip (oyun tıkanmaz)', () => {
    for (const t of ALL_TEAMS) expect(w.options('team', [T(t.id)]).length, t.name).toBeGreaterThan(0);
  });
});

describe('milliyet listesi', () => {
  it('geniş, kıtalara ayrılmış ve tekrarsız', () => {
    expect(NATIONS.length).toBeGreaterThan(150);
    expect(new Set(NATIONS.map((n) => n.name)).size).toBe(NATIONS.length);
    for (const c of ['Avrupa', 'Afrika', 'Asya', 'Güney Amerika', 'Kuzey ve Orta Amerika', 'Okyanusya']) expect(NATIONS.some((n) => n.continent === c)).toBe(true);
    for (const n of ['Türkiye', 'Brezilya', 'Arjantin', 'Fransa', 'Nijerya', 'Japonya', 'Avustralya', 'Meksika', 'Fas', 'Güney Kore']) expect(NATIONS.some((x) => x.name === n), n).toBe(true);
    // tarihî devletler listede yok
    expect(NATIONS.some((n) => /Yugoslavya|Sovyet|Batı Almanya/.test(n.name))).toBe(false);
  });
  it('her takım için en az bir milliyet seçilebilir; seçenekler takıma göre daralır', () => {
    for (const t of ALL_TEAMS) expect(w.options('nat', [T(t.id)]).length, t.name).toBeGreaterThan(0);
    expect(w.options('nat', [T(id('Galatasaray'))])).toContain('Türkiye');
  });
});

describe('veri tabanı doğrulaması', () => {
  it('2 Takım: Galatasaray × Fenerbahçe (Wikidata\'daki iki öğe birlikte sayılır)', () => {
    const a = w.answers([T(id('Galatasaray')), T(id('Fenerbahçe'))]);
    expect(names(a)).toEqual(expect.arrayContaining(['Emre Belözoğlu', 'Burak Yılmaz']));
    expect(names(a)).not.toContain('Gheorghe Hagi');
  });
  it('2 Takım: yeni eklenen kulüpler de çalışır (Brentford × Brighton, Genk × Gent)', () => {
    expect(w.answers([T(id('Brentford')), T(id('Brighton'))]).length).toBeGreaterThan(5);
    expect(w.answers([T(id('Genk')), T(id('Gent'))]).length).toBeGreaterThan(5);
  });
  it('Takım+Milliyet: Liverpool × Türkiye', () => {
    expect(names(w.answers([T(id('Liverpool')), N('Türkiye')]))).toContain('Nuri Şahin');
  });
  it('kayıtta yalnızca 0 maç yazan dönemleri olan futbolcu "forma giydi" sayılmaz', () => {
    let checked = 0;
    for (const t of ALL_TEAMS) {
      const ids = [t.id, ...(t.alt || [])];
      for (const cid of ids) for (const p of pool.byClub.get(cid) || []) {
        const st = p.clubs.filter((s) => ids.includes(s.clubId));
        if (st.length && st.every((s) => s.apps === 0)) { expect(w.teamSet(t.id).has(p.id)).toBe(false); checked++; }
      }
    }
    expect(checked).toBeGreaterThan(0);
    // 0 maçlık bir dönemi olsa da başka bir döneminde oynamışsa sayılır (ör. Diego Costa, Atlético Madrid)
    const costa = pool.search.query('Diego Costa', 1)[0].player;
    expect(w.teamSet(id('Atlético Madrid')).has(costa.id)).toBe(true);
  });
});

describe('tahmin değerlendirme', () => {
  const gsfb = new Set(w.answers([T(id('Galatasaray')), T(id('Fenerbahçe'))]));
  const j = (t: string, pid?: string) => judgeDuelGuess(pool, t, pid, gsfb);
  it('Türkçe karakter, büyük/küçük harf, soyadı ve küçük yazım hataları', () => {
    for (const t of ['Tanju Çolak', 'tanju colak', 'TANJU ÇOLAK', 'Tanju Colak', 'Emre Belözoğlu', 'emre belozoglu', 'Belözoğlu', 'Belozoglu', 'Emre Belözolu']) expect(j(t).kind, t).toBe('correct');
  });
  it('başka futbolcu → yanlış (adıyla); bilinmeyen isim → yanlış', () => {
    expect(j('Gheorghe Hagi')).toMatchObject({ kind: 'wrong', shown: 'Gheorghe Hagi' });
    expect(j('Lionel Messi')).toMatchObject({ kind: 'wrong', shown: 'Lionel Messi' });
    expect(j('Qwertz Asdfgh')).toMatchObject({ kind: 'wrong', unknown: true });
    expect(j('  ').kind).toBe('empty');
  });
  it('öneri listesinden seçilen futbolcu kimlikle değerlendirilir', () => {
    const emre = pool.search.query('Emre Belözoğlu', 1)[0].player;
    expect(j('Emre', emre.id)).toMatchObject({ kind: 'correct', playerId: emre.id });
    expect(j('x', pool.search.query('Lionel Messi', 1)[0].player.id).kind).toBe('wrong');
  });
});

describe('gerçek veriyle uçtan uca yerel maç', () => {
  for (const mode of ['teams', 'teamNat'] as const) {
    it(`${mode}: süre dolan seçimler, yanlış ve doğru cevaplar, 3 puanla bitiş`, () => {
      let now = 5_000_000;
      const s = new LocalDuelSession(mode, ['Ali', 'Ece'], w, () => now, false);
      const counts = [{ team: 0, nat: 0 }, { team: 0, nat: 0 }];
      for (let guard = 0; s.getState().phase !== 'over' && guard < 50; guard++) {
        let st = s.getState();
        expect(st.phase).toBe('pick');
        // 1. seçim süresi dolar (otomatik), 2. seçimi oyuncu yapar
        now += PICK_MS; s.tick();
        st = s.getState();
        const turn = st.queue[0];
        const opts = w.options(turn.kind, st.picks);
        s.send({ type: 'pick', seat: turn.seat, value: opts[0] });
        st = s.getState();
        expect(st.phase).toBe('guess');
        for (const p of st.picks) counts[p.by][p.kind]++;
        const answers = w.answers(st.picks);
        expect(answers.length).toBe(st.answerCount);
        expect(answers.length).toBeGreaterThan(0);
        const winner = st.round % 3 === 0 ? null : ((st.round % 2) as 0 | 1);
        s.send({ type: 'guess', seat: 0, text: 'Qwertz Asdfgh' });
        expect(s.getState().scores).toEqual(st.scores);
        if (winner === null) { now += GUESS_MS; s.tick(); expect(s.getState().last?.winner).toBeNull(); }
        else { s.send({ type: 'guess', seat: winner, text: pool.byId.get(answers[0])!.name, pickedId: answers[0] }); expect(s.getState().last?.winner).toBe(winner); }
        now += RESULT_MS; s.tick();
      }
      const end = s.getState();
      expect(end.phase).toBe('over');
      expect(Math.max(...end.scores)).toBe(3);
      expect(end.winner).not.toBeNull();
      const picksPer = counts.map((c) => c.team + c.nat);
      expect(picksPer[0]).toBe(picksPer[1]);
      if (mode === 'teamNat') expect(Math.abs(counts[0].nat - counts[1].nat)).toBeLessThanOrEqual(1);
      s.dispose();
    });
  }
});
