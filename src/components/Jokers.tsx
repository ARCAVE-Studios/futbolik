/**
 * Joker arayüzü: simgeler, üst çubuktaki joker sayacı, günlük "Hangi jokeri istiyorsun?" penceresi ve Süre Dondur düğmesi.
 * Envanter: src/contexts/JokerContext.tsx · kurallar: src/lib/jokers.ts
 */
import { useEffect, useRef, useState } from 'react';
import { useJokers } from '../contexts/JokerContext';
import { FREEZE_MS, JOKER_INFO, JOKER_KINDS, WELCOME_JOKERS, freezesUsed, type Freezable, type JokerKind } from '../lib/jokers';
import { confettiBurst, sfx } from '../lib/fx';
import { formatCountdown, msUntilNextDay } from '../lib/daily';

export function JokerIcon({ kind, size = 22 }: { kind: JokerKind; size?: number }) {
  if (kind === 'freeze') {
    return (
      <svg className="jk-icon freeze" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#e3f4ff" stroke="#7cc4f2" strokeWidth="1.4" />
        <g stroke="#2f80ed" strokeWidth="1.9" strokeLinecap="round" fill="none">
          <path d="M12 4.5v15M5.5 8.25l13 7.5M5.5 15.75l13-7.5" />
          <path d="M10 5.8l2 1.6 2-1.6M10 18.2l2-1.6 2 1.6M5.6 10.6l2.4-.4-.9-2.4M18.4 13.4l-2.4.4.9 2.4M7.1 16.2l.9-2.4-2.4-.4M16.9 7.8l-.9 2.4 2.4.4" />
        </g>
      </svg>
    );
  }
  return (
    <svg className="jk-icon letter" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#fff4dc" stroke="#f5a623" strokeWidth="1.4" />
      <path d="M7.4 17.5L12 6.3l4.6 11.2M9 13.6h6" fill="none" stroke="#b86e00" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18.6 3.6l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" fill="#f5a623" />
    </svg>
  );
}

/** Üst çubuk: iki jokerin sayısı; günlük joker alınmadıysa nokta yanar. Tıklayınca günlük joker penceresi açılır. */
export function JokerChip() {
  const j = useJokers();
  if (!j.ready) return null;
  return (
    <button type="button" className={`jk-chip${!j.claimedToday ? ' due' : ''}`} onClick={j.openDaily}
      aria-label={`Jokerler: ${j.counts.freeze} Süre Dondur, ${j.counts.letter} Harf Aç${!j.claimedToday ? '. Günlük jokerin hazır' : ''}`} data-testid="joker-chip">
      <span><JokerIcon kind="freeze" size={18} /><b data-testid="joker-count-freeze">{j.counts.freeze}</b></span>
      <span><JokerIcon kind="letter" size={18} /><b data-testid="joker-count-letter">{j.counts.letter}</b></span>
      {!j.claimedToday && <i className="jk-dot" aria-hidden="true" />}
    </button>
  );
}

/** Açılış ekranı yeterince bitti mi? (index.html'deki #splash kaybolunca) */
function useSplashGone(): boolean {
  const gone = () => { const el = document.getElementById('splash'); return !el || el.classList.contains('sp-out'); };
  const [g, setG] = useState(gone);
  useEffect(() => {
    if (g) return;
    const t = setInterval(() => { if (gone()) { setG(true); clearInterval(t); } }, 250);
    return () => clearInterval(t);
  }, [g]);
  return g;
}

/**
 * Günlük joker penceresi. Gün içinde ilk açılışta (oyun sürmüyorsa ve başka pencere açık değilse) kendiliğinden açılır.
 * Oyuncu iki jokerden birini seçer; bugün zaten aldıysa envanteri ve yeni jokere kalan süreyi gösterir.
 */
export function DailyJokerDialog({ blocked }: { blocked: boolean }) {
  const j = useJokers();
  const splashGone = useSplashGone();
  const { openDaily } = j;
  const auto = j.ready && splashGone && !blocked && !j.claimedToday && !j.snoozed && !j.dailyOpen;
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(openDaily, 700);
    return () => clearTimeout(t);
  }, [auto, openDaily]);
  if (!j.dailyOpen || blocked) return null;
  return <DailyBody />;
}

function DailyBody() {
  const j = useJokers();
  const [picked, setPicked] = useState<JokerKind | null>(null);
  const [got, setGot] = useState<JokerKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [left, setLeft] = useState(msUntilNextDay());
  const cardRefs = useRef<Partial<Record<JokerKind, HTMLButtonElement | null>>>({});
  const choosing = !j.claimedToday && !got;

  useEffect(() => { const t = setInterval(() => setLeft(msUntilNextDay()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) j.closeDaily(choosing); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [busy, choosing, j]);

  const claim = async (kind: JokerKind) => {
    if (busy) return;
    setPicked(kind);
    setBusy(true); setErr('');
    const e = await j.claimDaily(kind);
    setBusy(false);
    if (e) { setErr(e); return; }
    setGot(kind);
    sfx.perfect();
    confettiBurst(cardRefs.current[kind], 36);
  };

  return (
    <div className="modal-back" onClick={() => { if (!busy) j.closeDaily(choosing); }}>
      <div className="modal small jk-modal" role="dialog" aria-modal="true" aria-label="Günlük joker" onClick={(e) => e.stopPropagation()} data-testid="joker-dialog">
        <div className="auth-head">
          <h3>{choosing ? 'Hangi jokeri istiyorsun?' : got ? 'Jokerin hazır!' : 'Jokerlerin'}</h3>
          <button type="button" className="auth-x" aria-label="Kapat" onClick={() => j.closeDaily(choosing)} disabled={busy}>×</button>
        </div>

        {j.welcomed && (
          <div className="jk-welcome" data-testid="joker-welcome">
            <b>Hoş geldin hediyesi</b>
            <span>Her jokerden {WELCOME_JOKERS} adet {j.source === 'account' ? 'hesabına' : 'envanterine'} eklendi.</span>
          </div>
        )}

        {choosing ? (
          <p className="muted">Her gün bir joker senin. Birini seç; jokerler birikir, süresi dolmaz.</p>
        ) : got ? (
          <p className="jk-got" role="status"><b>+1 {JOKER_INFO[got].name}</b> eklendi. Yarın yeni bir joker seçebilirsin.</p>
        ) : (
          <p className="muted">Bugünün jokerini aldın. Yeni joker <b className="mono">{formatCountdown(left)}</b> sonra.</p>
        )}

        <div className="jk-cards" role={choosing ? 'radiogroup' : undefined} aria-label={choosing ? 'Joker seç' : undefined}>
          {JOKER_KINDS.map((k) => (
            <button key={k} type="button" ref={(el) => { cardRefs.current[k] = el; }}
              className={`jk-card ${k}${picked === k ? ' on' : ''}${got === k ? ' got' : ''}`}
              disabled={!choosing || busy} onClick={() => claim(k)} data-testid={`joker-pick-${k}`}>
              <JokerIcon kind={k} size={44} />
              <b>{JOKER_INFO[k].name}</b>
              <span className="jk-desc">{JOKER_INFO[k].desc}</span>
              <span className="jk-where">{JOKER_INFO[k].where}</span>
              <span className="jk-have">Elinde: <b>{j.counts[k]}</b></span>
            </button>
          ))}
        </div>

        {err && <p className="err" role="alert">{err}</p>}
        <div className="row end">
          {choosing
            ? <button type="button" className="btn ghost sm" onClick={() => j.closeDaily(true)} disabled={busy}>Sonra seçerim</button>
            : <button type="button" className="btn primary" onClick={() => j.closeDaily()} data-testid="joker-done">Tamam</button>}
        </div>
        {j.source === 'device' && <p className="hint small">Jokerlerin bu cihazda saklanıyor.</p>}
      </div>
    </div>
  );
}

/**
 * Süre Dondur düğmesi. Niyet gönderilir; joker ancak oyun durumu dondurmayı onaylayınca (sunucu/ev sahibi kabul edince)
 * envanterden düşer. Oyuncu başına raunt/soru başına bir kez.
 */
export function FreezeButton({ s, seat, round, onFreeze, disabled }: { s: Freezable; seat: 0 | 1; round: number; onFreeze: () => void; disabled?: boolean }) {
  const j = useJokers();
  const used = freezesUsed(s, seat);
  const pending = useRef<{ round: number; used: number } | null>(null);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    if (p.round !== round) { pending.current = null; setWaiting(false); return; }
    if (used > p.used) {
      pending.current = null;
      setWaiting(false);
      j.spend('freeze');
      sfx.reveal();
    }
  }, [used, round, j]);
  // Yanıt gelmezse (bağlantı) düğme yeniden açılsın
  useEffect(() => { if (!waiting) return; const t = setTimeout(() => { pending.current = null; setWaiting(false); }, 4000); return () => clearTimeout(t); }, [waiting]);

  const count = j.counts.freeze;
  const off = disabled || used > 0 || count <= 0 || waiting || !j.ready;
  const click = () => {
    if (off) return;
    pending.current = { round, used };
    setWaiting(true);
    onFreeze();
  };
  return (
    <button type="button" className={`jk-use freeze${used ? ' used' : ''}`} onClick={click} disabled={off}
      title={used ? 'Bu rauntta kullandın' : count <= 0 ? 'Süre Dondur jokerin yok' : `Süreyi ${FREEZE_MS / 1000} sn dondur`}
      aria-label={`Süre Dondur jokeri (${count} adet)`} data-testid={`freeze-${seat}`}>
      <JokerIcon kind="freeze" size={20} />
      <span>{used ? 'Donduruldu' : 'Süreyi dondur'}</span>
      <b className="jk-count">{count}</b>
    </button>
  );
}
