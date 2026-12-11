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
