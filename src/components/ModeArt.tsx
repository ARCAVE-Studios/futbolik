/**
 * Mod görselleri: ana sayfa kart simgeleri ve sahne üst görselleri.
 * Yalnızca soyut şekil ve tipografi; futbolcu fotoğrafı, avatar, silüet, arma ya da forma YOK.
 */
export type ModeId = 'hl' | 'gf' | 'kp' | 'cw' | 'yakin' | 'teams' | 'teamNat' | 'online' | 'tabu' | 'xox' | 'bomba';

/* ------------------------------ Ana sayfa simgeleri ------------------------------ */

export function ModeIcon({ id }: { id: ModeId }) {
  switch (id) {
    case 'hl':
      return <span className="mi mi-blue"><svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M10 26V7M4 13l6-6 6 6" /><path d="M22 6v19M16 19l6 6 6-6" /></svg></span>;
    case 'gf':
      return <span className="mi mi-violet"><svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="4" width="20" height="24" rx="4" /><path d="M12.5 12.5a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3" /><circle cx="16" cy="22.5" r=".6" fill="currentColor" /></svg></span>;
    case 'kp':
      return <span className="mi mi-amber"><svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="25" r="2.5" /><circle cx="16" cy="16" r="2.5" /><circle cx="26" cy="7" r="2.5" /><path d="M8 23.5l6-6M18 14l6-5.5" strokeDasharray="2 3" /></svg></span>;
    case 'cw':
      return <span className="mi mi-teal mi-grid">{[1, 1, 1, 0, 1, 0, 0, 1, 1].map((on, i) => <i key={i} className={on ? 'on' : ''} />)}</span>;
    case 'yakin':
      return <span className="mi mi-coral"><svg width="34" height="34" viewBox="0 0 34 34" fill="none" stroke="currentColor" strokeWidth="2.6"><circle cx="17" cy="17" r="13" /><circle cx="17" cy="17" r="7.5" /><circle cx="17" cy="17" r="2.2" fill="currentColor" stroke="none" /></svg></span>;
    case 'teams':
      return <span className="mi mi-wide mi-blue"><i className="sq b">T</i>×<i className="sq b">T</i></span>;
    case 'teamNat':
      return <span className="mi mi-wide mi-amber"><i className="sq b">T</i>×<i className="sq a">M</i></span>;
    case 'tabu':
      return <span className="mi mi-magenta"><svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 8a4 4 0 0 1 4-4h10l8 8v11a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" /><path d="M10 13h8M10 18h11" opacity=".55" /><circle cx="22.5" cy="22.5" r="6.5" fill="#fff" /><path d="M18 27l9-9" /></svg></span>;
    case 'xox':
      return <span className="mi mi-pitch mi-xox">{['X', 'O', '', '', 'X', 'O', '', '', 'X'].map((m, i) => <i key={i} className={m === 'X' ? 'x' : m === 'O' ? 'o' : ''}>{m}</i>)}</span>;
    case 'bomba':
      return <span className="mi mi-ember"><svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="14" cy="19" r="9" fill="currentColor" stroke="none" /><path d="M20 11l2.5-2.5" /><path d="M22.5 8.5c1-2.5 3-2.5 4-4" /><path d="M27 8l2 .5M26 3.5l1.5-1.5" opacity=".7" /><circle cx="11" cy="16" r="2.2" fill="#fff" stroke="none" opacity=".6" /></svg></span>;
    case 'online':
      return <span className="mi mi-dark"><svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><circle cx="16" cy="16" r="3" /><path d="M9.5 9.5a9 9 0 0 0 0 13M22.5 9.5a9 9 0 0 1 0 13M5.5 5.5a14.5 14.5 0 0 0 0 21M26.5 5.5a14.5 14.5 0 0 1 0 21" /></svg></span>;
  }
}

/* ------------------------------ Sahne üst görselleri ------------------------------ */

export function SceneArt({ id }: { id: ModeId }) {
  switch (id) {
    case 'hl':
      return <><div className="sa-card bob tilt-l"><b>?</b></div><span className="sa-vs">VS</span><div className="sa-card bob2 tilt-r"><b>?</b></div></>;
    case 'gf':
      return <>{['1', '2', '3'].map((n, i) => <div key={n} className={`sa-card sm ${i % 2 ? 'bob2' : 'bob'}`} style={{ rotate: `${-8 + i * 5}deg` }}><b>{n}</b></div>)}<div className="sa-card sm gold bob2" style={{ rotate: '8deg' }}><b>?</b></div></>;
    case 'kp':
      return <>{[0, 1, 2].map((i) => <span key={i} className="sa-path"><i className="sa-dot">?</i><i className="sa-dash" /></span>)}<i className="sa-star bob">★</i></>;
    case 'cw': {
      const L: [string, string][] = [['▸', 'a'], ['G', 'l'], ['O', 'l'], ['L', 'l'], ['', 'x'], ['', 'x'], ['', 'e'], ['', 'x'], ['İ', 'l'], ['', 'x'], ['▸', 'a'], ['S', 'l'], ['T', 'l'], ['A', 'l'], ['T', 'l'], ['', 'x'], ['', 'e'], ['', 'x'], ['', 'e'], ['', 'x']];
      return <div className="sa-grid bob">{L.map(([t, k], i) => <i key={i} className={k}>{t}</i>)}</div>;
    }
    case 'yakin':
      return (
        <div className="sa-target bob">
          <svg width="100" height="100" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="5"><circle cx="50" cy="50" r="44" /><circle cx="50" cy="50" r="28" /><circle cx="50" cy="50" r="9" fill="currentColor" stroke="none" /></svg>
          <span className="p1">220</span><span className="p2">195</span>
        </div>
      );
    case 'teams':
    case 'teamNat':
      return <><div className="sa-sq bob blue">T</div><span className="sa-x">×</span><div className={`sa-sq bob2 ${id === 'teams' ? 'blue' : 'gold'}`}>{id === 'teams' ? 'T' : 'M'}</div></>;
    case 'tabu':
      return (
        <>
          <div className="sa-tabu bob tilt-l">
            <b>OFSAYT</b>
            <ul>{['yan hakem', 'bayrak', 'çizgi', 'kural', 'pozisyon'].map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
          <span className="sa-buzz bob2">TABU!</span>
        </>
      );
    case 'xox': {
      const M = ['X', 'O', '', 'O', 'X', '', '', '', 'X'];
      const H = ['Milan', 'EURO', 'Kaleci'];
      return (
        <div className="sa-xox bob">
          <i className="sa-xh" />{H.map((h) => <i key={h} className="sa-xh">{h}</i>)}
          {[0, 1, 2].map((r) => (
            <span key={r} className="sa-xrow">
              <i className="sa-xh">{['Galatasaray', 'Real Madrid', 'Juventus'][r]}</i>
              {M.slice(r * 3, r * 3 + 3).map((m, c) => <i key={c} className={`sa-xc${m === 'X' ? ' x' : m === 'O' ? ' o' : ''}${m === 'X' ? ' win' : ''}`}>{m}</i>)}
            </span>
          ))}
        </div>
      );
    }
    case 'bomba':
      return (
        <>
          <span className="sa-bname p1 bob2">Milan</span>
          <div className="sa-bomb bob">
            <svg width="110" height="110" viewBox="0 0 120 120" aria-hidden="true"><path d="M78 30 C 88 12, 104 18, 100 6" fill="none" stroke="#ffd8a8" strokeWidth="5" strokeLinecap="round" /><rect x="66" y="26" width="18" height="14" rx="3" transform="rotate(35 75 33)" fill="#495057" /><circle cx="56" cy="68" r="40" fill="#212529" /><circle cx="42" cy="54" r="10" fill="#fff" opacity=".25" /></svg>
            <i className="sa-bclock">7,4</i>
          </div>
          <span className="sa-bname p2 bob">Real Madrid</span>
        </>
      );
    case 'online':
      return <div className="bob"><svg width="120" height="120" viewBox="0 0 120 120" fill="none" stroke="#5fe0b5" strokeWidth="4" strokeLinecap="round"><circle cx="60" cy="60" r="12" fill="#5fe0b5" stroke="none" /><path d="M38 38a31 31 0 0 0 0 44M82 38a31 31 0 0 1 0 44" /><path d="M24 24a51 51 0 0 0 0 72M96 24a51 51 0 0 1 0 72" opacity=".6" /></svg></div>;
  }
}
