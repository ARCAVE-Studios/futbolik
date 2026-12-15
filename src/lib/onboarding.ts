/**
 * İlk açılış tanıtımı: uygulamayı yeni indiren kişiye oyun modlarını kaydırmalı kartlarla tanıtır.
 * Yalnızca bir kez gösterilir; bitirince ya da "Geç" deyince bir daha açılmaz.
 */
import type { ModeId } from '../components/ModeArt';

export const ONBOARDING_KEY = 'fsg.onboarding.v1';

export type OnbTone = 'navy' | 'blue' | 'violet' | 'amber' | 'teal' | 'coral' | 'steel' | 'magenta';

export interface OnbSlide {
  id: 'welcome' | ModeId;
  tone: OnbTone;
  /** Kartın üstündeki küçük etiket (ör. "Tek kişilik") */
  chip: string;
  title: string;
  text: string;
  /** Yalnızca çevrimiçi özellikler açıkken gösterilir */
  onlineOnly?: boolean;
}

export const SLIDES: OnbSlide[] = [
  {
    id: 'welcome', tone: 'navy', chip: 'Hoş geldin', title: 'futbolik',
    text: 'Futbol bilgini sına: tek başına, arkadaşınla ya da online. Önce oyun modlarını kısaca tanıyalım.',
  },
  {
    id: 'hl', tone: 'blue', chip: 'Tek kişilik', title: 'Hangisi Daha Fazla?',
    text: 'İki futbolcu ya da takım, tek bir istatistik. Hangisinin sayısı daha yüksek? Her doğru serini uzatır, ilk yanlışta oyun biter.',
  },
  {
    id: 'gf', tone: 'violet', chip: 'Tek kişilik', title: 'Gizemli Futbolcu',
    text: 'Bir futbolcu, dört ipucu. İpuçları tek tek açılır; futbolcuyu ne kadar erken bilirsen o kadar çok puan alırsın.',
  },
  {
    id: 'kp', tone: 'amber', chip: 'Tek kişilik', title: 'Kariyer Yolu',
    text: 'Futbolcunun oynadığı kulüpler, en az bilinenden başlayarak tek tek açılır. Kaçıncı kulüpte bulabilirsin?',
  },
  {
    id: 'cw', tone: 'teal', chip: 'Tek kişilik', title: 'Çengel Bulmaca',
    text: 'Futbol kelimeleriyle çengel bulmaca. Seviye seviye ilerle; çıksan bile kaldığın yerden devam edersin.',
  },
  {
    id: 'yakin', tone: 'coral', chip: 'İki kişilik', title: 'Yakın Olan Kazanır',
    text: 'Bir futbol istatistiği sorulur, iki oyuncu aynı telefonda sırayla tahmin eder. Gerçek rakama en yakın olan puanı kapar.',
  },
  {
    id: 'teams', tone: 'steel', chip: 'İki kişilik', title: 'Futbolcu Düellosu',
    text: 'İki takımda da oynamış bir futbolcuyu rakibinden önce yaz. İstersen takım ve milliyetle oyna: ikisine de uyan futbolcuyu bul.',
  },
  {
    id: 'tabu', tone: 'magenta', chip: 'Arkadaşlarla', title: 'Futbol Tabu',
    text: 'Takımlara ayrılın. Anlatıcı karttaki futbol kelimesini yasak kelimeleri söylemeden anlatsın; süre bitmeden en çok bilen kazanır.',
  },
  {
    id: 'online', tone: 'navy', chip: 'Online', title: 'Online oyna', onlineOnly: true,
    text: 'Rastgele bir rakip bul ya da arkadaşına kod gönder. Düellolar ve Yakın Olan Kazanır internet üzerinden de oynanır.',
  },
];

export function slidesFor(online: boolean): OnbSlide[] {
  return SLIDES.filter((s) => online || !s.onlineOnly);
}

interface OnbState { done: boolean; how?: 'finish' | 'skip'; at?: string }

function read(): OnbState | null {
  try {
    const v = JSON.parse(localStorage.getItem(ONBOARDING_KEY) || 'null');
    return v && typeof v === 'object' && typeof v.done === 'boolean' ? v : null;
  } catch { return null; }
}

function write(s: OnbState) {
  try { localStorage.setItem(ONBOARDING_KEY, JSON.stringify(s)); } catch { /* yoksay */ }
}

/** Bu cihazda daha önce kaydedilmiş başka futbolik verisi var mı? (tanıtım gelmeden önce kurulmuş eski kullanıcı) */
function hasOtherData(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('fsg.') && k !== ONBOARDING_KEY) return true;
    }
  } catch { /* yoksay */ }
  return false;
}

/**
 * Tanıtım gösterilsin mi? Uygulama açılırken, başka bileşenler kayıt yazmadan önce bir kez çağrılır.
 * - Daha önce bitirildiyse ya da geçildiyse: hayır.
 * - Hiç kayıt yoksa ama cihazda başka futbolik verisi varsa (tanıtımdan önceki sürümü kullanan oyuncu): hayır, bitti say.
 * - Yeni kurulum: evet. Yarıda kapatılırsa bir sonraki açılışta yine gösterilsin diye "başladı" diye işaretlenir.
 */
let decided: boolean | null = null;

export function shouldShowOnboarding(): boolean {
  // Sayfa açılışında bir kez karar verilir (main.tsx, diğer bileşenler kayıt yazmadan önce); sonraki çağrılar aynı cevabı alır.
  if (decided === null) decided = decide();
  return decided;
}

/** Yalnızca testler için: sonraki çağrıda yeniden karar verilsin. */
export function resetOnboardingDecision() { decided = null; }

function decide(): boolean {
  const s = read();
  if (s) return !s.done;
  if (hasOtherData()) { write({ done: true }); return false; }
  write({ done: false });
  return true;
}

export function completeOnboarding(how: 'finish' | 'skip') {
  decided = false;
  write({ done: true, how, at: new Date().toISOString() });
}

/** Kaydırma hareketinin sonunda hangi karta geçilir? Kısa ama hızlı bir fiske de sayılır. */
export function swipeTarget(index: number, count: number, dx: number, width: number, ms: number): number {
  const fast = ms > 0 && Math.abs(dx) / ms > 0.45 && Math.abs(dx) > 24;
  const far = Math.abs(dx) > Math.max(48, width * 0.2);
  if (!fast && !far) return index;
  const next = dx < 0 ? index + 1 : index - 1;
  return Math.min(count - 1, Math.max(0, next));
}
