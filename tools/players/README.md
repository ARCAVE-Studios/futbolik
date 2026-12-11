# Merkezî futbolcu veri tabanı (oyuncu havuzu)

Bütün oyun modlarının ortak kullandığı futbolcu havuzu. Uygulama içinde `getPool()` (src/data/players/pool.ts) ile erişilir.

## Kaynaklar
- **Wikidata** (CC0 açık veri): kimlik (Q-numarası), adlar ve diğer yazımlar, doğum/ölüm, ülke, mevki, kulüp ve millî takım
  geçmişi (yıllar, varsa maç/gol), ödüller, Transfermarkt profil numarası (P2446).
- **Wikipedia (EN)**: giriş paragrafındaki doğum tarihi, Wikidata değeriyle karşılaştırılır (ikinci kaynak doğrulaması).
- **Transfermarkt'tan veri çekilmez.** Kullanım koşulları otomatik veri çekmeye izin vermiyor; yalnızca Wikidata'da kayıtlı profil numarası saklanır.
- Gizemli Futbolcu soru bankasındaki 128 futbolcunun ipuçları ayrıca makale metniyle tek tek doğrulanmıştır (src/data/mystery.ts).

## Kapsam
- clubs.json'daki erkek kulüpleri. Kadın futbolu şimdilik kapsam dışı (Aralık 2026 kararı); kadın kulüpleri
  `clubs-women.json` içinde hazır bekliyor, `build-pool.mjs --with-women` ile eklenebilir.

## Kurallar
- Hiçbir alan tahminle doldurulmaz. Kaynakta olmayan alan boş kalır.
- Çelişkili doğum tarihleri (Wikidata'da birden fazla farklı değer ya da Wikipedia girişindeki tarihle uyuşmazlık) boş bırakılır ya da yalnızca ortak yıl yazılır.
- Doğrulanmış (`verified: ['birth']`): Wikidata'daki tam doğum tarihi Wikipedia (EN) giriş paragrafındakiyle birebir aynı.
- Aktif/emekli durumu kaynaktaki kayıtlardan kurala göre çıkarılır ve dayanağı (`statusBasis`) saklanır:
  vefat → emekli; Wikidata P2032 (kariyer bitişi) → emekli; son 8 yılda başlamış ve bitmemiş kulüp kaydı → aktif;
  bütün kayıtları 5+ yıl önce bitmiş → emekli; diğerleri "bilinmiyor".

## Mükerrer kayıt engeli
1. Kimlik Wikidata Q-numarasıdır; aynı futbolcu iki kez eklenemez (Map anahtarı).
2. Aynı normalize ad + aynı tam doğum tarihi taşıyan iki farklı Wikidata öğesi aranır. Ortak kulüp kaydı varsa
   birleştirilir; yoksa yalnızca `report.json` içinde raporlanır.
3. `tests/pool.test.ts` her derlemede kimlik ve ad+doğum tarihi benzersizliğini kontrol eder.

## Güncelleme / genişletme
1. Yeni kulüp eklemek: `clubs.json` dosyasına Wikidata Q-numarasıyla satır ekle.
2. Ham veriyi çek: `node tools/players/fetch-wikidata.js /tmp/fdb-raw`
   (ağ Wikidata'ya kapalıysa: query.wikidata.org sayfasında tarayıcı konsolunda aynı betik çalıştırılır.)
3. Derle: `node tools/players/build-pool.mjs /tmp/fdb-raw` → `src/data/players/poolData.ts` ve `report.json` üretilir.
4. `npm test` ve `npm run build`.
5. Elle düzeltme / lakap ekleme: `manual.json` (her kayıtta kaynak bağlantısı zorunlu; kaynaksız kayıt atlanır).

## Modlar için ortak sorgular (src/data/players/pool.ts)
- `pool.byId`, `pool.byClub` (kulüp → oynamış futbolcular), `pool.clubs`
- `pool.search.query(metin)` (otomatik tamamlama), `pool.search.resolve(metin)` (ad → futbolcu)
- `playedFor(oyuncu, kulüp)`, `teammates(a, b)`, `careerLine(pool, oyuncu)`
