import { copy, fit, roundRect, type ShareOutcome } from './share';

export interface HLShareData { name: string; correct: number; total: number; bestStreak: number }

/** Paylaşım metni (örnek biçim kullanıcı isteğine göre). Soru ve cevaplar yer almaz. */
export function hlShareText(d: HLShareData): string {
  return [
    'FOOTBALL IQ ⚽',
    'HANGİSİ DAHA FAZLA?',
    `${d.name}: ${d.correct}/${d.total} DOĞRU`,
    d.correct === d.total ? `${d.total} soruda ${d.total} doğru, kusursuz! 🏆` : `${d.correct} soruda doğru tahmin!`,
    `En uzun seri: ${d.bestStreak} 🔥`,
    'Futbol bilgin ne durumda?',
    'Arkadaşlarına meydan oku!',
  ].join('\n');
}

/** 1080×1080 paylaşım kartı. */
export function drawHLCard(d: HLShareData): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1080;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createLinearGradient(0, 0, 1080, 1080);
  g.addColorStop(0, '#0b1d33'); g.addColorStop(1, '#060c17');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1080);
  // Ortadan bölünmüş iki yarı + VS
  ctx.fillStyle = '#5fb4ff14'; ctx.fillRect(0, 0, 540, 1080);
  ctx.fillStyle = '#ff7a8512'; ctx.fillRect(540, 0, 540, 1080);
  ctx.strokeStyle = '#22c55e33'; ctx.lineWidth = 4; ctx.strokeRect(40, 40, 1000, 1000);
  ctx.beginPath(); ctx.moveTo(540, 40); ctx.lineTo(540, 1040); ctx.stroke();
  ctx.beginPath(); ctx.arc(540, 540, 120, 0, Math.PI * 2); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#22c55e'; ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText('FOOTBALL IQ', 540, 140);
  ctx.fillStyle = '#e8eef7'; ctx.font = '800 76px system-ui, sans-serif';
  ctx.fillText('HANGİSİ DAHA FAZLA?', 540, 235);
  ctx.fillStyle = '#93a3bb'; ctx.font = '600 40px system-ui, sans-serif';
  ctx.fillText(fit(ctx, d.name, 900), 540, 320);

  roundRect(ctx, 240, 380, 600, 300, 40); ctx.fillStyle = '#0e1a2dee'; ctx.fill();
  ctx.strokeStyle = d.correct === d.total ? '#ffd166' : '#22c55e'; ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = d.correct === d.total ? '#ffd166' : '#e8eef7'; ctx.font = '900 190px system-ui, sans-serif';
  ctx.fillText(`${d.correct}/${d.total}`, 540, 600);
  ctx.fillStyle = '#22c55e'; ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText('DOĞRU', 540, 660);

  ctx.fillStyle = '#e8eef7'; ctx.font = '700 46px system-ui, sans-serif';
  ctx.fillText(d.correct === d.total ? `Kusursuz! ${d.total} soruda ${d.total} doğru 🏆` : `${d.correct} soruda doğru tahmin!`, 540, 780);
  ctx.fillStyle = '#ffd166'; ctx.font = '600 38px system-ui, sans-serif';
  ctx.fillText(`En uzun seri: ${d.bestStreak}`, 540, 840);
  ctx.fillStyle = '#93a3bb'; ctx.font = '500 36px system-ui, sans-serif';
  ctx.fillText('Futbol bilgin ne durumda?', 540, 930);
  ctx.fillStyle = '#22c55e'; ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText('Arkadaşlarına meydan oku!', 540, 985);
  return c;
}

export async function shareHL(d: HLShareData): Promise<ShareOutcome> {
  const text = hlShareText(d);
  const nav = navigator as Navigator & { canShare?: (x: ShareData) => boolean };
  if (typeof nav.share === 'function') {
    try {
      const cv = drawHLCard(d);
      const blob: Blob | null = cv ? await new Promise((res) => { try { cv.toBlob((b) => res(b), 'image/png'); } catch { res(null); } }) : null;
      const file = blob ? new File([blob], 'hangisi-daha-fazla.png', { type: 'image/png' }) : null;
      if (file && nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], text, title: 'Hangisi Daha Fazla?' }); return 'shared'; }
      await nav.share({ text, title: 'Hangisi Daha Fazla?' });
      return 'shared-text';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
    }
  }
  return (await copy(text)) ? 'copied' : 'failed';
}

export const copyHL = (d: HLShareData) => copy(hlShareText(d));

/* ------------------------- Sonsuz seri paylaşımı ------------------------- */

export interface StreakShareData { name: string; streak: number; best: number; newRecord: boolean; rank: number | null; rankScope: string }

export function streakShareText(d: StreakShareData): string {
  return [
    'FOOTBALL IQ ⚽ HANGİSİ DAHA FAZLA?',
    `🔥 SERİ: ${d.streak} DOĞRU CEVAP`,
    d.newRecord ? '🏆 YENİ KİŞİSEL REKOR!' : `Kişisel rekor: ${d.best}`,
    d.rank ? `Sıralama: ${d.rank}. (${d.rankScope})` : '',
    `${d.name} serisini geçebilir misin?`,
  ].filter(Boolean).join('\n');
}

/** 1080×1350 (4:5) sonuç kartı: sosyal medya akışına uygun dikey format. */
export function drawStreakCard(d: StreakShareData): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1350;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createLinearGradient(0, 0, 0, 1350);
  g.addColorStop(0, '#0b1d33'); g.addColorStop(1, '#060c17');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1350);
  const glow = ctx.createRadialGradient(540, 560, 40, 540, 560, 520);
  glow.addColorStop(0, d.newRecord ? '#ffd16655' : '#fb923c44'); glow.addColorStop(1, '#00000000');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 1080, 1350);
  // Saha çizgileri
  ctx.strokeStyle = '#22c55e2a'; ctx.lineWidth = 4;
  ctx.strokeRect(40, 40, 1000, 1270);
  ctx.beginPath(); ctx.moveTo(40, 675); ctx.lineTo(1040, 675); ctx.stroke();
  ctx.beginPath(); ctx.arc(540, 675, 150, 0, Math.PI * 2); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#22c55e'; ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText('FOOTBALL IQ', 540, 140);
  ctx.fillStyle = '#e8eef7'; ctx.font = '800 64px system-ui, sans-serif';
  ctx.fillText('HANGİSİ DAHA FAZLA?', 540, 225);
  ctx.fillStyle = '#93a3bb'; ctx.font = '600 42px system-ui, sans-serif';
  ctx.fillText(fit(ctx, d.name, 900), 540, 300);

  roundRect(ctx, 190, 360, 700, 520, 48); ctx.fillStyle = '#0e1a2dee'; ctx.fill();
  ctx.strokeStyle = d.newRecord ? '#ffd166' : '#fb923c'; ctx.lineWidth = 8; ctx.stroke();
  ctx.fillStyle = '#fed7aa'; ctx.font = '800 46px system-ui, sans-serif';
  ctx.fillText('🔥 SERİ', 540, 450);
  ctx.fillStyle = d.newRecord ? '#ffd166' : '#ffffff'; ctx.font = '900 300px system-ui, sans-serif';
  ctx.fillText(String(d.streak), 540, 740);
  ctx.fillStyle = '#22c55e'; ctx.font = '800 46px system-ui, sans-serif';
  ctx.fillText('ART ARDA DOĞRU CEVAP', 540, 830);

  if (d.newRecord) {
    roundRect(ctx, 290, 920, 500, 80, 40); ctx.fillStyle = '#ffd166'; ctx.fill();
    ctx.fillStyle = '#3b2a00'; ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText('YENİ REKOR!', 540, 976);
  } else {
    ctx.fillStyle = '#ffd166'; ctx.font = '700 46px system-ui, sans-serif';
    ctx.fillText(`Kişisel rekor: ${d.best}`, 540, 975);
  }
  if (d.rank) {
    ctx.fillStyle = '#e8eef7'; ctx.font = '700 44px system-ui, sans-serif';
    ctx.fillText(fit(ctx, `Sıralama: ${d.rank}. · ${d.rankScope}`, 900), 540, 1070);
  }
  ctx.fillStyle = '#93a3bb'; ctx.font = '500 40px system-ui, sans-serif';
  ctx.fillText('Bu seriyi geçebilir misin?', 540, 1180);
  ctx.fillStyle = '#22c55e'; ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText('Arkadaşlarına meydan oku!', 540, 1245);
  return c;
}

export async function shareStreak(d: StreakShareData): Promise<ShareOutcome> {
  const text = streakShareText(d);
  const nav = navigator as Navigator & { canShare?: (x: ShareData) => boolean };
  if (typeof nav.share === 'function') {
    try {
      const cv = drawStreakCard(d);
      const blob: Blob | null = cv ? await new Promise((res) => { try { cv.toBlob((b) => res(b), 'image/png'); } catch { res(null); } }) : null;
      const file = blob ? new File([blob], 'seri-sonucu.png', { type: 'image/png' }) : null;
      if (file && nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], text, title: 'Hangisi Daha Fazla? Seri' }); return 'shared'; }
      await nav.share({ text, title: 'Hangisi Daha Fazla? Seri' });
      return 'shared-text';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
    }
  }
  return (await copy(text)) ? 'copied' : 'failed';
}
