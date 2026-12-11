/**
 * Mevcut (v1) yerleşik sorular için ölçüm tanımları: cevabın tam olarak neyi saydığı.
 * Yeni soruların ölçüm tanımı doğrudan soru kaydında (questions2.ts) bulunur.
 */
const FT_M = 'Kaynağın listelediği bonservis bedeli (milyon €, transfer yılındaki değer); maaşlar dahil değildir, kaynak bonusları ayrı göstermez.';
const LEAGUE_GOALS = (lig: string) => `Yalnızca ${lig} lig maçlarında atılan goller; kupa ve Avrupa maçları hariç.`;
const WC_GOALS = 'Yalnızca Dünya Kupası final turnuvası maçlarındaki goller; eleme maçları ve seri penaltı atışları hariç.';

export const MEASURES_V1: Record<string, string> = {
  t_neymar_psg: FT_M, t_mbappe_psg: FT_M + ' Kiralık + zorunlu satın alma tek transfer sayılır.', t_dembele: FT_M, t_isak: FT_M, t_coutinho: FT_M,
  t_felix: FT_M, t_wirtz: FT_M, t_griezmann: FT_M, t_grealish: FT_M, t_ronaldo_juve: FT_M, t_rice: FT_M, t_caicedo: FT_M,
  t_hazard: FT_M, t_bellingham: FT_M, t_pogba: FT_M, t_bale: FT_M, t_kane: FT_M, t_ronaldo_real: FT_M, t_vandijk: FT_M,
  t_suarez: FT_M, t_maguire: FT_M,
  t_neymar_total: 'Kaynakta kayıtlı üç kalıcı transfer bedelinin toplamı (milyon €); bedelsiz transferler, bonuslar ve maaşlar hariç.',
  t_osimhen: 'Kulüplerin açıkladığı kalıcı transfer bedeli (milyon €); taksit planı ve koşullu ek ödemeler hariç.',
  t_zidane: 'Listede kayıtlı bonservis bedeli (milyon €, transfer yılındaki değer).',
  t_figo: 'Listede kayıtlı bonservis bedeli (milyon €, transfer yılındaki değer).',
  t_messi_mv: 'Transfermarkt piyasa değeri geçmişindeki en yüksek tahmini değer (milyon €); ödenmiş bir bedel değildir.',
  p_messi_1112: LEAGUE_GOALS('La Liga'), p_messi_2012: 'Bir takvim yılında (1 Ocak–31 Aralık 2012) kulüp ve A milli takım resmî maçlarında atılan goller.',
  p_ronaldo_ucl: 'Şampiyonlar Ligi grup/lig aşaması ve eleme turlarındaki goller; ön eleme turları hariç.',
  p_messi_ucl: 'Şampiyonlar Ligi grup/lig aşaması ve eleme turlarındaki goller; ön eleme turları hariç.',
  p_ronaldo_1314: 'Tek bir Şampiyonlar Ligi sezonunda (2013-14) ana turnuvada atılan goller.',
  p_haaland_pl: LEAGUE_GOALS('Premier League'), p_haaland_all: 'Bir sezonda tüm resmî kulüp maçlarındaki goller (lig, kupalar, Avrupa).',
  p_shearer: 'Premier League (1992 sonrası) maçlarında atılan goller; 1992 öncesi lig golleri hariç.',
  p_lewa_2021: LEAGUE_GOALS('Bundesliga'), p_muller_7172: LEAGUE_GOALS('Bundesliga'),
  p_lewa_5: 'İlk golden beşinci gole kadar geçen süre, en yakın tam dakikaya yuvarlanmış.',
  p_klose: WC_GOALS, p_ronaldo9_wc: WC_GOALS, p_fontaine: WC_GOALS, p_mbappe_wc22: WC_GOALS, p_messi_wc22: WC_GOALS,
  p_salah_1718: LEAGUE_GOALS('Premier League'),
  p_ramos_caps: 'A milli takım resmî maç sayısı (FIFA tarafından tanınan maçlar).',
  p_hakan_goals: 'A milli takım resmî maçlarında atılan goller.',
  p_hakan_fast: 'Başlama vuruşundan gole kadar geçen süre, FIFA kaydı, en yakın tam saniye.',
  p_rustu_caps: 'A milli takım resmî maç sayısı.',
  p_messi_bdo: "France Football'un verdiği erkekler Ballon d'Or ödülü sayısı.",
  p_daei: 'A milli takım resmî maçlarında atılan goller.',
  p_giggs_ast: 'Premier League resmî asist verisine göre kariyer toplamı.',
  p_henry_ars: 'Arsenal formasıyla tüm resmî maçlarda (lig, kupalar, Avrupa) atılan goller.',
  p_barry_apps: 'Premier League maçlarına çıkış sayısı (ilk 11 + oyuna sonradan giriş).',
  p_long_fast: 'Başlama vuruşundan gole kadar geçen süre, saniye (iki ondalık).',
  p_mane_hat: 'Üç golün ilkinden üçüncüsüne kadar geçen süre, saniye.',
  p_pele_wc: 'Oyuncu olarak kazanılan Dünya Kupası sayısı.',
  c_city_goals: 'Bir Premier League sezonunda takımın attığı lig golü.', c_city_pts: 'Lig sezonu sonundaki puan (galibiyet 3, beraberlik 1).',
  c_arsenal_49: 'Yenilgisiz art arda oynanan Premier League maçı sayısı.', c_arsenal_wins: 'Bir lig sezonundaki galibiyet sayısı.',
  c_juve_9: 'Art arda kazanılan lig şampiyonluğu sayısı.', c_bayern_11: 'Art arda kazanılan lig şampiyonluğu sayısı.',
  c_real_ucl: 'Avrupa Kupası (1955-1992) ve Şampiyonlar Ligi (1992 sonrası) şampiyonlukları birlikte.',
  c_real_5row: 'Art arda kazanılan Avrupa Kupası sayısı.',
  c_leverkusen_pts: 'Lig sezonu sonundaki puan (galibiyet 3, beraberlik 1).',
  c_leverkusen_run: 'Tüm resmî kulvarlarda (lig, kupa, Avrupa) yenilgisiz art arda oynanan maç sayısı.',
  c_leicester_pts: 'Lig sezonu sonundaki puan.', c_leicester_odds: 'Sezon öncesi bahis oranı (X\'e 1), yaygın olarak bildirilen değer.',
  c_liverpool_pts: 'Lig sezonu sonundaki puan.', c_milan_58: 'Yenilgisiz art arda oynanan Serie A maçı sayısı.',
  c_derby_pts: 'Lig sezonu sonundaki puan.', c_gs_titles: 'Süper Lig (1959 sonrası) şampiyonluk sayısı.',
  c_sheff_conc: 'Bir Premier League sezonunda takımın yediği lig golü.', c_forest_32: 'Lig sezonu sonundaki puan (puan silme cezası sonrası).',
  c_chelsea_cards: 'Bir Premier League sezonunda takımın oyuncularına gösterilen sarı kart sayısı.',
  l_wc22_goals: WC_GOALS, l_wc22_avg: 'Toplam gol ÷ oynanan maç sayısı, iki ondalığa yuvarlanmış.', l_wc14_goals: WC_GOALS,
  l_wc54_avg: 'Toplam gol ÷ oynanan maç sayısı, iki ondalığa yuvarlanmış.', l_wc54_match: 'Tek bir maçta iki takımın attığı toplam gol.',
  l_wc_margin: 'Tek maçta galip ile mağlup arasındaki gol farkı.', l_wc22_final_att: 'Resmî seyirci sayısı.',
  l_wc26_matches: 'Final turnuvasında oynanan toplam maç sayısı.', l_euro24_goals: 'Final turnuvası maçlarındaki goller; seri penaltılar hariç.',
  l_euro24_avg: 'Toplam gol ÷ oynanan maç sayısı, iki ondalığa yuvarlanmış.', l_pl2324_goals: 'Sezonun 380 lig maçında atılan toplam gol.',
  l_pl2324_subs: 'Oyuna sonradan giren oyuncuların bir sezonda attığı toplam lig golü.', l_wc_teams26: 'Final turnuvasına katılan milli takım sayısı.',
  l_wc22_matches: 'Final turnuvasında oynanan toplam maç sayısı.',
};

/** v1'de 'league' olan, artık 'tournament' kategorisine taşınan yerleşik soru kimlikleri. */
export const MOVED_TO_TOURNAMENT = [
  'l_wc22_goals', 'l_wc22_avg', 'l_wc14_goals', 'l_wc54_avg', 'l_wc54_match', 'l_wc_margin', 'l_wc22_final_att',
  'l_wc26_matches', 'l_euro24_goals', 'l_euro24_avg', 'l_wc_teams26', 'l_wc22_matches',
];
