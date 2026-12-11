/**
 * "Gizemli Futbolcu" soru bankası.
 *
 * Her futbolcu: tam ad, zorluk, kabul edilen alternatif adlar, 4 ipucu (genelden belirgine),
 * ipucu kaynakları ve bağlantılar, verinin geçerli olduğu tarih.
 *
 * Doğrulama yöntemi (8 Aralık 2026):
 * - Kulüp ve milli takım geçmişi, doğum yılı, pozisyon ve bireysel ödüller Wikidata kayıtlarıyla karşılaştırıldı.
 * - Her ipucunun içindeki kontrol edilebilir ifadeler (kulüp, turnuva, rekor, sayı) futbolcunun İngilizce
 *   Wikipedia makalesinde otomatik olarak arandı (`v` alanı; tests/mysteryVerify.mjs). Bulunamayan ipucu bankaya alınmadı.
 * - Transfermarkt profil numaraları Wikidata'daki "Transfermarkt player ID" (P2446) değerinden alındı; Transfermarkt'tan veri kazınmadı.
 *
 * Yeni futbolcu eklemek: aşağıdaki listeye bir P(...) satırı ekle ve MYSTERY_VERSION'ı artır.
 */
import type { Difficulty } from '../types';

export const MYSTERY_VERSION = 1;
export const MYSTERY_AS_OF = '2026-12-08';

export type ClueKind = 'nation' | 'position' | 'club' | 'transfer' | 'trophy' | 'national' | 'teammate' | 'achievement' | 'league' | 'season' | 'award' | 'country';

export const CLUE_KIND_LABEL: Record<ClueKind, string> = {
  nation: 'Milliyet', position: 'Pozisyon', club: 'Kulüpler', transfer: 'Transfer geçmişi', trophy: 'Kupalar', national: 'Millî takım',
  teammate: 'Takım arkadaşları', achievement: 'Başarı', league: 'Ligler', season: 'Sezon performansı', award: 'Bireysel ödül', country: 'Ülkeler',
};

export interface MysterySource { name: string; url: string }
export interface MysteryClue { text: string; kind: ClueKind; source: MysterySource; /** Doğrulamada makalede aranan ifadeler. */ v?: string[] }

export interface MysteryPlayer {
  id: string;
  /** Merkezî futbolcu havuzundaki kimlik (Wikidata Q-numarası) */
  qid: string;
  name: string;
  difficulty: Difficulty;
  /** Doğru kabul edilen diğer yazımlar (lakap, kısa ad, Türkçe yazım). */
  aliases: string[];
  clues: [MysteryClue, MysteryClue, MysteryClue, MysteryClue];
  sources: MysterySource[];
  asOf: string;
}

type RawClue = [ClueKind, string, string?];

const wp = (title: string): MysterySource => ({ name: 'Wikipedia (EN)', url: `https://en.wikipedia.org/wiki/${encodeURI(title.replace(/ /g, '_'))}` });
const wd = (qid: string): MysterySource => ({ name: 'Wikidata – kariyer kaydı', url: `https://www.wikidata.org/wiki/${qid}` });
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
const tm = (name: string, id: string): MysterySource => ({ name: 'Transfermarkt profili', url: `https://www.transfermarkt.com.tr/${slug(name)}/profil/spieler/${id}` });

/** Kulüp/milli takım/ödül bilgisi Wikidata ile, metin ifadeleri Wikipedia makalesiyle doğrulandı. */
function P(id: string, name: string, difficulty: Difficulty, aliases: string[], wiki: string, qid: string, tmId: string, raw: [RawClue, RawClue, RawClue, RawClue]): MysteryPlayer {
  const w = wp(wiki);
  const clues = raw.map(([kind, text, v]) => ({ kind, text, source: w, v: v ? v.split('|') : undefined })) as MysteryPlayer['clues'];
  const sources = [w, wd(qid)];
  if (tmId) sources.push(tm(name, tmId));
  return { id, qid, name, difficulty, aliases, clues, sources, asOf: MYSTERY_AS_OF };
}

export const MYSTERY_PLAYERS: MysteryPlayer[] = [
  // ------------------------------------------------------------------ KOLAY
  P('messi', 'Lionel Messi', 'easy', ['Messi', 'Leo Messi', 'Lionel Andrés Messi'], 'Lionel Messi', 'Q615', '28003', [
    ['nation', "Güney Amerikalı bir hücum oyuncusu; A takım kariyerinin ilk 17 yılını tek bir Avrupa kulübünde geçirdi.", 'Argentin|2004'],
    ['transfer', "2021'de serbest kalarak Fransa'ya gitti, 2023'te ise ABD'de MLS'e geçti.", 'Paris Saint-Germain|Inter Miami'],
    ['award', "Ballon d'Or'u rekor sayıda, sekiz kez kazandı.", "eight Ballons d'Or"],
    ['national', "2022 Dünya Kupası'nı kaptan olarak kaldırdı ve turnuvanın en iyi oyuncusu (Altın Top) seçildi; Barcelona'nın tüm zamanların golcüsü.", '2022 FIFA World Cup|Golden Ball|Barcelona'],
  ]),
  P('cristiano', 'Cristiano Ronaldo', 'easy', ['CR7', 'Cristiano', 'Cristiano Ronaldo dos Santos Aveiro'], 'Cristiano Ronaldo', 'Q11571', '8198', [
    ['country', "Avrupa'da dört farklı ülkenin liginde oynadıktan sonra kariyerini Asya'da sürdürdü.", 'Sporting|Juventus|Al-Nassr'],
    ['club', "Aynı İngiliz kulübünde iki ayrı dönem (2003–2009 ve 2021–2022) forma giydi.", 'Manchester United'],
    ['transfer', "2009'da dönemin dünya rekoru bonservisiyle İspanya'ya transfer oldu, 2018'de İtalya'ya geçti.", 'world record|Real Madrid|Juventus'],
    ['national', "Portekiz'i Euro 2016'da şampiyonluğa taşıyan kaptan; beş Ballon d'Or sahibi ve erkek milli takımlar tarihinin en golcü oyuncusu.", 'Euro 2016|five Ballon'],
  ]),
  P('neymar', 'Neymar', 'easy', ['Neymar Jr', 'Neymar Júnior', 'Neymar da Silva Santos Júnior'], 'Neymar', 'Q142794', '68290', [
    ['nation', "Brezilyalı bir hücum oyuncusu; profesyonel kariyerine başladığı kulübe yıllar sonra geri döndü.", 'Santos'],
    ['country', "Avrupa'da İspanya ve Fransa'da oynadı, ardından Suudi Arabistan'a gitti.", 'Al Hilal'],
    ['teammate', "Barcelona'da iki Güney Amerikalı yıldızla kurduğu üçlü hücum hattıyla 2015'te Şampiyonlar Ligi kazandı.", 'Champions League|Suárez'],
    ['transfer', "2017'de 222 milyon euroluk dünya rekoru bonservisle Paris Saint-Germain'e transfer oldu.", '222 million'],
  ]),
  P('mbappe', 'Kylian Mbappé', 'easy', ['Mbappé', 'Mbappe', 'Kylian Mbappe'], 'Kylian Mbappé', 'Q21621995', '342229', [
    ['nation', '1998 doğumlu bir Fransız forvet.', 'French'],
    ['club', "Profesyonel kariyerine Monaco'da başladı ve 2016–17'de Fransa'da lig şampiyonu oldu.", 'Monaco|Ligue 1'],
    ['transfer', "Önce kiralık, ardından kalıcı transferle Paris Saint-Germain'e geçti; 2024'te serbest kalarak Real Madrid'e imza attı.", 'Paris Saint-Germain|Real Madrid'],
    ['national', "19 yaşında Dünya Kupası kazandı; 2022 Dünya Kupası finalinde hat-trick yaptı.", '2018 FIFA World Cup|hat-trick'],
  ]),
  P('ronaldinho', 'Ronaldinho', 'easy', ['Ronaldinho Gaúcho', 'Ronaldo de Assis Moreira'], 'Ronaldinho', 'Q39444', '3373', [
    ['country', "Kariyerinde Brezilya, Fransa, İspanya, İtalya ve Meksika'da forma giydi.", 'Querétaro'],
    ['transfer', "Profesyonelliğe Grêmio'da başladı, 2001'de Paris Saint-Germain'e transfer oldu.", 'Grêmio|Paris Saint-Germain'],
    ['trophy', "2003–2008 arasında Barcelona'da oynadı, 2006'da Şampiyonlar Ligi kazandı; ardından AC Milan'a geçti.", 'Champions League|Milan'],
    ['award', "2004 ve 2005'te FIFA Yılın Oyuncusu, 2005'te Ballon d'Or seçildi; 2002 Dünya Kupası şampiyonu.", "FIFA World Player of the Year|Ballon d'Or|2002 FIFA World Cup"],
  ]),
  P('zidane', 'Zinedine Zidane', 'easy', ['Zidane', 'Zizou'], 'Zinedine Zidane', 'Q1835', '3111', [
    ['nation', "Fransız bir orta saha oyuncusu; profesyonel kariyerine Cannes'da başladı.", 'Cannes'],
    ['transfer', "Bordeaux'dan İtalya'ya, Juventus'a transfer oldu.", 'Bordeaux|Juventus'],
    ['transfer', "2001'de dönemin dünya rekoru bonservisle Real Madrid'e geçti ve 2002 Şampiyonlar Ligi finalinde unutulmaz bir vole golü attı.", 'world-record|volley'],
    ['national', "1998 Dünya Kupası finalinde iki gol attı ve aynı yıl Ballon d'Or kazandı; 2006 finalinde kırmızı kart gördü.", '1998|red card'],
  ]),
  P('henry', 'Thierry Henry', 'easy', ['Henry', 'Titi'], 'Thierry Henry', 'Q45901', '3207', [
    ['nation', "Fransız bir forvet; profesyonel kariyerine Monaco'da başladı.", 'Monaco'],
    ['country', "Kısa bir İtalya (Juventus) döneminin ardından İngiltere'ye geçti.", 'Juventus'],
    ['trophy', "1998 Dünya Kupası ve Euro 2000 şampiyonu; 2009'da Barcelona'yla Şampiyonlar Ligi kazandı, sonra New York Red Bulls'a gitti.", 'Euro 2000|Barcelona|New York Red Bulls'],
    ['achievement', "Arsenal'in tüm zamanların golcüsü; 2003–04'te yenilgisiz şampiyon olan 'Yenilmezler' kadrosunun yıldızıydı.", 'invincible|top goalscorer'],
  ]),
  P('r9', 'Ronaldo Nazário', 'easy', ['Ronaldo Nazario', 'R9', 'Ronaldo Luís Nazário de Lima', 'Brezilyalı Ronaldo', 'Il Fenomeno'], 'Ronaldo (Brazilian footballer)', 'Q529207', '3140', [
    ['country', "Brezilyalı bir santrfor; Avrupa'daki ilk kulübü Hollanda'daydı.", 'PSV'],
    ['transfer', "Barcelona'da tek sezon oynadıktan sonra dünya rekoru bonservisle Inter'e transfer oldu.", 'world record|Inter'],
    ['club', "Real Madrid ve AC Milan formalarını da giydi; kariyerini Corinthians'ta bitirdi.", 'Real Madrid|Milan|Corinthians'],
    ['national', "2002 Dünya Kupası'nı 8 golle gol kralı olarak kazandı; iki kez Ballon d'Or (1997, 2002) sahibi.", 'eight goals|2002'],
  ]),
  P('haaland', 'Erling Haaland', 'easy', ['Haaland', 'Erling Braut Haaland'], 'Erling Haaland', 'Q28967995', '418560', [
    ['nation', '2000 doğumlu İskandinav bir santrfor.', 'Norwegian'],
    ['club', "Ülkesinde Bryne ve Molde'de oynadı, ardından Avusturya'da Red Bull Salzburg'a geçti.", 'Bryne|Molde|Salzburg'],
    ['transfer', "Borussia Dortmund'da oynadıktan sonra 2022'de Manchester City'ye transfer oldu.", 'Dortmund|Manchester City'],
    ['season', "İlk Premier Lig sezonunda 36 golle tek sezon gol rekorunu kırdı ve aynı sezon City'yle üçleme yaptı.", '36|treble'],
  ]),
  P('salah', 'Mohamed Salah', 'easy', ['Salah', 'Mo Salah', 'Muhammed Salah', 'Muhammed Salah'], 'Mohamed Salah', 'Q1354960', '148455', [
    ['country', "Afrikalı bir kanat oyuncusu; Avrupa'daki ilk kulübü İsviçre'deydi.", 'Basel'],
    ['club', "Chelsea'den sonra İtalya'da Fiorentina ve Roma formalarını giydi.", 'Fiorentina|Roma'],
    ['trophy', "2017'de Liverpool'a transfer oldu; 2019'da Şampiyonlar Ligi, 2020'de Premier Lig şampiyonluğu yaşadı.", 'Liverpool|Champions League|Premier League'],
    ['season', "Mısır'ın yıldızı; Liverpool'daki ilk sezonunda 38 maçlık Premier Lig sezonu için rekor olan 32 gol attı.", '32'],
  ]),
  P('debruyne', 'Kevin De Bruyne', 'easy', ['De Bruyne', 'KDB'], 'Kevin De Bruyne', 'Q357984', '88755', [
    ['nation', "Belçikalı bir orta saha; profesyonel kariyerine Genk'te başladı.", 'Genk'],
    ['transfer', "Chelsea'ye transfer olduktan sonra Werder Bremen'e kiralandı.", 'Werder Bremen|Chelsea'],
    ['award', "Wolfsburg formasıyla 2015'te Almanya'da Yılın Futbolcusu seçildi.", 'Wolfsburg|Footballer of the Year'],
    ['trophy', "2015–2025 arasında Manchester City'de oynadı ve 2023'te Şampiyonlar Ligi kazandı; ardından Napoli'ye geçti.", 'Manchester City|Napoli'],
  ]),
  P('lewandowski', 'Robert Lewandowski', 'easy', ['Lewandowski', 'Lewy'], 'Robert Lewandowski', 'Q151269', '38253', [
    ['nation', 'Polonyalı bir santrfor.', 'Polish'],
    ['transfer', "Lech Poznań'dan Borussia Dortmund'a transfer oldu.", 'Lech Poznań|Dortmund'],
    ['season', "Bayern Münih'te 2020'de Şampiyonlar Ligi kazandı; 2020–21'de Bundesliga'da 41 golle tek sezon rekoru kırdı.", 'Bayern|41'],
    ['achievement', "2015'te Wolfsburg'a karşı oyuna sonradan girip dokuz dakikada beş gol attı; 2022'de Barcelona'ya geçti.", 'nine minutes|Barcelona'],
  ]),
  P('modric', 'Luka Modrić', 'easy', ['Modrić', 'Modric', 'Luka Modric'], 'Luka Modrić', 'Q483837', '27992', [
    ['nation', "Hırvat bir orta saha; genç yaşta Bosna-Hersek liginde Zrinjski Mostar'da kiralık oynadı.", 'Zrinjski'],
    ['transfer', "Dinamo Zagreb'den Tottenham Hotspur'a transfer oldu.", 'Dinamo Zagreb|Tottenham'],
    ['trophy', "2012–2025 arasında Real Madrid'de oynadı ve altı Şampiyonlar Ligi kazandı; ardından AC Milan'a geçti.", 'Real Madrid|Milan'],
    ['award', "2018 Dünya Kupası'nda ülkesini finale taşıyıp Altın Top'u aldı ve aynı yıl Ballon d'Or kazandı.", "Golden Ball|Ballon d'Or"],
  ]),
  P('benzema', 'Karim Benzema', 'easy', ['Benzema'], 'Karim Benzema', 'Q1912', '18922', [
    ['nation', "Fransız bir santrfor; kariyerine doğduğu şehrin kulübü Lyon'da başladı.", 'Lyon'],
    ['club', "2009'da Real Madrid'e transfer oldu ve 14 sezon orada kaldı.", 'Real Madrid'],
    ['country', "2023'te Suudi Arabistan'a, Al-Ittihad'a gitti.", 'Al-Ittihad'],
    ['award', "2022'de Ballon d'Or kazandı; Real Madrid'le beş Şampiyonlar Ligi zaferi var.", "Ballon d'Or"],
  ]),
  P('zlatan', 'Zlatan Ibrahimović', 'easy', ['Zlatan', 'Ibrahimović', 'Ibrahimovic', 'İbrahimoviç'], 'Zlatan Ibrahimović', 'Q46896', '3455', [
    ['nation', "İsveçli bir santrfor; kariyerine Malmö'de başladı.", 'Malmö'],
    ['league', "Hollanda'da Ajax'ta oynadıktan sonra İtalya'da Juventus, Inter ve Milan formalarının üçünü de giydi.", 'Ajax|Juventus|Inter|Milan'],
    ['club', "Barcelona, Paris Saint-Germain ve Manchester United'da oynadı; ABD'de LA Galaxy'ye gitti.", 'Paris Saint-Germain|LA Galaxy'],
    ['award', "İsveç formasıyla 2012'de İngiltere'ye attığı rövaşata golüyle FIFA Puskás Ödülü aldı.", 'Puskás|England'],
  ]),
  P('iniesta', 'Andrés Iniesta', 'easy', ['Iniesta', 'Andres Iniesta'], 'Andrés Iniesta', 'Q43729', '7600', [
    ['nation', 'İspanyol bir orta saha; profesyonel kariyerinin 16 yılını aynı kulüpte geçirdi.', 'Spanish'],
    ['country', "2018'de Japonya'ya, Vissel Kobe'ye gitti; sonra Birleşik Arap Emirlikleri'nde oynadı.", 'Vissel Kobe|Emirates'],
    ['trophy', "Barcelona'nın La Masia altyapısından çıktı ve kulüple dört Şampiyonlar Ligi kazandı.", 'La Masia|Champions League'],
    ['national', "2010 Dünya Kupası finalinde Hollanda'ya karşı uzatmada kupayı getiren golü attı.", '2010 FIFA World Cup|Netherlands'],
  ]),
  P('xavi', 'Xavi Hernández', 'easy', ['Xavi', 'Xavi Hernandez', 'Xavier Hernández'], 'Xavi (footballer, born 1980)', 'Q17500', '7607', [
    ['position', '1980 doğumlu İspanyol bir pas ustası orta saha.', 'Spanish'],
    ['country', "Oyunculuk kariyerini Katar'da Al Sadd'da noktaladı.", 'Al Sadd'],
    ['trophy', "Barcelona'da 1998–2015 arasında oynayıp dört Şampiyonlar Ligi kazandı; sonra kulübü teknik direktör olarak çalıştırdı.", 'Barcelona|Champions League|manager'],
    ['national', "İspanya'yla Euro 2008, 2010 Dünya Kupası ve Euro 2012'yi kazandı; Euro 2008'in en iyi oyuncusu seçildi.", 'Euro 2008|Euro 2012|Player of the Tournament'],
  ]),
  P('ramos', 'Sergio Ramos', 'easy', ['Ramos'], 'Sergio Ramos', 'Q483309', '25557', [
    ['position', "İspanyol bir stoper; kariyerine Sevilla'da başladı.", 'Sevilla'],
    ['transfer', "2005'te Real Madrid'e transfer oldu ve 16 yıl kaldı.", 'Real Madrid'],
    ['club', "2021'de Paris Saint-Germain'e geçti, ardından Sevilla'ya döndü ve Meksika'da Monterrey'de oynadı.", 'Paris Saint-Germain|Monterrey'],
    ['achievement', "2014 Şampiyonlar Ligi finalinde uzatma dakikalarında attığı kafa golüyle takımını uzatmaya taşıdı; İspanya'nın en çok forma giyen oyuncusu.", '2014|most capped'],
  ]),
  P('buffon', 'Gianluigi Buffon', 'easy', ['Buffon', 'Gigi Buffon'], 'Gianluigi Buffon', 'Q68060', '5023', [
    ['position', "İtalyan bir kaleci; kariyerine Parma'da başladı ve yine Parma'da bitirdi.", 'Parma'],
    ['transfer', "2001'de bir kaleci için dünya rekoru olan bonservisle Juventus'a transfer oldu.", 'world record|Juventus'],
    ['club', "Juventus'tan sonra bir sezon Paris Saint-Germain'de oynadı ve geri döndü.", 'Paris Saint-Germain'],
    ['national', "2006 Dünya Kupası şampiyonu; İtalya'nın en çok forma giyen futbolcusu (176 maç).", '2006 World Cup|176'],
  ]),
  P('beckham', 'David Beckham', 'easy', ['Beckham', 'Becks'], 'David Beckham', 'Q10520', '3139', [
    ['nation', "İngiliz bir sağ orta saha; kariyerinin başında Preston North End'e kiralık gitti.", 'Preston North End'],
    ['trophy', "Manchester United'da yetişti ve 1999'da kulüple üçleme yaptı.", 'Manchester United|Treble'],
    ['transfer', "2003'te Real Madrid'e, 2007'de ABD'de LA Galaxy'ye transfer oldu.", 'Real Madrid|LA Galaxy'],
    ['national', "Frikikleriyle ünlü; İngiltere'nin uzun süre kaptanlığını yaptı ve kariyerini 2013'te Paris Saint-Germain'de bitirdi.", 'free kick|captain|Paris Saint-Germain'],
  ]),
  P('rooney', 'Wayne Rooney', 'easy', ['Rooney'], 'Wayne Rooney', 'Q266613', '3332', [
    ['nation', "İngiliz bir forvet; profesyonel kariyerine Everton'da başladı.", 'Everton'],
    ['transfer', "2004'te Manchester United'a transfer oldu ve 13 yıl kaldı.", 'Manchester United'],
    ['club', "Kariyerinin sonlarında ilk kulübüne döndü; ardından ABD'de D.C. United'da ve Derby County'de oynadı.", 'D.C. United|Derby County'],
    ['achievement', "Manchester United'ın tüm zamanların golcüsü (253 gol).", '253'],
  ]),
  P('kaka', 'Kaká', 'easy', ['Kaka', 'Ricardo Kaká', 'Ricardo Izecson dos Santos Leite'], 'Kaká', 'Q531814', '3366', [
    ['position', "Brezilyalı bir ofansif orta saha; kariyerine São Paulo'da başladı.", 'São Paulo'],
    ['transfer', "2003'te AC Milan'a transfer oldu ve 2007'de Şampiyonlar Ligi kazandı.", 'Milan|Champions League'],
    ['club', "2009'da Real Madrid'e geçti; kariyerinin sonunda ABD'de Orlando City'de oynadı.", 'Real Madrid|Orlando City'],
    ['award', "2007'de hem Ballon d'Or'u hem FIFA Yılın Oyuncusu ödülünü kazandı.", "Ballon d'Or|FIFA World Player of the Year"],
  ]),
  P('totti', 'Francesco Totti', 'easy', ['Totti'], 'Francesco Totti', 'Q20110', '5958', [
    ['position', 'İtalyan bir forvet / ofansif orta saha.', 'Italian'],
    ['club', "Profesyonel kariyerinin tamamını (1993–2017) tek bir kulüpte geçirdi.", 'one-club'],
    ['season', "2006–07'de 26 golle Avrupa Altın Ayakkabı'yı kazandı; 2006 Dünya Kupası şampiyonu.", 'Golden Shoe|2006 FIFA World Cup'],
    ['achievement', "Roma'nın efsane kaptanı ve kulübün tüm zamanların golcüsü.", 'Roma|captain'],
  ]),
  P('maldini', 'Paolo Maldini', 'easy', ['Maldini'], 'Paolo Maldini', 'Q483027', '5803', [
    ['position', 'İtalyan bir defans oyuncusu; hem sol bek hem stoper oynadı.', 'left-back|centre-back'],
    ['club', "25 sezonluk kariyerini tek kulüpte geçirdi ve 2009'da futbolu bıraktı.", '2009'],
    ['trophy', 'Bu kulüple beş kez Avrupa Kupası / Şampiyonlar Ligi kazandı.', 'five'],
    ['achievement', "AC Milan efsanesi; babası Cesare de Milan'ın kaptanıydı ve kulüp 3 numaralı formayı emekliye ayırdı.", 'Cesare|3 shirt'],
  ]),
  P('maradona', 'Diego Maradona', 'easy', ['Maradona', 'Diego Armando Maradona'], 'Diego Maradona', 'Q17515', '8024', [
    ['nation', "Arjantinli bir ofansif orta saha; kariyerine Argentinos Juniors'ta başladı.", 'Argentinos Juniors'],
    ['transfer', "Boca Juniors'tan Barcelona'ya dönemin dünya rekoru bonservisle transfer oldu.", 'Boca Juniors|world record'],
    ['trophy', "Napoli'ye geçti ve kulübe 1987 ve 1990'da İtalya şampiyonluğu kazandırdı.", 'Napoli|Serie A'],
    ['national', "1986 Dünya Kupası'nı kaptan olarak kazandı; İngiltere maçında hem 'Tanrı'nın Eli' golünü hem 'Yüzyılın Golü'nü attı.", 'Hand of God|Goal of the Century'],
  ]),
  P('pele', 'Pelé', 'easy', ['Pele', 'Edson Arantes do Nascimento'], 'Pelé', 'Q12897', '17121', [
    ['nation', '1940 doğumlu Brezilyalı bir forvet.', 'Brazilian'],
    ['club', "Kulüp kariyerinin neredeyse tamamını Santos'ta geçirdi.", 'Santos'],
    ['country', "Kariyerini ABD'de New York Cosmos'ta noktaladı.", 'New York Cosmos'],
    ['national', 'Üç Dünya Kupası (1958, 1962, 1970) kazanan tek futbolcu.', 'three FIFA World Cup'],
  ]),
  P('gerrard', 'Steven Gerrard', 'easy', ['Gerrard', 'Stevie G'], 'Steven Gerrard', 'Q459830', '3109', [
    ['nation', '1980 doğumlu İngiliz bir orta saha.', 'English'],
    ['country', "Oyunculuk kariyerini ABD'de LA Galaxy'de bitirdi.", 'LA Galaxy'],
    ['club', "Profesyonel kariyerinin 17 yılını aynı İngiliz kulübünde geçirdi ve uzun süre kaptanlık yaptı.", 'captain'],
    ['trophy', "2005 İstanbul finalinde 0–3'ten dönülen maçta takımının ilk golünü atıp Liverpool'a Şampiyonlar Ligi kazandıran kaptan.", 'Istanbul|Liverpool'],
  ]),
  P('lampard', 'Frank Lampard', 'easy', ['Lampard'], 'Frank Lampard', 'Q41533', '3163', [
    ['nation', "İngiliz bir orta saha; kariyerine West Ham United'da başladı.", 'West Ham'],
    ['transfer', "Swansea City'ye kiralık gitti; 2001'de Londra'nın başka bir kulübüne transfer oldu.", 'Swansea'],
    ['club', "Kariyerinin sonunda Manchester City ve New York City FC'de oynadı.", 'Manchester City|New York City'],
    ['achievement', "Chelsea'nin tüm zamanların golcüsü (211 gol); 2012'de kulüple Şampiyonlar Ligi kazandı.", '211|Chelsea'],
  ]),
  P('drogba', 'Didier Drogba', 'easy', ['Drogba'], 'Didier Drogba', 'Q48892', '3924', [
    ['nation', "Fildişi Sahilli bir santrfor; profesyonelliğe Fransa'da Le Mans'ta başladı.", 'Le Mans'],
    ['transfer', "Guingamp ve Marseille'den sonra 2004'te İngiltere'ye transfer oldu.", 'Guingamp|Marseille'],
    ['country', "Kariyerinde Çin'de Shanghai Shenhua'da ve Türkiye'de Galatasaray'da da forma giydi.", 'Shanghai Shenhua|Galatasaray'],
    ['trophy', "2012 Şampiyonlar Ligi finalinde Bayern'e karşı son dakikalarda eşitliği getirip belirleyici penaltıyı atarak Chelsea'ye kupayı kazandırdı.", 'Bayern|penalty|Chelsea'],
  ]),
  P('suarez', 'Luis Suárez', 'easy', ['Suárez', 'Suarez', 'Luis Suarez'], 'Luis Suárez (Uruguayan footballer)', 'Q26517', '44352', [
    ['nation', "Uruguaylı bir santrfor; Avrupa'daki ilk kulübü Groningen'di.", 'Groningen'],
    ['transfer', "Ajax'ta kaptanlık yaptıktan sonra 2011'de Liverpool'a geçti.", 'Ajax|Liverpool'],
    ['teammate', "Barcelona'da iki Güney Amerikalı yıldızla 'MSN' üçlüsünü oluşturdu; sonra Atlético Madrid'le La Liga kazandı.", 'MSN|Atlético Madrid'],
    ['national', "2010 Dünya Kupası çeyrek finalinde Gana'ya karşı çizgiden topu eliyle çıkarıp kırmızı kart gördü; Uruguay'ın tüm zamanların golcüsü.", 'Ghana|handball'],
  ]),
  P('kane', 'Harry Kane', 'easy', ['Kane'], 'Harry Kane', 'Q969725', '132098', [
    ['nation', '1993 doğumlu İngiliz bir santrfor.', 'English'],
    ['transfer', "Kariyerinin başında Leyton Orient, Millwall, Norwich City ve Leicester City'ye kiralık gönderildi.", 'Leyton Orient|Millwall|Norwich|Leicester'],
    ['season', "2023'te Bayern Münih'e transfer oldu ve ilk sezonunda 36 golle Bundesliga gol kralı oldu.", 'Bayern|36'],
    ['achievement', "Tottenham ve İngiltere milli takımının tüm zamanların golcüsü; 2018 Dünya Kupası Altın Ayakkabı sahibi.", 'Tottenham|Golden Boot'],
  ]),
  P('bellingham', 'Jude Bellingham', 'easy', ['Bellingham', 'Jude'], 'Jude Bellingham', 'Q66241169', '581678', [
    ['nation', '2003 doğumlu İngiliz bir orta saha.', 'English'],
    ['achievement', "İlk kulübü Birmingham City, henüz 17 yaşındayken giydiği 22 numaralı formayı emekliye ayırdı.", 'Birmingham|22'],
    ['club', "Borussia Dortmund'da üç sezon oynadı.", 'Dortmund'],
    ['season', "2023'te Real Madrid'e transfer oldu, ilk sezonunda La Liga ve Şampiyonlar Ligi kazandı; Euro 2024'te Slovakya'ya rövaşata golü attı.", 'Real Madrid|overhead kick|Slovakia'],
  ]),
  P('vinicius', 'Vinícius Júnior', 'easy', ['Vinícius', 'Vinicius', 'Vinicius Junior', 'Vini Jr', 'Vinicius Jr'], 'Vinícius Júnior', 'Q28973866', '371998', [
    ['nation', '2000 doğumlu Brezilyalı bir sol kanat.', 'Brazilian'],
    ['club', "Flamengo'da yetişti; daha 16 yaşındayken Avrupa'ya transferi için anlaşma yapıldı.", 'Flamengo'],
    ['teammate', "2018'de Real Madrid'e katıldı ve hücumda Karim Benzema'yla etkili bir ortaklık kurdu.", 'Real Madrid|Benzema'],
    ['award', "2022 ve 2024 Şampiyonlar Ligi finallerinde gol attı; 2024'te FIFA The Best Yılın Erkek Oyuncusu seçildi.", 'The Best FIFA Men'],
  ]),
  P('ardaguler', 'Arda Güler', 'easy', ['Arda Guler'], 'Arda Güler', 'Q108159340', '861410', [
    ['position', '2005 doğumlu, sol ayaklı bir ofansif orta saha.', 'attacking midfielder'],
    ['club', "Profesyonel kariyerine Fenerbahçe'de başladı.", 'Fenerbahçe'],
    ['transfer', "2023'te Real Madrid'e transfer oldu.", 'Real Madrid'],
    ['national', "Euro 2024'te Gürcistan'a karşı attığı uzak mesafe golüyle Türkiye'nin Avrupa Şampiyonası'ndaki en genç golcüsü oldu.", 'Georgia|youngest'],
  ]),
  P('calhanoglu', 'Hakan Çalhanoğlu', 'easy', ['Çalhanoğlu', 'Calhanoglu', 'Hakan Calhanoglu'], 'Hakan Çalhanoğlu', 'Q763465', '126414', [
    ['nation', "Almanya'da doğup Türkiye milli takımını seçen bir orta saha.", 'Mannheim'],
    ['club', "Almanya'da Karlsruher SC ve Hamburger SV'de forma giydi.", 'Karlsruher|Hamburger SV'],
    ['transfer', "Bayer Leverkusen'den İtalya'ya, AC Milan'a transfer oldu.", 'Leverkusen|Milan'],
    ['national', "2021'de serbest kalarak şehir rakibi Inter'e geçti; Türkiye milli takımının kaptanı ve frikik ustası.", 'Inter|captain'],
  ]),
  P('ardaturan', 'Arda Turan', 'easy', ['Arda Turan'], 'Arda Turan', 'Q487459', '21369', [
    ['nation', '1987 doğumlu bir Türk orta saha / kanat oyuncusu.', 'Turkish'],
    ['club', "Galatasaray altyapısından yetişti; genç yaşta Manisaspor'a kiralandı.", 'Galatasaray|Manisaspor'],
    ['trophy', "2011'de Atlético Madrid'e transfer oldu ve 2013–14'te La Liga şampiyonu oldu.", 'Atlético Madrid|La Liga'],
    ['transfer', "2015'te Barcelona'ya geçti; ardından Başakşehir'e kiralandı ve futbolu Galatasaray'da bıraktı.", 'Barcelona|Başakşehir'],
  ]),
  P('hakansukur', 'Hakan Şükür', 'easy', ['Hakan Sukur'], 'Hakan Şükür', 'Q192974', '3363', [
    ['nation', "Türk bir santrfor; profesyonel kariyerine Sakaryaspor'da başladı.", 'Sakaryaspor'],
    ['transfer', "Bursaspor'dan Galatasaray'a transfer oldu.", 'Bursaspor|Galatasaray'],
    ['league', "İtalya'da Torino, Inter ve Parma, İngiltere'de Blackburn Rovers formalarını giydi.", 'Torino|Inter|Parma|Blackburn'],
    ['national', "2002 Dünya Kupası'nda Güney Kore'ye karşı 11. saniyede turnuva tarihinin en hızlı golünü attı; Türkiye'nin tüm zamanların golcüsü.", 'South Korea|fastest'],
  ]),
  P('ozil', 'Mesut Özil', 'easy', ['Özil', 'Ozil', 'Mesut Ozil'], 'Mesut Özil', 'Q83488', '35664', [
    ['nation', "Almanya'da doğan, Türk kökenli bir ofansif orta saha.", 'Gelsenkirchen|Turkish'],
    ['club', "Schalke 04'ten Werder Bremen'e geçti.", 'Schalke|Werder Bremen'],
    ['transfer', "2010'da Real Madrid'e, 2013'te Arsenal'e transfer oldu.", 'Real Madrid|Arsenal'],
    ['national', "Almanya'yla 2014 Dünya Kupası şampiyonu; kariyerini Fenerbahçe ve Başakşehir'de bitirdi.", '2014 FIFA World Cup|Fenerbahçe|Başakşehir'],
  ]),
  P('casillas', 'Iker Casillas', 'easy', ['Casillas', 'San Iker'], 'Iker Casillas', 'Q11584', '3979', [
    ['position', 'İspanyol bir kaleci.', 'goalkeeper'],
    ['country', "Kariyerinin son yıllarını Portekiz'de FC Porto'da geçirdi.", 'Porto'],
    ['trophy', "Real Madrid'de yetişti ve kulüple üç Şampiyonlar Ligi kazandı.", 'Real Madrid|Champions League'],
    ['national', "İspanya'nın kaptanı olarak 2010 Dünya Kupası'nı ve iki Avrupa Şampiyonası'nı (2008, 2012) kaldırdı.", '2010 FIFA World Cup|Euro 2008|Euro 2012'],
  ]),
  P('neuer', 'Manuel Neuer', 'easy', ['Neuer'], 'Manuel Neuer', 'Q107365', '17259', [
    ['position', "Alman bir kaleci; ceza sahası dışına çıkan 'süpürücü kaleci' oyunuyla tanındı.", 'sweeper-keeper'],
    ['club', "Profesyonel kariyerine Schalke 04'te başladı.", 'Schalke'],
    ['trophy', "2011'de Bayern Münih'e geçti; 2013 ve 2020'de Şampiyonlar Ligi kazandı.", 'Bayern|Champions League'],
    ['national', "2014 Dünya Kupası şampiyonu ve turnuvanın en iyi kalecisi (Altın Eldiven).", '2014 FIFA World Cup|Golden Glove'],
  ]),
  P('vandijk', 'Virgil van Dijk', 'easy', ['Van Dijk', 'Virgil'], 'Virgil van Dijk', 'Q133903', '139208', [
    ['nation', "Hollandalı bir stoper; profesyonelliğe Groningen'de başladı.", 'Groningen'],
    ['country', "İskoçya'da Celtic'te oynadı.", 'Celtic'],
    ['transfer', "Southampton'dan 2018'de bir defans oyuncusu için dünya rekoru olan bonservisle transfer oldu.", 'Southampton|world record'],
    ['award', "Liverpool'un kaptanı; 2019'da UEFA Yılın Oyuncusu seçildi ve Ballon d'Or'da ikinci oldu.", "UEFA Men's Player of the Year|Liverpool"],
  ]),
  P('yamal', 'Lamine Yamal', 'easy', ['Lamine', 'Yamal', 'Lamine Yamal Nasraoui Ebana'], 'Lamine Yamal', 'Q113704154', '937958', [
    ['nation', '2007 doğumlu İspanyol bir kanat oyuncusu.', 'Spanish'],
    ['club', "La Masia'da yetişti ve 15 yaşında A takımda ilk maçına çıktı.", 'La Masia|15'],
    ['national', "Euro 2024'ü kazandı, Fransa'ya yarı finalde gol attı ve turnuvanın en iyi genç oyuncusu seçildi.", 'Euro 2024|Young Player'],
    ['achievement', "Barcelona formasıyla La Liga'da oynayan ve gol atan en genç oyuncu.", 'youngest|Barcelona'],
  ]),
  P('kroos', 'Toni Kroos', 'easy', ['Kroos'], 'Toni Kroos', 'Q131234', '31909', [
    ['nation', '1990 doğumlu Alman bir orta saha.', 'German'],
    ['transfer', "Bayern Münih'ten Bayer Leverkusen'e kiralık gönderildi.", 'Leverkusen'],
    ['national', "2014 Dünya Kupası'nı kazandı, aynı yaz Real Madrid'e transfer oldu.", '2014 FIFA World Cup|Real Madrid'],
    ['trophy', "Real Madrid'le beş Şampiyonlar Ligi kazandı ve Euro 2024'ün ardından futbolu bıraktı.", 'Euro 2024|retire'],
  ]),
  P('bale', 'Gareth Bale', 'easy', ['Bale'], 'Gareth Bale', 'Q184586', '39381', [
    ['nation', "Galli bir kanat oyuncusu; kariyerine Southampton'da başladı.", 'Southampton'],
    ['award', "Tottenham'da sol bekten kanada evrildi ve 2013'te PFA Yılın Oyuncusu seçildi.", 'Tottenham|PFA'],
    ['transfer', "2013'te dünya rekoru bonservisle Real Madrid'e transfer oldu.", 'world record|Real Madrid'],
    ['trophy', "2018 Şampiyonlar Ligi finalinde Liverpool'a rövaşata golü attı; Galler'in tüm zamanların golcüsü.", 'overhead kick|Liverpool'],
  ]),
  P('hazard', 'Eden Hazard', 'easy', ['Hazard'], 'Eden Hazard', 'Q214204', '50202', [
    ['nation', "Belçikalı bir kanat; profesyonel kariyerine Fransa'da Lille'de başladı.", 'Lille'],
    ['trophy', "Lille'le 2010–11'de Fransa'da lig ve kupayı birlikte kazandı.", 'Ligue 1|Coupe de France'],
    ['award', "2012–2019 arasında Chelsea'de oynadı; 2015'te PFA Yılın Oyuncusu seçildi.", 'Chelsea|PFA'],
    ['national', "2019'da Real Madrid'e transfer oldu; 2018 Dünya Kupası'nda ülkesiyle üçüncü olup turnuvanın Gümüş Top ödülünü aldı.", 'Real Madrid|Silver Ball'],
  ]),

  // ------------------------------------------------------------------ ORTA
  P('etoo', "Samuel Eto'o", 'medium', ['Etoo', 'Eto’o', 'Samuel Etoo'], "Samuel Eto'o", 'Q1255625', '4257', [
    ['nation', "Kamerunlu bir santrfor; genç yaşta Real Madrid'e katıldı ama orada kalıcı olamadı.", 'Real Madrid|Cameroon'],
    ['transfer', "Mallorca'da parladı, 2004'te Barcelona'ya transfer oldu.", 'Mallorca|Barcelona'],
    ['trophy', "Inter'le 2010'da üçleme yaptı; art arda iki sezonda iki farklı kulüple üçleme yapan ilk oyuncu oldu.", 'treble|Inter'],
    ['country', "Kariyerinin sonlarında Türkiye'de Antalyaspor ve Konyaspor'da oynadı; dört kez Afrika'da Yılın Futbolcusu seçildi.", 'Antalyaspor|Konyaspor'],
  ]),
  P('pirlo', 'Andrea Pirlo', 'medium', ['Pirlo'], 'Andrea Pirlo', 'Q43926', '5817', [
    ['nation', "İtalyan bir orta saha; kariyerine Brescia'da başladı.", 'Brescia'],
    ['transfer', "Inter'de tutunamadı, şehir rakibi AC Milan'a geçti ve on yıl kaldı.", 'Inter|Milan'],
    ['club', "2011'de serbest kalarak Juventus'a gitti, kariyerini New York City FC'de bitirdi.", 'Juventus|New York City'],
    ['national', "Derin oyun kurucu rolünün ustası; 2006 Dünya Kupası şampiyonu, Euro 2012'de İngiltere'ye 'Panenka' penaltısı attı.", 'Panenka|2006'],
  ]),
  P('cruyff', 'Johan Cruyff', 'medium', ['Cruyff', 'Johan Cruijff', 'Cruijff'], 'Johan Cruyff', 'Q17163', '8021', [
    ['nation', '1947 doğumlu Hollandalı bir forvet / orta saha.', 'Dutch'],
    ['trophy', "Ajax'la üst üste üç Avrupa Kupası kazandı (1971–73).", 'Ajax|European Cup'],
    ['transfer', "1973'te Barcelona'ya transfer oldu; ABD'de de oynadı ve kariyerini Feyenoord'da bitirdi.", 'Barcelona|Feyenoord'],
    ['award', "Üç kez Ballon d'Or kazandı; 'Total Futbol'un simgesi, 1974 Dünya Kupası'nda ülkesini finale taşıdı.", 'Total Football|1974'],
  ]),
  P('rustu', 'Rüştü Reçber', 'medium', ['Rüştü', 'Rustu', 'Rustu Recber'], 'Rüştü Reçber', 'Q201900', '4077', [
    ['position', '1973 doğumlu Türk bir kaleci.', 'goalkeeper'],
    ['transfer', "Antalyaspor'da başladı, 1993'te Fenerbahçe'ye transfer oldu.", 'Antalyaspor|Fenerbahçe'],
    ['club', "2003'te Barcelona'ya geçti, sonra Fenerbahçe'ye döndü ve kariyerini Beşiktaş'ta bitirdi.", 'Barcelona|Beşiktaş'],
    ['national', "2002 Dünya Kupası'nda Türkiye'nin üçüncülüğünde turnuvanın All-Star takımına seçildi.", 'All-Star'],
  ]),
  P('emre', 'Emre Belözoğlu', 'medium', ['Emre', 'Emre Belozoglu'], 'Emre Belözoğlu', 'Q202569', '5782', [
    ['position', '1980 doğumlu Türk bir orta saha.', 'midfielder'],
    ['trophy', "Galatasaray'da yetişti ve 2000'de UEFA Kupası kazandı.", 'Galatasaray|UEFA Cup'],
    ['league', "Yurt dışında Inter, Newcastle United ve Atlético Madrid formalarını giydi.", 'Inter|Newcastle|Atlético'],
    ['club', "Fenerbahçe'de kaptanlık yaptı; Başakşehir'de oynadıktan sonra kariyerini Fenerbahçe'de bitirdi.", 'Fenerbahçe|Başakşehir'],
  ]),
  P('nihat', 'Nihat Kahveci', 'medium', ['Nihat'], 'Nihat Kahveci', 'Q284359', '6569', [
    ['nation', '1979 doğumlu Türk bir forvet.', 'Turkish'],
    ['club', "Profesyonel kariyerine Beşiktaş'ta başladı ve orada bitirdi.", 'Beşiktaş'],
    ['season', "İspanya'da Real Sociedad ve Villarreal'de oynadı; 2002–03'te Real Sociedad'la La Liga'da 23 gol attı.", 'Real Sociedad|Villarreal|23'],
    ['national', "Euro 2008'de Çek Cumhuriyeti'ne karşı son dakikalarda attığı iki golle Türkiye'yi çeyrek finale taşıdı.", 'Czech'],
  ]),
  P('burak', 'Burak Yılmaz', 'medium', ['Burak Yilmaz', 'Burak'], 'Burak Yılmaz', 'Q18765', '34987', [
    ['nation', "Türk bir santrfor; kariyerine Antalyaspor'da başladı.", 'Antalyaspor'],
    ['club', "Beşiktaş, Fenerbahçe, Trabzonspor ve Galatasaray'ın dördünde de forma giydi.", 'Beşiktaş|Fenerbahçe|Trabzonspor|Galatasaray'],
    ['country', "Çin'de Beijing Guoan'da oynadı.", 'Beijing Guoan'],
    ['trophy', "2020–21'de Lille'le Fransa şampiyonu oldu; Türkiye milli takımının kaptanlarından ve en golcü oyuncularından.", 'Lille|Ligue 1'],
  ]),
  P('kenan', 'Kenan Yıldız', 'medium', ['Kenan Yildiz', 'Kenan'], 'Kenan Yıldız', 'Q113184832', '845654', [
    ['nation', "2005 doğumlu bir hücum oyuncusu; Almanya'da doğdu ve Türkiye'yi seçti.", 'Regensburg|Turkey'],
    ['club', "Bayern Münih altyapısında yetişti.", 'Bayern'],
    ['transfer', "2022'de İtalya'ya geçti, önce kulübün 'Next Gen' takımında oynadı.", 'Next Gen'],
    ['achievement', "Juventus'ta 10 numaralı formayı giyen genç Türk milli futbolcu.", 'Juventus|number 10'],
  ]),
  P('ferdi', 'Ferdi Kadıoğlu', 'medium', ['Ferdi Kadioglu', 'Ferdi'], 'Ferdi Kadıoğlu', 'Q26719541', '369316', [
    ['nation', "1999 doğumlu, Hollanda'da doğan bir bek / orta saha.", 'born in the Netherlands'],
    ['club', "Profesyonel kariyerine NEC Nijmegen'de başladı.", 'NEC'],
    ['league', "2018–2024 arasında Fenerbahçe'de oynadı ve farklı mevkilerde görev aldı.", 'Fenerbahçe'],
    ['transfer', "Euro 2024'te Türkiye'yle çeyrek final oynadıktan sonra Brighton'a transfer oldu.", 'Brighton|Euro 2024'],
  ]),
  P('merih', 'Merih Demiral', 'medium', ['Merih'], 'Merih Demiral', 'Q29047921', '340879', [
    ['position', '1998 doğumlu Türk bir stoper.', 'centre-back'],
    ['country', "Portekiz'de Alcanenense ve Sporting CP'de forma giydi; Alanyaspor'a kiralık geldi.", 'Alcanenense|Sporting|Alanyaspor'],
    ['transfer', "Sassuolo'dan Juventus'a geçti, ardından Atalanta'da oynadı; 2023'te Suudi Arabistan'da Al-Ahli'ye gitti.", 'Sassuolo|Juventus|Atalanta|Al-Ahli'],
    ['national', "Euro 2024 son 16 turunda Avusturya'ya iki gol atıp Türkiye'yi çeyrek finale taşıdı.", 'Austria'],
  ]),
  P('alex', 'Alex de Souza', 'medium', ['Alex', 'Alexsandro de Souza'], 'Alex (footballer, born 1977)', 'Q507815', '18537', [
    ['nation', "Brezilyalı bir ofansif orta saha; kariyerine Coritiba'da başladı.", 'Coritiba'],
    ['trophy', "Palmeiras'la Copa Libertadores, Cruzeiro'yla 2003'te Brezilya'da üçleme kazandı.", 'Libertadores|Cruzeiro'],
    ['country', "İtalya'da Parma'da kısa bir dönem geçirdi.", 'Parma'],
    ['achievement', "2004–2012 arasında Fenerbahçe'de oynayıp kaptanlık yaptı; taraftarların bağışlarıyla Kadıköy'de heykeli dikildi.", 'Fenerbahçe|statue'],
  ]),
  P('hagi', 'Gheorghe Hagi', 'medium', ['Hagi', 'Gica Hagi', 'Gheorghe Hagi'], 'Gheorghe Hagi', 'Q189892', '7939', [
    ['nation', "Romen bir ofansif orta saha; 'Karpatların Maradona'sı' lakabıyla anıldı.", 'Maradona of the Carpathians'],
    ['transfer', "Steaua Bükreş'ten Real Madrid'e transfer oldu.", 'Steaua|Real Madrid'],
    ['league', "İtalya'da Brescia'da, İspanya'da Barcelona'da da oynadı.", 'Brescia|Barcelona'],
    ['trophy', "Galatasaray'la 2000'de UEFA Kupası ve UEFA Süper Kupası kazandı.", 'Galatasaray|UEFA Cup'],
  ]),
  P('sneijder', 'Wesley Sneijder', 'medium', ['Sneijder', 'Wesley'], 'Wesley Sneijder', 'Q124086', '4673', [
    ['nation', "Hollandalı bir ofansif orta saha; Ajax altyapısından yetişti.", 'Ajax'],
    ['transfer', "2007'de Real Madrid'e transfer oldu.", 'Real Madrid'],
    ['trophy', "Inter'le 2010'da üçleme yaptı; aynı yaz ülkesiyle Dünya Kupası finali oynadı.", 'Inter|treble'],
    ['club', "2013–2017 arasında Galatasaray'da oynadı; Juventus'a attığı golle takımını Şampiyonlar Ligi'nde üst tura taşıdı.", 'Galatasaray|Juventus'],
  ]),
  P('rvp', 'Robin van Persie', 'medium', ['Van Persie', 'RVP'], 'Robin van Persie', 'Q2339', '4380', [
    ['nation', "Hollandalı bir forvet; kariyerine Feyenoord'da başladı.", 'Feyenoord'],
    ['transfer', "2004'te Arsenal'e transfer oldu ve sekiz sezon kaldı.", 'Arsenal'],
    ['season', "2012'de Manchester United'a geçti; ilk sezonunda hem Premier Lig şampiyonu hem gol kralı oldu.", 'Manchester United|Golden Boot'],
    ['national', "2014 Dünya Kupası'nda İspanya'ya uçarak kafa golü attı; Fenerbahçe'de oynayıp kariyerini Feyenoord'da bitirdi.", 'Spain|header|Fenerbahçe'],
  ]),
  P('dzeko', 'Edin Džeko', 'medium', ['Džeko', 'Dzeko', 'Edin Dzeko'], 'Edin Džeko', 'Q153786', '28396', [
    ['nation', 'Bosna-Hersekli bir santrfor.', 'Bosnia'],
    ['trophy', "Çekya'da Teplice'de oynadıktan sonra Wolfsburg'a geçti ve 2009'da Bundesliga şampiyonu oldu.", 'Teplice|Wolfsburg'],
    ['club', "Manchester City, Roma ve Inter formalarını giydi.", 'Manchester City|Roma|Inter'],
    ['national', "2023–2025 arasında Fenerbahçe'de oynadı; ülkesinin tüm zamanların golcüsü.", 'Fenerbahçe|top goalscorer'],
  ]),
  P('icardi', 'Mauro Icardi', 'medium', ['Icardi'], 'Mauro Icardi', 'Q136986', '68863', [
    ['nation', "Arjantinli bir santrfor; İtalya'ya Sampdoria'da adım attı.", 'Sampdoria'],
    ['award', "Inter'de kaptanlık yaptı ve iki kez Serie A gol kralı oldu.", 'Inter|Capocannoniere'],
    ['transfer', "Paris Saint-Germain'e önce kiralık gitti, sonra kalıcı transfer oldu.", 'Paris Saint-Germain'],
    ['club', "2022'de Galatasaray'a kiralandı, 2023'te kalıcı transfer oldu ve kulüple üst üste Süper Lig şampiyonlukları yaşadı.", 'Galatasaray|Super Lig title'],
  ]),
  P('falcao', 'Radamel Falcao', 'medium', ['Falcao', 'El Tigre'], 'Radamel Falcao', 'Q138172', '39152', [
    ['nation', "Kolombiyalı bir santrfor; Arjantin'de River Plate'te yükseldi.", 'River Plate'],
    ['trophy', "Porto'yla 2011'de UEFA Avrupa Ligi'ni kazandı ve turnuvada gol rekoru kırdı.", 'Porto|Europa League'],
    ['achievement', "Atlético Madrid'le 2012 UEFA Süper Kupası'nda Chelsea'ye hat-trick yaptı.", 'Atlético Madrid|hat-trick|Chelsea'],
    ['club', "Monaco'dan Manchester United ve Chelsea'ye kiralandı; 2019'da Galatasaray'a transfer oldu.", 'Monaco|Galatasaray'],
  ]),
  P('robben', 'Arjen Robben', 'medium', ['Robben'], 'Arjen Robben', 'Q43913', '4360', [
    ['nation', "Hollandalı bir sağ kanat; profesyonel kariyerine Groningen'de başladı.", 'Groningen'],
    ['transfer', "PSV'den Chelsea'ye transfer oldu.", 'PSV|Chelsea'],
    ['club', "Real Madrid'den sonra Bayern Münih'e gitti ve on sezon kaldı.", 'Real Madrid|Bayern'],
    ['trophy', "2013 Şampiyonlar Ligi finalinde Borussia Dortmund'a 89. dakikada galibiyet golünü attı.", 'Dortmund|89th'],
  ]),
  P('ribery', 'Franck Ribéry', 'medium', ['Ribéry', 'Ribery', 'Franck Ribery'], 'Franck Ribéry', 'Q1918', '22068', [
    ['nation', "Fransız bir sol kanat; alt liglerde Boulogne, Alès ve Brest'te oynadı.", 'Boulogne|Alès|Brest'],
    ['club', "2005'te kısa bir süre Galatasaray'da forma giydi.", 'Galatasaray'],
    ['transfer', "Marseille'den 2007'de Bayern Münih'e geçti ve 12 sezon kaldı.", 'Marseille|Bayern'],
    ['award', "2013'te Bayern'le üçleme yaptı ve UEFA Avrupa'da Yılın Oyuncusu seçildi; kariyerini Fiorentina ve Salernitana'da bitirdi.", 'Best Player in Europe|Salernitana'],
  ]),
  P('schweinsteiger', 'Bastian Schweinsteiger', 'medium', ['Schweinsteiger', 'Schweini', 'Basti'], 'Bastian Schweinsteiger', 'Q44298', '2514', [
    ['nation', '1984 doğumlu Alman bir orta saha.', 'German'],
    ['club', "Profesyonel kariyerinin ilk 13 yılını Bayern Münih'te geçirdi.", 'Bayern'],
    ['transfer', "2015'te Manchester United'a geçti, ardından ABD'de Chicago Fire'da oynadı.", 'Manchester United|Chicago Fire'],
    ['national', "Almanya'yla 2014 Dünya Kupası'nı kazandı; finalde Arjantin'e karşı yüzündeki yarayla oynamaya devam etti.", '2014 FIFA World Cup|Argentina'],
  ]),
  P('muller', 'Thomas Müller', 'medium', ['Müller', 'Muller', 'Thomas Muller', 'Thomas Mueller'], 'Thomas Müller', 'Q43666', '58358', [
    ['nation', '1989 doğumlu Alman bir forvet / ofansif orta saha.', 'German'],
    ['position', "Boşlukları okuyan 'Raumdeuter' (alan yorumcusu) rolüyle tanındı.", 'Raumdeuter'],
    ['club', "Kulüp kariyerinin ilk 17 yılını Bayern Münih'te geçirdi; 2025'te Vancouver Whitecaps'e gitti.", 'Bayern|Vancouver'],
    ['national', "2010 Dünya Kupası'nda Altın Ayakkabı'yı kazandı, 2014'te dünya şampiyonu oldu.", 'Golden Boot|2014 FIFA World Cup'],
  ]),
  P('kante', "N'Golo Kanté", 'medium', ['Kanté', 'Kante', 'Ngolo Kante', "N'Golo Kante"], "N'Golo Kanté", 'Q16665941', '225083', [
    ['position', "Fransız bir defansif orta saha; kariyerine Boulogne'da başladı.", 'Boulogne'],
    ['trophy', "Caen'den Leicester City'ye geçti ve 2015–16'da Premier Lig şampiyonu oldu.", 'Caen|Leicester'],
    ['award', "Ertesi yaz Chelsea'ye transfer oldu, orada da şampiyon olup PFA Yılın Oyuncusu seçildi.", 'Chelsea|PFA'],
    ['national', "2018 Dünya Kupası şampiyonu; 2023'te Suudi Arabistan'da Al-Ittihad'a gitti.", '2018 FIFA World Cup|Al-Ittihad'],
  ]),
  P('griezmann', 'Antoine Griezmann', 'medium', ['Griezmann', 'Grizi'], 'Antoine Griezmann', 'Q455462', '125781', [
    ['nation', "Fransız bir forvet; profesyonelliğe İspanya'da Real Sociedad'da başladı.", 'Real Sociedad'],
    ['transfer', "2014'te Atlético Madrid'e transfer oldu.", 'Atlético Madrid'],
    ['club', "2019'da Barcelona'ya geçti, sonra Atlético'ya geri döndü.", 'Barcelona'],
    ['national', "Euro 2016'nın gol kralı ve en iyi oyuncusu; 2018 Dünya Kupası finalinde gol atıp şampiyon oldu.", 'Euro 2016|2018 FIFA World Cup'],
  ]),
  P('aguero', 'Sergio Agüero', 'medium', ['Agüero', 'Aguero', 'Kun Agüero', 'Kun Aguero'], 'Sergio Agüero', 'Q119562', '26399', [
    ['nation', "Arjantinli bir santrfor; 15 yaşında Independiente'de ilk maçına çıktı.", 'Independiente'],
    ['club', "Avrupa'da ilk olarak Atlético Madrid'de oynadı.", 'Atlético Madrid'],
    ['achievement', "Manchester City'nin tüm zamanların golcüsü.", 'Manchester City|all-time'],
    ['season', "2012'de Queens Park Rangers'a karşı uzatma dakikalarında attığı golle City'ye 44 yıl sonra lig şampiyonluğu getirdi.", 'Queens Park Rangers'],
  ]),
  P('dimaria', 'Ángel Di María', 'medium', ['Di María', 'Di Maria', 'Angel Di Maria', 'Fideo'], 'Ángel Di María', 'Q251683', '45320', [
    ['nation', "Arjantinli bir kanat; kariyerine Rosario Central'da başladı.", 'Rosario Central'],
    ['country', "Avrupa'ya Portekiz'de Benfica'yla adım attı.", 'Benfica'],
    ['club', "Real Madrid, Manchester United, Paris Saint-Germain ve Juventus formalarını giydi.", 'Manchester United|Paris Saint-Germain|Juventus'],
    ['national', "2021 Copa América, 2022 Finalissima ve 2022 Dünya Kupası finallerinin üçünde de gol attı.", 'Finalissima|Copa América'],
  ]),
  P('cavani', 'Edinson Cavani', 'medium', ['Cavani', 'El Matador'], 'Edinson Cavani', 'Q167790', '48280', [
    ['nation', "Uruguaylı bir santrfor; kariyerine Danubio'da başladı.", 'Danubio'],
    ['league', "İtalya'da Palermo ve Napoli formalarını giydi.", 'Palermo|Napoli'],
    ['achievement', "2013–2020 arasında Paris Saint-Germain'de oynadı ve uzun süre kulübün tüm zamanların golcüsü olarak kaldı.", 'Paris Saint-Germain|all-time'],
    ['club', "Manchester United, Valencia ve Boca Juniors'ta oynadı; ülkesiyle 2011 Copa América şampiyonu.", 'Valencia|Boca Juniors|Copa América'],
  ]),
  P('son', 'Son Heung-min', 'medium', ['Son', 'Heung-min Son', 'Sonny', 'Son Heung min'], 'Son Heung-min', 'Q439722', '91845', [
    ['country', "Asyalı bir forvet; Avrupa kariyerine Almanya'da Hamburger SV'de başladı.", 'Hamburger SV'],
    ['club', "Bayer Leverkusen'de de oynadı.", 'Leverkusen'],
    ['season', "2015–2025 arasında Tottenham'da oynadı ve 2021–22'de Premier Lig gol kralı oldu.", 'Tottenham|Golden Boot'],
    ['award', "Güney Kore'nin kaptanı; 2019'da Burnley'e attığı solo golle FIFA Puskás Ödülü aldı.", 'Puskás|Burnley'],
  ]),
  P('mane', 'Sadio Mané', 'medium', ['Mané', 'Mane', 'Sadio Mane'], 'Sadio Mané', 'Q209942', '200512', [
    ['nation', "Senegalli bir kanat; Avrupa'ya Fransa'da Metz'de adım attı.", 'Metz'],
    ['club', "Avusturya'da Red Bull Salzburg'da oynadı.", 'Salzburg'],
    ['achievement', "Southampton'da Aston Villa'ya karşı 2 dakika 56 saniyede hat-trick yaparak Premier Lig rekoru kırdı.", 'Aston Villa|hat-trick'],
    ['trophy', "Liverpool'la Şampiyonlar Ligi ve Premier Lig kazandı; ülkesiyle 2021 Afrika Uluslar Kupası'nı aldı.", 'Liverpool|Africa Cup of Nations'],
  ]),
  P('mahrez', 'Riyad Mahrez', 'medium', ['Mahrez'], 'Riyad Mahrez', 'Q8338725', '171424', [
    ['nation', "Cezayirli bir sağ kanat; Fransa'da Quimper ve Le Havre'da oynadı.", 'Quimper|Le Havre'],
    ['transfer', "2014'te Leicester City'ye transfer oldu.", 'Leicester'],
    ['award', "2015–16'da Leicester'ın sürpriz şampiyonluğunda PFA Yılın Oyuncusu seçildi.", 'PFA'],
    ['trophy', "Manchester City'yle 2023'te üçleme yaptı; Cezayir'le 2019 Afrika Uluslar Kupası'nı kazandı.", 'Manchester City|Africa Cup of Nations'],
  ]),
  P('quaresma', 'Ricardo Quaresma', 'medium', ['Quaresma'], 'Ricardo Quaresma', 'Q188241', '4188', [
    ['nation', "Portekizli bir kanat; Sporting CP'de yetişti.", 'Sporting'],
    ['transfer', "Barcelona'da bir sezon oynadıktan sonra Porto'ya geçti.", 'Barcelona|Porto'],
    ['club', "Inter ve Chelsea formalarını da giydi.", 'Inter|Chelsea'],
    ['achievement', "Beşiktaş'ta iki ayrı dönem oynadı; dış ayakla vurduğu 'trivela' golleriyle ünlü, Euro 2016 şampiyonu.", 'Beşiktaş|trivela'],
  ]),
  P('pepe', 'Pepe', 'medium', ['Kepler Laveran Lima Ferreira', 'Kepler Pepe'], 'Pepe (footballer, born February 1983)', 'Q485697', '14132', [
    ['nation', "Brezilya'da doğan, Portekiz milli takımında oynayan bir stoper.", 'Brazil|Portugal'],
    ['club', "Avrupa'da Marítimo'da başladı, sonra Porto'ya geçti.", 'Marítimo|Porto'],
    ['trophy', "2007–2017 arasında Real Madrid'de oynadı ve üç Şampiyonlar Ligi kazandı.", 'Real Madrid|Champions League'],
    ['achievement', "Beşiktaş'ta iki sezon oynadı; 41 yaşında Euro 2024'te sahaya çıkarak turnuvanın en yaşlı oyuncusu oldu.", 'Beşiktaş|oldest'],
  ]),
  P('torres', 'Fernando Torres', 'medium', ['Torres', 'El Niño', 'El Nino'], 'Fernando Torres', 'Q42731', '7767', [
    ['nation', '1984 doğumlu İspanyol bir santrfor.', 'Spanish'],
    ['club', "Atlético Madrid altyapısından yetişip genç yaşta kaptan oldu.", 'Atlético Madrid|captain'],
    ['transfer', "2007'de Liverpool'a, 2011'de İngiliz rekoru bonservisle Chelsea'ye transfer oldu.", 'Liverpool|Chelsea|record'],
    ['national', "Euro 2008 finalinde Almanya'ya karşı maçın tek golünü attı; kariyerini Japonya'da Sagan Tosu'da bitirdi.", 'Euro 2008|Sagan Tosu'],
  ]),
  P('villa', 'David Villa', 'medium', ['Villa', 'El Guaje'], 'David Villa', 'Q83006', '7980', [
    ['nation', "İspanyol bir forvet; kariyerine Sporting Gijón'da başladı.", 'Sporting de Gijón'],
    ['transfer', "Real Zaragoza'dan Valencia'ya geçti.", 'Zaragoza|Valencia'],
    ['trophy', "Barcelona'yla 2011 Şampiyonlar Ligi finalinde gol attı; ardından Atlético Madrid'le La Liga kazandı.", 'Barcelona|Atlético Madrid'],
    ['national', "İspanya'nın tüm zamanların golcüsü; 2010 Dünya Kupası şampiyonu, New York City FC ve Vissel Kobe'de de oynadı.", 'all-time top goalscorer|Vissel Kobe'],
  ]),
  P('shevchenko', 'Andriy Shevchenko', 'medium', ['Shevchenko', 'Şevçenko', 'Sheva', 'Andriy Şevçenko'], 'Andriy Shevchenko', 'Q41244', '3522', [
    ['nation', 'Ukraynalı bir santrfor.', 'Ukrainian'],
    ['transfer', "Dinamo Kiev'de parladı ve 1999'da İtalya'ya transfer oldu.", 'Dynamo Kyiv'],
    ['trophy', "2003 Şampiyonlar Ligi finalinde Juventus'a karşı kupayı getiren son penaltıyı attı.", 'Juventus|penalty'],
    ['award', "AC Milan formasıyla 2004'te Ballon d'Or kazandı; 2006'da Chelsea'ye geçti.", "Ballon d'Or|Chelsea"],
  ]),
  P('raul', 'Raúl González', 'medium', ['Raúl', 'Raul', 'Raul Gonzalez'], 'Raúl (footballer)', 'Q11576', '7349', [
    ['nation', "İspanyol bir forvet; Atlético Madrid altyapısında başladı ama şehir rakibine geçti.", 'Atlético Madrid'],
    ['trophy', "1994–2010 arasında Real Madrid'de oynayıp üç Şampiyonlar Ligi kazandı.", 'Real Madrid|Champions League'],
    ['country', "Almanya'da Schalke 04'te, Katar'da Al Sadd'da oynadı.", 'Schalke|Al Sadd'],
    ['achievement', "Uzun yıllar Real Madrid'in tüm zamanların golcüsüydü ve 7 numaranın sahibiydi; kariyerini New York Cosmos'ta bitirdi.", 'Cosmos'],
  ]),
  P('rivaldo', 'Rivaldo', 'medium', ['Rivaldo Vítor Borba Ferreira'], 'Rivaldo', 'Q483577', '3372', [
    ['nation', 'Brezilyalı bir ofansif orta saha / forvet.', 'Brazilian'],
    ['transfer', "Palmeiras'tan İspanya'ya, Deportivo La Coruña'ya geçti.", 'Palmeiras|Deportivo'],
    ['award', "1997–2002 arasında Barcelona'da oynadı; 1999'da Ballon d'Or ve FIFA Yılın Oyuncusu ödüllerini kazandı.", "Barcelona|Ballon d'Or"],
    ['country', "2002 Dünya Kupası şampiyonu; kariyerinin sonlarında Yunanistan'da Olympiacos ve AEK, Özbekistan'da Bunyodkor'da oynadı.", 'Olympiacos|Bunyodkor'],
  ]),
  P('robertocarlos', 'Roberto Carlos', 'medium', ['Roberto Carlos da Silva'], 'Roberto Carlos', 'Q429039', '7518', [
    ['position', 'Brezilyalı bir sol bek.', 'left-back'],
    ['transfer', "Palmeiras'tan Inter'e geçti, bir sezon sonra İspanya'ya gitti.", 'Palmeiras|Inter'],
    ['trophy', "1996–2007 arasında Real Madrid'de oynayıp üç Şampiyonlar Ligi kazandı.", 'Real Madrid|Champions League'],
    ['achievement', "1997'de Fransa'ya attığı falsolu frikik golüyle ünlendi; 2007–2009 arasında Fenerbahçe'de oynadı.", 'free kick|Fenerbahçe'],
  ]),
  P('cafu', 'Cafu', 'medium', ['Marcos Evangelista de Morais'], 'Cafu', 'Q178683', '5937', [
    ['position', 'Brezilyalı bir sağ bek.', 'right-back'],
    ['trophy', "São Paulo'yla iki kez Copa Libertadores kazandı.", 'São Paulo|Libertadores'],
    ['league', "İtalya'da Roma'yla 2001'de Serie A, AC Milan'la 2007'de Şampiyonlar Ligi kazandı.", 'Roma|Milan'],
    ['national', "Üç Dünya Kupası finalinde oynayan tek futbolcu; 2002'de kupayı kaptan olarak kaldırdı.", 'three|captain'],
  ]),
  P('cannavaro', 'Fabio Cannavaro', 'medium', ['Cannavaro'], 'Fabio Cannavaro', 'Q102027', '5775', [
    ['position', "İtalyan bir stoper; kariyerine Napoli'de başladı.", 'Napoli'],
    ['trophy', "Parma'yla 1999'da UEFA Kupası kazandı.", 'Parma|UEFA Cup'],
    ['club', "Inter, Juventus ve Real Madrid formalarını giydi.", 'Inter|Juventus|Real Madrid'],
    ['award', "2006 Dünya Kupası'nı kaptan olarak kazandı ve aynı yıl Ballon d'Or'u alan bir defans oyuncusu oldu.", "2006 FIFA World Cup|Ballon d'Or"],
  ]),
  P('volkan', 'Volkan Demirel', 'medium', ['Volkan'], 'Volkan Demirel', 'Q209992', '7079', [
    ['position', '1981 doğumlu Türk bir kaleci.', 'goalkeeper'],
    ['club', "Kariyerine Kartalspor'da başladı.", 'Kartal'],
    ['league', "Profesyonel kariyerinin 17 yılını aynı İstanbul kulübünde geçirdi ve orada futbolu bıraktı.", '2019'],
    ['national', "Fenerbahçe'nin uzun yıllar kalesini korudu; Euro 2008'de Türkiye'yle yarı final oynadı.", 'Fenerbahçe|Euro 2008'],
  ]),
  P('okan', 'Okan Buruk', 'medium', ['Okan'], 'Okan Buruk', 'Q444318', '5791', [
    ['position', '1973 doğumlu Türk bir orta saha.', 'midfielder'],
    ['trophy', "1991–2001 arasında Galatasaray'da oynadı ve 2000'de UEFA Kupası kazandı.", 'Galatasaray|UEFA Cup'],
    ['transfer', "2001'de Inter'e transfer oldu, sonra Beşiktaş'ta oynadı.", 'Inter|Beşiktaş'],
    ['achievement', "Teknik direktör olarak Galatasaray'a 2022–23'ten itibaren üst üste şampiyonluklar kazandırdı.", 'manager|Galatasaray'],
  ]),
  P('sergen', 'Sergen Yalçın', 'medium', ['Sergen', 'Sergen Yalcin'], 'Sergen Yalçın', 'Q1388570', '6904', [
    ['position', '1972 doğumlu Türk bir ofansif orta saha.', 'midfielder'],
    ['club', "Profesyonel kariyerine Beşiktaş'ta başladı.", 'Beşiktaş'],
    ['league', "Galatasaray, Fenerbahçe ve Trabzonspor formalarını da giydi.", 'Galatasaray|Fenerbahçe|Trabzonspor'],
    ['achievement', "Teknik direktör olarak Beşiktaş'a 2020–21'de lig ve kupa (çifte kupa) kazandırdı.", '2020–21|double'],
  ]),
  P('selcuk', 'Selçuk İnan', 'medium', ['Selçuk', 'Selcuk Inan'], 'Selçuk İnan', 'Q936379', '35026', [
    ['position', "Türk bir orta saha; kariyerine Dardanelspor'da başladı.", 'Dardanel'],
    ['club', "Manisaspor'da oynadı.", 'Manisaspor'],
    ['trophy', "Trabzonspor'la 2010'da Türkiye Kupası kazandı.", 'Trabzonspor|Turkish Cup'],
    ['achievement', "2011–2020 arasında Galatasaray'da oynadı ve uzun süre kaptanlık yaptı.", 'Galatasaray|captain'],
  ]),
  P('muslera', 'Fernando Muslera', 'medium', ['Muslera', 'Nando Muslera'], 'Fernando Muslera', 'Q203749', '58088', [
    ['position', "Uruguaylı bir kaleci; Montevideo Wanderers'ta başladı.", 'Montevideo Wanderers'],
    ['league', "İtalya'da Lazio'da dört sezon oynadı.", 'Lazio'],
    ['national', "2010 Dünya Kupası'nda ülkesiyle yarı final oynadı ve 2011 Copa América'yı kazandı.", '2010 FIFA World Cup|Copa América'],
    ['club', "2011–2025 arasında Galatasaray'ın kalesini korudu.", 'Galatasaray'],
  ]),
  P('kuyt', 'Dirk Kuyt', 'medium', ['Kuyt'], 'Dirk Kuyt', 'Q294214', '4010', [
    ['nation', "Hollandalı bir forvet / kanat; Utrecht'te başladı.", 'Utrecht'],
    ['transfer', "Feyenoord'dan 2006'da Liverpool'a transfer oldu.", 'Feyenoord|Liverpool'],
    ['national', "Ülkesiyle 2006, 2010 ve 2014 Dünya Kupalarında oynadı; 2010'da finale yükseldi.", '2006, 2010, and 2014'],
    ['club', "2012–2015 arasında Fenerbahçe'de oynadı; Feyenoord'a dönüp 2016–17'de son lig maçında hat-trick yaparak şampiyonluğu getirdi.", 'Fenerbahçe|hat-trick'],
  ]),
  P('podolski', 'Lukas Podolski', 'medium', ['Podolski', 'Poldi'], 'Lukas Podolski', 'Q134976', '15185', [
    ['nation', "Polonya'da doğan, Almanya milli takımında oynayan bir forvet.", 'Gliwice'],
    ['club', "Köln'de yükseldi, ardından Bayern Münih'e geçti.", 'Köln|Bayern'],
    ['league', "Arsenal ve Inter formalarını giydi.", 'Arsenal|Inter'],
    ['country', "2015–2017 arasında Galatasaray'da oynadı; sonra Vissel Kobe ve Antalyaspor'a gitti; 2014 dünya şampiyonu.", 'Galatasaray|Vissel Kobe|Antalyaspor'],
  ]),
  P('forlan', 'Diego Forlán', 'medium', ['Forlán', 'Forlan', 'Diego Forlan'], 'Diego Forlán', 'Q261534', '3408', [
    ['nation', "Uruguaylı bir forvet; Arjantin'de Independiente'de yükseldi.", 'Independiente'],
    ['club', "Manchester United'da oynadı.", 'Manchester United'],
    ['award', "Villarreal ve Atlético Madrid'de birer kez olmak üzere iki Avrupa Altın Ayakkabı kazandı.", 'Villarreal|Atlético Madrid|Golden Shoe'],
    ['national', "2010 Dünya Kupası'nın en iyi oyuncusu (Altın Top) seçildi.", 'Golden Ball|2010'],
  ]),
  P('baggio', 'Roberto Baggio', 'medium', ['Baggio'], 'Roberto Baggio', 'Q67964', '4153', [
    ['nation', "İtalyan bir forvet; Vicenza'da yükseldi.", 'Vicenza'],
    ['transfer', "Fiorentina'dan Juventus'a dünya rekoru bonservisle geçti.", 'Fiorentina|Juventus|world record'],
    ['award', "1993'te Ballon d'Or ve FIFA Yılın Oyuncusu ödüllerini kazandı.", "Ballon d'Or|FIFA World Player of the Year"],
    ['national', "1994 Dünya Kupası finalinde Brezilya'ya karşı son penaltıyı kaçırdı; 'İlahi At Kuyruğu' lakabıyla anılır.", 'penalty|Divine Ponytail'],
  ]),
  P('owen', 'Michael Owen', 'medium', ['Owen'], 'Michael Owen', 'Q128829', '1397', [
    ['nation', '1979 doğumlu İngiliz bir forvet.', 'English'],
    ['club', "Real Madrid, Newcastle United, Manchester United ve Stoke City formalarını giydi.", 'Newcastle|Stoke'],
    ['award', "Liverpool formasıyla 2001'de Ballon d'Or kazandı.", "Liverpool|Ballon d'Or"],
    ['national', "18 yaşında 1998 Dünya Kupası'nda Arjantin'e attığı solo golle dünyaca tanındı.", 'Argentina|1998'],
  ]),
  P('klose', 'Miroslav Klose', 'medium', ['Klose'], 'Miroslav Klose', 'Q80471', '10', [
    ['nation', "Polonya'da doğan, Almanya milli takımında oynayan bir santrfor.", 'Opole'],
    ['club', "Kaiserslautern ve Werder Bremen'de oynadı.", 'Kaiserslautern|Werder Bremen'],
    ['transfer', "Bayern Münih'ten sonra İtalya'da Lazio'ya gitti.", 'Bayern|Lazio'],
    ['achievement', "Almanya'nın tüm zamanların golcüsü; uzun yıllar Dünya Kupası gol rekorunu elinde tuttu ve 2014'te dünya şampiyonu oldu.", 'all-time top scorer for Germany|record-holder for most goals scored in the FIFA World Cup'],
  ]),
  P('kahn', 'Oliver Kahn', 'medium', ['Kahn'], 'Oliver Kahn', 'Q131261', '206', [
    ['position', "Alman bir kaleci; kariyerine Karlsruher SC'de başladı.", 'Karlsruher'],
    ['club', "1994–2008 arasında Bayern Münih'te oynadı.", 'Bayern'],
    ['trophy', "2001 Şampiyonlar Ligi finalinde Valencia'ya karşı penaltı atışlarında kurtarışlarıyla kupayı getirdi.", 'Valencia|penalt'],
    ['award', "2002 Dünya Kupası'nda Altın Top'u kazanan ilk ve tek kaleci.", 'Golden Ball|2002'],
  ]),
  P('weah', 'George Weah', 'medium', ['Weah'], 'George Weah', 'Q173139', '8542', [
    ['nation', 'Liberyalı bir santrfor.', 'Liberia'],
    ['club', "Avrupa'ya Monaco'da Arsène Wenger'in takımında adım attı.", 'Monaco|Wenger'],
    ['transfer', "Paris Saint-Germain'den AC Milan'a geçti.", 'Paris Saint-Germain|Milan'],
    ['award', "1995'te Ballon d'Or'u kazanan ilk Afrikalı oldu; sonraki yıllarda ülkesinin devlet başkanı seçildi.", "Ballon d'Or|President"],
  ]),

  // ------------------------------------------------------------------ ZOR
  P('tuncay', 'Tuncay Şanlı', 'hard', ['Tuncay', 'Tuncay Sanli'], 'Tuncay Şanlı', 'Q310199', '6934', [
    ['nation', "Türk bir forvet / orta saha; kariyerine Sakaryaspor'da başladı.", 'Sakaryaspor'],
    ['club', "2002–2007 arasında Fenerbahçe'de oynadı.", 'Fenerbahçe'],
    ['country', "İngiltere'de Middlesbrough, Stoke City ve Bolton, Almanya'da Wolfsburg formalarını giydi.", 'Middlesbrough|Stoke|Bolton|Wolfsburg'],
    ['national', "2003 Konfederasyonlar Kupası ve Euro 2008'de üçüncü olan Türkiye kadrolarındaydı; Fenerbahçe formasıyla Şampiyonlar Ligi'nde Manchester United'a hat-trick yaptı.", 'Confederations Cup|hat-trick against Manchester United'],
  ]),
  P('cenk', 'Cenk Tosun', 'hard', ['Cenk'], 'Cenk Tosun', 'Q377432', '45671', [
    ['nation', "Almanya'da doğan bir santrfor; Eintracht Frankfurt altyapısından yetişti.", 'Eintracht Frankfurt'],
    ['club', "Türkiye'ye Gaziantepspor'la geldi.", 'Gaziantepspor'],
    ['transfer', "Beşiktaş'ta iki lig şampiyonluğu yaşadıktan sonra 2018'de Everton'a transfer oldu.", 'Beşiktaş|Everton'],
    ['club', "Crystal Palace'a kiralık gitti, ardından Beşiktaş'a döndü ve Fenerbahçe forması da giydi.", 'Crystal Palace|Fenerbahçe'],
  ]),
  P('caglar', 'Çağlar Söyüncü', 'hard', ['Çağlar', 'Caglar Soyuncu', 'Söyüncü'], 'Çağlar Söyüncü', 'Q19612578', '320141', [
    ['position', "Türk bir stoper; kariyerine Altınordu'da başladı.", 'Altınordu'],
    ['country', "Almanya'da SC Freiburg'da oynadı.", 'Freiburg'],
    ['club', "2018'de Leicester City'ye transfer oldu.", 'Leicester'],
    ['transfer', "Atlético Madrid'de bir sezon geçirdikten sonra Fenerbahçe'ye geldi.", 'Atlético Madrid|Fenerbahçe'],
  ]),
  P('mertens', 'Dries Mertens', 'hard', ['Mertens', 'Ciro'], 'Dries Mertens', 'Q11954', '56416', [
    ['nation', 'Belçikalı bir hücum oyuncusu.', 'Belgian'],
    ['country', "Hollanda'da AGOVV, Utrecht ve PSV'de oynadı.", 'AGOVV|Utrecht|PSV'],
    ['achievement', "Napoli'nin tüm zamanların golcüsü oldu.", 'Napoli|all-time'],
    ['club', "2022–2025 arasında Galatasaray'da oynadı.", 'Galatasaray'],
  ]),
  P('ballack', 'Michael Ballack', 'hard', ['Ballack'], 'Michael Ballack', 'Q11948', '63', [
    ['nation', "Doğu Almanya'da doğan bir orta saha; kariyerine Chemnitzer FC'de başladı.", 'Chemnitzer'],
    ['trophy', "Kaiserslautern'le 1997–98'de yeni yükselmiş takım olarak Bundesliga şampiyonu oldu.", 'Kaiserslautern'],
    ['season', "2001–02'de Bayer Leverkusen'le lig, kupa ve Şampiyonlar Ligi'nde ikinci oldu.", 'Leverkusen|2002'],
    ['national', "Bayern Münih'ten sonra Chelsea'ye gitti; 2002 Dünya Kupası yarı finalinde gördüğü kartla finalde cezalı kaldı.", 'Chelsea|suspen'],
  ]),
  P('berbatov', 'Dimitar Berbatov', 'hard', ['Berbatov'], 'Dimitar Berbatov', 'Q170235', '65', [
    ['nation', "Bulgar bir santrfor; CSKA Sofya'da yükseldi.", 'CSKA Sofia'],
    ['club', "Almanya'da Bayer Leverkusen'de oynadı.", 'Leverkusen'],
    ['season', "Tottenham'dan Manchester United'a transfer oldu ve 2010–11'de Premier Lig gol kralı oldu.", 'Tottenham|Golden Boot'],
    ['country', "Ülkesinin ortak rekor golcüsü (48 gol); Fulham, Monaco, PAOK ve Hindistan'da Kerala Blasters'ta da oynadı.", 'PAOK|Kerala Blasters|48 goals'],
  ]),
  P('tumer', 'Tümer Metin', 'hard', ['Tümer', 'Tumer Metin'], 'Tümer Metin', 'Q362534', '6879', [
    ['nation', "Türk bir sol kanat; Zonguldak Kömürspor'da yükseldi.", 'Zonguldak'],
    ['transfer', "Samsunspor'dan Beşiktaş'a transfer oldu.", 'Samsunspor|Beşiktaş'],
    ['club', "Beşiktaş'tan şehir rakibi Fenerbahçe'ye geçti.", 'Fenerbahçe'],
    ['country', "Kariyerinin son yıllarını Yunanistan'da geçirdi; ilk durağı AEL oldu.", 'Greece|AEL'],
  ]),
  P('hasansas', 'Hasan Şaş', 'hard', ['Hasan Sas'], 'Hasan Şaş', 'Q313474', '6102', [
    ['nation', "Adana doğumlu Türk bir kanat / orta saha; kulüp kariyerine Ankaragücü'nde başladı.", 'Adana|Ankaragücü'],
    ['transfer', "1998'de Galatasaray'a transfer oldu ve 2009'a kadar orada kaldı.", 'Galatasaray'],
    ['trophy', "2000'de UEFA Kupası ve UEFA Süper Kupası kazandı.", 'UEFA Cup|Super Cup'],
    ['national', "2002 Dünya Kupası'nda Brezilya'ya gol attı ve turnuvanın All-Star takımına seçildi.", 'Brazil|All-Star'],
  ]),
  P('umit', 'Ümit Davala', 'hard', ['Ümit', 'Umit Davala'], 'Ümit Davala', 'Q312494', '3381', [
    ['nation', "Almanya'da doğan Türk bir sağ bek / orta saha.", 'Mannheim'],
    ['club', "Afyonspor, İstanbulspor ve Diyarbakırspor'dan sonra Galatasaray'a geldi.", 'İstanbulspor|Diyarbakırspor'],
    ['transfer', "2000'deki UEFA Kupası zaferinin ardından AC Milan'a transfer oldu.", 'UEFA Cup|Milan'],
    ['league', "2002 Dünya Kupası'nda Türkiye'yle üçüncü oldu; Inter ve Werder Bremen formalarını da giydi.", 'Inter|Werder Bremen'],
  ]),
  P('tanju', 'Tanju Çolak', 'hard', ['Tanju', 'Tanju Colak'], 'Tanju Çolak', 'Q539734', '90976', [
    ['nation', '1963 doğumlu Türk bir santrfor.', 'Turkish'],
    ['club', "Samsunspor'da yükseldi.", 'Samsunspor'],
    ['league', "Galatasaray ve Fenerbahçe'de oynadı.", 'Galatasaray|Fenerbahçe'],
    ['award', "1987–88'de Galatasaray'la 39 lig golü atarak Avrupa Altın Ayakkabı'yı kazandı.", 'Golden Boot|39'],
  ]),
  P('jardel', 'Mário Jardel', 'hard', ['Jardel', 'Mario Jardel', 'Super Mario'], 'Mário Jardel', 'Q317863', '3625', [
    ['nation', "Brezilyalı bir santrfor; Vasco da Gama ve Grêmio'da yükseldi.", 'Vasco|Grêmio'],
    ['club', "Porto'da gol makinesine dönüştü ve Avrupa Altın Ayakkabı'yı kazandı.", 'Porto|Golden Boot'],
    ['trophy', "2000–01'de Galatasaray'da oynadı ve UEFA Süper Kupası'nda Real Madrid'e iki gol attı.", 'Galatasaray|Super Cup'],
    ['season', "Sporting CP'de 42 lig golüyle ikinci Altın Ayakkabı'sını aldı; sonra Bolton'a gitti.", 'Sporting|42'],
  ]),
  P('hooijdonk', 'Pierre van Hooijdonk', 'hard', ['Van Hooijdonk', 'Hooijdonk'], 'Pierre van Hooijdonk', 'Q312659', '3520', [
    ['nation', "Hollandalı bir santrfor; NAC Breda'da yükseldi.", 'NAC Breda'],
    ['country', "İskoçya'da Celtic, İngiltere'de Nottingham Forest formalarını giydi.", 'Celtic|Nottingham Forest'],
    ['trophy', "Feyenoord'la 2002 UEFA Kupası'nı kazandı ve finalde frikikten gol attı.", 'Feyenoord|UEFA Cup'],
    ['club', "2003–2005 arasında Fenerbahçe'de oynadı; duran top ustası olarak bilinir.", 'Fenerbahçe|free kick'],
  ]),
  P('gokhan', 'Gökhan Gönül', 'hard', ['Gökhan', 'Gokhan Gonul'], 'Gökhan Gönül', 'Q730284', '33793', [
    ['position', '1985 doğumlu Türk bir sağ bek.', 'right back'],
    ['club', "Ankara'da Gençlerbirliği ve Hacettepe'de oynadı.", 'Gençlerbirliği|Hacettepe'],
    ['league', "2007–2016 arasında Fenerbahçe'de oynadı.", 'Fenerbahçe'],
    ['transfer', "2016'da sözleşmesi bitince Beşiktaş'a geçti, ardından Fenerbahçe'ye döndü.", 'Beşiktaş'],
  ]),
  P('sow', 'Moussa Sow', 'hard', ['Sow'], 'Moussa Sow', 'Q314373', '22382', [
    ['nation', "Fransa'da doğan, Senegal milli takımında oynayan bir forvet; Rennes'te yetişti.", 'Rennes|Senegal'],
    ['season', "Lille'le 2010–11'de Fransa'da lig şampiyonu ve gol kralı oldu.", 'Lille|top scorer'],
    ['country', "BAE'de Al Ahli'de, Türkiye'de Bursaspor ve Gaziantep FK'de de oynadı.", 'Al Ahli|Bursaspor'],
    ['club', "2012–2015 arasında Fenerbahçe'de oynadı.", 'Fenerbahçe'],
  ]),
  P('niang', 'Mamadou Niang', 'hard', ['Niang'], 'Mamadou Niang', 'Q342707', '6118', [
    ['nation', "Senegalli bir santrfor; Fransa'da Troyes'da yükseldi.", 'Troyes'],
    ['trophy', "Strasbourg'dan Marseille'e geçti ve 2009–10'da Fransa şampiyonu oldu.", 'Strasbourg|Marseille'],
    ['club', "2010–11'de Fenerbahçe'de oynayıp şampiyon oldu.", 'Fenerbahçe'],
    ['country', "Katar'da Al Sadd'la 2011 AFC Şampiyonlar Ligi'ni kazandı.", 'Al Sadd|AFC Champions League'],
  ]),
  P('felipemelo', 'Felipe Melo', 'hard', ['Melo', 'Felipe Melo'], 'Felipe Melo', 'Q204450', '35537', [
    ['position', "Brezilyalı bir defansif orta saha; Flamengo'da başladı.", 'Flamengo'],
    ['country', "İspanya'da Mallorca, Racing Santander ve Almería'da oynadı.", 'Mallorca|Racing|Almería'],
    ['transfer', "Fiorentina'dan Juventus'a transfer oldu.", 'Fiorentina|Juventus'],
    ['club', "Galatasaray'da iki dönem oynadı; Palmeiras'la Copa Libertadores kazandı.", 'Galatasaray|Libertadores'],
  ]),
  P('aboubakar', 'Vincent Aboubakar', 'hard', ['Aboubakar'], 'Vincent Aboubakar', 'Q116743', '147487', [
    ['nation', "Kamerunlu bir santrfor; Coton Sport'ta başladı.", 'Coton Sport'],
    ['country', "Fransa'da Valenciennes ve Lorient'te oynadı.", 'Valenciennes|Lorient'],
    ['transfer', "Porto'dan Beşiktaş'a kiralık geldi, sonra kalıcı olarak döndü.", 'Porto|Beşiktaş'],
    ['national', "2022 Dünya Kupası'nda Brezilya'ya galibiyet golünü attıktan sonra formasını çıkardığı için ikinci sarı kartı görüp oyundan atıldı.", 'Brazil|second yellow card for taking off his shirt'],
  ]),
  P('adebayor', 'Emmanuel Adebayor', 'hard', ['Adebayor'], 'Emmanuel Adebayor', 'Q386876', '8883', [
    ['nation', "Togolu bir santrfor; Fransa'da Metz ve Monaco'da oynadı.", 'Metz|Monaco|Togo'],
    ['transfer', "Arsenal'den Manchester City'ye geçti.", 'Arsenal|Manchester City'],
    ['club', "Real Madrid'e kiralık gitti, ardından Tottenham'da oynadı.", 'Real Madrid|Tottenham'],
    ['country', "Türkiye'de Başakşehir ve Kayserispor'da oynadı; 2008'de Afrika'da Yılın Futbolcusu seçildi.", 'Başakşehir|Kayserispor'],
  ]),
  P('anelka', 'Nicolas Anelka', 'hard', ['Anelka'], 'Nicolas Anelka', 'Q1939', '3226', [
    ['nation', "Fransız bir forvet; Paris Saint-Germain'de yetişti.", 'Paris Saint-Germain'],
    ['transfer', "Genç yaşta Arsenal'e, ardından Real Madrid'e transfer oldu.", 'Arsenal|Real Madrid'],
    ['club', "2005–06'da Fenerbahçe'de oynadı.", 'Fenerbahçe'],
    ['season', "Chelsea'yle 2008–09'da Premier Lig gol kralı oldu; Çin'de Shanghai Shenhua'da da oynadı.", 'Golden Boot|Shanghai Shenhua'],
  ]),
  P('riquelme', 'Juan Román Riquelme', 'hard', ['Riquelme', 'Roman Riquelme', 'Juan Roman Riquelme'], 'Juan Román Riquelme', 'Q192965', '3854', [
    ['position', 'Arjantinli klasik bir 10 numara.', 'playmaker'],
    ['club', "Boca Juniors'ta yükseldi.", 'Boca Juniors'],
    ['country', "Barcelona'da beklentiyi karşılayamadı; Villarreal'le Şampiyonlar Ligi yarı finali oynadı.", 'Barcelona|Villarreal'],
    ['trophy', "Boca'ya dönüp 2007 Copa Libertadores'i kazandı; kariyerini Argentinos Juniors'ta bitirdi.", 'Libertadores|Argentinos Juniors'],
  ]),
  P('nedved', 'Pavel Nedvěd', 'hard', ['Nedvěd', 'Nedved', 'Pavel Nedved'], 'Pavel Nedvěd', 'Q171295', '3603', [
    ['nation', "Çek bir orta saha; Sparta Prag'da oynadı.", 'Sparta Prague'],
    ['national', "Euro 1996'da finale kalan Çek takımındaydı; ardından Lazio'ya geçti.", 'Euro 1996|Lazio'],
    ['trophy', "Lazio'yla 1999'da Kupa Galipleri Kupası'nı kazandı.", 'Cup Winners'],
    ['award', "Juventus formasıyla 2003'te Ballon d'Or kazandı.", "Juventus|Ballon d'Or"],
  ]),
  P('nakata', 'Hidetoshi Nakata', 'hard', ['Nakata'], 'Hidetoshi Nakata', 'Q128725', '5875', [
    ['nation', "Japon bir orta saha; kariyerine Bellmare Hiratsuka'da başladı.", 'Bellmare'],
    ['transfer', "İtalya'ya Perugia'yla adım attı.", 'Perugia'],
    ['trophy', "Roma'yla 2000–01'de Serie A şampiyonu oldu.", 'Roma|Serie A'],
    ['club', "Parma, Bologna, Fiorentina ve Bolton'da oynadı; 2006 Dünya Kupası'nın ardından 29 yaşında futbolu bıraktı.", 'Bolton|retire'],
  ]),
  P('park', 'Park Ji-sung', 'hard', ['Park', 'Ji-sung Park', 'Park Ji sung'], 'Park Ji-sung', 'Q50603', '4592', [
    ['nation', "Güney Koreli bir orta saha; Japonya'da Kyoto Purple Sanga'da oynadı.", 'Kyoto'],
    ['country', "Hollanda'da PSV'de oynadı.", 'PSV'],
    ['trophy', "2005–2012 arasında Manchester United'da oynayıp Şampiyonlar Ligi kazandı.", 'Manchester United|Champions League'],
    ['national', "2002 Dünya Kupası'nda Portekiz'e attığı golle ülkesinin yarı finale uzanan yolculuğunda öne çıktı; QPR'da da forma giydi.", 'Portugal|Queens Park Rangers'],
  ]),
  P('okocha', 'Jay-Jay Okocha', 'hard', ['Okocha', 'Jay Jay Okocha', 'Augustine Okocha'], 'Jay-Jay Okocha', 'Q605817', '3708', [
    ['nation', 'Nijeryalı bir ofansif orta saha.', 'Nigeria'],
    ['achievement', "Eintracht Frankfurt'ta Oliver Kahn'ı çalımlarla geçerek attığı golle ünlendi.", 'Eintracht Frankfurt|Kahn'],
    ['club', "1996–1998 arasında Fenerbahçe'de oynadı.", 'Fenerbahçe'],
    ['transfer', "Paris Saint-Germain'e büyük bir bonservisle geçti; sonra Bolton'da kaptanlık yaptı.", 'Paris Saint-Germain|Bolton'],
  ]),
  P('batistuta', 'Gabriel Batistuta', 'hard', ['Batistuta', 'Batigol'], 'Gabriel Batistuta', 'Q170376', '5959', [
    ['nation', "Arjantinli bir santrfor; Newell's Old Boys, River Plate ve Boca Juniors'ta oynadı.", "Newell's|River Plate|Boca Juniors"],
    ['club', "1991–2000 arasında Fiorentina'da oynadı ve kulüp Serie B'ye düştüğünde ayrılmadı.", 'Fiorentina|Serie B'],
    ['trophy', "2000'de Roma'ya geçti ve 2001'de Serie A şampiyonu oldu.", 'Roma|2001'],
    ['national', "İki ayrı Dünya Kupası'nda hat-trick yapan ilk futbolcu.", 'hat-trick'],
  ]),
  P('crespo', 'Hernán Crespo', 'hard', ['Crespo', 'Hernan Crespo'], 'Hernán Crespo', 'Q160206', '3410', [
    ['nation', "Arjantinli bir santrfor; River Plate'te yükseldi.", 'River Plate'],
    ['transfer', "Parma'dan Lazio'ya dönemin dünya rekoru bonservisle geçti.", 'Lazio|transfer record'],
    ['club', "Inter, Genoa ve Parma'da da oynadı; sonradan teknik direktör oldu.", 'Genoa|Inter'],
    ['trophy', "Chelsea'den AC Milan'a kiralandı ve 2005 İstanbul finalinde iki gol attı.", '2005 UEFA Champions League Final|Milan'],
  ]),
  P('nistelrooy', 'Ruud van Nistelrooy', 'hard', ['Van Nistelrooy', 'Nistelrooy', 'Ruud'], 'Ruud van Nistelrooy', 'Q45626', '3407', [
    ['nation', "Hollandalı bir santrfor; Den Bosch ve Heerenveen'de oynadı.", 'Den Bosch|Heerenveen'],
    ['club', "PSV'de iki kez Eredivisie gol kralı oldu.", 'PSV'],
    ['transfer', "2001–2006 arasında Manchester United'da oynadı.", 'Manchester United'],
    ['award', "Real Madrid'de 2006–07 Pichichi ödülünü kazandı; Hamburg ve Málaga'da da forma giydi.", 'Pichichi|Málaga'],
  ]),
  P('matthaus', 'Lothar Matthäus', 'hard', ['Matthäus', 'Matthaus', 'Lothar Matthaus'], 'Lothar Matthäus', 'Q36386', '1527', [
    ['position', "Alman bir orta saha / libero; Borussia Mönchengladbach'ta başladı.", 'Mönchengladbach'],
    ['club', "Bayern Münih'te iki ayrı dönem oynadı.", 'Bayern'],
    ['trophy', "Inter'le 1989'da Serie A, 1991'de UEFA Kupası kazandı.", 'Inter|UEFA Cup'],
    ['national', "1990 Dünya Kupası'nı kaptan olarak kazandı ve aynı yıl Ballon d'Or aldı; beş Dünya Kupası'nda oynadı.", "Ballon d'Or|five"],
  ]),
  P('larsson', 'Henrik Larsson', 'hard', ['Larsson'], 'Henrik Larsson', 'Q179334', '3514', [
    ['nation', "İsveçli bir santrfor; Helsingborg'da başladı.", 'Helsingborg'],
    ['country', "Hollanda'da Feyenoord'da oynadı.", 'Feyenoord'],
    ['award', "1997–2004 arasında Celtic'te oynadı ve 2001'de Avrupa Altın Ayakkabı'yı kazandı.", 'Celtic|Golden Boot'],
    ['trophy', "2006 Şampiyonlar Ligi finalinde Barcelona'ya oyuna girip iki asist yaptı; Manchester United'a kiralık gitti.", 'Barcelona|Manchester United'],
  ]),
  P('guiza', 'Daniel Güiza', 'hard', ['Güiza', 'Guiza', 'Dani Güiza', 'Dani Guiza'], 'Daniel Güiza', 'Q19041', '8186', [
    ['nation', 'İspanyol bir santrfor; uzun yıllar alt liglerde oynadı.', 'Spanish'],
    ['club', "Getafe ve Mallorca formalarını giydi.", 'Getafe|Mallorca'],
    ['award', "2007–08'de Mallorca'yla La Liga gol kralı (Pichichi) oldu ve İspanya'yla Euro 2008'i kazandı.", 'Pichichi|Euro 2008'],
    ['country', "2008–2011 arasında Fenerbahçe'de oynadı.", 'Fenerbahçe'],
  ]),
  P('babel', 'Ryan Babel', 'hard', ['Babel'], 'Ryan Babel', 'Q184218', '16135', [
    ['nation', "Hollandalı bir kanat / forvet; Ajax'ta yetişti.", 'Ajax'],
    ['league', "Liverpool ve Hoffenheim'da oynadı.", 'Liverpool|Hoffenheim'],
    ['country', "Türkiye'ye Kasımpaşa'yla geldi.", 'Kasımpaşa'],
    ['club', "Beşiktaş'la şampiyonluk yaşadı, sonra Galatasaray ve Eyüpspor'da oynadı.", 'Beşiktaş|Galatasaray'],
  ]),
].filter((p) => p.name);

export const MYSTERY_BY_ID = new Map(MYSTERY_PLAYERS.map((p) => [p.id, p]));
