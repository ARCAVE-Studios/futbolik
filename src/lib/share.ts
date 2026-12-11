import type { DailyRecord } from '../data/dailyStore';
import { formatDayTr } from './daily';

/** Raund puanını cevabı ele vermeyen bir simgeye çevirir. */
export const MARK = (p: number) => (p >= 2 ? '🎯' : p === 1 ? '✅' : '⬜');

/** Paylaşım metni: oyuncu adları, puanlar ve raund simgeleri. Soru metni ve cevaplar BULUNMAZ. */
export function shareText(rec: DailyRecord): string {
  const [a, b] = rec.names;
  const head = rec.winner === null ? 'Berabere!' : `${rec.names[rec.winner]} kazandı!`;
  return [
    `⚽ Günün Futbol Meydan Okuması · ${formatDayTr(rec.date, false)}`,
    `${a} ${rec.scores[0]} - ${rec.scores[1]} ${b} · ${head}`,
    `${a}: ${rec.marks.map((m) => MARK(m[0])).join('')}`,
    `${b}: ${rec.marks.map((m) => MARK(m[1])).join('')}`,
    '🎯 tam isabet (2) · ✅ en yakın (1) · ⬜ puan yok',
    'Yakın Olan Kazanır · cevaplar gizli, sen de dene!',
  ].join('\n');
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}

/** 1080×1080 paylaşım görseli. Cevap ve soru metni çizilmez. */
export function drawCard(rec: DailyRecord): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1080;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createLinearGradient(0, 0, 0, 1080);
  g.addColorStop(0, '#0b1d33'); g.addColorStop(1, '#060c17');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1080);
  // Saha çizgileri
  ctx.strokeStyle = '#22c55e22'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(540, 1080, 260, Math.PI, 0); ctx.stroke();
  ctx.strokeRect(40, 40, 1000, 1000);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#22c55e'; ctx.font = '600 38px system-ui, sans-serif';
  ctx.fillText('GÜNÜN FUTBOL MEYDAN OKUMASI', 540, 130);
  ctx.fillStyle = '#93a3bb'; ctx.font = '400 34px system-ui, sans-serif';
  ctx.fillText(formatDayTr(rec.date), 540, 182);

  const head = rec.winner === null ? 'Berabere!' : `${rec.names[rec.winner]} kazandı!`;
  ctx.fillStyle = '#ffd166'; ctx.font = '700 60px system-ui, sans-serif';
  ctx.fillText(fit(ctx, head, 900), 540, 290);

  // Skor tabelası
  roundRect(ctx, 90, 340, 900, 230, 28); ctx.fillStyle = '#0e1a2d'; ctx.fill();
  ctx.strokeStyle = '#1d2c45'; ctx.lineWidth = 3; ctx.stroke();
  ctx.font = '600 44px system-ui, sans-serif';
  ctx.fillStyle = '#5fb4ff'; ctx.fillText(fit(ctx, rec.names[0], 330), 270, 420);
  ctx.fillStyle = '#ff7a85'; ctx.fillText(fit(ctx, rec.names[1], 330), 810, 420);
  ctx.fillStyle = '#e8eef7'; ctx.font = '800 120px system-ui, sans-serif';
  ctx.fillText(String(rec.scores[0]), 270, 535); ctx.fillText(String(rec.scores[1]), 810, 535);
  ctx.fillStyle = '#93a3bb'; ctx.font = '700 80px system-ui, sans-serif'; ctx.fillText('-', 540, 520);

  // Raund simgeleri (renkli daireler)
  const color = (p: number) => (p >= 2 ? '#ffd166' : p === 1 ? '#22c55e' : '#33445f');
  const rows: [string, string, 0 | 1][] = [[rec.names[0], '#5fb4ff', 0], [rec.names[1], '#ff7a85', 1]];
  rows.forEach(([name, col, p], i) => {
    const y = 680 + i * 120;
    ctx.textAlign = 'right'; ctx.fillStyle = col; ctx.font = '600 36px system-ui, sans-serif';
    ctx.fillText(fit(ctx, name, 280), 380, y + 12);
    rec.marks.forEach((m, j) => {
      const x = 450 + j * 120;
      ctx.beginPath(); ctx.arc(x, y, 42, 0, Math.PI * 2); ctx.fillStyle = color(m[p]); ctx.fill();
      ctx.fillStyle = m[p] ? '#04140a' : '#93a3bb'; ctx.textAlign = 'center'; ctx.font = '800 36px system-ui, sans-serif';
      ctx.fillText(m[p] ? `+${m[p]}` : '0', x, y + 13);
    });
  });

  ctx.textAlign = 'center'; ctx.fillStyle = '#93a3bb'; ctx.font = '400 28px system-ui, sans-serif';
  ctx.fillText('Sarı: tam isabet (+2) · Yeşil: en yakın tahmin (+1) · Gri: puan yok', 540, 950);
  ctx.fillStyle = '#e8eef7'; ctx.font = '700 34px system-ui, sans-serif';
  ctx.fillText('Yakın Olan Kazanır · cevaplar gizli', 540, 1005);
  return c;
}

export function cardBlob(rec: DailyRecord): Promise<Blob | null> {
  const c = drawCard(rec);
  if (!c) return Promise.resolve(null);
  return new Promise((res) => { try { c.toBlob((b) => res(b), 'image/png'); } catch { res(null); } });
}

export type ShareOutcome = 'shared' | 'shared-text' | 'copied' | 'cancelled' | 'failed';

export async function copy(text: string): Promise<boolean> {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* yedeğe düş */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

/** Yerel paylaşım (görsel + metin) > yalnızca metin paylaşımı > panoya kopyalama. */
export async function shareResult(rec: DailyRecord): Promise<ShareOutcome> {
  const text = shareText(rec);
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (typeof nav.share === 'function') {
    try {
      const blob = await cardBlob(rec);
      const file = blob ? new File([blob], `meydan-okuma-${rec.date}.png`, { type: 'image/png' }) : null;
      if (file && nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], text, title: 'Günün Futbol Meydan Okuması' }); return 'shared'; }
      await nav.share({ text, title: 'Günün Futbol Meydan Okuması' });
      return 'shared-text';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
      // Paylaşım reddedildi (ör. iframe izinleri): panoya kopyalamaya düş.
    }
  }
  return (await copy(text)) ? 'copied' : 'failed';
}

export async function copyResult(rec: DailyRecord): Promise<boolean> { return copy(shareText(rec)); }
