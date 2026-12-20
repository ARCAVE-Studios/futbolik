/**
 * Altın + elmas bakiyesi, mağaza satın almaları, takılı görünüm ve ödül bildirimleri.
 *
 *  - Giriş yapılmamışsa (ya da bu derlemede giriş yoksa) bakiye bu cihazdadır (src/lib/economy.ts → fsg.economy.v1).
 *    Misafir altın ve elmas kazanır, joker alabilir; avatar/çerçeve/rozet/isim rengi hesaba bağlıdır (başkalarına
 *    liderlik tablolarında ve çevrimiçi maçlarda görünürler, ikisi de giriş ister).
 *  - Giriş yapınca bakiye sunucudan gelir (007_economy.sql → economy_state). Günlük giriş ödülü, oyun ödülü, haftalık
 *    liderlik elması ve satın almalar sunucu fonksiyonlarıyla yapılır; miktarları sunucu belirler.
 *    Sunucuda bu özellik kurulu değilse misafir bakiyesi kullanılır.
 *  - Ödüller ekranın altında kısa bildirimlerle gösterilir (RewardToasts).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { trackAch } from '../lib/achievements';
import { useJokers } from './JokerContext';
import { getSupabase } from '../lib/supabase';
import { istanbulDateKey } from '../lib/daily';
import {
  GAME_GOLD_DAILY_CAP, OUTCOME_TEXT, START_GOLD, STREAK_DAYS, awardGuest, loadGuestEconomy, loginGuest, parseServerEconomy,
  saveGuestEconomy, spendGuest, startGuest, type GameOutcome, type ServerEconomy,
} from '../lib/economy';
import { NO_LOOK, cleanLook, shopItem, type Look, type ShopItem } from '../data/shop';

export interface Toast { id: number; gold?: number; gems?: number; text: string; tone?: 'info' | 'big' }

export interface EconomyValue {
  ready: boolean;
  source: 'device' | 'account';
  gold: number;
  gems: number;
  /** Giriş serisi (üst üste gün) ve son ödül günü */
  streak: number;
  loginDay: string | null;
  /** Bugün oyunlardan kazanılan altın (günlük sınıra karşı) */
  gameGoldToday: number;
  /** Sahip olunan ürün kimlikleri (yalnızca hesapta) */
  owned: ReadonlySet<string>;
  /** Takılı çerçeve / rozet / isim efekti (yalnızca hesapta) */
  look: Look;
  /** Görünüm ürünleri (avatar, çerçeve, rozet, isim rengi) alınabilir mi */
  cosmetics: boolean;
  /** Oyun bitti: ödülü verir ve bildirim gösterir */
  award(outcome: GameOutcome): void;
  /** Satın alır; hata metni ya da '' */
  buy(item: ShopItem): Promise<string>;
  /** Çerçeve / rozet / isim efektini takar ya da çıkarır; hata metni ya da '' */
  setLook(look: Look): Promise<string>;
  toasts: Toast[];
  dismissToast(id: number): void;
}

const EconomyContext = createContext<EconomyValue | null>(null);

function useToday(): string {
  const [d, setD] = useState(() => istanbulDateKey());
  useEffect(() => { const t = setInterval(() => setD(istanbulDateKey()), 30_000); return () => clearInterval(t); }, []);
  return d;
}

const isSetupError = (code: string | undefined, msg: string | undefined) => /PGRST202|42883|42703|PGRST204/.test(`${code} ${msg}`) || /Could not find the function/.test(msg || '');
const BOARD_NAME: Record<string, string> = { hl: 'Hangisi Daha Fazla?', mystery: 'Gizemli Futbolcu' };
const TOAST_MS = 4200;

function buyError(msg: string): string {
  if (/insufficient/.test(msg)) return 'Bakiyen yetmiyor.';
  if (/already_owned/.test(msg)) return 'Bu ürün zaten sende.';
  if (/joker_limit/.test(msg)) return 'Joker sınırına ulaştın.';
  if (/unknown_item/.test(msg)) return 'Bu ürün artık satışta değil.';
  if (/not_owned/.test(msg)) return 'Bu ürün sende yok.';
  if (/PGRST202|Could not find the function|42883/.test(msg)) return 'Mağaza sunucuda henüz kurulmamış (007 SQL).';
  return 'İşlem yapılamadı. Bağlantını kontrol edip tekrar dene.';
}

export function EconomyProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const jokers = useJokers();
  const uid = auth.enabled ? auth.user?.id ?? null : null;
  const today = useToday();

  const [guest, setGuest] = useState(() => {
    const g = loadGuestEconomy();
    const st = startGuest(g);
    return { s: st === g ? g : saveGuestEconomy(st), started: st !== g };
  });
  const [acct, setAcct] = useState<(ServerEconomy & { uid: string }) | null>(null);
  const [acctState, setAcctState] = useState<'none' | 'loading' | 'ok' | 'off'>('none');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const capNoted = useRef<string>('');

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++seq.current;
    setToasts((cur) => [...cur.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== id)), t.tone === 'big' ? TOAST_MS + 1800 : TOAST_MS);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((cur) => cur.filter((x) => x.id !== id)), []);

  const setFrom = useCallback((id: string, data: unknown): ServerEconomy | null => {
    const p = parseServerEconomy(data);
    if (p) setAcct({ ...p, uid: id });
    return p;
  }, []);

  /** Giriş ödülü bildirimi (misafir ve hesap ortak) */
  const loginToast = useCallback((gold: number, gems: number, streak: number) => {
    trackAch({ k: 'login', streak });
    const day = ((streak - 1) % STREAK_DAYS) + 1;
    if (gems > 0) toast({ gold, gems, text: `${streak} gün üst üste giriş! Seri ödülü`, tone: 'big' });
    else toast({ gold, text: `Günlük giriş ödülü · Seri ${day}/${STREAK_DAYS}` });
  }, [toast]);

  // Giriş yapınca: durum (başlangıç altını) → günlük giriş → haftalık liderlik ödülleri
  useEffect(() => {
    setAcct(null);
    if (!uid) { setAcctState('none'); return; }
    setAcctState('loading');
    let alive = true;
    (async () => {
      const sb = await getSupabase();
      if (!sb || !alive) { if (alive) setAcctState('off'); return; }
      let ok = false;
      for (let i = 0; i < 3 && alive && !ok; i++) {
        if (i) await new Promise((r) => setTimeout(r, i * 1500));
        try {
          const { data, error } = await sb.rpc('economy_state');
          if (!alive) return;
          if (error) {
            console.warn('[ekonomi] yüklenemedi', error.code, error.message);
            if (isSetupError(error.code, error.message)) { setAcctState('off'); return; }
            continue;
          }
          const p = setFrom(uid, data);
          if (!p) { setAcctState('off'); return; }
          if (p.started) toast({ gold: START_GOLD, text: 'Hoş geldin! Başlangıç altının hesabına eklendi', tone: 'big' });
          ok = true;
        } catch (e) { console.warn('[ekonomi] yüklenemedi', e); }
      }
      if (!alive) return;
      if (!ok) { setAcctState('off'); return; }
      setAcctState('ok');
      try {
        const { data, error } = await sb.rpc('claim_daily_login');
        if (!alive) return;
        if (error) console.warn('[ekonomi] günlük giriş', error.code, error.message);
        else {
          setFrom(uid, data);
          const rw = (data as { reward?: { gold?: number; gems?: number; streak?: number; already?: boolean } })?.reward;
          if (rw && !rw.already && typeof rw.gold === 'number') loginToast(rw.gold, rw.gems ?? 0, rw.streak ?? 1);
        }
        const lb = await sb.rpc('claim_leaderboard_rewards');
        if (!alive) return;
        if (lb.error) console.warn('[ekonomi] liderlik ödülü', lb.error.code, lb.error.message);
        else {
          setFrom(uid, lb.data);
          const awards = (lb.data as { awards?: { board?: string; rank?: number; gems?: number }[] })?.awards;
          if (Array.isArray(awards)) {
            for (const a of awards) {
              if (typeof a.gems === 'number' && a.gems > 0) toast({ gems: a.gems, text: `${BOARD_NAME[a.board ?? ''] ?? 'Liderlik'} haftalık tablosunda ${a.rank}. oldun!`, tone: 'big' });
            }
          }
        }
      } catch (e) { console.warn('[ekonomi] günlük ödüller', e); }
    })();
    return () => { alive = false; };
  }, [uid, setFrom, toast, loginToast]);

  const useAccount = !!uid && acctState === 'ok' && acct?.uid === uid;
  const ready = !auth.enabled || (auth.ready && (!uid || acctState === 'ok' || acctState === 'off'));
  const guestMode = ready && !useAccount;

  // Misafir: ilk açılışta başlangıç altını, her gün ilk açılışta giriş ödülü
  useEffect(() => {
    if (!guestMode) return;
    if (guest.started) {
      toast({ gold: START_GOLD, text: 'Hoş geldin! Başlangıç altının hazır', tone: 'big' });
      setGuest((g) => ({ ...g, started: false }));
    }
    const r = loginGuest(loadGuestEconomy(), today);
    if (r) {
      setGuest((g) => ({ ...g, s: saveGuestEconomy(r.s) }));
      loginToast(r.gold, r.gems, r.streak);
    }
  }, [guestMode, today, guest.started, toast, loginToast]);

  const award = useCallback((outcome: GameOutcome) => {
    const noteCap = () => {
      if (capNoted.current === today) return;
      capNoted.current = today;
      toast({ text: `Bugün oyunlardan kazanılabilecek ${GAME_GOLD_DAILY_CAP} altına ulaştın. Yarın devam!` });
    };
    if (useAccount && uid) {
      (async () => {
        const sb = await getSupabase();
        if (!sb) return;
        try {
          const { data, error } = await sb.rpc('award_game', { p_outcome: outcome });
          if (error) { console.warn('[ekonomi] ödül', error.code, error.message); return; }
          setFrom(uid, data);
          const got = (data as { awarded?: number })?.awarded;
          if (typeof got === 'number' && got > 0) toast({ gold: got, text: OUTCOME_TEXT[outcome] });
          else noteCap();
        } catch (e) { console.warn('[ekonomi] ödül', e); }
      })();
      return;
    }
    if (!ready) return;
    const r = awardGuest(loadGuestEconomy(), outcome, today);
    setGuest((g) => ({ ...g, s: saveGuestEconomy(r.s) }));
    if (r.gold > 0) toast({ gold: r.gold, text: OUTCOME_TEXT[outcome] });
    else noteCap();
  }, [useAccount, uid, ready, today, toast, setFrom]);

  const cosmetics = useAccount;

  const buy = useCallback(async (item: ShopItem): Promise<string> => {
    if (!shopItem(item.id)) return 'Bu ürün artık satışta değil.';
    if (useAccount && uid) {
      const sb = await getSupabase();
      if (!sb) return 'Sunucuya ulaşılamadı.';
      try {
        const { data, error } = await sb.rpc('buy_item', { p_item: item.id });
        if (error) { console.warn('[mağaza] satın alınamadı', error.code, error.message); return buyError(`${error.code} ${error.message}`); }
        setFrom(uid, data);
        if (item.kind === 'joker') await jokers.reload();
        return '';
      } catch { return buyError(''); }
    }
    if (item.kind !== 'joker') return auth.enabled ? 'Avatar, çerçeve, rozet ve isim rengi için giriş yapmalısın.' : 'Bu ürünler bu sürümde yok.';
    if (!item.joker || !item.qty) return 'Bu ürün artık satışta değil.';
    const next = spendGuest(loadGuestEconomy(), item.cur, item.price);
    if (!next) return 'Bakiyen yetmiyor.';
    setGuest((g) => ({ ...g, s: saveGuestEconomy(next) }));
    jokers.grantGuest(item.joker, item.qty);
    return '';
  }, [useAccount, uid, auth.enabled, jokers, setFrom]);

  const setLook = useCallback(async (look: Look): Promise<string> => {
    if (!useAccount || !uid) return 'Görünüm için giriş yapmalısın.';
    const sb = await getSupabase();
    if (!sb) return 'Sunucuya ulaşılamadı.';
    try {
      const { data, error } = await sb.rpc('set_look', { p_frame: look.frame ?? '', p_badge: look.badge ?? '', p_fx: look.fx ?? '' });
      if (error) { console.warn('[mağaza] takılamadı', error.code, error.message); return buyError(`${error.code} ${error.message}`); }
      setFrom(uid, data);
      return '';
    } catch { return buyError(''); }
  }, [useAccount, uid, setFrom]);

  const g = guest.s;
  const owned = useMemo(() => new Set(useAccount && acct ? acct.owned : []), [useAccount, acct]);
  const look = useMemo(() => (useAccount && acct ? cleanLook({ frame: acct.frame, badge: acct.badge, fx: acct.fx }) : NO_LOOK), [useAccount, acct]);
  const a = useAccount && acct ? acct : null;
  const value = useMemo<EconomyValue>(() => ({
    ready,
    source: a ? 'account' : 'device',
    gold: a ? a.gold : g.gold,
    gems: a ? a.gems : g.gems,
    streak: a ? a.streak : g.streak,
    loginDay: a ? a.loginDay : g.loginDay,
    gameGoldToday: a ? (a.gameDay === today ? a.gameGold : 0) : (g.gameDay === today ? g.gameGold : 0),
    owned, look, cosmetics, award, buy, setLook, toasts, dismissToast,
  }), [ready, a, g, today, owned, look, cosmetics, award, buy, setLook, toasts, dismissToast]);
  return <EconomyContext.Provider value={value}>{children}</EconomyContext.Provider>;
}

const NONE: EconomyValue = {
  ready: false, source: 'device', gold: 0, gems: 0, streak: 0, loginDay: null, gameGoldToday: 0, owned: new Set(), look: NO_LOOK, cosmetics: false,
  award: () => {}, buy: async () => '', setLook: async () => '', toasts: [], dismissToast: () => {},
};
/** Sağlayıcı dışında (testler) boş, işlevsiz bir değer döner */
export const useEconomy = () => useContext(EconomyContext) ?? NONE;
