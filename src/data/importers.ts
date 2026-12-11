import type { Question, Category, Difficulty } from '../types';
import { CATEGORIES, DIFFICULTIES } from '../types';
import { parseNumber } from '../lib/number';

export interface ImportResult { questions: Question[]; errors: string[] }

const CAT_ALIASES: Record<string, Category> = {
  transfer: 'transfer', ekonomi: 'transfer', 'transfer ve ekonomi': 'transfer',
  player: 'player', oyuncu: 'player', futbolcu: 'player', 'futbolcu istatistikleri': 'player',
  club: 'club', kulüp: 'club', kulup: 'club', 'kulüp istatistikleri': 'club',
  league: 'league', lig: 'league', 'lig istatistikleri': 'league', 'lig ve turnuva': 'league',
  tournament: 'tournament', turnuva: 'tournament', turnuvalar: 'tournament',
};
const DIFF_ALIASES: Record<string, Difficulty> = { easy: 'easy', kolay: 'easy', medium: 'medium', orta: 'medium', hard: 'hard', zor: 'hard' };

export const FIELDS = ['text', 'answer', 'unit', 'category', 'difficulty', 'sourceName', 'sourceUrl', 'validAsOf', 'measure', 'explanation'] as const;

export function newId(): string {
  return 'q_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function isHttpUrl(s: string): boolean {
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; }
}

/** Tek bir ham kaydı doğrular ve Question'a çevirir. */
export function normalize(rec: Record<string, unknown>, label: string): { q?: Question; error?: string } {
  const str = (k: string) => (rec[k] === undefined || rec[k] === null ? '' : String(rec[k]).trim());
  const text = str('text');
  const answer = typeof rec.answer === 'number' ? rec.answer : parseNumber(str('answer'));
  const category = CAT_ALIASES[str('category').toLowerCase()];
  const difficulty = DIFF_ALIASES[str('difficulty').toLowerCase()];
  const sourceUrl = str('sourceUrl');
  const missing: string[] = [];
  if (!text) missing.push('soru metni');
  if (answer === null || !Number.isFinite(answer)) missing.push('geçerli cevap');
  if (!str('unit')) missing.push('birim');
  if (!category) missing.push(`kategori (${CATEGORIES.join('/')})`);
  if (!difficulty) missing.push(`zorluk (${DIFFICULTIES.join('/')})`);
  if (!str('sourceName')) missing.push('kaynak adı');
  if (!isHttpUrl(sourceUrl)) missing.push('geçerli kaynak bağlantısı');
  if (!str('validAsOf')) missing.push('geçerlilik tarihi/sezonu');
  if (missing.length) return { error: `${label}: eksik veya hatalı alan → ${missing.join(', ')}` };
  return {
    q: {
      id: str('id') || newId(), text, answer: answer as number, unit: str('unit'), category, difficulty,
      sourceName: str('sourceName'), sourceUrl, validAsOf: str('validAsOf'), measure: str('measure') || undefined, explanation: str('explanation'),
    },
  };
}

function collect(records: Record<string, unknown>[], offset: number): ImportResult {
  const out: ImportResult = { questions: [], errors: [] };
  records.forEach((r, i) => {
    const res = normalize(r, `Kayıt ${i + offset}`);
    if (res.q) out.questions.push(res.q); else if (res.error) out.errors.push(res.error);
  });
  return out;
}

export function importJson(text: string): ImportResult {
  let data: unknown;
  try { data = JSON.parse(text); } catch (e) { return { questions: [], errors: ['JSON okunamadı: ' + (e as Error).message] }; }
  const arr = Array.isArray(data) ? data : (data as { questions?: unknown }).questions;
  if (!Array.isArray(arr)) return { questions: [], errors: ['JSON bir dizi ya da { "questions": [...] } olmalı.'] };
  return collect(arr as Record<string, unknown>[], 1);
}

/** RFC 4180 uyumlu basit CSV ayrıştırıcı; ayırıcı virgül veya noktalı virgül olabilir. */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function importCsv(text: string): ImportResult {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  if (rows.length < 2) return { questions: [], errors: ['CSV en az bir başlık satırı ve bir veri satırı içermeli.'] };
  const header = rows[0].map((h) => h.trim());
  const need = FIELDS.filter((f) => f !== 'explanation' && f !== 'measure' && !header.includes(f));
  if (need.length) return { questions: [], errors: ['CSV başlığında eksik sütunlar: ' + need.join(', ')] };
  const recs = rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
  return collect(recs, 2);
}

export function importAuto(text: string, fileName = ''): ImportResult {
  const t = text.trim();
  if (fileName.toLowerCase().endsWith('.csv')) return importCsv(t);
  if (t.startsWith('[') || t.startsWith('{')) return importJson(t);
  return importCsv(t);
}

export function toCsv(qs: Question[]): string {
  const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return ['id', ...FIELDS].join(',') + '\n' + qs.map((q) => [q.id, ...FIELDS.map((f) => q[f])].map(esc).join(',')).join('\n');
}
