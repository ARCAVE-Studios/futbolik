/**
 * Mağaza kataloğu: jokerler, altın avatarlar, çerçeveler, rozetler, elmas avatarlar ve isim efektleri.
 *
 * PAY-TO-WIN DEĞİL: buradaki hiçbir ürün oyunda avantaj sağlamaz. Avatar, çerçeve, rozet ve isim efekti yalnızca
 * görünümdür (liderlik tablolarında ve çevrimiçi maçlarda adının yanında görünür). Jokerler zaten her gün ücretsiz
 * verilir; mağazada yalnızca altınla alınır (elmasla joker satılmaz).
 *
 * GÖRSEL KURALI: futbolcu fotoğrafı, yüz, silüet, kulüp arması ya da forma görseli YOK. Avatarlar futbol temalı nesne
 * çizimleridir (src/components/Avatar.tsx), çerçeve/rozet/efektler CSS ve SVG'dir (src/components/Cosmetics.tsx).
 *
 * Fiyatlar sunucuda da vardır (supabase/migrations/007_economy.sql → shop_items). İkisi aynı olmalı: testler SQL
 * dosyasındaki fiyatları bu listeyle karşılaştırır. Bir kimliği değiştirmek ya da silmek eski satın almaları boşa
 * çıkarır; yeni ürün eklemek güvenlidir (SQL'e de eklenmeli).
 */
import type { JokerKind } from '../lib/jokers';

export type Currency = 'gold' | 'gem';
export type ItemKind = 'joker' | 'avatar' | 'frame' | 'badge' | 'namefx';

export interface ShopItem {
  /** Katalog kimliği: '<tür>:<ref>' (ör. 'frame:altin') */
  id: string;
  kind: ItemKind;
  /** Görünümde saklanan kimlik (profiles.avatar_id / frame_id / badge_id / name_fx) */
  ref: string;
  name: string;
  desc: string;
  cur: Currency;
  price: number;
  /** Joker ürünleri: hangi joker, kaç adet */
  joker?: JokerKind;
  qty?: number;
}

const item = (kind: ItemKind, ref: string, name: string, cur: Currency, price: number, desc: string, extra: Partial<ShopItem> = {}): ShopItem =>
  ({ id: `${kind}:${ref}`, kind, ref, name, desc, cur, price, ...extra });

/* ------------------------------ Jokerler (altın) ------------------------------ */
export const JOKER_ITEMS: ShopItem[] = [
  item('joker', 'freeze-1', 'Süre Dondur', 'gold', 60, '1 adet Süre Dondur jokeri.', { joker: 'freeze', qty: 1 }),
  item('joker', 'freeze-5', 'Süre Dondur ×5', 'gold', 250, '5 adet Süre Dondur jokeri. Tek tek almaktan ucuz.', { joker: 'freeze', qty: 5 }),
  item('joker', 'letter-1', 'Harf Aç', 'gold', 40, '1 adet Harf Aç jokeri.', { joker: 'letter', qty: 1 }),
  item('joker', 'letter-5', 'Harf Aç ×5', 'gold', 170, '5 adet Harf Aç jokeri. Tek tek almaktan ucuz.', { joker: 'letter', qty: 5 }),
];

/* ------------------------------ Avatarlar ------------------------------ */
/** Altınla alınan, ücretsizlerden daha gösterişli avatarlar */
export const GOLD_AVATAR_ITEMS: ShopItem[] = [
  item('avatar', 'altin-top', 'Altın Top', 'gold', 500, 'Parlak altın kaplama bir top.'),
  item('avatar', 'ates-topu', 'Ateş Topu', 'gold', 600, 'Alev izi bırakan bir şut.'),
  item('avatar', 'buz-kupa', 'Buz Kupa', 'gold', 600, 'Kristal buzdan bir kupa.'),
  item('avatar', 'yildirim-gol', 'Yıldırım Gol', 'gold', 700, 'Gece gökyüzünde şimşek gibi bir top.'),
  item('avatar', 'gece-stadi', 'Gece Stadı', 'gold', 800, 'Işıklar yanmış, maç başlıyor.'),
  item('avatar', 'kral-taci', 'Kral Tacı', 'gold', 900, 'Mücevherli bir taç.'),
];
/** Yalnızca elmasla alınan, hareketli özel avatarlar */
export const GEM_AVATAR_ITEMS: ShopItem[] = [
  item('avatar', 'elmas-top', 'Elmas Top', 'gem', 30, 'Işıl ışıl parlayan elmas bir top. Hareketli.'),
  item('avatar', 'kuyruklu-yildiz', 'Kuyruklu Yıldız', 'gem', 35, 'Gökyüzünü yaran bir top. Hareketli.'),
  item('avatar', 'galaksi-top', 'Galaksi', 'gem', 40, 'Etrafında yıldızlar dönen bir top. Hareketli.'),
  item('avatar', 'efsane-kupa', 'Efsane Kupa', 'gem', 50, 'Işınlar saçan efsanevi kupa. Hareketli.'),
];

/* ------------------------------ Çerçeveler ve rozetler (altın) ------------------------------ */
export const FRAME_ITEMS: ShopItem[] = [
  item('frame', 'bronz', 'Bronz Çerçeve', 'gold', 200, 'Avatarının çevresinde bronz bir halka.'),
  item('frame', 'gumus', 'Gümüş Çerçeve', 'gold', 350, 'Avatarının çevresinde gümüş bir halka.'),
  item('frame', 'zumrut', 'Zümrüt Çerçeve', 'gold', 500, 'Yeşil çim tonlarında parlak bir halka.'),
  item('frame', 'altin', 'Altın Çerçeve', 'gold', 600, 'Avatarının çevresinde altın bir halka.'),
  item('frame', 'neon', 'Neon Çerçeve', 'gold', 750, 'Nabız gibi atan neon ışık. Hareketli.'),
  item('frame', 'alev', 'Alev Çerçeve', 'gold', 900, 'Avatarının çevresinde dönen alevler. Hareketli.'),
];
export const BADGE_ITEMS: ShopItem[] = [
  item('badge', 'kaptan', 'Kaptan Rozeti', 'gold', 250, 'Adının yanında kaptanlık bandı.'),
  item('badge', 'golcu', 'Golcü Rozeti', 'gold', 300, 'Adının yanında ağlara giden bir top.'),
  item('badge', 'duvar', 'Duvar Rozeti', 'gold', 300, 'Adının yanında geçilmez bir duvar.'),
  item('badge', 'yildiz', 'Yıldız Rozeti', 'gold', 400, 'Adının yanında parlayan bir yıldız.'),
  item('badge', 'kral', 'Kral Rozeti', 'gold', 600, 'Adının yanında küçük bir taç.'),
];

/* ------------------------------ İsim efektleri (elmas) ------------------------------ */
export const NAMEFX_ITEMS: ShopItem[] = [
  item('namefx', 'altin', 'Altın İsim', 'gem', 15, 'Adın altın renginde parlar.'),
  item('namefx', 'buz', 'Buz İsim', 'gem', 15, 'Adın buz mavisi tonlarında.'),
  item('namefx', 'ates', 'Ateş İsim', 'gem', 20, 'Adın kırmızıdan sarıya alev tonlarında.'),
  item('namefx', 'neon', 'Neon İsim', 'gem', 25, 'Adın neon ışık gibi parlar.'),
  item('namefx', 'gokkusagi', 'Gökkuşağı İsim', 'gem', 30, 'Adın gökkuşağı renklerinde akar. Hareketli.'),
  item('namefx', 'galaksi', 'Galaksi İsim', 'gem', 40, 'Adın mor-mavi galaksi tonlarında akar. Hareketli.'),
];

export const SHOP_ITEMS: ShopItem[] = [...JOKER_ITEMS, ...GOLD_AVATAR_ITEMS, ...GEM_AVATAR_ITEMS, ...FRAME_ITEMS, ...BADGE_ITEMS, ...NAMEFX_ITEMS];
const BY_ID = new Map(SHOP_ITEMS.map((i) => [i.id, i]));
export const shopItem = (id: string): ShopItem | null => BY_ID.get(id) ?? null;
export const itemId = (kind: ItemKind, ref: string) => `${kind}:${ref}`;

/** Mağaza bölümleri (sıra ekrandaki sıradır) */
export const SHOP_SECTIONS: { key: string; title: string; note: string; items: ShopItem[] }[] = [
  { key: 'jokers', title: 'Jokerler', note: 'Altınla joker al. Her gün bir joker zaten ücretsiz.', items: JOKER_ITEMS },
  { key: 'avatars', title: 'Avatarlar', note: 'Ücretsiz avatarlardan daha gösterişli. Liderlik tablolarında ve maçlarda görünür.', items: GOLD_AVATAR_ITEMS },
  { key: 'frames', title: 'Çerçeve ve Rozetler', note: 'Çerçeve avatarının çevresinde, rozet adının yanında görünür.', items: [...FRAME_ITEMS, ...BADGE_ITEMS] },
  { key: 'gem-avatars', title: 'Elmas Avatarlar', note: 'Yalnızca elmasla alınır. Hareketli ve özel.', items: GEM_AVATAR_ITEMS },
  { key: 'namefx', title: 'İsim Rengi', note: 'Adının rengi ve efekti. Liderlik tablolarında ve çevrimiçi maçlarda görünür.', items: NAMEFX_ITEMS },
];

/* ------------------------------ Görünüm (çerçeve + rozet + isim efekti) ------------------------------ */

/** Oyuncunun taktığı görünüm öğeleri (avatar ayrı: profiles.avatar_id) */
export interface Look { frame: string | null; badge: string | null; fx: string | null }
export const NO_LOOK: Look = { frame: null, badge: null, fx: null };

const refSet = (items: ShopItem[]) => new Set(items.map((i) => i.ref));
const FRAMES = refSet(FRAME_ITEMS), BADGES = refSet(BADGE_ITEMS), FXS = refSet(NAMEFX_ITEMS);
/** Sunucudan / rakipten gelen değerler güvenilmez: yalnızca katalogdaki kimlikler kabul edilir */
export const cleanFrame = (v: unknown): string | null => (typeof v === 'string' && FRAMES.has(v) ? v : null);
export const cleanBadge = (v: unknown): string | null => (typeof v === 'string' && BADGES.has(v) ? v : null);
export const cleanFx = (v: unknown): string | null => (typeof v === 'string' && FXS.has(v) ? v : null);
export function cleanLook(v: unknown): Look {
  if (!v || typeof v !== 'object') return NO_LOOK;
  const r = v as Record<string, unknown>;
  return { frame: cleanFrame(r.frame), badge: cleanBadge(r.badge), fx: cleanFx(r.fx) };
}
export const sameLook = (a: Look, b: Look) => a.frame === b.frame && a.badge === b.badge && a.fx === b.fx;

/** Bir avatar mağazadan mı (satın alınması gerekir)? */
const SHOP_AVATARS = refSet([...GOLD_AVATAR_ITEMS, ...GEM_AVATAR_ITEMS]);
export const isShopAvatar = (id: string | null | undefined) => !!id && SHOP_AVATARS.has(id);
