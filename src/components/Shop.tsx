/**
 * Mağaza ekranı, üst çubuktaki altın/elmas sayacı ve ödül bildirimleri.
 *
 * Bölümler: Jokerler (altın) · Avatarlar (altın) · Çerçeve ve Rozetler (altın) · Elmas Avatarlar · İsim Rengi (elmas).
 * PAY-TO-WIN DEĞİL: hiçbir ürün oyunda avantaj sağlamaz. Gerçek parayla satın alma yok.
 * Katalog: src/data/shop.ts · bakiye ve satın alma: src/contexts/EconomyContext.tsx · kurallar: src/lib/economy.ts
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useEconomy } from '../contexts/EconomyContext';
import { useJokers } from '../contexts/JokerContext';
import {
  DAILY_LOGIN_GOLD, GAME_GOLD, GAME_GOLD_DAILY_CAP, LEADERBOARD_GEMS, STREAK_DAYS, STREAK_GEMS, START_GOLD, streakProgress,
} from '../lib/economy';
import { istanbulDateKey } from '../lib/daily';
import { SHOP_SECTIONS, type Look, type ShopItem } from '../data/shop';
import { Avatar } from './Avatar';
import { JokerIcon } from './Jokers';
import { Amount, Badge, Framed, FxName, GemIcon, GoldIcon } from './Cosmetics';
import { confettiBurst, sfx } from '../lib/fx';

/* ------------------------------ Üst çubuk sayacı ------------------------------ */

export function CurrencyChip({ onOpen, on }: { onOpen: () => void; on?: boolean }) {
  const e = useEconomy();
  if (!e.ready) return null;
  return (
    <button type="button" className={`cur-chip${on ? ' on' : ''}`} onClick={onOpen} data-testid="currency-chip"
      aria-label={`Mağaza: ${e.gold} altın, ${e.gems} elmas`}>
      <span><GoldIcon size={18} /><b data-testid="gold-count">{e.gold.toLocaleString('tr-TR')}</b></span>
      <span><GemIcon size={18} /><b data-testid="gem-count">{e.gems.toLocaleString('tr-TR')}</b></span>
    </button>
  );
}

/* ------------------------------ Ödül bildirimleri ------------------------------ */

export function RewardToasts() {
  const { toasts, dismissToast } = useEconomy();
  const last = useRef(0);
  useEffect(() => {
    const t = toasts[toasts.length - 1];
    if (!t || t.id <= last.current) return;
    last.current = t.id;
    if (t.gems) sfx.perfect(); else if (t.gold) sfx.reveal();
  }, [toasts]);
  if (!toasts.length) return null;
  return (
    <div className="rw-toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <button type="button" key={t.id} className={`rw-toast${t.tone === 'big' ? ' big' : ''}${t.gems ? ' gem' : ''}`} onClick={() => dismissToast(t.id)} data-testid="reward-toast">
          {(t.gold || t.gems) ? (
            <span className="rw-amts">
              {t.gold ? <span className="rw-amt gold"><GoldIcon size={20} />+{t.gold}</span> : null}
              {t.gems ? <span className="rw-amt gem"><GemIcon size={20} />+{t.gems}</span> : null}
            </span>
          ) : null}
          <span className="rw-text">{t.text}</span>
        </button>
      ))}
    </div>
  );
}

/* ------------------------------ Mağaza ------------------------------ */

type Busy = { id: string } | null;

export function Shop() {
  const e = useEconomy();
  const auth = useAuth();
  const jokers = useJokers();
  const [sec, setSec] = useState(SHOP_SECTIONS[0].key);
  const [confirm, setConfirm] = useState<ShopItem | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [msg, setMsg] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [tryOn, setTryOn] = useState<ShopItem | null>(null);
  const cards = useRef<Record<string, HTMLElement | null>>({});
  const section = SHOP_SECTIONS.find((s) => s.key === sec) ?? SHOP_SECTIONS[0];
  const name = auth.user?.name || 'Oyuncu';
  const avatar = auth.profile?.avatar ?? null;

  useEffect(() => { setTryOn(null); setMsg(null); }, [sec]);

  const owns = (it: ShopItem) => it.kind !== 'joker' && e.owned.has(it.id);
  const equipped = (it: ShopItem) =>
    (it.kind === 'avatar' && avatar === it.ref) || (it.kind === 'frame' && e.look.frame === it.ref) || (it.kind === 'badge' && e.look.badge === it.ref) || (it.kind === 'namefx' && e.look.fx === it.ref);
  const afford = (it: ShopItem) => (it.cur === 'gold' ? e.gold : e.gems) >= it.price;

  /** Önizleme: denenen ürün takılıymış gibi */
  const preview = useMemo(() => {
    const l: Look = { ...e.look };
    let av = avatar;
    if (tryOn?.kind === 'frame') l.frame = tryOn.ref;
    if (tryOn?.kind === 'badge') l.badge = tryOn.ref;
    if (tryOn?.kind === 'namefx') l.fx = tryOn.ref;
    if (tryOn?.kind === 'avatar') av = tryOn.ref;
    return { look: l, avatar: av };
  }, [e.look, avatar, tryOn]);

  const equip = async (it: ShopItem, on: boolean) => {
    setBusy({ id: it.id }); setMsg(null);
    let err = '';
    if (it.kind === 'avatar') {
      const r = await auth.saveProfile(on ? it.ref : null, auth.profile?.team ?? null);
      err = r.ok ? '' : r.message;
    } else {
      const l: Look = { ...e.look };
      if (it.kind === 'frame') l.frame = on ? it.ref : null;
      if (it.kind === 'badge') l.badge = on ? it.ref : null;
      if (it.kind === 'namefx') l.fx = on ? it.ref : null;
      err = await e.setLook(l);
    }
    setBusy(null);
    if (err) { setMsg({ id: it.id, text: err, ok: false }); return; }
    if (on) { sfx.correct(); setTryOn(null); }
  };

  const buy = async (it: ShopItem) => {
    setConfirm(null);
    setBusy({ id: it.id }); setMsg(null);
    const err = await e.buy(it);
    setBusy(null);
    if (err) { setMsg({ id: it.id, text: err, ok: false }); sfx.wrong(); return; }
    setMsg({ id: it.id, text: it.kind === 'joker' ? `+${it.qty} ${it.name.replace(/ ×\d+$/, '')} eklendi.` : 'Satın alındı!', ok: true });
    sfx.perfect();
    confettiBurst(cards.current[it.id] ?? null, it.cur === 'gem' ? 44 : 28);
  };

  const today = istanbulDateKey();
  const streakDay = streakProgress(e.loginDay, e.streak, today);

  return (
    <div className="shop" data-testid="shop">
      <section className="panel shop-head">
        <div className="shop-title">
          <h1>Mağaza</h1>
          <p className="muted">Altınla joker, avatar, çerçeve ve rozet al. Elmasla daha özel avatarlar ve isim rengi.</p>
        </div>
        <div className="shop-bal">
          <div className="bal gold"><GoldIcon size={30} /><div><b data-testid="shop-gold">{e.gold.toLocaleString('tr-TR')}</b><span>Altın</span></div></div>
          <div className="bal gem"><GemIcon size={30} /><div><b data-testid="shop-gems">{e.gems.toLocaleString('tr-TR')}</b><span>Elmas</span></div></div>
        </div>
        {e.cosmetics && (
          <div className="shop-me" aria-label="Görünümün">
            <Framed frame={preview.look.frame}><Avatar id={preview.avatar} name={name} size={56} /></Framed>
            <div>
              <span className="shop-me-name"><FxName fx={preview.look.fx}>{name}</FxName><Badge id={preview.look.badge} size={18} /></span>
              <span className="muted small">{tryOn ? `Önizleme: ${tryOn.name}` : 'Liderlik tablolarında ve çevrimiçi maçlarda böyle görünürsün.'}</span>
            </div>
          </div>
        )}
      </section>

      <section className="panel shop-earn">
        <div className="streak" aria-label={`Giriş serisi: ${streakDay}/${STREAK_DAYS}`}>
          <b>Giriş serisi</b>
          <div className="streak-dots">
            {Array.from({ length: STREAK_DAYS }, (_, i) => (
              <span key={i} className={`sd${i < streakDay ? ' on' : ''}${i === STREAK_DAYS - 1 ? ' gem' : ''}`}>{i === STREAK_DAYS - 1 ? <GemIcon size={16} /> : i + 1}</span>
            ))}
          </div>
          <span className="muted small">{STREAK_DAYS} gün üst üste gir: <Amount cur="gem" n={STREAK_GEMS} size={14} /></span>
        </div>
        <details className="earn-rules">
          <summary>Altın ve elmas nasıl kazanılır?</summary>
          <ul>
            <li><Amount cur="gold" n={DAILY_LOGIN_GOLD} size={14} /> her gün ilk girişte.</li>
            <li><Amount cur="gold" n={GAME_GOLD.win} size={14} /> tek kişilik modlarda kazanınca, <Amount cur="gold" n={GAME_GOLD.lose} size={14} /> kaybedince.</li>
            <li><Amount cur="gold" n={GAME_GOLD['online-win']} size={14} /> çevrimiçi maç kazanınca, <Amount cur="gold" n={GAME_GOLD['online-draw']} size={14} /> berabere, <Amount cur="gold" n={GAME_GOLD['online-lose']} size={14} /> kaybedince.</li>
            <li><Amount cur="gold" n={GAME_GOLD.local} size={14} /> aynı cihazda iki kişilik oyun bitince.</li>
            <li>Oyunlardan günde en çok <Amount cur="gold" n={GAME_GOLD_DAILY_CAP} size={14} /> kazanılır (bugün: {e.gameGoldToday}).</li>
            <li><Amount cur="gem" n={STREAK_GEMS} size={14} /> {STREAK_DAYS} gün üst üste girişte (her {STREAK_DAYS}. günde bir).</li>
            <li><Amount cur="gem" n={LEADERBOARD_GEMS[0]} size={14} /> / <Amount cur="gem" n={LEADERBOARD_GEMS[1]} size={14} /> / <Amount cur="gem" n={LEADERBOARD_GEMS[2]} size={14} /> Hangisi Daha Fazla? ve Gizemli Futbolcu haftalık çevrimiçi tablolarında 1. / 2. / 3. olunca{auth.enabled ? ' (giriş yapmalısın)' : ''}.</li>
            <li>Yeni oyuncular <Amount cur="gold" n={START_GOLD} size={14} /> ile başlar.</li>
          </ul>
        </details>
      </section>

      <nav className="shop-tabs" role="tablist" aria-label="Mağaza bölümleri">
        {SHOP_SECTIONS.map((s) => (
          <button key={s.key} type="button" role="tab" aria-selected={s.key === sec} className={`shop-tab${s.key === sec ? ' on' : ''}${s.key === 'gem-avatars' || s.key === 'namefx' ? ' gem' : ''}`}
            onClick={() => setSec(s.key)} data-testid={`shop-tab-${s.key}`}>
            {s.key === 'gem-avatars' || s.key === 'namefx' ? <GemIcon size={15} /> : <GoldIcon size={15} />}{s.title}
          </button>
        ))}
      </nav>

      <section className="panel shop-sec">
        <p className="muted">{section.note}</p>
        {section.items[0].kind !== 'joker' && !e.cosmetics && (
          <p className="notice shop-lock">
            {auth.enabled
              ? <>Avatar, çerçeve, rozet ve isim rengi hesabına kaydedilir ve başkalarına görünür. Almak için giriş yap. <button type="button" className="btn primary sm" onClick={() => auth.signIn()}>Giriş yap</button></>
              : 'Bu ürünler yalnızca web sürümünde, giriş yapınca alınabilir.'}
          </p>
        )}
        <div className={`shop-grid k-${section.key}`}>
          {section.items.map((it) => {
            const mine = owns(it);
            const on = equipped(it);
            const isBusy = busy?.id === it.id;
            const m = msg?.id === it.id ? msg : null;
            return (
              <article key={it.id} ref={(el) => { cards.current[it.id] = el; }} className={`shop-card ${it.cur}${mine ? ' owned' : ''}${on ? ' equipped' : ''}${tryOn?.id === it.id ? ' trying' : ''}`} data-testid={`item-${it.id}`}>
                <button type="button" className="shop-prev" onClick={() => it.kind !== 'joker' && e.cosmetics && setTryOn(tryOn?.id === it.id ? null : it)} aria-label={`${it.name} önizle`} disabled={it.kind === 'joker' || !e.cosmetics}>
                  <ItemPreview it={it} name={name} avatar={avatar} />
                </button>
                <div className="shop-info">
                  <b className="shop-name">{it.name}</b>
                  <span className="shop-desc">{it.desc}</span>
                  {it.kind === 'joker' && it.joker && <span className="muted small">Elinde: <b>{jokers.counts[it.joker]}</b></span>}
                </div>
                <div className="shop-act">
                  {mine ? (
                    on
                      ? (it.kind === 'avatar'
                        ? <span className="shop-on" data-testid="equipped">Kullanılıyor</span>
                        : <button type="button" className="btn ghost sm" disabled={isBusy} onClick={() => equip(it, false)} data-testid="unequip">Çıkar</button>)
                      : <button type="button" className="btn primary sm" disabled={isBusy} onClick={() => equip(it, true)} data-testid="equip">Kullan</button>
                  ) : (
                    <button type="button" className={`btn sm buy ${it.cur}`} disabled={isBusy || !afford(it) || (it.kind !== 'joker' && !e.cosmetics)}
                      onClick={() => setConfirm(it)} data-testid="buy" title={!afford(it) ? 'Bakiyen yetmiyor' : undefined}>
                      <Amount cur={it.cur} n={it.price} />
                    </button>
                  )}
                  {mine && on && it.kind !== 'avatar' ? <span className="shop-on small">Takılı</span> : null}
                </div>
                {m && <p className={`shop-msg ${m.ok ? 'ok' : 'err'}`} role={m.ok ? 'status' : 'alert'}>{m.text}</p>}
              </article>
            );
          })}
        </div>
      </section>

      <p className="hint shop-fair">Mağazadaki hiçbir ürün oyunda avantaj sağlamaz: avatar, çerçeve, rozet ve isim rengi yalnızca görünümdür; jokerler zaten her gün ücretsiz verilir. Gerçek parayla satın alma yoktur.{e.source === 'device' ? ' Altın ve elmasın bu cihazda saklanıyor.' : ''}</p>

      {confirm && (
        <div className="modal-back" onClick={() => setConfirm(null)}>
          <div className="modal small shop-confirm" role="dialog" aria-modal="true" aria-label="Satın al" onClick={(ev) => ev.stopPropagation()} data-testid="buy-confirm">
            <h3>{confirm.name}</h3>
            <div className="shop-confirm-prev"><ItemPreview it={confirm} name={name} avatar={avatar} big /></div>
            <p>{confirm.desc}</p>
            <p className="shop-confirm-price">Fiyat: <Amount cur={confirm.cur} n={confirm.price} size={18} /> · Kalan: <Amount cur={confirm.cur} n={(confirm.cur === 'gold' ? e.gold : e.gems) - confirm.price} size={18} /></p>
            <div className="row end">
              <button type="button" className="btn ghost" onClick={() => setConfirm(null)}>Vazgeç</button>
              <button type="button" className="btn primary" onClick={() => buy(confirm)} autoFocus data-testid="buy-ok">Satın al</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ItemPreview({ it, name, avatar, big }: { it: ShopItem; name: string; avatar: string | null; big?: boolean }) {
  const s = big ? 1.4 : 1;
  switch (it.kind) {
    case 'joker':
      return <span className="ip ip-joker">{it.joker && <JokerIcon kind={it.joker} size={44 * s} />}{(it.qty ?? 1) > 1 && <b className="ip-qty">×{it.qty}</b>}</span>;
    case 'avatar':
      return <span className="ip"><Avatar id={it.ref} size={64 * s} title={it.name} /></span>;
    case 'frame':
      return <span className="ip"><Framed frame={it.ref}><Avatar id={avatar ?? 'top'} name={name} size={52 * s} /></Framed></span>;
    case 'badge':
      return <span className="ip ip-badge"><Badge id={it.ref} size={40 * s} /></span>;
    case 'namefx':
      return <span className="ip ip-fx"><FxName fx={it.ref}>{name.split(/\s+/)[0] || name}</FxName></span>;
  }
}
