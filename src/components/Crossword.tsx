/**
 * Futbol Çengel Bulmaca: tek kişilik, seviye seviye ilerleyen gazete tipi çengel bulmaca.
 * GÖRSEL KURALI: futbolcu fotoğrafı, avatar, silüet, arma veya forma görseli YOKTUR; yalnızca metin ve ızgara.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEconomy } from '../contexts/EconomyContext';
import { confettiBurst, confettiParty, pulseClass, sfx } from '../lib/fx';
import {
  TIERS, TIER_START, generateLevel, isSolved, isWordFilled, isWordSolved, levelSpec, normalizeKey, starsFor,
  type ArrowDir, type CwPuzzle, type CwWord, type WordDir,
} from '../lib/crossword';
import { loadCw, recordLevel, saveProgress, totalStars, unlockedLevel, type CwStore } from '../data/crosswordStore';
import { CROSSWORD_BANK } from '../data/crosswordBank';
import { useJokers } from '../contexts/JokerContext';
import { JokerIcon } from './Jokers';

const KEY_ROWS = ['QWERTYUIOPĞÜ', 'ASDFGHJKLŞİ', 'ZXCVBNMÖÇ'];
const fmtTime = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

type View = 'map' | 'play';
interface Win { level: number; stars: 1 | 2 | 3; hints: number; ms: number; first: boolean; improved: boolean }

export function Crossword({ onActiveChange }: { onActiveChange: (active: boolean) => void }) {
  const [store, setStore] = useState<CwStore>(loadCw);
  const [view, setView] = useState<View>('map');
  const [level, setLevel] = useState<number | null>(null);
  const unlocked = unlockedLevel(store);

  const active = view === 'play';
  useEffect(() => { onActiveChange(active); }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [view, level]);

  const open = (n: number) => { if (n > unlocked) return; setLevel(n); setView('play'); sfx.start(); };

  if (view === 'play' && level !== null) {
    return <Level key={level} level={level} onStore={setStore} onMap={() => { setStore(loadCw()); setView('map'); }} onNext={() => open(level + 1)} />;
  }
  return <LevelMap store={store} unlocked={unlocked} onOpen={open} />;
}

// ——— Seviye haritası ———

function LevelMap({ store, unlocked, onOpen }: { store: CwStore; unlocked: number; onOpen: (n: number) => void }) {
  const done = Object.keys(store.done).length;
  const stars = totalStars(store);
  const resume = store.cur && store.cur.level === unlocked ? store.cur : null;
  const lastTier = TIERS.length - 1;
  const tiers = TIERS.map((name, t) => {
    const from = TIER_START[t];
    const to = t < lastTier ? TIER_START[t + 1] - 1 : Math.max(from + 11, Math.ceil((unlocked + 6) / 6) * 6);
    return { name, t, from, to, spec: levelSpec(from) };
  });
  return (
    <div className="cw-map">
      <section className="panel cw-hero">
        <MiniGridArt />
        <div>
          <p className="kicker">Tek kişilik · Seviye seviye · {CROSSWORD_BANK.length} futbol kelimesi</p>
          <h1>Futbol Çengel Bulmaca</h1>
          <p className="muted">Gazete çengeli, futbol diliyle. İpucu kutusundaki ok cevabın yönünü gösterir; kelimeler birbirine kenetlenir. Bulmacayı bitir, yıldızları topla, bir sonraki seviyenin kilidini aç.</p>
          <div className="cw-hero-stats">
            <span><b>{done}</b> seviye tamam</span>
            <span><b>{stars}</b> ★</span>
          </div>
          <button type="button" className="btn primary big" onClick={() => onOpen(unlocked)} data-testid="cw-continue">
            {resume ? `Seviye ${unlocked}: kaldığın yerden devam et` : done ? `Seviye ${unlocked}'i oyna` : 'Seviye 1 ile başla'}
          </button>
        </div>
      </section>

      {tiers.map(({ name, t, from, to, spec }) => {
        if (from > unlocked + 12 && t > 0) return null;
        return (
          <section key={t} className={`panel cw-tier${from > unlocked ? ' locked' : ''}`}>
            <div className="row between wrap">
              <h2>{name}</h2>
              <span className="muted cw-tier-meta">Seviye {from}{t < lastTier ? `–${to}` : '+'} · {spec.rows}×{spec.cols} ızgara</span>
            </div>
            <ol className="cw-levels">
              {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((n) => {
                const rec = store.done[n];
                const locked = n > unlocked;
                return (
                  <li key={n}>
                    <button type="button" className={`cw-level${rec ? ' done' : ''}${n === unlocked ? ' next' : ''}`} disabled={locked} onClick={() => onOpen(n)}
                      aria-label={locked ? `Seviye ${n} (kilitli)` : rec ? `Seviye ${n}, ${rec.stars} yıldız` : `Seviye ${n}`} data-testid={`cw-level-${n}`}>
                      <b>{locked ? <LockIcon /> : n}</b>
                      <span className="cw-stars" aria-hidden="true">{[1, 2, 3].map((s) => <i key={s} className={rec && rec.stars >= s ? 'on' : ''}>★</i>)}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      <section className="panel how">
        <h2>Nasıl oynanır?</h2>
        <ol>
          <li>Bir harf kutusuna ya da ipucu kutusuna dokun. Seçili kelime renklenir, ipucu üstte büyük yazılır.</li>
          <li>Ekrandaki klavyeyle (ya da bilgisayar klavyesiyle) yaz. Aynı kutuya tekrar dokunursan yön değişir.</li>
          <li>Kelime doğruysa yeşile döner ve kilitlenir; yanlışsa kutular sallanır. Çok sıkışırsan <b>İpucu</b> al: seçili kelimeden bir harf açılır.</li>
          <li>İpucu almadan bitirirsen <b>3 yıldız</b>, en çok 2 ipucu alırsan <b>2 yıldız</b>, daha fazlasında <b>1 yıldız</b>. Seviyeyi istediğin zaman tekrar oynayıp yıldızını yükseltebilirsin.</li>
          <li><b>Harf Aç jokeri</b> de bir harf açar ama ipucu sayılmaz, yıldızın düşmez. Jokerleri her gün günlük jokerden kazanırsın.</li>
        </ol>
      </section>
    </div>
  );
}

function LockIcon() {
  return <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" /><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>;
}

function MiniGridArt() {
  const cells = ['c', 'G', 'O', 'L', 'x', 'O', 'x', 'x', 'c', 'L', 'İ', 'G', 'x', 'x', 'x', 'x'];
  return (
    <div className="cw-art" aria-hidden="true">
      {cells.map((c, i) => <span key={i} className={c === 'c' ? 'clue' : c === 'x' ? 'blank' : ''}>{c === 'c' ? '▸' : c === 'x' ? '' : c}</span>)}
    </div>
  );
}

// ——— Tek seviye ———

interface Sel { cell: number; dir: WordDir }

function Level({ level, onStore, onMap, onNext }: { level: number; onStore: (s: CwStore) => void; onMap: () => void; onNext: () => void }) {
  const { award } = useEconomy();
  const puzzle = useMemo<CwPuzzle>(() => generateLevel(level), [level]);
  const spec = levelSpec(level);
  const saved = useMemo(() => { const c = loadCw().cur; return c && c.level === level && c.sig === puzzle.sig ? c : null; }, [level, puzzle.sig]);

  const [entries, setEntries] = useState<string[]>(() => saved?.entries.length === puzzle.solution.length ? saved.entries : puzzle.solution.map(() => ''));
  const [revealed, setRevealed] = useState<number[]>(() => saved?.revealed || []);
  const [hints, setHints] = useState(saved?.hints || 0);
  const [jokered, setJokered] = useState<number[]>(() => saved?.jokered || []);
  const jokers = useJokers();
  const [sel, setSel] = useState<Sel>(() => firstSel(puzzle, saved?.entries));
  const [bad, setBad] = useState<number[]>([]);
  const [win, setWin] = useState<Win | null>(null);
  const [now, setNow] = useState(Date.now());
  const msBase = useRef(saved?.ms || 0);
  const startedAt = useRef(Date.now());
  const gridRef = useRef<HTMLDivElement>(null);
  const elapsed = () => msBase.current + (Date.now() - startedAt.current);

  useEffect(() => { if (win) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [win]);

  const solvedWords = useMemo(() => new Set(puzzle.words.filter((w) => isWordSolved(puzzle, w, entries)).map((w) => w.id)), [puzzle, entries]);
  const locked = useMemo(() => {
    const s = new Set<number>(revealed);
    for (const w of puzzle.words) if (solvedWords.has(w.id)) w.cells.forEach((c) => s.add(c));
    return s;
  }, [puzzle, solvedWords, revealed]);

  const wordFor = useCallback((s: Sel): CwWord | null => {
    const at = puzzle.words.filter((w) => w.cells.includes(s.cell));
    return at.find((w) => w.dir === s.dir) || at[0] || null;
  }, [puzzle]);
  const word = wordFor(sel);

  // İlerlemeyi kaydet (yarım kalan bulmaca)
  useEffect(() => {
    if (win) return;
    setTimeout(() => onStore(saveProgress({ level, sig: puzzle.sig, entries, revealed, hints, jokered, ms: elapsed() })), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, revealed, hints, jokered, win]);
  useEffect(() => () => {
    // Çıkarken geçen süreyi de yaz
    const c = loadCw().cur;
    if (c && c.level === level && c.sig === puzzle.sig) saveProgress({ ...c, ms: elapsed() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = (nextHints: number) => {
    const ms = elapsed();
    const stars = starsFor(nextHints);
    const r = recordLevel(level, { stars, hints: nextHints, ms, at: new Date().toISOString() });
    onStore(r.store);
    // Bölüm ilk kez bitince galibiyet ödülü (aynı bölümü tekrar çözmek ödül vermez)
    if (r.first) award('win');
    setWin({ level, stars, hints: nextHints, ms, first: r.first, improved: r.improved });
    setTimeout(() => { sfx.fanfare(); confettiParty(); }, 350);
  };

  /** Sıradaki boş hücre: önce aynı kelimede, sonra çözülmemiş diğer kelimelerde */
  const nextTarget = (w: CwWord, from: number, ents: string[], lock: Set<number>): Sel | null => {
    const i = w.cells.indexOf(from);
    for (let k = i + 1; k < w.cells.length; k++) if (!lock.has(w.cells[k]) && !ents[w.cells[k]]) return { cell: w.cells[k], dir: w.dir };
    for (let k = 0; k < w.cells.length; k++) if (!lock.has(w.cells[k]) && !ents[w.cells[k]]) return { cell: w.cells[k], dir: w.dir };
    const order = [...puzzle.words.slice(w.id + 1), ...puzzle.words.slice(0, w.id)];
    for (const o of order) {
      const c = o.cells.find((x) => !lock.has(x) && !ents[x]);
      if (c !== undefined) return { cell: c, dir: o.dir };
    }
    return null;
  };

  const lockedWith = (ents: string[], rev: number[]) => {
    const s = new Set<number>(rev);
    for (const w of puzzle.words) if (isWordSolved(puzzle, w, ents)) w.cells.forEach((c) => s.add(c));
    return s;
  };

  const afterChange = (ents: string[], cell: number, rev: number[], nextHints: number) => {
    const through = puzzle.words.filter((w) => w.cells.includes(cell));
    let anyGood = false;
    const wrong: number[] = [];
    for (const w of through) {
      if (!isWordFilled(w, ents) || solvedWords.has(w.id)) continue;
      if (isWordSolved(puzzle, w, ents)) anyGood = true; else wrong.push(...w.cells);
    }
    if (isSolved(puzzle, ents)) { finish(nextHints); return; }
    if (anyGood) { sfx.correct(); confettiBurst(gridRef.current?.querySelector(`[data-cell="${cell}"]`), 14); }
    if (wrong.length) {
      sfx.wrong();
      setBad(wrong);
      setTimeout(() => setBad([]), 650);
    }
  };

  const type = (letter: string) => {
    if (win || !word) return;
    let cell = sel.cell;
    if (locked.has(cell)) {
      const n = word.cells.find((c, i) => i > word.cells.indexOf(cell) && !locked.has(c));
      if (n === undefined) return;
      cell = n;
    }
    const ents = entries.slice();
    ents[cell] = letter;
    setEntries(ents);
    sfx.tap();
    afterChange(ents, cell, revealed, hints);
    const lock = lockedWith(ents, revealed);
    // Aynı kelimede ilerle; kelime doğru bittiyse sıradaki boş kelimeye geç
    const i = word.cells.indexOf(cell);
    if (!isWordFilled(word, ents)) {
      const t = nextTarget(word, cell, ents, lock);
      if (t) setSel(t);
    } else if (isWordSolved(puzzle, word, ents)) {
      const t = nextTarget(word, cell, ents, lock);
      if (t) setSel(t);
    } else {
      const after = word.cells.slice(i + 1).find((c) => !lock.has(c));
      if (after !== undefined) setSel({ cell: after, dir: word.dir });
    }
  };

  const erase = () => {
    if (win || !word) return;
    const ents = entries.slice();
    if (ents[sel.cell] && !locked.has(sel.cell)) { ents[sel.cell] = ''; setEntries(ents); return; }
    const i = word.cells.indexOf(sel.cell);
    for (let k = i - 1; k >= 0; k--) {
      const c = word.cells[k];
      if (locked.has(c)) continue;
      ents[c] = '';
      setEntries(ents);
      setSel({ cell: c, dir: word.dir });
      return;
    }
  };

  /** Seçili kelimede açılacak kutu: önce seçili kutu, yoksa kelimedeki ilk yanlış/boş kutu */
  const revealTarget = (): number | undefined => {
    if (!word) return undefined;
    return !locked.has(sel.cell) && entries[sel.cell] !== puzzle.solution[sel.cell]
      ? sel.cell
      : word.cells.find((c) => !locked.has(c) && entries[c] !== puzzle.solution[c]);
  };

  /** Bir harf açar. İpucu (`joker` false) yıldız düşürür; Harf Aç jokeri düşürmez ama envanterden bir joker harcar. */
  const reveal = (joker = false) => {
    if (win || !word) return;
    const target = revealTarget();
    if (target === undefined) return;
    if (joker && !jokers.spend('letter')) return;
    const ents = entries.slice();
    ents[target] = puzzle.solution[target] as string;
    const rev = [...revealed, target];
    const h = joker ? hints : hints + 1;
    setEntries(ents); setRevealed(rev); setHints(h);
    if (joker) { setJokered((j) => [...j, target]); confettiBurst(gridRef.current?.querySelector(`[data-cell="${target}"]`), 10); }
    sfx.reveal();
    afterChange(ents, target, rev, h);
    if (!isSolved(puzzle, ents)) { const t = nextTarget(word, target, ents, lockedWith(ents, rev)); if (t) setSel(t); }
  };

  const move = (dr: number, dc: number) => {
    let r = Math.floor(sel.cell / puzzle.cols) + dr, c = (sel.cell % puzzle.cols) + dc;
    while (r >= 0 && c >= 0 && r < puzzle.rows && c < puzzle.cols) {
      const i = r * puzzle.cols + c;
      if (puzzle.solution[i]) {
        const dir: WordDir = dr !== 0 ? 'down' : 'across';
        setSel({ cell: i, dir: puzzle.words.some((w) => w.dir === dir && w.cells.includes(i)) ? dir : sel.dir });
        return;
      }
      r += dr; c += dc;
    }
  };

  const clickCell = (i: number) => {
    if (win) return;
    const at = puzzle.words.filter((w) => w.cells.includes(i));
    if (!at.length) return;
    if (i === sel.cell && at.length > 1) { setSel({ cell: i, dir: sel.dir === 'across' ? 'down' : 'across' }); return; }
    setSel({ cell: i, dir: at.some((w) => w.dir === sel.dir) ? sel.dir : at[0].dir });
  };

  const clickClue = (w: CwWord) => {
    if (win) return;
    const c = w.cells.find((x) => !locked.has(x) && !entries[x]) ?? w.cells.find((x) => !locked.has(x)) ?? w.cells[0];
    setSel({ cell: c, dir: w.dir });
  };

  // Bilgisayar klavyesi
  const handlers = useRef({ type, erase, move });
  handlers.current = { type, erase, move };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const h = handlers.current;
      if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); h.erase(); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); h.move(0, 1); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); h.move(0, -1); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); h.move(1, 0); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); h.move(-1, 0); return; }
      const L = normalizeKey(e.key);
      if (L) { e.preventDefault(); h.type(L); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { if (win) setTimeout(() => document.querySelector('.cw-win')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250); }, [win]);
  useEffect(() => { if (win) return; const el = gridRef.current?.querySelector('.cw-cell.cur'); if (el) pulseClass(el, 'cw-pop', 160); }, [sel, win]);

  const wordCells = new Set(word?.cells || []);
  const solvedCount = solvedWords.size;
  const ms = win ? win.ms : msBase.current + (now - startedAt.current);

  return (
    <div className="cw-play">
      <div className="cw-head">
        <button type="button" className="btn ghost sm" onClick={onMap}>← Seviyeler</button>
        <div className="cw-head-mid">
          <b>Seviye {level}</b>
          <span>{TIERS[spec.tier]}</span>
        </div>
        <div className="cw-head-stats" aria-label="Durum">
          <span title="Süre">⏱ {fmtTime(ms)}</span>
          <span title="Çözülen kelime">{solvedCount}/{puzzle.words.length}</span>
        </div>
      </div>

      <div className="cw-cluebar" aria-live="polite">
        {word ? (
          <>
            <span className="cw-cluebar-dir">{word.dir === 'across' ? '→' : '↓'}</span>
            <span className="cw-cluebar-text">{word.clue}</span>
            <span className="cw-cluebar-len">{word.answer.length} harf</span>
          </>
        ) : <span className="cw-cluebar-text">Bir kutuya dokun</span>}
      </div>

      <div className="cw-board-wrap">
        <div ref={gridRef} className="cw-grid" style={{ ['--cols' as string]: puzzle.cols, gridTemplateColumns: `repeat(${puzzle.cols}, 1fr)` }} role="grid" aria-label={`Seviye ${level} bulmacası`}>
          {puzzle.solution.map((sol, i) => {
            const clueIds = puzzle.clueCells[i];
            if (clueIds) {
              return (
                <div key={i} className={`cw-cell cw-clue n${clueIds.length}`} role="gridcell">
                  {clueIds.map((id) => {
                    const w = puzzle.words[id];
                    const on = word?.id === id;
                    return (
                      <button type="button" key={id} className={`cw-clue-slot a-${w.arrow}${on ? ' on' : ''}${solvedWords.has(id) ? ' solved' : ''}${w.clue.length > 20 ? ' long' : ''}`} onClick={() => clickClue(w)} aria-label={`İpucu: ${w.clue}`}>
                        <span>{w.clue}</span>
                        <Arrow a={w.arrow} />
                      </button>
                    );
                  })}
                </div>
              );
            }
            if (!sol) return <div key={i} className="cw-cell cw-blank" aria-hidden="true" />;
            const cls = ['cw-cell', 'cw-letter'];
            if (wordCells.has(i)) cls.push('inword');
            if (i === sel.cell && !win) cls.push('cur');
            if (locked.has(i)) cls.push(revealed.includes(i) && !puzzle.words.some((w) => solvedWords.has(w.id) && w.cells.includes(i)) ? (jokered.includes(i) ? 'revealed jokered' : 'revealed') : 'ok');
            if (bad.includes(i)) cls.push('bad');
            return (
              <button type="button" key={i} data-cell={i} className={cls.join(' ')} onClick={() => clickCell(i)} aria-label={`Harf kutusu${entries[i] ? `: ${entries[i]}` : ''}`}>
                {entries[i]}
              </button>
            );
          })}
        </div>
      </div>

      {!win && (
        <>
          <div className="cw-tools">
            <button type="button" className="btn ghost sm" onClick={() => reveal(false)} data-testid="cw-reveal" title="Bir harf açar; yıldızın düşebilir">💡 İpucu{hints ? ` (${hints})` : ''}</button>
            <button type="button" className="jk-use letter" onClick={() => reveal(true)} disabled={jokers.counts.letter <= 0 || !jokers.ready || revealTarget() === undefined}
              title={jokers.counts.letter > 0 ? 'Harf Aç jokeri: bir harf açar, ipucu sayılmaz' : 'Harf Aç jokerin yok'} aria-label={`Harf Aç jokeri (${jokers.counts.letter} adet)`} data-testid="cw-joker">
              <JokerIcon kind="letter" size={20} /><span>Harf Aç</span><b className="jk-count">{jokers.counts.letter}</b>
            </button>
            <span className="muted cw-star-preview" aria-label="Şu anki yıldız">{'★'.repeat(starsFor(hints))}<i>{'★'.repeat(3 - starsFor(hints))}</i></span>
          </div>
          <div className="cw-kb" role="group" aria-label="Klavye">
            {KEY_ROWS.map((row, r) => (
              <div className="cw-kb-row" key={r}>
                {[...row].map((k) => <button type="button" key={k} className="cw-key" onClick={() => type(k)}>{k}</button>)}
                {r === 2 && <button type="button" className="cw-key wide" onClick={erase} aria-label="Sil">⌫</button>}
              </div>
            ))}
          </div>
        </>
      )}

      {win && (
        <div className="cw-win panel" role="dialog" aria-label="Seviye tamamlandı">
          <p className="kicker">Seviye {win.level} tamamlandı</p>
          <div className="cw-win-stars" aria-label={`${win.stars} yıldız`}>{[1, 2, 3].map((s) => <span key={s} className={win.stars >= s ? 'on' : ''} style={{ animationDelay: `${0.2 + s * 0.18}s` }}>★</span>)}</div>
          <p className="muted">Süre {fmtTime(win.ms)} · {win.hints ? `${win.hints} harf açıldı` : 'Hiç harf açmadan!'}{win.improved ? ' · Rekorunu geliştirdin' : ''}</p>
          {win.stars < 3 && <p className="hint">Harf açmadan bitirirsen 3 yıldız alırsın. Seviyeyi haritadan tekrar oynayabilirsin.</p>}
          <div className="row center wrap">
            <button type="button" className="btn primary big" onClick={onNext} data-testid="cw-next">Seviye {win.level + 1} →</button>
            <button type="button" className="btn ghost" onClick={onMap}>Seviye haritası</button>
          </div>
          <details className="cw-answers">
            <summary>Bu bulmacanın cevapları</summary>
            <ul>{puzzle.words.map((w) => <li key={w.id}><b>{w.display}</b> · {w.clue}</li>)}</ul>
          </details>
        </div>
      )}
    </div>
  );
}

function firstSel(p: CwPuzzle, ents?: string[]): Sel {
  for (const w of p.words) {
    const c = w.cells.find((x) => !ents || !ents[x]);
    if (c !== undefined) return { cell: c, dir: w.dir };
  }
  return { cell: p.words[0].cells[0], dir: p.words[0].dir };
}

function Arrow({ a }: { a: ArrowDir }) {
  // Ok, ipucu kutusunun cevaba bakan kenarına çizilir
  const path: Record<ArrowDir, string> = {
    right: 'M2 3 L8 6 L2 9 Z',
    down: 'M3 2 L9 2 L6 8 Z',
    rightDown: 'M1 3 H7 V8 M4.5 6 L7 9.5 L9.5 6',
    downRight: 'M3 1 V7 H8 M6 4.5 L9.5 7 L6 9.5',
  };
  const bent = a === 'rightDown' || a === 'downRight';
  return (
    <svg className={`cw-arrow ${a}`} viewBox="0 0 11 11" aria-hidden="true">
      <path d={path[a]} fill={bent ? 'none' : 'currentColor'} stroke={bent ? 'currentColor' : 'none'} strokeWidth={bent ? 1.6 : 0} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
