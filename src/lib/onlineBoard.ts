/**
 * Çevrimiçi liderlik tablosu: Claude Artifact'ın sunucu tarafı veritabanı (`db` yeteneği).
 *
 * - Her Claude hesabı tek satırdır: hl_lb/<hesap id>. Herkes okuyabilir, yalnızca hesap sahibi kendi satırını yazar.
 * - Sayfa claude.ai dışında (ör. indirilen HTML) açılırsa ya da oturum yoksa `db` gelmez → yalnızca yerel tablo.
 * - Sahte/örnek veri yazılmaz; tablo boşsa boş gösterilir.
 */
import { applyGame, emptyProfile, type PlayerProfile } from '../data/streakStore';

const COLL = 'hl_lb';

/* Platformun sağladığı arayüzün kullandığımız kısmı. */
interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean } }
interface QSnap { docs: Snap[] }
interface DocRef { get(): Promise<Snap>; set(d: Record<string, unknown>): Promise<void> }
interface DB { doc(p: string): DocRef; collection(p: string): { onSnapshot(n: (s: QSnap) => void, e?: (err: { code: string }) => void): () => void } }
interface UserNS { id?: () => Promise<string | null>; can?: (n: string) => Promise<boolean | null> }
interface ClaudeRT { use(n: string): Promise<unknown> }

export interface OnlineConn { db: DB; uid: string; canWrite: boolean | null }

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export async function connectOnline(timeoutMs = 15000): Promise<OnlineConn | null> {
  const c = (window as unknown as { claude?: ClaudeRT }).claude;
  if (!c || typeof c.use !== 'function') return null;
  try {
    const [db, user] = await Promise.all([withTimeout(c.use('db') as Promise<DB | null>, timeoutMs), withTimeout(c.use('user') as Promise<UserNS | null>, timeoutMs)]);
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

export function subscribeBoard(conn: OnlineConn, onRows: (rows: PlayerProfile[], confirmed: boolean) => void, onError: () => void): () => void {
  return conn.db.collection(COLL).onSnapshot(
    (s) => onRows(s.docs.map((d) => parseRow(d.id, d.data())).filter((x): x is PlayerProfile => !!x), s.docs.every((d) => !d.metadata.fromCache)),
    () => onError(),
  );
}

/** Resmî bir oyunu hesabın çevrimiçi satırına işler. Son 14 gün saklanır (günlük/haftalık filtre için yeterli). */
export async function submitOnline(conn: OnlineConn, name: string, streak: number, at: string, day: string): Promise<'ok' | 'denied' | 'error'> {
  try {
    const ref = conn.db.doc(`${COLL}/${conn.uid}`);
    const snap = await ref.get();
    const prev = (snap.exists && parseRow(conn.uid, snap.data())) || emptyProfile(conn.uid, name);
    const next = applyGame({ ...prev, name }, streak, at, day);
    const days: PlayerProfile['days'] = {};
    for (const k of Object.keys(next.days).sort().slice(-14)) days[k] = next.days[k];
    await ref.set({ v: 1, name, best: next.best, bestAt: next.bestAt, last: next.last, games: next.games, totalCorrect: next.totalCorrect, days, badges: next.badges });
    return 'ok';
  } catch (e) {
    return (e as { code?: string })?.code === 'invalid_argument' ? 'denied' : 'error';
  }
}
