/**
 * Türkçe ve uluslararası sayı girişlerini çözer.
 * "1.246" -> 1246, "7,69" -> 7.69, "1.246,5" -> 1246.5, "127.2" -> 127.2, "1 246" -> 1246
 */
export function parseNumber(raw: string): number | null {
  let s = raw.trim().replace(/[€$£%]/g, '').replace(/milyon|mn|m\b/gi, '').replace(/[\s ']/g, '');
  if (!s) return null;
  if (!/^[0-9.,]+$/.test(s)) return null;
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  if (hasDot && hasComma) {
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.'); // 1.246,5
    else s = s.replace(/,/g, ''); // 1,246.5
  } else if (hasComma) {
    const parts = s.split(',');
    // Türkçede virgül ondalık ayırıcıdır. Birden fazla virgül varsa binlik ayırıcıdır.
    s = parts.length > 2 ? parts.join('') : parts.join('.');
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2) s = parts.join(''); // 1.000.000
    else if (parts[1].length === 3 && parts[0].length >= 1 && parts[0] !== '0') s = parts.join(''); // 1.246 -> binlik (Türkçe)
  }
  if ((s.match(/\./g) || []).length > 1) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function formatNumber(n: number, maxDecimals = 2): string {
  return n.toLocaleString('tr-TR', { maximumFractionDigits: maxDecimals });
}

/** Kayan nokta hatalarını önlemek için mutlak hata, 1e-9 hassasiyetle. */
export function absError(guess: number, answer: number): number {
  return Math.round(Math.abs(guess - answer) * 1e9) / 1e9;
}
