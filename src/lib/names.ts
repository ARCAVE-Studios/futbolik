/**
 * İsim normalizasyonu ve yazım-hatası mesafesi. Tüm oyun modları ve merkezî futbolcu havuzu bunu kullanır.
 * Türkçe karakter (ç ğ ı İ ö ş ü), aksan (é ñ ã …), büyük/küçük harf, noktalama ve boşluk farklarını yok sayar.
 */
export function normName(s: string): string {
  return s
    .replace(/[İI]/g, (c) => (c === 'İ' ? 'i' : 'ı'))
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/đ/g, 'd').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ł/g, 'l').replace(/þ/g, 'th').replace(/ð/g, 'd')
    .replace(/[’'`´‘.\-_]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sınırlı Levenshtein: mesafe `max`'ı aşarsa `max + 1` döner (erken çıkış). */
export function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Bir yazım hatasına izin verilen azami mesafe (kısa adlarda hiç tolerans yok). */
export const typoBudget = (n: string) => (n.length >= 10 ? 2 : n.length >= 6 ? 1 : 0);
