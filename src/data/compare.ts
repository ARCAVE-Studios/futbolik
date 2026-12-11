/**
 * "Hangisi Daha Fazla?" veri bankası.
 *
 * Yapı:
 *  - ENTITIES: karşılaştırılabilecek futbolcu / kulüp / turnuva kayıtları (ad, alt başlık, kart renkleri).
 *  - STAT_SETS: her biri TEK bir ölçüm tanımı ve TEK bir veri kapsamı taşıyan istatistik setleri.
 *    Bir sorudaki iki taraf her zaman aynı setten gelir; böylece iki değer aynı tanımla ve aynı
 *    kaynak anlık görüntüsüyle ölçülmüş olur. Bir girişin kaynağı setinkinden farklıysa (aynı ölçüm,
 *    başka sayfa) girişte `source` ile ayrıca belirtilir ve sonuç ekranında gösterilir.
 *
 * Yeni karşılaştırma eklemek: ENTITIES'e (gerekirse) kayıt, STAT_SETS'e yeni set ya da mevcut sete
 * yeni { e, v } satırı ekle. Sorular (çiftler) ve zorluk derecesi otomatik üretilir.
 *
 * Tüm değerler, belirtilen bağlantıdaki sayfadan 7–8 Aralık 2026'da kontrol edilmiştir.
 * Kaynakta "en az" (+) olarak verilen ya da tablodan türetilmiş (doğrudan yazmayan) değerler alınmamıştır.
 */

export type CmpGroup = 'player' | 'club' | 'tournament';
export type EntityKind = 'player' | 'club' | 'edition';

export const GROUP_LABEL: Record<CmpGroup, string> = {
  player: 'Futbolcu karşılaştırmaları',
  club: 'Kulüp karşılaştırmaları',
  tournament: 'Lig ve turnuva karşılaştırmaları',
};

export interface StatSource { name: string; url: string; asOf: string }

export interface Entity {
  key: string;
  name: string;
  /** Kartta adın altında görünen kısa bilgi (ülke, lig, ev sahibi ...). */
  sub: string;
  kind: EntityKind;
  /** Kart arka planı için iki renk (forma/bayrak renkleri). */
  colors: [string, string];
}

export interface StatEntry { e: string; v: number; note?: string; source?: StatSource }

export interface StatSet {
  id: string;
  group: CmpGroup;
  /** Kategori seçiminde görünen kısa ad. */
  label: string;
  /** Soru metni: "Hangisinin ... daha fazla?" */
  question: string;
  unit: string;
  /** Ölçüm tanımı: değerin tam olarak neyi saydığı. */
  measure: string;
  source: StatSource;
  /** Değerler ondalıklı mı (ör. milyon €). */
  decimals?: number;
  entries: StatEntry[];
}

const WIKI = (t: string) => `https://en.wikipedia.org/wiki/${t}`;

/* Renk kısaltmaları */
const C = {
  POR: ['#c8102e', '#046a38'], ARG: ['#75aadb', '#f6f6f6'], BRA: ['#ffdf00', '#009c3b'], GER: ['#1f1f1f', '#dd0000'],
  HUN: ['#cd2a3e', '#436f4d'], POL: ['#dc143c', '#f4f4f4'], URU: ['#5cbfeb', '#f4f4f4'], SWE: ['#006aa7', '#fecc00'],
  FRA: ['#002395', '#ed2939'], ENG: ['#f4f4f4', '#ce1124'], ESP: ['#aa151b', '#f1bf00'], NOR: ['#ba0c2f', '#00205b'],
  EGY: ['#ce1126', '#1f1f1f'], NED: ['#ff6c00', '#21468b'], ITA: ['#008c45', '#cd212a'], IRN: ['#239f40', '#da0000'],
  IND: ['#ff9933', '#138808'], BEL: ['#1f1f1f', '#fdda24'], BIH: ['#002395', '#fecb00'], IRL: ['#169b62', '#ff883e'],
  SRB: ['#c6363c', '#0c4076'], CIV: ['#f77f00', '#009e60'], CRO: ['#ff0000', '#171796'], CZE: ['#11457e', '#d7141a'],
  MEX: ['#006847', '#ce1126'], UKR: ['#0057b7', '#ffd700'], AUT: ['#ed2939', '#f4f4f4'], ROU: ['#002b7f', '#fcd116'],
  TUR: ['#e30a17', '#f4f4f4'], JPN: ['#bc002d', '#f4f4f4'], NIR: ['#1f6b3a', '#f4f4f4'], SVK: ['#0b4ea2', '#ee1c25'],
} satisfies Record<string, [string, string]>;

const p = (key: string, name: string, sub: string, colors: [string, string]): Entity => ({ key, name, sub, kind: 'player', colors });
const c = (key: string, name: string, sub: string, colors: [string, string]): Entity => ({ key, name, sub, kind: 'club', colors });
const w = (year: number, host: string, colors: [string, string]): Entity => ({ key: `wc${year}`, name: `${year} Dünya Kupası`, sub: host, kind: 'edition', colors });

export const ENTITIES: Entity[] = [
  // Futbolcular
  p('cristiano', 'Cristiano Ronaldo', 'Portekiz', C.POR), p('messi', 'Lionel Messi', 'Arjantin', C.ARG),
  p('pele', 'Pelé', 'Brezilya', C.BRA), p('romario', 'Romário', 'Brezilya', C.BRA), p('puskas', 'Ferenc Puskás', 'Macaristan', C.HUN),
  p('bican', 'Josef Bican', 'Avusturya / Çekoslovakya', C.CZE), p('lewandowski', 'Robert Lewandowski', 'Polonya', C.POL),
  p('gmuller', 'Gerd Müller', 'Batı Almanya', C.GER), p('suarez', 'Luis Suárez', 'Uruguay', C.URU), p('eusebio', 'Eusébio', 'Portekiz', C.POR),
  p('ibrahimovic', 'Zlatan Ibrahimović', 'İsveç', C.SWE), p('distefano', 'Alfredo Di Stéfano', 'Arjantin / İspanya', C.ESP),
  p('benzema', 'Karim Benzema', 'Fransa', C.FRA), p('kane', 'Harry Kane', 'İngiltere', C.ENG), p('hugosanchez', 'Hugo Sánchez', 'Meksika', C.MEX),
  p('zico', 'Zico', 'Brezilya', C.BRA), p('fabio', 'Fábio', 'Brezilya (kaleci)', C.BRA), p('shilton', 'Peter Shilton', 'İngiltere (kaleci)', C.ENG),
  p('ceni', 'Rogério Ceni', 'Brezilya (kaleci)', C.BRA), p('modric', 'Luka Modrić', 'Hırvatistan', C.CRO), p('jennings', 'Pat Jennings', 'K. İrlanda (kaleci)', C.NIR),
  p('buffon', 'Gianluigi Buffon', 'İtalya (kaleci)', C.ITA), p('endo', 'Yasuhito Endō', 'Japonya', C.JPN), p('zanetti', 'Javier Zanetti', 'Arjantin', C.ARG),
  p('xavi', 'Xavi', 'İspanya', C.ESP), p('casillas', 'Iker Casillas', 'İspanya (kaleci)', C.ESP), p('danialves', 'Dani Alves', 'Brezilya', C.BRA),
  p('ramos', 'Sergio Ramos', 'İspanya', C.ESP), p('raul', 'Raúl', 'İspanya', C.ESP), p('mbappe', 'Kylian Mbappé', 'Fransa', C.FRA),
  p('haaland', 'Erling Haaland', 'Norveç', C.NOR), p('tmuller', 'Thomas Müller', 'Almanya', C.GER), p('vannistelrooy', 'Ruud van Nistelrooy', 'Hollanda', C.NED),
  p('salah', 'Mohamed Salah', 'Mısır', C.EGY), p('henry', 'Thierry Henry', 'Fransa', C.FRA), p('shevchenko', 'Andriy Shevchenko', 'Ukrayna', C.UKR),
  p('inzaghi', 'Filippo Inzaghi', 'İtalya', C.ITA), p('drogba', 'Didier Drogba', 'Fildişi Sahili', C.CIV), p('griezmann', 'Antoine Griezmann', 'Fransa', C.FRA),
  p('neymar', 'Neymar', 'Brezilya', C.BRA), p('delpiero', 'Alessandro Del Piero', 'İtalya', C.ITA), p('aguero', 'Sergio Agüero', 'Arjantin', C.ARG),
  p('daei', 'Ali Daei', 'İran', C.IRN), p('chhetri', 'Sunil Chhetri', 'Hindistan', C.IND), p('lukaku', 'Romelu Lukaku', 'Belçika', C.BEL),
  p('kocsis', 'Sándor Kocsis', 'Macaristan', C.HUN), p('dzeko', 'Edin Džeko', 'Bosna-Hersek', C.BIH), p('klose', 'Miroslav Klose', 'Almanya', C.GER),
  p('keane', 'Robbie Keane', 'İrlanda', C.IRL), p('mitrovic', 'Aleksandar Mitrović', 'Sırbistan', C.SRB), p('r9', 'Ronaldo Nazário', 'Brezilya', C.BRA),
  p('hhassan', 'Hossam Hassan', 'Mısır', C.EGY), p('fontaine', 'Just Fontaine', 'Fransa', C.FRA), p('rahn', 'Helmut Rahn', 'Batı Almanya', C.GER),
  p('ademir', 'Ademir', 'Brezilya', C.BRA), p('stabile', 'Guillermo Stábile', 'Arjantin', C.ARG), p('platini', 'Michel Platini', 'Fransa', C.FRA),
  p('shearer', 'Alan Shearer', 'İngiltere', C.ENG), p('schick', 'Patrik Schick', 'Çekya', C.CZE), p('milosevic', 'Savo Milošević', 'FR Yugoslavya', C.SRB),
  p('yazalde', 'Héctor Yazalde', 'Arjantin', C.ARG), p('georgescu', 'Dudu Georgescu', 'Romanya', C.ROU), p('skoblar', 'Josip Skoblar', 'Yugoslavya', C.CRO),
  p('jardel', 'Mário Jardel', 'Brezilya', C.BRA), p('krankl', 'Hans Krankl', 'Avusturya', C.AUT), p('tanju', 'Tanju Çolak', 'Türkiye', C.TUR),
  p('immobile', 'Ciro Immobile', 'İtalya', C.ITA), p('vanbasten', 'Marco van Basten', 'Hollanda', C.NED), p('rush', 'Ian Rush', 'Galler', ['#c8102e', '#00b140']),
  p('forlan', 'Diego Forlán', 'Uruguay', C.URU), p('toni', 'Luca Toni', 'İtalya', C.ITA), p('totti', 'Francesco Totti', 'İtalya', C.ITA),
  p('dembele', 'Ousmane Dembélé', 'Fransa', C.FRA), p('isak', 'Alexander Isak', 'İsveç', C.SWE), p('enzo', 'Enzo Fernández', 'Arjantin', C.ARG),
  p('coutinho', 'Philippe Coutinho', 'Brezilya', C.BRA), p('felix', 'João Félix', 'Portekiz', C.POR), p('wirtz', 'Florian Wirtz', 'Almanya', C.GER),
  p('grealish', 'Jack Grealish', 'İngiltere', C.ENG), p('rice', 'Declan Rice', 'İngiltere', C.ENG), p('caicedo', 'Moisés Caicedo', 'Ekvador', ['#ffdd00', '#034ea2']),
  p('hazard', 'Eden Hazard', 'Belçika', C.BEL), p('bellingham', 'Jude Bellingham', 'İngiltere', C.ENG), p('pogba', 'Paul Pogba', 'Fransa', C.FRA),
  p('bale', 'Gareth Bale', 'Galler', ['#c8102e', '#00b140']), p('havertz', 'Kai Havertz', 'Almanya', C.GER), p('gvardiol', 'Joško Gvardiol', 'Hırvatistan', C.CRO),
  p('higuain', 'Gonzalo Higuaín', 'Arjantin', C.ARG), p('maguire', 'Harry Maguire', 'İngiltere', C.ENG), p('dejong', 'Frenkie de Jong', 'Hollanda', C.NED),
  p('deligt', 'Matthijs de Ligt', 'Hollanda', C.NED), p('vlahovic', 'Dušan Vlahović', 'Sırbistan', C.SRB), p('sancho', 'Jadon Sancho', 'İngiltere', C.ENG),
  p('nunez', 'Darwin Núñez', 'Uruguay', C.URU), p('vandijk', 'Virgil van Dijk', 'Hollanda', C.NED),

  // Kulüpler
  c('realmadrid', 'Real Madrid', 'İspanya', ['#f4f4f4', '#febe10']), c('barcelona', 'Barcelona', 'İspanya', ['#004d98', '#a50044']),
  c('bayern', 'Bayern Münih', 'Almanya', ['#dc052d', '#0066b2']), c('liverpool', 'Liverpool', 'İngiltere', ['#c8102e', '#00b2a9']),
  c('manutd', 'Manchester United', 'İngiltere', ['#da291c', '#fbe122']), c('mancity', 'Manchester City', 'İngiltere', ['#6cabdd', '#1c2c5b']),
  c('chelsea', 'Chelsea', 'İngiltere', ['#034694', '#dba111']), c('arsenal', 'Arsenal', 'İngiltere', ['#ef0107', '#063672']),
  c('tottenham', 'Tottenham Hotspur', 'İngiltere', ['#f4f4f4', '#132257']), c('juventus', 'Juventus', 'İtalya', ['#1f1f1f', '#f4f4f4']),
  c('milan', 'Milan', 'İtalya', ['#fb090b', '#1f1f1f']), c('inter', 'Inter', 'İtalya', ['#0068a8', '#1f1f1f']),
  c('psg', 'Paris Saint-Germain', 'Fransa', ['#004170', '#da291c']), c('atletico', 'Atlético Madrid', 'İspanya', ['#cb3524', '#272e61']),
  c('ajax', 'Ajax', 'Hollanda', ['#d2122e', '#f4f4f4']), c('benfica', 'Benfica', 'Portekiz', ['#e83030', '#f4f4f4']),
  c('porto', 'Porto', 'Portekiz', ['#003893', '#f4f4f4']), c('dortmund', 'Borussia Dortmund', 'Almanya', ['#fde100', '#1f1f1f']),
  c('celtic', 'Celtic', 'İskoçya', ['#018749', '#f4f4f4']), c('rangers', 'Rangers', 'İskoçya', ['#1b458f', '#c8102e']),
  c('linfield', 'Linfield', 'Kuzey İrlanda', ['#0047ab', '#f4f4f4']), c('olympiacos', 'Olympiakos', 'Yunanistan', ['#e2001a', '#f4f4f4']),
  c('redstar', 'Kızılyıldız', 'Sırbistan', ['#d2122e', '#f4f4f4']), c('dinamozagreb', 'Dinamo Zagreb', 'Hırvatistan', ['#0b3d91', '#f4f4f4']),
  c('anderlecht', 'Anderlecht', 'Belçika', ['#5b2a86', '#f4f4f4']), c('dynamokyiv', 'Dinamo Kiev', 'Ukrayna', ['#f4f4f4', '#0057b7']),
  c('riverplate', 'River Plate', 'Arjantin', ['#f4f4f4', '#e30613']), c('boca', 'Boca Juniors', 'Arjantin', ['#103f79', '#f3b229']),
  c('galatasaray', 'Galatasaray', 'Türkiye', ['#a90432', '#fdb912']), c('fenerbahce', 'Fenerbahçe', 'Türkiye', ['#002d72', '#ffed00']),
  c('besiktas', 'Beşiktaş', 'Türkiye', ['#1f1f1f', '#f4f4f4']), c('trabzonspor', 'Trabzonspor', 'Türkiye', ['#7b1c2e', '#43b4e6']),
  c('nforest', 'Nottingham Forest', 'İngiltere', ['#dd0000', '#f4f4f4']), c('psv', 'PSV Eindhoven', 'Hollanda', ['#ed1c24', '#f4f4f4']),
  c('everton', 'Everton', 'İngiltere', ['#003399', '#f4f4f4']), c('newcastle', 'Newcastle United', 'İngiltere', ['#1f1f1f', '#f4f4f4']),
  c('astonvilla', 'Aston Villa', 'İngiltere', ['#670e36', '#95bfe5']), c('westham', 'West Ham United', 'İngiltere', ['#7a263a', '#1bb1e7']),
  c('alhilal', 'Al-Hilal', 'Suudi Arabistan', ['#0047ab', '#f4f4f4']),

  // Dünya Kupaları
  w(1930, 'Uruguay', C.URU), w(1934, 'İtalya', C.ITA), w(1938, 'Fransa', C.FRA), w(1950, 'Brezilya', C.BRA), w(1954, 'İsviçre', ['#da291c', '#f4f4f4']),
  w(1958, 'İsveç', C.SWE), w(1962, 'Şili', ['#d52b1e', '#0039a6']), w(1966, 'İngiltere', C.ENG), w(1970, 'Meksika', C.MEX), w(1974, 'Batı Almanya', C.GER),
  w(1978, 'Arjantin', C.ARG), w(1982, 'İspanya', C.ESP), w(1986, 'Meksika', C.MEX), w(1990, 'İtalya', C.ITA), w(1994, 'ABD', ['#0a3161', '#b31942']),
  w(1998, 'Fransa', C.FRA), w(2002, 'Güney Kore / Japonya', C.JPN), w(2006, 'Almanya', C.GER), w(2010, 'Güney Afrika', ['#007a4d', '#ffb612']),
  w(2014, 'Brezilya', C.BRA), w(2018, 'Rusya', ['#f4f4f4', '#0039a6']), w(2022, 'Katar', ['#8a1538', '#f4f4f4']), w(2026, 'ABD / Kanada / Meksika', ['#0a3161', '#d80621']),
];

export const ENTITY = new Map(ENTITIES.map((e) => [e.key, e]));

/* Kaynaklar */
const S_GOALS: StatSource = { name: 'Wikipedia – List of footballers with 500 or more goals (IFFHS verileri)', url: WIKI('List_of_footballers_with_500_or_more_goals'), asOf: '5 Eylül 2026 (sayfadaki tablo tarihi)' };
const S_APPS: StatSource = { name: 'Wikipedia – List of men\'s footballers with the most official appearances', url: WIKI('List_of_men%27s_footballers_with_the_most_official_appearances'), asOf: '1 Kasım 2026 (sayfadaki tablo tarihi)' };
const S_UCL: StatSource = { name: 'Wikipedia – List of UEFA Champions League top scorers', url: WIKI('List_of_UEFA_Champions_League_top_scorers'), asOf: 'Sayfanın 30 Kasım 2026 kopyası (2026-27 sezonu sürerken)' };
const S_INTL: StatSource = { name: 'Wikipedia – List of men\'s footballers with 50 or more international goals', url: WIKI('List_of_men%27s_footballers_with_50_or_more_international_goals'), asOf: '17 Kasım 2026 (sayfadaki tablo tarihi)' };
const S_SHOE: StatSource = { name: 'Wikipedia – European Golden Shoe (kazananlar tablosu)', url: WIKI('European_Golden_Shoe'), asOf: '2025-26 sezonu dahil (sayfanın 7 Aralık 2026 kopyası)' };
const S_WCG: StatSource = { name: 'Wikipedia – FIFA World Cup top goalscorers', url: WIKI('FIFA_World_Cup_top_goalscorers'), asOf: '19 Temmuz 2026 (2026 Dünya Kupası dahil)' };
const S_EURO: StatSource = { name: 'Wikipedia – UEFA European Championship top goalscorers', url: WIKI('UEFA_European_Championship_top_goalscorers'), asOf: 'EURO 2024 dahil (son turnuva)' };
const S_FT: StatSource = { name: 'FootballTransfers – Tüm zamanların en pahalı 50 transferi', url: 'https://www.footballtransfers.com/us/transfer-news/uk-premier-league/2026/11/what-are-the-most-expensive-transfers-of-all-time-the-50-highest-fees-in-history', asOf: 'Kasım 2026 listesi' };
const S_HON: StatSource = { name: 'Wikipedia – List of football clubs by competitive honours won', url: WIKI('List_of_football_clubs_by_competitive_honours_won'), asOf: '16 Ağustos 2026 (sayfadaki tablo tarihi)' };
const S_SL: StatSource = { name: 'Wikipedia – Süper Lig (şampiyonlar tablosu)', url: WIKI('S%C3%BCper_Lig'), asOf: '2025-26 sezonu sonu (şampiyon: Galatasaray)' };
const S_UCLF: StatSource = { name: 'Wikipedia – List of European Cup and UEFA Champions League finals', url: WIKI('List_of_European_Cup_and_UEFA_Champions_League_finals'), asOf: '2025-26 finali dahil (PSG şampiyon)' };
const S_UCLREC: StatSource = { name: 'Wikipedia – UEFA Champions League records and statistics (tüm zamanlar kulüp tablosu)', url: WIKI('UEFA_Champions_League_records_and_statistics'), asOf: '10 Eylül 2026 (sayfadaki tablo tarihi)' };
const S_PLREC: StatSource = { name: 'Wikipedia – Premier League records and statistics', url: WIKI('Premier_League_records_and_statistics'), asOf: 'Sayfanın 16 Kasım 2026 kopyası (2026-27 sezonu sürerken)' };
const S_WCREC: StatSource = { name: 'Wikipedia – FIFA World Cup records and statistics (turnuva başına maç ve gol)', url: WIKI('FIFA_World_Cup_records_and_statistics'), asOf: '2026 Dünya Kupası dahil' };

export const STAT_SETS: StatSet[] = [
  // ---------------- Futbolcu ----------------
  {
    id: 'career-goals', group: 'player', label: 'Kariyer golü',
    question: 'Hangisinin kariyerinde daha fazla resmî gol var?', unit: 'gol', source: S_GOALS,
    measure: 'IFFHS sayımı: lig + yerel kupa + kıtasal kupa + milli takım ve diğer resmî maçlarda atılan toplam gol. Hazırlık/özel maçlar sayılmaz. İki tarafta da aynı tablo ve aynı kapsam kullanılır.',
    entries: [
      { e: 'cristiano', v: 978 }, { e: 'messi', v: 927 }, { e: 'pele', v: 762 }, { e: 'romario', v: 756 }, { e: 'puskas', v: 725 },
      { e: 'bican', v: 722 }, { e: 'lewandowski', v: 703 }, { e: 'gmuller', v: 634 }, { e: 'suarez', v: 612 }, { e: 'eusebio', v: 578 },
      { e: 'ibrahimovic', v: 561 }, { e: 'distefano', v: 537 }, { e: 'benzema', v: 524 }, { e: 'kane', v: 511 }, { e: 'hugosanchez', v: 506 }, { e: 'zico', v: 501 },
    ],
  },
  {
    id: 'career-apps', group: 'player', label: 'Kariyer maç sayısı',
    question: 'Hangisi kariyerinde daha fazla resmî maça çıktı?', unit: 'maç', source: S_APPS,
    measure: 'Kulüp + milli takım resmî maçlarının toplamı (lig, kupa, kıtasal ve uluslararası resmî maçlar). Kaynakta "en az" (+) olarak verilen kesin olmayan değerler oyuna alınmadı.',
    entries: [
      { e: 'fabio', v: 1458 }, { e: 'shilton', v: 1387 }, { e: 'cristiano', v: 1348 }, { e: 'ceni', v: 1226 }, { e: 'messi', v: 1220 },
      { e: 'modric', v: 1184 }, { e: 'jennings', v: 1161 }, { e: 'buffon', v: 1155 }, { e: 'endo', v: 1141 }, { e: 'lewandowski', v: 1133 },
      { e: 'zanetti', v: 1115 }, { e: 'xavi', v: 1096 }, { e: 'casillas', v: 1085 }, { e: 'suarez', v: 1065 }, { e: 'danialves', v: 1063 },
      { e: 'ramos', v: 1061 }, { e: 'raul', v: 1048 },
    ],
  },
  {
    id: 'ucl-goals', group: 'player', label: 'Şampiyonlar Ligi golü',
    question: 'Hangisi Şampiyonlar Ligi’nde (Avrupa Kupası dahil) daha fazla gol attı?', unit: 'gol', source: S_UCL,
    measure: 'Avrupa Kupası (1955–1992) ve Şampiyonlar Ligi ana turnuva golleri. Eleme turlarında atılan goller dahil değildir (kaynak tablonun tanımı).',
    entries: [
      { e: 'cristiano', v: 140 }, { e: 'messi', v: 129 }, { e: 'lewandowski', v: 109 }, { e: 'benzema', v: 90 }, { e: 'raul', v: 71 },
      { e: 'mbappe', v: 70 }, { e: 'haaland', v: 57 }, { e: 'tmuller', v: 57 }, { e: 'vannistelrooy', v: 56 }, { e: 'kane', v: 54 },
      { e: 'salah', v: 50 }, { e: 'henry', v: 50 }, { e: 'distefano', v: 49 }, { e: 'shevchenko', v: 48 }, { e: 'ibrahimovic', v: 48 },
      { e: 'eusebio', v: 46 }, { e: 'inzaghi', v: 46 }, { e: 'drogba', v: 44 }, { e: 'griezmann', v: 44 }, { e: 'neymar', v: 43 },
      { e: 'delpiero', v: 42 }, { e: 'aguero', v: 41 }, { e: 'puskas', v: 36 },
    ],
  },
  {
    id: 'intl-goals', group: 'player', label: 'Milli takım golü',
    question: 'Hangisi milli takımda daha fazla gol attı?', unit: 'gol', source: S_INTL,
    measure: 'A milli takımda FIFA’nın resmî saydığı maçlardaki goller (olimpiyat ve genç milli takım golleri hariç).',
    entries: [
      { e: 'cristiano', v: 146 }, { e: 'messi', v: 126 }, { e: 'daei', v: 108 }, { e: 'chhetri', v: 95 }, { e: 'lukaku', v: 94 },
      { e: 'kane', v: 93 }, { e: 'lewandowski', v: 92 }, { e: 'puskas', v: 84, note: 'Macaristan + İspanya' }, { e: 'neymar', v: 80 }, { e: 'pele', v: 77 },
      { e: 'kocsis', v: 75 }, { e: 'dzeko', v: 73 }, { e: 'klose', v: 71 }, { e: 'salah', v: 70 }, { e: 'suarez', v: 69 },
      { e: 'haaland', v: 68 }, { e: 'gmuller', v: 68 }, { e: 'keane', v: 68 }, { e: 'mbappe', v: 67 }, { e: 'drogba', v: 65 },
      { e: 'mitrovic', v: 64 }, { e: 'r9', v: 62 }, { e: 'ibrahimovic', v: 62 },
    ],
  },
  {
    id: 'intl-caps', group: 'player', label: 'Milli forma sayısı',
    question: 'Hangisi milli takım formasını daha çok giydi?', unit: 'maç', source: S_INTL,
    measure: 'A milli takımda FIFA’nın resmî saydığı maç sayısı (cap). Değerler aynı tablonun "Caps" sütunundan alınmıştır.',
    entries: [
      { e: 'cristiano', v: 234 }, { e: 'messi', v: 208 }, { e: 'hhassan', v: 177 }, { e: 'lewandowski', v: 172 }, { e: 'chhetri', v: 157 },
      { e: 'dzeko', v: 152 }, { e: 'daei', v: 148 }, { e: 'keane', v: 146 }, { e: 'suarez', v: 143 }, { e: 'klose', v: 137 },
      { e: 'lukaku', v: 135 }, { e: 'neymar', v: 130 }, { e: 'kane', v: 127 }, { e: 'salah', v: 124 }, { e: 'ibrahimovic', v: 122 },
      { e: 'mbappe', v: 108 }, { e: 'drogba', v: 105 }, { e: 'r9', v: 98 }, { e: 'pele', v: 92 }, { e: 'puskas', v: 89, note: 'Macaristan + İspanya' },
      { e: 'gmuller', v: 62 }, { e: 'haaland', v: 61 },
    ],
  },
  {
    id: 'golden-shoe', group: 'player', label: 'Tek sezonda en çok gol',
    question: 'Hangisi Avrupa Altın Ayakkabı’yı kazandığı bir sezonda daha fazla lig golü attı?', unit: 'lig golü', source: S_SHOE,
    measure: 'Oyuncunun Avrupa Altın Ayakkabı’yı kazandığı sezonlar içindeki en yüksek LİG golü (kupa ve Avrupa maçları hariç). Ödülü kazanmadığı sezonlar sayılmaz. Not: Altın Ayakkabı 1997’den beri lig katsayısıyla puanlanır; burada puan değil gol sayısı karşılaştırılır.',
    entries: [
      { e: 'messi', v: 50, note: '2011-12, Barcelona' }, { e: 'cristiano', v: 48, note: '2014-15, Real Madrid' }, { e: 'georgescu', v: 47, note: '1976-77, Dinamo Bükreş' },
      { e: 'yazalde', v: 46, note: '1973-74, Sporting' }, { e: 'skoblar', v: 44, note: '1970-71, Marsilya' }, { e: 'eusebio', v: 42, note: '1967-68, Benfica' },
      { e: 'jardel', v: 42, note: '2001-02, Sporting' }, { e: 'lewandowski', v: 41, note: '2020-21, Bayern' }, { e: 'krankl', v: 41, note: '1977-78, Rapid Viyana' },
      { e: 'gmuller', v: 40, note: '1971-72, Bayern' }, { e: 'suarez', v: 40, note: '2015-16, Barcelona' }, { e: 'tanju', v: 39, note: '1987-88, Galatasaray' },
      { e: 'vanbasten', v: 37, note: '1985-86, Ajax' }, { e: 'kane', v: 36, note: '2023-24 ve 2025-26, Bayern' }, { e: 'haaland', v: 36, note: '2022-23, Man City' },
      { e: 'immobile', v: 36, note: '2019-20, Lazio' }, { e: 'r9', v: 34, note: '1996-97, Barcelona' }, { e: 'rush', v: 32, note: '1983-84, Liverpool' },
      { e: 'forlan', v: 32, note: '2008-09, Atlético' }, { e: 'mbappe', v: 31, note: '2024-25, Real Madrid' }, { e: 'toni', v: 31, note: '2005-06, Fiorentina' },
      { e: 'henry', v: 30, note: '2003-04, Arsenal' }, { e: 'totti', v: 26, note: '2006-07, Roma' },
    ],
  },
  {
    id: 'top-fee', group: 'player', label: 'En yüksek bonservis',
    question: 'Hangisi için kariyerinde daha yüksek bir bonservis bedeli ödendi?', unit: 'milyon €', decimals: 1, source: S_FT,
    measure: 'Oyuncu için ödenmiş EN YÜKSEK TEK bonservis bedeli; milyon €, transfer yılındaki nominal değer (enflasyon düzeltmesi yok), kaynağın listelediği tutar. Maaşlar ve menajer ücretleri dahil değildir; kaynak bonusları ayrı göstermez. Birden fazla transferi olanlarda yalnızca en pahalısı alınır.',
    entries: [
      { e: 'neymar', v: 222, note: 'Barcelona → PSG, 2017' }, { e: 'mbappe', v: 180, note: 'Monaco → PSG, 2018' }, { e: 'dembele', v: 148, note: 'Dortmund → Barcelona, 2017' },
      { e: 'isak', v: 145, note: 'Newcastle → Liverpool, 2025' }, { e: 'enzo', v: 145, note: 'Chelsea → Man City, 2026' }, { e: 'coutinho', v: 135, note: 'Liverpool → Barcelona, 2018' },
      { e: 'felix', v: 127.2, note: 'Benfica → Atlético, 2019' }, { e: 'wirtz', v: 125, note: 'Leverkusen → Liverpool, 2025' }, { e: 'griezmann', v: 120, note: 'Atlético → Barcelona, 2019' },
      { e: 'grealish', v: 117.5, note: 'Aston Villa → Man City, 2021' }, { e: 'cristiano', v: 117, note: 'Real Madrid → Juventus, 2018' }, { e: 'rice', v: 116.6, note: 'West Ham → Arsenal, 2023' },
      { e: 'caicedo', v: 116, note: 'Brighton → Chelsea, 2023' }, { e: 'hazard', v: 115, note: 'Chelsea → Real Madrid, 2019' }, { e: 'lukaku', v: 113, note: 'Inter → Chelsea, 2021' },
      { e: 'bellingham', v: 113, note: 'Dortmund → Real Madrid, 2023' }, { e: 'pogba', v: 105, note: 'Juventus → Man United, 2016' }, { e: 'bale', v: 101, note: 'Tottenham → Real Madrid, 2013' },
      { e: 'havertz', v: 100, note: 'Leverkusen → Chelsea, 2020' }, { e: 'kane', v: 95, note: 'Tottenham → Bayern, 2023' }, { e: 'gvardiol', v: 90, note: 'Leipzig → Man City, 2023' },
      { e: 'higuain', v: 90, note: 'Napoli → Juventus, 2016' }, { e: 'maguire', v: 87, note: 'Leicester → Man United, 2019' }, { e: 'dejong', v: 86, note: 'Ajax → Barcelona, 2019' },
      { e: 'deligt', v: 85.5, note: 'Ajax → Juventus, 2019' }, { e: 'vlahovic', v: 85.4, note: 'Fiorentina → Juventus, 2022' }, { e: 'sancho', v: 85, note: 'Dortmund → Man United, 2021' },
      { e: 'nunez', v: 85, note: 'Benfica → Liverpool, 2022' }, { e: 'vandijk', v: 84.7, note: 'Southampton → Liverpool, 2018' }, { e: 'suarez', v: 81.7, note: 'Liverpool → Barcelona, 2014' },
    ],
  },

  // ---------------- Kulüp ----------------
  {
    id: 'league-titles', group: 'club', label: 'Lig şampiyonluğu',
    question: 'Hangi kulüp kendi ülkesinin en üst liginde daha fazla şampiyonluk kazandı?', unit: 'şampiyonluk', source: S_HON,
    measure: 'Kulübün kendi ülkesindeki en üst lig şampiyonluklarının toplamı. Kupa ve Süper Kupa dahil değildir.',
    entries: [
      { e: 'linfield', v: 57 }, { e: 'celtic', v: 56 }, { e: 'rangers', v: 55 }, { e: 'olympiacos', v: 48 }, { e: 'benfica', v: 38 },
      { e: 'riverplate', v: 38 }, { e: 'realmadrid', v: 36 }, { e: 'juventus', v: 36 }, { e: 'ajax', v: 36 }, { e: 'redstar', v: 36 },
      { e: 'dinamozagreb', v: 36 }, { e: 'bayern', v: 35 }, { e: 'boca', v: 35 }, { e: 'anderlecht', v: 34 }, { e: 'porto', v: 31 },
      { e: 'barcelona', v: 29 }, { e: 'galatasaray', v: 26 }, { e: 'liverpool', v: 20 }, { e: 'manutd', v: 20 },
      { e: 'fenerbahce', v: 19, source: S_SL }, { e: 'besiktas', v: 16, source: S_SL }, { e: 'trabzonspor', v: 7, source: S_SL },
    ],
  },
  {
    id: 'ucl-titles', group: 'club', label: 'Şampiyonlar Ligi şampiyonluğu',
    question: 'Hangi kulüp daha fazla Şampiyonlar Ligi / Avrupa Kupası kazandı?', unit: 'kupa', source: S_UCLF,
    measure: 'Avrupa Kupası (1956–1992) ve Şampiyonlar Ligi (1993’ten bugüne) şampiyonlukları toplamı.',
    entries: [
      { e: 'realmadrid', v: 15 }, { e: 'milan', v: 7 }, { e: 'bayern', v: 6 }, { e: 'liverpool', v: 6 }, { e: 'barcelona', v: 5 },
      { e: 'ajax', v: 4 }, { e: 'inter', v: 3 }, { e: 'manutd', v: 3 }, { e: 'juventus', v: 2 }, { e: 'benfica', v: 2 }, { e: 'chelsea', v: 2 },
      { e: 'psg', v: 2 }, { e: 'nforest', v: 2 }, { e: 'porto', v: 2 }, { e: 'dortmund', v: 1 }, { e: 'celtic', v: 1 }, { e: 'mancity', v: 1 },
      { e: 'astonvilla', v: 1 }, { e: 'psv', v: 1 }, { e: 'redstar', v: 1 },
    ],
  },
  {
    id: 'euro-trophies', group: 'club', label: 'Avrupa kupaları',
    question: 'Hangi kulüp daha fazla UEFA kupası (Avrupa kupası) kazandı?', unit: 'kupa', source: S_HON,
    measure: 'UEFA’nın düzenlediği tüm kulüp kupaları: Şampiyonlar Ligi/Avrupa Kupası, UEFA Kupası/Avrupa Ligi, Kupa Galipleri Kupası, Konferans Ligi, UEFA Süper Kupa vb. (kaynak tablonun "Continental" toplamı).',
    entries: [
      { e: 'realmadrid', v: 23 }, { e: 'barcelona', v: 17 }, { e: 'liverpool', v: 13 }, { e: 'bayern', v: 10 }, { e: 'juventus', v: 9 },
      { e: 'ajax', v: 8 }, { e: 'manutd', v: 6 }, { e: 'porto', v: 5 }, { e: 'anderlecht', v: 5 }, { e: 'dynamokyiv', v: 3 },
      { e: 'benfica', v: 2 }, { e: 'galatasaray', v: 2 }, { e: 'celtic', v: 1 }, { e: 'rangers', v: 1 }, { e: 'olympiacos', v: 1 },
    ],
  },
  {
    id: 'ucl-club-goals', group: 'club', label: 'Avrupa Kupası/ŞL tarihî golleri',
    question: 'Hangi kulüp Avrupa Kupası/Şampiyonlar Ligi tarihinde daha fazla gol attı?', unit: 'gol', source: S_UCLREC,
    measure: 'Avrupa Kupası + Şampiyonlar Ligi’nde (eleme turları DAHİL) atılan toplam gol; kaynağın tüm zamanlar kulüp tablosundaki "GF" sütunu.',
    entries: [
      { e: 'realmadrid', v: 1139 }, { e: 'bayern', v: 904 }, { e: 'barcelona', v: 767 }, { e: 'manutd', v: 549 }, { e: 'benfica', v: 519 },
      { e: 'liverpool', v: 516 }, { e: 'juventus', v: 510 }, { e: 'milan', v: 457 }, { e: 'arsenal', v: 413 }, { e: 'porto', v: 411 },
      { e: 'ajax', v: 404 }, { e: 'psg', v: 391 }, { e: 'dynamokyiv', v: 369 }, { e: 'chelsea', v: 361 }, { e: 'celtic', v: 361 },
      { e: 'dortmund', v: 360 }, { e: 'inter', v: 344 }, { e: 'redstar', v: 322 }, { e: 'mancity', v: 312 }, { e: 'atletico', v: 307 },
      { e: 'galatasaray', v: 257 }, { e: 'rangers', v: 257 },
    ],
  },
  {
    id: 'ucl-club-wins', group: 'club', label: 'Avrupa Kupası/ŞL galibiyeti',
    question: 'Hangi kulüp Avrupa Kupası/Şampiyonlar Ligi’nde daha fazla maç kazandı?', unit: 'galibiyet', source: S_UCLREC,
    measure: 'Avrupa Kupası + Şampiyonlar Ligi’nde (eleme turları DAHİL) kazanılan maç sayısı. Uzatmada kazanılan maç galibiyet, penaltılarla sonuçlanan maç beraberlik sayılır.',
    entries: [
      { e: 'realmadrid', v: 312 }, { e: 'bayern', v: 256 }, { e: 'barcelona', v: 220 }, { e: 'manutd', v: 162 }, { e: 'juventus', v: 161 },
      { e: 'liverpool', v: 158 }, { e: 'benfica', v: 142 }, { e: 'milan', v: 138 }, { e: 'arsenal', v: 127 }, { e: 'porto', v: 126 },
      { e: 'inter', v: 117 }, { e: 'ajax', v: 114 }, { e: 'dynamokyiv', v: 109 }, { e: 'chelsea', v: 109 }, { e: 'celtic', v: 106 },
      { e: 'psg', v: 104 }, { e: 'dortmund', v: 101 }, { e: 'atletico', v: 96 }, { e: 'mancity', v: 83 }, { e: 'psv', v: 81 },
      { e: 'redstar', v: 78 }, { e: 'galatasaray', v: 68 }, { e: 'rangers', v: 67 },
    ],
  },
  {
    id: 'pl-goals', group: 'club', label: 'Premier League tarihî golleri',
    question: 'Hangi kulüp Premier League tarihinde daha fazla gol attı?', unit: 'gol', source: S_PLREC,
    measure: 'Premier League döneminde (1992-93’ten bu yana) lig maçlarında atılan toplam gol; kaynağın tüm zamanlar tablosundaki "GF". Eski First Division golleri dahil değildir.',
    entries: [
      { e: 'manutd', v: 2413 }, { e: 'arsenal', v: 2336 }, { e: 'liverpool', v: 2331 }, { e: 'chelsea', v: 2210 }, { e: 'tottenham', v: 2000 },
      { e: 'mancity', v: 1997 }, { e: 'everton', v: 1654 }, { e: 'newcastle', v: 1651 }, { e: 'astonvilla', v: 1506 }, { e: 'westham', v: 1429 },
    ],
  },
  {
    id: 'pl-points', group: 'club', label: 'Bir sezonda en yüksek puan',
    question: 'Hangi kulüp bir Premier League sezonunda daha fazla puan topladı?', unit: 'puan', source: S_PLREC,
    measure: 'Kulübün tek bir Premier League sezonunda topladığı en yüksek puan (galibiyet 3 puan). Not: Manchester United’ın 92 puanı 42 maçlık 1993-94 sezonundadır; diğerleri 38 maçlık sezonlardır.',
    entries: [
      { e: 'mancity', v: 100, note: '2017-18' }, { e: 'liverpool', v: 99, note: '2019-20' }, { e: 'chelsea', v: 95, note: '2004-05' }, { e: 'manutd', v: 92, note: '1993-94 (42 maç)' },
    ],
  },
  {
    id: 'club-record-fee', group: 'club', label: 'Kulübün en pahalı transferi',
    question: 'Hangi kulübün tarihindeki en pahalı transfer daha yüksek?', unit: 'milyon €', decimals: 1, source: S_FT,
    measure: 'Kulübün bir oyuncu için ÖDEDİĞİ en yüksek tek bonservis bedeli; milyon €, transfer yılındaki nominal değer, maaş hariç. Değer, kaynağın "tüm zamanların en pahalı 50 transferi" listesinde kulübün alıcı olduğu en yüksek satırdır; listede yer aldığı için kulübün rekorudur.',
    entries: [
      { e: 'psg', v: 222, note: 'Neymar, 2017' }, { e: 'barcelona', v: 148, note: 'Dembélé, 2017' }, { e: 'liverpool', v: 145, note: 'Isak, 2025' },
      { e: 'mancity', v: 145, note: 'Enzo Fernández, 2026' }, { e: 'chelsea', v: 138, note: 'Morgan Rogers, 2026' }, { e: 'atletico', v: 127.2, note: 'João Félix, 2019' },
      { e: 'realmadrid', v: 125, note: 'Yan Diomande, 2026' }, { e: 'juventus', v: 117, note: 'Cristiano Ronaldo, 2018' }, { e: 'arsenal', v: 116.6, note: 'Declan Rice, 2023' },
      { e: 'tottenham', v: 108, note: 'Sandro Tonali, 2026' }, { e: 'manutd', v: 105, note: 'Paul Pogba, 2016' }, { e: 'bayern', v: 95, note: 'Harry Kane, 2023' },
      { e: 'alhilal', v: 90, note: 'Neymar, 2023' },
    ],
  },

  // ---------------- Lig ve turnuva ----------------
  {
    id: 'wc-edition-goals', group: 'tournament', label: 'Dünya Kupası toplam golleri',
    question: 'Hangi Dünya Kupası’nda toplamda daha fazla gol atıldı?', unit: 'gol', source: S_WCREC,
    measure: 'Turnuvanın final aşamasındaki tüm maçlarda atılan goller (eleme maçları hariç; penaltı atışları sayılmaz). Turnuvaların maç sayıları farklıdır (1930: 18 maç, 2026: 104 maç).',
    entries: [
      { e: 'wc1930', v: 70 }, { e: 'wc1938', v: 84 }, { e: 'wc1950', v: 88 }, { e: 'wc1954', v: 140 }, { e: 'wc1958', v: 126 },
      { e: 'wc1966', v: 89 }, { e: 'wc1970', v: 95 }, { e: 'wc1974', v: 97 }, { e: 'wc1978', v: 102 }, { e: 'wc1982', v: 146 },
      { e: 'wc1986', v: 132 }, { e: 'wc1990', v: 115 }, { e: 'wc1994', v: 141 }, { e: 'wc1998', v: 171 }, { e: 'wc2002', v: 161 },
      { e: 'wc2006', v: 147 }, { e: 'wc2010', v: 145 }, { e: 'wc2014', v: 171 }, { e: 'wc2018', v: 169 }, { e: 'wc2022', v: 172 }, { e: 'wc2026', v: 308 },
    ],
  },
  {
    id: 'wc-player-goals', group: 'tournament', label: 'Dünya Kupası’nda oyuncu golü',
    question: 'Hangisi Dünya Kupası final turnuvalarında daha fazla gol attı?', unit: 'gol', source: S_WCG,
    measure: 'Dünya Kupası final turnuvası maçlarındaki goller, tüm turnuvaların toplamı (eleme maçları ve penaltı atışları hariç).',
    entries: [
      { e: 'mbappe', v: 22 }, { e: 'messi', v: 21 }, { e: 'klose', v: 16 }, { e: 'r9', v: 15 }, { e: 'gmuller', v: 14 }, { e: 'kane', v: 14 },
      { e: 'fontaine', v: 13 }, { e: 'pele', v: 12 }, { e: 'kocsis', v: 11 }, { e: 'cristiano', v: 11 }, { e: 'rahn', v: 10 }, { e: 'ademir', v: 9 }, { e: 'stabile', v: 8 },
    ],
  },
  {
    id: 'euro-player-goals', group: 'tournament', label: 'EURO’da oyuncu golü',
    question: 'Hangisi Avrupa Şampiyonası final turnuvalarında daha fazla gol attı?', unit: 'gol', source: S_EURO,
    measure: 'Avrupa Şampiyonası final turnuvası maçlarındaki goller, tüm turnuvaların toplamı (eleme maçları ve penaltı atışları hariç). Yalnızca kaynakta gol sayısı doğrudan yazan oyuncular alınmıştır.',
    entries: [{ e: 'cristiano', v: 14 }, { e: 'platini', v: 9 }, { e: 'shearer', v: 7 }, { e: 'schick', v: 6 }, { e: 'milosevic', v: 5 }],
  },
];

export const STAT_SET = new Map(STAT_SETS.map((s) => [s.id, s]));

/**
 * Henüz eklenmeyen kategoriler ve nedenleri (oyun içinde "Veri hakkında" bölümünde gösterilir).
 * Doğrulanmış ve tutarlı bir kaynak bulunduğunda STAT_SETS'e eklenebilir.
 */
export const PENDING_CATEGORIES: { label: string; reason: string }[] = [
  { label: 'Kariyer asist sayısı', reason: 'Asistler tarih boyunca tutarlı tutulmadığı için iki oyuncuyu aynı kapsamda karşılaştıran açık bir kaynak bulunamadı.' },
  { label: 'Kazanılan kupa sayısı', reason: 'Kaynaklar hangi kupaların sayıldığında (Süper Kupa, olimpiyat vb.) ayrışıyor; tek tanımlı bir liste doğrulanamadı.' },
  { label: 'En yüksek piyasa değeri', reason: 'Tek tutarlı kaynak Transfermarkt; bu sürümde Transfermarkt verisi çekilmedi.' },
  { label: 'Kariyer toplam bonservis bedeli', reason: 'Bir oyuncunun tüm transferlerinin toplamını aynı kaynaktan veren doğrulanmış bir tablo bulunamadı. Yerine "en yüksek tek bonservis" kullanılıyor.' },
  { label: 'Kulübün en yüksek transfer harcaması (sezon/tüm zamanlar)', reason: 'Harcamayı aynı tanımla (net/brüt, bonuslar) veren doğrulanmış kaynak bulunamadı. Yerine "kulübün en pahalı transferi" kullanılıyor.' },
  { label: 'İki ligin tarihî toplam gol sayısı', reason: 'Ligler için tüm zamanlar toplam golünü aynı yöntemle veren kaynak bulunamadı.' },
];
