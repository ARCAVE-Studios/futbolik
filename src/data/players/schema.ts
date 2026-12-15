/**
 * Merkezî futbolcu havuzu – veri şeması.
 *
 * Bütün oyun modları (Gizemli Futbolcu, Hangisi Daha Fazla, ileride eklenecekler) futbolcu bilgisini
 * buradan okur. Kimlik olarak Wikidata Q-numarası kullanılır: dünya çapında benzersizdir, değişmez ve
 * aynı futbolcunun iki kez eklenmesini doğal olarak engeller.
 */

export type PosGroup = 'K' | 'D' | 'O' | 'F'; // Kaleci, Defans, Orta saha, Forvet
export type CareerStatus = 'active' | 'retired' | 'unknown';

export interface Club {
  /** Wikidata Q-numarası */
  id: string;
  name: string;
  /** Türkçe ad (Wikidata'da varsa) */
  nameTr?: string;
  country?: string;
  national: boolean;
  women: boolean;
  /** Havuzun kapsama aldığı ana kulüplerden biri mi? */
  focus: boolean;
}

export interface Stint {
  clubId: string;
  /** Başlangıç yılı (Wikidata P580) */
  from?: number;
  /** Bitiş yılı (Wikidata P582); boşsa devam ediyor ya da bilinmiyor */
  to?: number;
  /** Maç ve gol (Wikidata P1350/P1351 niteleyicileri, varsa) */
  apps?: number;
  goals?: number;
}

export interface AwardRec { id: string; name: string; year?: number }

export interface SourceRef { name: string; url: string }

export interface PoolPlayer {
  /** Benzersiz kimlik: Wikidata Q-numarası */
  id: string;
  /** Yaygın kullanılan ad */
  name: string;
  /** Türkçe ad (farklıysa) */
  nameTr?: string;
  /** Doğum adı / tam ad (Wikidata P1477) */
  fullName?: string;
  /** Arama için alternatif yazımlar, lakaplar, farklı dillerdeki adlar */
  aliases: string[];
  /** YYYY-AA-GG ya da yalnızca YYYY (Wikidata hassasiyetine göre) */
  birth?: string;
  death?: string;
  female: boolean;
  /** Spor için temsil ettiği ülke(ler), Türkçe */
  nationalities: string[];
  positions: string[];
  posGroup?: PosGroup;
  /** Oynadığı bütün mevkilerin grupları (ilk mevki posGroup'tadır) */
  posGroups: PosGroup[];
  /** Kulüp kariyeri (millî takımlar hariç), başlangıç yılına göre sıralı */
  clubs: Stint[];
  /** Millî takım geçmişi (A ve genç millî takımlar) */
  national: Stint[];
  awards: AwardRec[];
  status: CareerStatus;
  /** Durum nasıl belirlendi (ör. "vefat", "devam eden kulüp kaydı") */
  statusBasis: string;
  /** Güncel kulüp (aktifse) ya da son kulüp */
  currentClubId?: string;
  lastClubId?: string;
  /** Wikipedia makale adları */
  wiki: { en?: string; tr?: string };
  /** Transfermarkt profil numarası (Wikidata P2446'dan; Transfermarkt'tan veri çekilmedi) */
  tmId?: string;
  /** Wikidata'daki Wikipedia dil sayısı: tanınırlık göstergesi, arama sıralamasında kullanılır */
  popularity: number;
  /** İkinci bir kaynakla karşılaştırılarak doğrulanan alanlar */
  verified: VerifiedField[];
  sources: SourceRef[];
  /** Verinin son doğrulanma/çekilme tarihi */
  checkedAt: string;
}

export type VerifiedField = 'birth' | 'clues';

/* ------------------------- Sıkıştırılmış saklama biçimi ------------------------- */

/** [qid, en ad, tr ad, ülke indeksi (-1), bayraklar (1 millî, 2 kadın, 4 ana kulüp)] */
export type RawClub = [string, string, string, number, number];
/** [qid, tr ad, en ad] */
export type RawCountry = [string, string, string];
/** [qid, tr ad, grup] */
export type RawPos = [string, string, string];
/** [qid, en ad, tr ad] */
export type RawAward = [string, string, string];
/**
 * [0 qid, 1 ad, 2 tr ad, 3 tam ad, 4 diğer adlar ("|" ile), 5 doğum, 6 ölüm, 7 bayrak (1 kadın),
 *  8 ülke indeksleri, 9 mevki indeksleri, 10 kariyer düz dizisi [kulüp, başl., bitiş, maç(-1), gol(-1)]*,
 *  11 ödüller düz dizisi [ödül, yıl(0)]*, 12 tm, 13 en wiki ("" = ad ile aynı, "-" = yok), 14 tr wiki, 15 dil sayısı,
 *  16 durum (0 bilinmiyor, 1 aktif, 2 emekli), 17 durum dayanağı kodu, 18 doğrulama bitleri (1 doğum)]
 */
export type RawPlayer = [string, string, string, string, string, string, string, number, number[], number[], number[], number[], string, string, string, number, number, number, number];

export interface RawPool {
  v: number;
  asOf: string;
  C: RawClub[];
  N: RawCountry[];
  PS: RawPos[];
  A: RawAward[];
  P: RawPlayer[];
}

export const STATUS_BASIS = ['', 'vefat etti', 'Wikidata\'da kariyer bitiş yılı (P2032) var', 'son kulüp kaydı yıllar önce bitti ve devam eden kayıt yok', 'devam eden (bitiş tarihi olmayan) güncel kulüp kaydı var', 'kaynak bağlantısıyla elle düzeltildi'] as const;
