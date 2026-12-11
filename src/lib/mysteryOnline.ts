/**
 * Gizemli Futbolcu çevrimiçi liderlik tablosu: artifact'ın sunucu veritabanı (`db`), koleksiyon gf_lb.
 * Her Claude hesabı tek satır (gf_lb/<hesap id>); herkes okur, yalnızca sahibi kendi satırını yazar.
 * Sahte veya örnek veri yazılmaz. db yoksa yalnızca yerel tablo kullanılır.
 */
import type { OnlineConn } from './onlineBoard';
import { applyScore, type MysteryProfile } from '../data/mysteryStore';
import { MAX_SCORE } from './mystery';

const COLL = 'gf_lb';

const num = (v: unknown, max = MAX_SCORE) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : 0);
const cnt = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const str = (v: unknown, max = 40) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Paylaşılan veri güvenilmezdir: her alan doğrulanır, puan 0–40 aralığına kırpılır. */
export function parseMysteryRow(id: string, d: Record<string, unknown> | undefined): MysteryProfile | null {
  if (!d) return null;
  const name = str(d.name, 18).trim();
  if (!name) return null;
  const days: MysteryProfile['days'] = {};
  if (d.days && typeof d.days === 'object') {
    for (const [k, v] of Object.entries(d.days as Record<string, Record<string, unknown>>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
      days[k] = { best: num(v.best), at: str(v.at), games: cnt(v.games) };
    }
  }
  return { key: id, name, best: num(d.best), bestAt: str(d.bestAt), games: cnt(d.games), days };
}

interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean } }
interface QSnap { docs: Snap[] }

export function subscribeMysteryBoard(conn: OnlineConn, onRows: (rows: MysteryProfile[], confirmed: boolean) => void, onError: () => void): () => void {
  const coll = (conn.db as unknown as { collection(p: string): { onSnapshot(n: (s: QSnap) => void, e?: (err: unknown) => void): () => void } }).collection(COLL);
  return coll.onSnapshot(
    (s) => onRows(s.docs.map((x) => parseMysteryRow(x.id, x.data())).filter((x): x is MysteryProfile => !!x), s.docs.every((x) => !x.metadata.fromCache)),
    () => onError(),
  );
}

export async function submitMystery(conn: OnlineConn, name: string, score: number, at: string, day: string): Promise<'ok' | 'denied' | 'error'> {
  try {
    const ref = conn.db.doc(`${COLL}/${conn.uid}`);
    const snap = await ref.get();
    const prev = (snap.exists && parseMysteryRow(conn.uid, snap.data())) || { key: conn.uid, name, best: 0, bestAt: '', games: 0, days: {} };
    const next = applyScore({ ...prev, name }, score, at, day, 14);
    await ref.set({ v: 1, name, best: next.best, bestAt: next.bestAt, games: next.games, days: next.days });
    return 'ok';
  } catch (e) {
    return (e as { code?: string })?.code === 'invalid_argument' ? 'denied' : 'error';
  }
}
