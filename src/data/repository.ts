import type { Question, GameRecord } from '../types';
import { DEFAULT_QUESTIONS, SEED_VERSION } from './questions';

/**
 * Soru bankası deposu. Şu an tek veri kaynağı tarayıcıdaki localStorage + yerleşik banka.
 * İleride izinli bir API eklenecekse aynı arayüzü uygulayan yeni bir modül yazılabilir.
 */
const Q_KEY = 'fsg.questions.v1';
const H_KEY = 'fsg.history.v1';

interface StoredBank { seedVersion: number; questions: Question[]; deletedIds: string[] }

function read<T>(key: string): T | null {
  try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : null; } catch { return null; }
}
function write(key: string, value: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

let deleted: string[] = [];

/**
 * Eski sürüm bankasını yeni yerleşik bankayla birleştirir:
 * - Kullanıcının silmediği yeni yerleşik soruları ekler.
 * - Yerleşik sorulara yeni kategori ('tournament') ve ölçüm tanımını taşır; kullanıcının diğer düzenlemelerine dokunmaz.
 */
export function migrateBank(qs: Question[], deletedIds: string[]): Question[] {
  const defaults = new Map(DEFAULT_QUESTIONS.map((q) => [q.id, q]));
  const upgraded = qs.map((q) => {
    const d = defaults.get(q.id);
    if (!d) return q;
    const category = q.category === 'league' && d.category === 'tournament' ? d.category : q.category;
    return { ...q, category, measure: q.measure || d.measure };
  });
  const have = new Set(upgraded.map((q) => q.id));
  return upgraded.concat(DEFAULT_QUESTIONS.filter((q) => !have.has(q.id) && !deletedIds.includes(q.id)));
}

export function loadQuestions(): Question[] {
  const stored = read<StoredBank>(Q_KEY);
  if (!stored || !Array.isArray(stored.questions)) return DEFAULT_QUESTIONS.slice();
  deleted = stored.deletedIds || [];
  let qs = stored.questions;
  if (stored.seedVersion < SEED_VERSION) qs = migrateBank(qs, deleted);
  return qs;
}

export function saveQuestions(qs: Question[], removedIds: string[] = []): boolean {
  deleted = Array.from(new Set(deleted.concat(removedIds)));
  return write(Q_KEY, { seedVersion: SEED_VERSION, questions: qs, deletedIds: deleted });
}

export function resetQuestions(): Question[] {
  deleted = [];
  try { localStorage.removeItem(Q_KEY); } catch { /* yoksay */ }
  return DEFAULT_QUESTIONS.slice();
}

export function loadHistory(): GameRecord[] {
  const h = read<GameRecord[]>(H_KEY);
  return Array.isArray(h) ? h : [];
}
export function addHistory(rec: GameRecord): GameRecord[] {
  const h = [rec, ...loadHistory()].slice(0, 30);
  write(H_KEY, h);
  return h;
}
export function clearHistory(): void {
  try { localStorage.removeItem(H_KEY); } catch { /* yoksay */ }
}
