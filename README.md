# MülkPro — Gayrimenkul CRM

Mobil uyumlu, çevrimdışı öncelikli PWA. Portföy, müşteri, fotoğraf/belge, randevu, arşiv ve ilan yönetimi.

## Geliştirme ve test
Node.js 24 kullanın.
```sh
npm ci
npm run lint
npm test
npm run build
npm start
```
Varsayılan port 3000; `PORT` değişkeniyle değiştirilebilir. Geliştirme: `npm run dev`.
Üretimde HTTPS arkasında çalıştırın ve `MULKPRO_DATA_DIR` (varsayılan .data) dizinini kalıcı özel bir diske bağlayın. VAPID anahtarları ve push abonelikleri bu dizinde saklanır; Git'e yüklenmez. Kendi Google Maps anahtarınızı kullanmak isterseniz `VITE_GOOGLE_MAPS_API_KEY` ayarlayın. Anahtar olmadan yerel koordinat haritası çalışır; kullanıcı isterse OpenStreetMap sokak haritasını açar (görüntüleme için internet gerekir; [kullanım koşulları](https://operations.osmfoundation.org/policies/tiles/)). Ticari yüksek trafik için uygun tile sağlayıcısına geçin.

## Veri ve gizlilik
- Portföyler, müşteriler, belgeler ve fotoğraflar tarayıcının IndexedDB'sinde saklanır. Sunucuya otomatik portföy senkronizasyonu **yoktur**.
- Tam JSON yedeği (v2) orijinal medya ve küçük önizlemeleri içerir; eski v1 yedekleri fotoğrafları içermez. Yedekler kişisel bilgiler içerir, özel ve güvenli yerde saklanmalıdır. Büyük medya arşivlerinde işlem bellek gerektirir.
- PIN arayüz kilididir, veritabanı şifrelemesi değildir. Gerçek çok kullanıcılı/ticari dağıtım için sunucu tarafı kimlik doğrulama, yetkilendirme, veri şifreleme ve yedek politikası gereklidir.
- Web Push isteğe bağlıdır. Sunucuda müşteri adı, açık adres veya randevu notu değil, hatırlatma zamanı ve görev türü bulunur. iPhone kapalı uygulama bildirimi için desteklenen iOS sürümü ve ana ekrana kurulum gerekir.
- Sahibinden otomatik ilan yükleme, gerçek ödeme, bulut veritabanı ve cihazlar arası otomatik paylaşım bu sürümde bağlı değildir. İlan metinleri yerel şablonlardan oluşturulur; haritadan adres otomatik araması Google API anahtarıyla mümkündür.

## Doğrulama
`npm test`: eşleştirme, HTML ve paylaşım güvenliği, arama, fotoğraflı yedek geri yükleme ve ofisler arası çakışma testleri. `tests/mobile_smoke.py`: mobil Chromium arayüzünde sentetik verilerle kayıt ve dışa aktarma. Çalıştırmak için Python Playwright ve Chromium kurulumu, `CHROMIUM_PATH`, `MULKPRO_TEST_URL` ortam değişkenleri. Bu testler gerçek telefonun kamera, GPS donanımı, üretim harita ve push hizmetini doğrulamaz.
