/**
 * Çevrimiçi liderlik tabloları: ortak arayüz + claude.ai artifact arka ucu.
 *
 * İki arka uç var, ikisi de aynı `OnlineConn` arayüzünü verir:
 *  - Web (Vercel) derlemesi: Supabase (src/lib/supabaseBoard.ts). giriş yapan herkes (e-posta ya da Google) yazar,
 *    giriş yapmayanlar tabloyu okur.
 *  - Tek dosyalık artifact derlemesi: Claude Artifact'ın sunucu veritabanı (`db` yeteneği). claude.ai
 *    artifact sayfaları başka sunuculara istek atamadığı için orada Supabase kullanılamaz.
 *    Her Claude hesabı tek satırdır: hl_lb/<hesap id>. Herkes okur, yalnızca hesap sahibi kendi satırını yazar.
 *
 * Hiçbir arka uç yoksa (ör. indirilen HTML) yalnızca yerel tablo kullanılır.
 * Sahte/örnek veri yazılmaz; tablo boşsa boş gösterilir.
 */
import { applyGame, emptyProfile, type PlayerProfile } from '../data/streakStore';

const COLL = 'hl_lb';

/** Çevrimiçi tabloda listelenen sıra sayısı (Supabase). */
export const BOARD_LIMIT = 20;

export type SubmitResult = 'ok' | 'denied' | 'error';

/** Bir liderlik tablosuna bağlantı (P = satır tipi: PlayerProfile ya da MysteryProfile). */
export interface OnlineConn<P = unknown> {
  kind: 'artifact' | 'supabase';
  /** Oturum açmış kullanıcının kimliği; null = yalnızca okuma (giriş yapılmamış). */
  uid: string | null;
  /** Yazma izni (artifact'ta hesabın rolü); null = bilinmiyor, denenir. */
  canWrite: boolean | null;
  subscribe(onRows: (rows: P[], confirmed: boolean) => void, onError: () => void): () => void;
  submit(name: string, score: number, at: string, day: string): Promise<SubmitResult>;
}

/* Platformun sağladığı arayüzün kullandığımız kısmı. */
interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean } }
interface QSnap { docs: Snap[] }
interface DocRef { get(): Promise<Snap>; set(d: Record<string, unknown>): Promise<void> }
export interface ArtifactDB { doc(p: string): DocRef; collection(p: string): { onSnapshot(n: (s: QSnap) => void, e?: (err: unknown) => void): () => void } }
interface UserNS { id?: () => Promise<string | null>; can?: (n: string) => Promise<boolean | null> }
interface ClaudeRT { use(n: string): Promise<unknown> }

export interface ArtifactConn { db: ArtifactDB; uid: string; canWrite: boolean | null }

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

/** claude.ai artifact çalışma ortamına bağlanır (birkaç saniye hazır olmasını bekler). */
export async function connectArtifactDb(timeoutMs = 15000): Promise<ArtifactConn | null> {
  for (let i = 0; i < 15 && !(window as unknown as { claude?: unknown }).claude; i++) await new Promise((r) => setTimeout(r, 200));
  const c = (window as unknown as { claude?: ClaudeRT }).claude;
  if (!c || typeof c.use !== 'function') return null;
  try {
    const [db, user] = await Promise.all([withTimeout(c.use('db') as Promise<ArtifactDB | null>, timeoutMs), withTimeout(c.use('user') as Promise<UserNS | null>, timeoutMs)]);
    if (!db || !user || typeof user.id !== 'function') return null;
    const uid = await user.id();
    if (!uid) return null;
    let canWrite: boolean | null = null;
    try { canWrite = typeof user.can === 'function' ? await user.can('data.write') : null; } catch { canWrite = null; }
    return { db, uid, canWrite };
  } catch { return null; }
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const str = (v: unknown, max = 40) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Paylaşılan veri güvenilmezdir: her alan doğrulanarak profile çevrilir. */
export function parseRow(id: string, d: Record<string, unknown> | undefined): PlayerProfile | null {
  if (!d) return null;
  const name = str(d.name, 18).trim();
  if (!name) return null;
  const days: PlayerProfile['days'] = {};
  if (d.days && typeof d.days === 'object') {
    for (const [k, v] of Object.entries(d.days as Record<string, Record<string, unknown>>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
      days[k] = { best: num(v.best), at: str(v.at), games: num(v.games), correct: num(v.correct) };
    }
  }
  const badges: Record<string, string> = {};
  if (d.badges && typeof d.badges === 'object') for (const [k, v] of Object.entries(d.badges as Record<string, unknown>)) if (/^\d+$/.test(k)) badges[k] = str(v);
  return { key: id, name, best: num(d.best), bestAt: str(d.bestAt), last: num(d.last), games: num(d.games), totalCorrect: num(d.totalCorrect), days, badges };
}

/** Hangisi Daha Fazla? tablosu için artifact `db` arka ucu. */
export function artifactHLBoard(a: ArtifactConn): OnlineConn<PlayerProfile> {
  return {
    kind: 'artifact', uid: a.uid, canWrite: a.canWrite,
    subscribe: (onRows, onError) => a.db.collection(COLL).onSnapshot(
      (s) => onRows(s.docs.map((d) => parseRow(d.id, d.data())).filter((x): x is PlayerProfile => !!x), s.docs.every((d) => !d.metadata.fromCache)),
      () => onError(),
    ),
    /** Resmî bir oyunu hesabın satırına işler. Son 14 gün saklanır (günlük/haftalık filtre için yeterli). */
    async submit(name, streak, at, day) {
      try {
        const ref = a.db.doc(`${COLL}/${a.uid}`);
        const snap = await ref.get();
        const prev = (snap.exists && parseRow(a.uid, snap.data())) || emptyProfile(a.uid, name);
        const next = applyGame({ ...prev, name }, streak, at, day);
        const days: PlayerProfile['days'] = {};
        for (const k of Object.keys(next.days).sort().slice(-14)) days[k] = next.days[k];
        await ref.set({ v: 1, name, best: next.best, bestAt: next.bestAt, last: next.last, games: next.games, totalCorrect: next.totalCorrect, days, badges: next.badges });
        return 'ok';
      } catch (e) {
        return (e as { code?: string })?.code === 'invalid_argument' ? 'denied' : 'error';
      }
    },
  };
}

/**
 * Bu derlemenin çevrimiçi tablosunu açar: web derlemesinde Supabase (uid = giriş yapan kullanıcı ya da null),
 * artifact derlemesinde claude.ai `db`. Hiçbiri yoksa null (yalnızca yerel tablo).
 */
export async function openHLBoard(uid: string | null): Promise<OnlineConn<PlayerProfile> | null> {
  if (__SUPABASE__) {
    const { supabaseBoard } = await import('./supabaseBoard');
    return supabaseBoard('hl', uid);
  }
  const a = await connectArtifactDb();
  return a ? artifactHLBoard(a) : null;
}
