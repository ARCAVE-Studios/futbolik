/**
 * Başarım rozetleri arayüzü: Profil'deki vitrin + tüm rozetler, rozet ayrıntısı ve "Yeni rozet!" bildirimi.
 * Mantık ve katalog: src/lib/achievements.ts · stiller: styles.css "Başarım rozetleri" bölümü.
 */
import { useEffect, useState } from 'react';
import { ACHIEVEMENTS, ACH_EVENT, SHOWCASE_MAX, TIER_NAME, achDef, loadAch, saveAch, toggleShowcase, type AchDef, type AchStore } from '../lib/achievements';
import { sfx } from '../lib/fx';

export function AchMedal({ a, earned, size = 56 }: { a: AchDef; earned: boolean; size?: number }) {
  return (
    <span className={`ach-medal t-${a.tier}${earned ? '' : ' locked'}`} style={{ width: size, height: size, fontSize: size * 0.44 }} aria-hidden="true">
      <span className="ach-ic">{earned ? a.icon : '🔒'}</span>
    </span>
  );
}

function useAchStore(): [AchStore, (s: AchStore) => void] {
  const [store, setStore] = useState(loadAch);
  useEffect(() => {
    const on = () => setStore(loadAch());
    window.addEventListener(ACH_EVENT, on);
    return () => window.removeEventListener(ACH_EVENT, on);
  }, []);
  return [store, (s) => setStore(saveAch(s))];
}

/** Profil sekmesindeki rozet bölümü */
export function ProfileAchievements() {
  const [store, setStore] = useAchStore();
  const [open, setOpen] = useState<AchDef | null>(null);
  const [all, setAll] = useState(false);
  const count = Object.keys(store.earned).length;
  const shown = store.showcase.map(achDef).filter((a): a is AchDef => !!a);
  const groups = [...new Set(ACHIEVEMENTS.map((a) => a.group))];
  return (
    <section className="scene-card ach-sec" data-testid="ach-section">
      <div className="row between">
        <h2>Rozetlerim</h2>
        <span className="ach-count">{count}/{ACHIEVEMENTS.length}</span>
      </div>
      <div className="ach-showcase" data-testid="ach-showcase">
        {Array.from({ length: SHOWCASE_MAX }, (_, i) => {
          const a = shown[i];
          return a ? (
            <button key={a.id} type="button" className="ach-slot" onClick={() => setOpen(a)}>
              <AchMedal a={a} earned size={64} /><b>{a.title}</b><small>{TIER_NAME[a.tier]}</small>
            </button>
          ) : (
            <span key={`e${i}`} className="ach-slot empty"><span className="ach-medal empty" style={{ width: 64, height: 64 }} /><small>Boş vitrin</small></span>
          );
        })}
      </div>
      <p className="ach-hint">{count ? 'Bir rozete dokun, vitrine ekle ya da çıkar. Vitrinde en çok 3 rozet durur.' : 'Oyunlarda hedeflere ulaştıkça rozet kazanırsın. İlk rozetler vitrine kendiliğinden yerleşir.'}</p>
      <button type="button" className="btn ghost sm ach-all-btn" onClick={() => setAll((v) => !v)} data-testid="ach-toggle-all">
        {all ? 'Rozetleri gizle' : `Tüm rozetler (${ACHIEVEMENTS.length})`}
      </button>
      {all && groups.map((g) => (
        <div key={g} className="ach-group">
          <h3>{g}</h3>
          <div className="ach-grid">
            {ACHIEVEMENTS.filter((a) => a.group === g).map((a) => {
              const got = !!store.earned[a.id];
              const v = Math.min(a.value(store.stats), a.goal);
              return (
                <button key={a.id} type="button" className={`ach-cell${got ? ' got' : ''}${store.showcase.includes(a.id) ? ' pinned' : ''}`} onClick={() => setOpen(a)} data-testid={`ach-${a.id}`}>
                  <AchMedal a={a} earned={got} size={48} />
                  <b>{a.title}</b>
                  {!got && a.goal > 1 && <span className="ach-bar"><i style={{ width: `${(v / a.goal) * 100}%` }} /></span>}
                  {!got && a.goal > 1 && <small>{v}/{a.goal}</small>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {open && (
        <AchDetail a={open} store={store} onClose={() => setOpen(null)}
          onToggle={() => { setStore(toggleShowcase(store, open.id)); }} />
      )}
    </section>
  );
}

function AchDetail({ a, store, onClose, onToggle }: { a: AchDef; store: AchStore; onClose: () => void; onToggle: () => void }) {
  const at = store.earned[a.id];
  const pinned = store.showcase.includes(a.id);
  const full = !pinned && store.showcase.length >= SHOWCASE_MAX;
  const v = Math.min(a.value(store.stats), a.goal);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal small ach-detail" role="dialog" aria-modal="true" aria-labelledby="ach-d-title" onClick={(e) => e.stopPropagation()} data-testid="ach-detail">
        <AchMedal a={a} earned={!!at} size={96} />
        <span className={`ach-tier t-${a.tier}`}>{TIER_NAME[a.tier]}</span>
        <h3 id="ach-d-title">{a.title}</h3>
        <p>{a.desc}</p>
        {at ? <p className="muted small">{new Date(at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })} tarihinde kazandın</p>
          : <p className="muted small">İlerleme: {v}/{a.goal}</p>}
        {full && <p className="muted small">Vitrin dolu. Önce vitrinden bir rozet çıkar.</p>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>Kapat</button>
          {at && <button type="button" className="btn" disabled={full} onClick={onToggle} data-testid="ach-pin">{pinned ? 'Vitrinden çıkar' : 'Vitrine ekle'}</button>}
        </div>
      </div>
    </div>
  );
}

/** Yeni rozet kazanınca ekranın üstünde kısa bildirim */
export function AchievementToasts() {
  const [list, setList] = useState<{ key: number; a: AchDef }[]>([]);
  useEffect(() => {
    let seq = 0;
    const on = (ev: Event) => {
      const ids = ((ev as CustomEvent).detail?.fresh ?? []) as string[];
      const fresh = ids.map(achDef).filter((a): a is AchDef => !!a);
      if (!fresh.length) return;
      try { sfx.fanfare(); } catch { /* ses yok */ }
      for (const a of fresh) {
        const key = ++seq;
        setList((cur) => [...cur.slice(-2), { key, a }]);
        setTimeout(() => setList((cur) => cur.filter((x) => x.key !== key)), 4800);
      }
    };
    window.addEventListener(ACH_EVENT, on);
    return () => window.removeEventListener(ACH_EVENT, on);
  }, []);
  if (!list.length) return null;
  return (
    <div className="ach-toasts" aria-live="polite">
      {list.map(({ key, a }) => (
        <div key={key} className={`ach-toast t-${a.tier}`} data-testid="ach-toast">
          <AchMedal a={a} earned size={44} />
          <span><small>Yeni rozet · {TIER_NAME[a.tier]}</small><b>{a.title}</b></span>
        </div>
      ))}
    </div>
  );
}
