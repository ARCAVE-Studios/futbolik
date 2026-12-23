# futbolik
Futbol istatistik tahmin oyunu (FutbolIQ)

React + TypeScript + Vite. İki derleme var:

- **Web (Vercel) sürümü:** `npm run build` → `dist/` altında normal, çok dosyalı derleme. PWA desteği içerir (manifest, ikonlar, service worker, "telefonuna ekle" banner'ı).
- **Artifact sürümü:** `npm run build:artifact` → tek bir `dist/index.html` (vite-plugin-singlefile). PWA etiketleri ve service worker bu sürümde yoktur.

## Çalıştırma

```bash
npm install
npm run dev             # geliştirme sunucusu (service worker devre dışı)
npm test                # testler (vitest)
npm run build           # web sürümü, dist/
npm run preview         # dist/'i yerelde sun (PWA'yı denemek için)
npm run build:artifact  # tek HTML dosyası
npm run icons           # tools/pwa/icon.svg → public/icons/*.png (Playwright gerekir)
```

## PWA

- `public/manifest.json`, `public/icons/` (192/512 + maskable + apple-touch-icon).
- Service worker şablonu `src/pwa/sw-template.js`; `vite.config.ts` içindeki eklenti derlemede `dist/sw.js`'i üretir ve derlenen dosyaları önbelleğe alma listesine ekler.
  - Sayfa: önce ağ (güncellemeler hemen gelir), çevrimdışıysa önbellek.
  - `/assets/*`, ikonlar, Google Fonts: önce önbellek. Büyük oyuncu veri tabanı ayrı bir dosyada (`player-pool-*.js`), uygulama güncellendiğinde yeniden indirilmez.
- `src/pwa/InstallPrompt.tsx`: tarayıcı `beforeinstallprompt` gönderdiğinde alttaki banner; kapatılırsa 14 gün gösterilmez (`fsg.pwa.v1`).
- `vercel.json`: `sw.js` ve manifest için `no-cache`, `/assets/` için uzun süreli önbellek başlıkları.

Oyuncu veri tabanını üreten betikler `tools/players/` altında (bkz. `tools/players/README.md`).

## Giriş ve çevrimiçi liderlik tabloları (Supabase)

Yalnızca web (Vercel) sürümünde. Tek HTML'lik artifact sürümü claude.ai'ın `db` tablolarını kullanmaya devam eder; claude.ai artifact sayfaları başka sunuculara istek atamadığı için orada Supabase çalışamaz.

- `src/lib/supabase.ts`: istemci (URL ve anon anahtar herkese açık değerlerdir; veriyi RLS kuralları korur).
- `src/contexts/AuthContext.tsx`: Google ile giriş/çıkış, `src/components/Account.tsx`: üst çubuktaki hesap düğmesi.
- `src/lib/supabaseBoard.ts`: Hangisi Daha Fazla? (`hl_leaderboard`, seri) ve Gizemli Futbolcu (`mystery_leaderboard`, puan) tabloları. İlk 20 + kullanıcının kendi sırası.
- Giriş yapmayanlar her şeyi eskisi gibi oynar; skorları bu cihazda saklanır, çevrimiçi tabloları görüntüleyebilirler.

Kurulum (bir kez):
1. Supabase → SQL Editor: `supabase/migrations/001_auth_leaderboards.sql` dosyasını çalıştır.
2. Authentication → Sign In / Providers → Google'ı aç (Google Cloud'daki OAuth istemcisinin yönlendirme adresi: `https://mcvqjpskxwnfbbncfomv.supabase.co/auth/v1/callback`).
3. Authentication → URL Configuration: Site URL ve Redirect URLs'e sitenin adresini (ör. Vercel alan adı) ve yerelde denemek için `http://localhost:5173` ekle.
4. Diğer betikler (002–011) çalıştırıldıktan sonra en son `supabase/migrations/012_rls_audit.sql`: yetkileri tek yerde yeniden kurar (ziyaretçiler ve diğer oyuncular `profiles` tablosunda yalnızca ad/avatar/takım/görünüm sütunlarını okur; altın, elmas, joker ve giriş serisi gizli kalır), bundan sonra oluşturulacak tablo ve fonksiyonların kendiliğinden istemciye açılmasını kapatır ve sonunda bir denetim çalıştırır: RLS'i kapalı tablo ya da açıkta kalan kişisel sütun varsa hata verip hiçbir şeyi değiştirmez. Yeni bir betik eklenince 012'yi yeniden çalıştırmak güvenlidir.

## Online oda (oda kodu ile): düellolar ve Yakın Olan Kazanır

Yalnızca web sürümünde, iki oyuncu da Google ile giriş yapmış olmalı. Rastgele eşleşme yok: biri oda kurar, 5 karakterlik kodu (ya da `?oda=KOD` davet bağlantısını) arkadaşına gönderir.

- `src/lib/duel/online.ts`: oyundan bağımsız `OnlineSession` + `OnlineGame` bağdaştırıcısı; düello için `OnlineDuelSession` (yerel düellodaki `DuelSession` arayüzü). Odayı kuran ev sahibidir: oyunun tek doğru kopyasını o tutar, motoru (`reduce`) o işletir ve durumu yayınlar; konuk yalnızca kendi hamlelerini gönderir. Saat farkı ping/pong ile ölçülür. Rakip düşerse oyun durur, 60 sn içinde dönerse kaldığı yerden sürer.
- `src/lib/duel/room.ts`: oda RPC'leri ve Supabase Realtime kanalı `duel:<KOD>` (Broadcast + Presence, özel kanal).
- `src/components/OnlineDuel.tsx`: ortak lobi (4 mod), bekleme odası, bağlantı uyarıları. Düello ekranı yerel düelloyla aynı (`DuelPlay`).
- Yakın Olan Kazanır (oda modu `yakin`): motor `src/lib/quiz/engine.ts`, oturum `src/lib/quiz/online.ts` (`OnlineQuizSession`), ekran `src/components/OnlineQuiz.tsx`. İki oyuncu aynı soruyu aynı anda cevaplar (soru başına 45 sn); rakibin tahmini cevap açılana dek kanala gönderilmez. Sorular yerleşik bankadan seçilir; iki tarafın bankası farklıysa maç başlamaz.
- Rakip Bul (otomatik eşleştirme, tüm modlar): istemci `find_match(mod, sürüm)` RPC'sini 2 sn'de bir çağırır (aynı zamanda canlılık sinyali). Aynı mod + aynı veri/soru sürümünde bekleyen biri varsa sunucu odayı kurar (önce bekleyen ev sahibi olur); oyun bundan sonra oda kodlu oyunla aynıdır. 15 sn sinyal vermeyen kuyruktan düşer; eşleşilen rakip 20 sn'de bağlanmazsa yeniden aranır; 3 dk'da rakip çıkmazsa arama durur. Rastgele Yakın Olan Kazanır maçları 10 soru.
- Futbol X-O-X (oda modu `xox`): oturum `src/lib/xoxOnline.ts` (`OnlineXoxSession`), ekran `src/components/XoxOnline.tsx`. Ev sahibi X, konuk O. Ev sahibi tahtayı kurar ve cevapları değerlendirir; sırası gelen oyuncunun seçtiği kare rakibin ekranında anında görünür, cevabın sonucu iki ekranda aynı anda açılır. Tahtanın cevap listeleri kanala gönderilmez, konuk kendi havuzundan hesaplar. Oda kuran zorluk / hamle süresi (20-30-45 sn) / maç uzunluğunu seçer; rastgele maçlar Orta, 30 sn, 2 galibiyete.

Kurulum (bir kez): Supabase → SQL Editor: `supabase/migrations/002_duel_rooms.sql` dosyasını çalıştır. Oda tablosunu, oda kur/katıl/çık fonksiyonlarını ve Realtime kanalına yalnızca odadaki iki oyuncunun bağlanabilmesini sağlayan kuralları ekler. Ardından `supabase/migrations/003_quiz_rooms.sql` dosyasını çalıştır: oda moduna `yakin` değerini ekler. Son olarak `supabase/migrations/004_matchmaking.sql`: eşleştirme kuyruğu (`match_queue`) ve `find_match` / `cancel_match` fonksiyonları. Online X-O-X için `supabase/migrations/008_xox_rooms.sql`: oda moduna ve eşleştirmeye `xox` değerini ekler. Son olarak `supabase/migrations/014_matchmaking_hardening.sql`: eşleştirmenin sağlamlaştırılmış sürümü (`find_match` ve `cancel_match` yenilenir).
