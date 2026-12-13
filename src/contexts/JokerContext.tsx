/**
 * Joker envanteri (Süre Dondur, Harf Aç) ve günlük joker.
 *
 *  - Giriş yapılmamışsa (ya da bu derlemede giriş yoksa) envanter bu cihazdadır (src/lib/jokers.ts → fsg.jokers.v1).
 *    İlk açılışta yeni oyuncu hediyesi (her jokerden 10) verilir.
 *  - Giriş yapınca sayılar sunucudan gelir (006_jokers.sql → joker_state); hesap ilk kez açıldığında hediye sunucuda
 *    verilir. Harcama ve günlük joker de sunucu fonksiyonlarıyla yapılır; ekrandaki sayı hemen güncellenir, sunucu
 *    reddederse sunucudaki değere dönülür. Sunucuda bu özellik kurulu değilse misafir envanteri kullanılır.
 *  - Çıkış yapınca bu cihazın misafir envanterine dönülür (hesaptaki jokerler hesapta kalır).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { getSupabase } from '../lib/supabase';
import { istanbulDateKey } from '../lib/daily';
import {
  MAX_JOKERS, claimGuestDaily, loadGuestJokers, parseServerJokers, saveGuestJokers, spendGuest, welcomeGuest,
  type JokerCounts, type JokerKind,
} from '../lib/jokers';

export interface JokerValue {
  /** İlk yükleme bitti mi (giriş yapan oyuncuda sunucu yanıtı geldi mi) */
  ready: boolean;
  counts: JokerCounts;
  /** Envanter nerede: bu cihaz ya da hesap */
  source: 'device' | 'account';
  /** Bugünün jokeri alındı mı */
  claimedToday: boolean;
  /** Bu açılışta yeni oyuncu hediyesi verildi (günlük pencerede "hoş geldin" yazar) */
  welcomed: boolean;
  /** Günlük jokeri alır; hata metni ya da '' */
  claimDaily(kind: JokerKind): Promise<string>;
  /** Bir joker harcar; elde yoksa false. Ekrandaki sayı hemen düşer. */
  spend(kind: JokerKind): boolean;
  /** Günlük joker penceresi açık mı */
  dailyOpen: boolean;
  openDaily(): void;
  /** Pencereyi kapatır; `later` ise bu oturumda kendiliğinden bir daha açılmaz */
  closeDaily(later?: boolean): void;
  /** Kullanıcı "sonra" dedi mi (bu oturum) */
  snoozed: boolean;
  /** Misafir envanterine joker ekler (mağazadan altınla alınca) */
  grantGuest(kind: JokerKind, qty: number): void;
  /** Hesap envanterini sunucudan yeniden okur (mağazadan alınca sunucu zaten ekledi) */
  reload(): Promise<void>;
}

const JokerContext = createContext<JokerValue | null>(null);

/** İstanbul gününü takip eder (gece yarısı yeni günlük joker hakkı doğar) */
function useToday(): string {
  const [d, setD] = useState(() => istanbulDateKey());
  useEffect(() => { const t = setInterval(() => setD(istanbulDateKey()), 30_000); return () => clearInterval(t); }, []);
  return d;
}

const isSetupError = (code: string | undefined, msg: string | undefined) => /PGRST202|42883|42703|PGRST204/.test(`${code} ${msg}`) || /Could not find the function/.test(msg || '');

export function JokerProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const uid = auth.enabled ? auth.user?.id ?? null : null;
  const today = useToday();

  const [guest, setGuest] = useState(() => {
    const g = loadGuestJokers();
    const w = welcomeGuest(g);
    return w === g ? { s: g, welcomed: false } : { s: saveGuestJokers(w), welcomed: true };
  });
  /** Hesap envanteri; null = giriş yok, yükleniyor ya da sunucuda kurulu değil */
  const [acct, setAcct] = useState<{ uid: string; counts: JokerCounts; daily: string | null; welcomed: boolean } | null>(null);
  const [acctState, setAcctState] = useState<'none' | 'loading' | 'ok' | 'off'>('none');
  const [dailyOpen, setDailyOpen] = useState(false);
  const [snoozed, setSnoozed] = useState(false);
  const acctRef = useRef(acct);
  acctRef.current = acct;

  const refresh = useCallback(async (id: string, alive: () => boolean = () => true) => {
    const sb = await getSupabase();
    if (!sb || !alive()) { setAcctState('off'); return; }
    for (let i = 0; i < 3 && alive(); i++) {
      if (i) await new Promise((r) => setTimeout(r, i * 1500));
      try {
        const { data, error } = await sb.rpc('joker_state');
        if (!alive()) return;
        if (error) {
          console.warn('[joker] yüklenemedi', error.code, error.message);
          if (isSetupError(error.code, error.message)) { setAcctState('off'); return; }
          continue;
        }
        const p = parseServerJokers(data);
        if (!p) { setAcctState('off'); return; }
        setAcct((prev) => ({ uid: id, counts: p.counts, daily: p.daily, welcomed: p.welcomed || (prev?.uid === id && prev.welcomed) }));
        setAcctState('ok');
        return;
      } catch (e) { console.warn('[joker] yüklenemedi', e); }
    }
    if (alive()) setAcctState('off');
  }, []);

  useEffect(() => {
    setAcct(null);
    setSnoozed(false);
    setDailyOpen(false);
    if (!uid) { setAcctState('none'); return; }
    setAcctState('loading');
    let alive = true;
    refresh(uid, () => alive);
    return () => { alive = false; };
  }, [uid, refresh]);

  const useAccount = !!uid && acctState === 'ok' && acct?.uid === uid;
  const ready = !auth.enabled || (auth.ready && (!uid || acctState === 'ok' || acctState === 'off'));
  const counts = useAccount && acct ? acct.counts : guest.s.counts;
  const claimedToday = useAccount && acct ? acct.daily === today : guest.s.daily === today;
  const welcomed = useAccount && acct ? acct.welcomed : guest.welcomed;

  const claimDaily = useCallback(async (kind: JokerKind): Promise<string> => {
    if (useAccount && uid) {
      const sb = await getSupabase();
      if (!sb) return 'Sunucuya ulaşılamadı.';
      try {
        const { data, error } = await sb.rpc('claim_daily_joker', { p_kind: kind });
        if (error) {
          console.warn('[joker] günlük joker alınamadı', error.code, error.message);
          if (/already_claimed/.test(error.message)) { await refresh(uid); return ''; }
          return 'Joker alınamadı. Bağlantını kontrol edip tekrar dene.';
        }
        const p = parseServerJokers(data);
        if (p) setAcct({ uid, counts: p.counts, daily: p.daily, welcomed: acctRef.current?.welcomed ?? false });
        return '';
      } catch { return 'Joker alınamadı. Bağlantını kontrol edip tekrar dene.'; }
    }
    setGuest((g) => {
      const next = claimGuestDaily(loadGuestJokers(), kind, today);
      return next ? { ...g, s: saveGuestJokers(next) } : { ...g, s: loadGuestJokers() };
    });
    return '';
  }, [useAccount, uid, today, refresh]);

  const spend = useCallback((kind: JokerKind): boolean => {
    if (useAccount && uid) {
      const a = acctRef.current;
      if (!a || a.counts[kind] <= 0) return false;
      const next = { ...a, counts: { ...a.counts, [kind]: a.counts[kind] - 1 } };
      acctRef.current = next;
      setAcct(next);
      (async () => {
        const sb = await getSupabase();
        if (!sb) return;
        try {
          const { data, error } = await sb.rpc('use_joker', { p_kind: kind });
          if (error) { console.warn('[joker] harcanamadı', error.code, error.message); await refresh(uid); return; }
          const p = parseServerJokers(data);
          // Aynı anda birden çok harcama olabilir: sunucunun sayısı yerelden fazlaysa yerel (daha yeni) kalır
          if (p) setAcct((cur) => (cur && cur.uid === uid ? { ...cur, counts: { freeze: Math.min(cur.counts.freeze, p.counts.freeze), letter: Math.min(cur.counts.letter, p.counts.letter) } } : cur));
        } catch (e) { console.warn('[joker] harcanamadı', e); }
      })();
      return true;
    }
    const next = spendGuest(loadGuestJokers(), kind);
    if (!next) return false;
    setGuest((g) => ({ ...g, s: saveGuestJokers(next) }));
    return true;
  }, [useAccount, uid, refresh]);

  const grantGuest = useCallback((kind: JokerKind, qty: number) => {
    const cur = loadGuestJokers();
    const next = { ...cur, counts: { ...cur.counts, [kind]: Math.min(MAX_JOKERS, cur.counts[kind] + Math.max(0, Math.floor(qty))) } };
    setGuest((g) => ({ ...g, s: saveGuestJokers(next) }));
  }, []);
  const reload = useCallback(async () => { if (uid) await refresh(uid); }, [uid, refresh]);

  const openDaily = useCallback(() => setDailyOpen(true), []);
  const closeDaily = useCallback((later?: boolean) => { setDailyOpen(false); if (later) setSnoozed(true); }, []);

  const value = useMemo<JokerValue>(() => ({
    ready, counts, source: useAccount ? 'account' : 'device', claimedToday, welcomed, claimDaily, spend, dailyOpen, openDaily, closeDaily, snoozed, grantGuest, reload,
  }), [ready, counts, useAccount, claimedToday, welcomed, claimDaily, spend, dailyOpen, openDaily, closeDaily, snoozed, grantGuest, reload]);
  return <JokerContext.Provider value={value}>{children}</JokerContext.Provider>;
}

/** Sağlayıcı dışında (testler) boş, harcanamaz bir envanter döner */
const NONE: JokerValue = {
  ready: false, counts: { freeze: 0, letter: 0 }, source: 'device', claimedToday: true, welcomed: false,
  claimDaily: async () => '', spend: () => false, dailyOpen: false, openDaily: () => {}, closeDaily: () => {}, snoozed: false, grantGuest: () => {}, reload: async () => {},
};
export const useJokers = () => useContext(JokerContext) ?? NONE;
