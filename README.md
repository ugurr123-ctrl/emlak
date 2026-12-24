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
- Portföyler, müşteriler, belgeler ve fotoğraflar tarayıcının IndexedDB'sinde saklanır. Yerel modda sunucuya senkronizasyon yoktur; bulut modunda oturum açılan hesapla eşitlenir.
- Tam JSON yedeği (v2) orijinal medya ve küçük önizlemeleri içerir; eski v1 yedekleri fotoğrafları içermez. Yedekler kişisel bilgiler içerir, özel ve güvenli yerde saklanmalıdır. Büyük medya arşivlerinde işlem bellek gerektirir.
- PIN arayüz kilididir ve cihazdaki IndexedDB verilerini şifrelemez. Bulut modunda ayrı hesap, sunucu erişim kontrolü ve sunucu arşivi şifrelemesi kullanılır; ticari ekip yönetimi ve resmi gizlilik politikası ayrıca gereklidir.
- Web Push isteğe bağlıdır. Sunucuda müşteri adı, açık adres veya randevu notu değil, hatırlatma zamanı ve görev türü bulunur. iPhone kapalı uygulama bildirimi için desteklenen iOS sürümü ve ana ekrana kurulum gerekir.
- Sahibinden otomatik ilan yükleme ve gerçek ödeme bu sürümde bağlı değildir. Bulut veritabanı isteğe bağlıdır; aşağıdaki kurulumla eşitleme açılır. İlan metinleri yerel şablonlardan oluşturulur; haritadan adres otomatik araması Google API anahtarıyla mümkündür.

## Doğrulama
`npm test`: eşleştirme, HTML ve paylaşım güvenliği, arama, fotoğraflı yedek geri yükleme ve ofisler arası çakışma testleri. `tests/mobile_smoke.py`: mobil Chromium arayüzünde sentetik verilerle kayıt ve dışa aktarma. Çalıştırmak için Python Playwright ve Chromium kurulumu, `CHROMIUM_PATH`, `MULKPRO_TEST_URL` ortam değişkenleri. Bu testler gerçek telefonun kamera, GPS donanımı, üretim harita ve push hizmetini doğrulamaz.

## Bulut çalışma modu (Keyubu / Docker)
- Node 24, SQLite WAL, sunucuya özel kalıcı volume, port 38122 yalnızca loopback.
- Üretim: geçerli TLS sertifikalı HTTPS reverse proxy zorunludur. Önce mevcut 80/443 servislerini kontrol edin; diğer uygulamaların proxy yapılandırmasını değiştirmeden yalnızca MülkPro hostu ekleyin.
- `MULKPRO_ORIGIN=https://sizin-alan-adiniz`, `MULKPRO_SETUP_TOKEN=$(openssl rand -hex 32)` değerlerini sunucuda özel .env dosyasına kaydedin (chmod 600); gerçek .env ve veritabanını GitHub'a eklemeyin.
- `docker compose -p mulkpro up -d --build`, `docker compose -p mulkpro ps`. Sağlık kontrolü: `curl http://127.0.0.1:38122/api/cloud/status`.
- İlk kullanıcı tek kullanımlık kurulum koduyla kendi e-posta ve en az 12 karakterli şifresini oluşturur. Davetler tek kullanımlı ve 24 saat geçerli; davet edilen hesap ayrı çalışma alanına sahiptir, ortak ofis üyeliği henüz yoktur.
- Scrypt ile tuzlu şifre özeti, HttpOnly/SameSite cookie, oturum iptali, istek kaynağı doğrulaması, giriş deneme sınırı, hesap bazlı yalıtım. Portföy/müşteri veri arşivi ve medya AES-256-GCM ile şifreli; şifreleme anahtarı `/data/crm/workspace.key` içinde ve ayrı korunmalıdır. Hesap e-postası/oturum meta verisi SQLite'da tutulur.
- Medya içeriği SHA-256 ile doğrulanır ve ayrı yüklenir; hesap başına 5 GB, tek medya başına 128 MB, metaveri isteği 16 MB. Sunucudaki son üç önceki sürüm saklanır; farklı cihazlarda eş zamanlı değişiklikte veri sessizce ezilmez, kullanıcıya çakışma mesajı gösterilir. Çakışmada yerel yedek alıp sunucu sürümünü seçebilir.
- Cihazlar arası normal eşitleme ve ilk girişte indirme desteklenir; uygulama açıkken diğer cihaz güncellemeleri yaklaşık 15 saniyede kontrol edilir. Ağ yoksa yerel IndexedDB kullanılır. Eski hesap dışı PWA verisini önce JSON yedekle, yeni hesapta yedekten yükle; otomatik veri taşıma yok.
- Hesap ve medya silme politikası, otomatik bakım ve ticari ölçekte çok kullanıcılı ekip rolleri yayımdan önce planlanmalıdır. Medya önceki sürümler için tutulur; kota dolarsa yönetici bakımı gerekir. Sunucu volume'u ve şifreleme anahtarı birlikte, güvenli ayrı yerde yedeklenmelidir.

## Ortak ofis / ekip

Bulut modunda üst çubuktaki **Ofis / Ekip** alanı her hesap için kullanılabilir. Kendi alanınızın yönetici ekranında çalışan e-postasını girerek 24 saatlik tek kullanımlık davet oluşturun. Bu davet kendi çalışma alanınızdaki tüm ofis birimlerine, portföy/müşteri kayıtlarına, medyaya ve randevulara okuma/düzenleme yetkisi verir. Kodu yalnızca ilgili kişinin özel iletişim kanalından iletin; sistem e-posta göndermez. Yeni çalışan davet koduyla kendi hesabını açabilir, mevcut hesap sahibi ise kodu kendi alanındaki “Başka ofise katıl” bölümünde kullanabilir. Kişisel alan ve ortak ofis farklı veri kapsamlarıdır. Yönetici dilediği zaman bekleyen daveti iptal edebilir veya çalışanı kaldırabilir. Çalışanlar yönetici ayarlarını, üyelikleri ve kalıcı portföy/müşteri silmeyi değiştiremez; sunucu bu sınırları doğrular. Yönetici PIN hash'i çalışanlara aktarılmaz. Ortak ofis çalışanları için arka plan push devre dışıdır; yönetici ve kişisel alan bildirimleri korunur.

Ofis erişimi sunucuda her veri/medya isteğinde doğrulanır. Çalışanların ortak ofisi çevrimdışı açması engellenir ve açık ekranın üyeliği yaklaşık 10 saniyede bir yeniden kontrol edilir. Yetki kaldırıldığında bu sunucudan yeni okuma/yazma işlemleri hemen engellenir. Ancak daha önce cihaza indirilen tarayıcı kayıtları veya dış kopyalar, ekran görüntüleri ve çalışan tarafından kopyalanan veriler uzaktan silinemez. Güvenilmeyen veya ortak cihazlarda ofis verisi açmayın. Mevcut kişisel hesap ve şifreli kayıt biçimi aynı kalır; yalnızca iki yeni SQLite tablosu `CREATE TABLE IF NOT EXISTS` ile eklenir.

`tests/cloud_office_api.py`: sentetik verilerle eski ayrı hesap daveti, yeni ortak ofis daveti, e-posta eşleşmesi, personel yönetici yetki denetimi, PIN/hash koruması, sürüm çakışması, mevcut hesapla katılım ve erişim iptalini doğrular. `tests/cloud_office_mobile.py`: ayrı Chromium cihazlarında gerçek ekranlar üzerinden portföy/fotoğraf eşitlemesi, çalışan daveti, müşteri ekleme ve erişim iptalini test eder. Her iki test için yeni boş `MULKPRO_DATA_DIR`, localhost `MULKPRO_TEST_URL`, `MULKPRO_SETUP_TOKEN`, `MULKPRO_CLOUD=1`, `MULKPRO_TEST_HTTP=1`, eşleşen `MULKPRO_ORIGIN` gerekir; üretim verisinde çalıştırılmamalıdır.

## iPhone TestFlight adayı (1.0 / 1)

Bundle ID com.ugurbilgin.mulkpro, cihaz adı MülkPro, minimum iOS 15. Capacitor arayüzün tamamını cihazda barındırır; uzak web sayfası yükleyen bir kabuk değildir. MulkProCRMPlugin yalnızca mevcut HTTPS CRM kökeninde izinli API yollarına istek yapar, farklı sunucu/yönlendirme kabul etmez. Sunucunun güvenli oturum çerezi iOS Keychain'de tutulur, JavaScript'e çerez veya şifre geri gönderilmez. Sunucu mevcut hesap/çalışan rolü/veri eşitlemesiyle uyumludur; sunucu kodu değiştirilmemiştir.

Konum kullanıcının butona dokunmasıyla yerel GPS üzerinden alınır; sürekli/arka plan konum izleme yoktur. Kamera ve fotoğraf seçimi iOS sistem seçicisini kullanır. PDF/CSV/XLS/ZIP/JSON ve belgeler geçici özel önbellekten iOS paylaşım menüsüne sunulur; işlem bitince geçici dosyalar temizlenir. İzin verilirse randevuların ilk 60'ı yerel iOS bildirimlerine planlanır; uygulama kapalıyken OS tarafından gösterilmesi için tasarlanmıştır, uzaktan APNs push değildir. Ortak ofis çalışanı bildirimleri yetki iptalinden sonra eski kayıtları göstermemek için devre dışıdır. Arşiv eşitlemesi sunucuya erişimle çalışır; dışarı alınmış kopyalar uzaktan silinemez.

npm ci, npm run lint, npm test, npm run build ve npx cap sync ios kaynak adayının yerel kontrolleridir. tests/native_ios.test.ts rota izinleri, başlık filtreleme, ikili medya bütünlüğü, SHA-256 ve randevu planlamasını doğrular. Linux'ta Xcode ve gerçek iPhone olmadığından imzalı arşiv, Keychain çerez akışı, gerçek kamera/GPS, paylaşım menüsü, bildirim teslimi fiziksel iPhone TestFlight testinde ayrıca doğrulanmalıdır. Büyük medya için web-native base64 aktarımı bellek kullanır; çok büyük dosyalar fiziksel cihazda ayrıca denenmelidir.

codemagic.yaml yalnızca manuel TestFlight yüklemesi için hazırlanmıştır; 30 dk üst süresi, party-box Apple entegrasyonu, App Store dağıtım profili gerekir. Apple dış test/inceleme/yayın gönderimi otomatik değildir. İlk build numarası 1; sonraki derlemelerde artırılmalıdır.

TestFlight sonrası halka açık App Store yayını öncesi gerçek veri toplama açıklamaları, destek/gizlilik politikası ve uygulama içinden hesap silme akışı tamamlanıp doğrulanmalıdır. Sunucu e-posta, hesap/üye kimliği ve kullanıcının yüklediği CRM verisi/medyayı sakladığından 'veri toplanmıyor' beyanı uygun değildir. Şifreli HTTPS ve cihaz Keychain'i kullanılır; özel şifreleme algoritması yazılmamıştır. Apple ihracat uygunluğu ayrıca doğru biçimde beyan edilmelidir.

## Fotoğraf yönetimi (Build 2 adayı)

- Hızlı ve detaylı portföy girişlerinde seri kamera: kamera yalnızca kullanıcı düğmeye bastığında açılır; çekim başına tek fotoğraf ve özgün çekim karesi kaydedilir; Bitir veya çıkış yayın akışını durdurur. Kamera izni/desteği yoksa mevcut tekli yerel kamera seçicisi ve galeri kullanılabilir.
- Portföy > Fotoğraflar: bütün orijinalleri oda klasörleriyle ZIP olarak indir, seçilen fotoğrafları indir veya onay ekranından sil. Silme kaydı ve fotoğraf verisi IndexedDB'de tek işlemde güncellenir; başka portföyün medyası, video ve belgeler silinmez. Kapak otomatik değiştirilir.
- ZIP dosyaları gerçek dosya türünü korur. 200 MiB üzerinde mobil bellek güvenliği için daha küçük seçim gerekir, eksik fotoğrafla sessizce ZIP oluşturulmaz. iOS paylaşım sayfasında Dosyalar'a kaydetme seçeneği vardır.
- `tests/photos.test.ts` ve `tests/photo_mobile.py`: sentetik kamera ile aynı akışta seri çekim, ZIP, seçili silme ve iptal, kapak değişimi, yeniden açma ve hızlı kayıt senaryoları. Gerçek iPhone kamera izinleri henüz fiziksel cihazda doğrulanmadı; yeni ücretli derleme yapılmadı.

### Portföy fotoğraflarını iPhone galerisine kaydetme
Fotoğraflar sekmesindeki **Tümünü Galeriye Kaydet** (veya seçim modunda **Seçilenleri Galeriye Kaydet**) yalnızca yerel iOS uygulamasında görünür. iOS Photos ekleme izni kullanıcı işlemi sırasında istenir. Ana fotoğraf dosyaları, sıkıştırılmadan tek tek Photos'a iletilir; galeri okunmaz ve sunucuya yeni bir aktarım yapılmaz. Her görselin kaydedildiği sistem yanıtıyla doğrulanır. Eksik, 32 MB üstü, uygunsuz formatlı veya başarısız fotoğraflar seçili kalır. ZIP ile orijinal dosyaları indirme seçeneği hem web'de hem iOS'ta korunur. CRM'deki fotoğrafları silmek telefon galerisine kaydedilmiş bağımsız kopyaları silmez. Fiziksel iPhone'da izin, HEIC/JPEG/PNG ve galeride görünme testi TestFlight sonrasında yapılmalıdır.

### Kolay fotoğraf düzenleme ve güvenli iptal
Portföy > Fotoğraflar > Fotoğraf Ekle tek amaçlı bir editör açar; fiyat, mülk sahibi ve diğer adımlar görünmez. Çekim düğmeleri en üsttedir, alan değiştirme ve fotoğraf yönetimi aşağıda kalır. Kaydetme / vazgeçme düğmeleri sabit alt eylem alanındadır. Fotoğraf veya video işlenirken çıkış, adım değiştirme ve kaydetme engellenir. Editördeki kaldırma işlemi yalnızca taslak referansını değiştirir; iptal mevcut fotoğrafları korur ve referanssız yeni çekimleri temizler. Fotoğraf düzenlemesi kaydedilirken aynı portföyün güncel diğer alanları korunur, başka cihazdan değişmiş fotoğraf listesi üzerine yazılmaz. Eşitleme kuyruğu portföy ile aynı IndexedDB işleminde güncellenir. Kayıt sonrası yalnızca hiçbir kayıt veya taslakta kullanılmayan ilgili fotoğraf/video dosyaları temizlenir.
Yerel kullanımın bağlantı kesilince tekrar açılması artık tarayıcının bazen yanlış raporladığı navigator.onLine değerine bağlı değildir; yalnızca daha önce sunucu tarafından yerel mod olduğu doğrulanmış ve önbellekte bir bulut hesabı bulunmayan bağımsız yerel kasa otomatik açılır. Ofis üyelerinin çevrimiçi yetki doğrulaması aynen korunur.

### Yeni MülkPro alan adı
Web ve sonraki iOS sürümü için hedef: https://mulkpro.keyubu.link.
Üretimde `MULKPRO_ORIGIN=https://mulkpro.keyubu.link` ve eski TestFlight
kurulumları için `MULKPRO_ORIGIN_ALIASES=https://mulkpro.31-77-112-232.sslip.io`.
Her iki HTTPS adresi de aynı mevcut Docker hizmetine ve aynı kalıcı veritabanına
yönlendirilmelidir; mevcut iOS istemcisi yönlendirmeleri kabul etmediğinden eski
adresi yönlendirmeyin veya kapatmayın. Tarayıcı yerel verileri alan adına
özeldir; taşınmadan önce eşitleme/yedekleme yapılmalı, yeni adreste yeniden
giriş yapılmalıdır. Bu güncelleme TestFlight derlemesini başlatmaz.

### Harita ve ofis davetleri
İlk girişte bir defa cihaz konum izni önerilir; reddeden kullanıcı tüm manuel
işlevlere erişir. Sokak haritası ilk kullanımda açık bir kullanıcı seçimiyle
etkinleştirilir ve cihazda hatırlanır. GPS ve koordinat/harita bağlantısıyla
yer işaretleme, kayıtlı portföy filtreleme ve OSM görüntüleme ayrı çalışır.
Google Maps API anahtarı olmadan uygulama içi adres otomatik tamamlama yoktur;
adres arama bağlantısı harici haritayı açar.
Ofis davetleri altı rakamlı, 24 saat geçerli, e-posta bağlı ve tek kullanımlıktır.
Başarısız kısa kod denemeleri e-posta bazında veritabanında sınırlanır. Önceki
uzun kodlar ve ayrı hesap/ilk kurulum kodları geriye uyumlu kalır.
E-posta taslağı kullanıcının cihazındaki posta uygulamasında açılır; otomatik
SMTP gönderimi yapılandırılmamıştır.

### Fotoğraf çekim stüdyosu
Tekli çekim başarılı kayıt sonrası kapanır; seri çekim açık kalır ve fotoğraf
sayısını yalnızca başarılı yerel kayıttan sonra artırır. Cihaz kamerası /
dosya seçimi alternatif olarak her zaman kullanılabilir. Ön/arka kamera ve
cihaz seçimi, 1–4× dijital yakınlaştırma, 90° döndürme, 4:3/3:4/16:9/1:1
kadraj ve ızgara, desteklenirse kamera ışığı; yatay/dikey uyumlu önizleme.
Kayıt gerçek kamera karesini seçilen kadrajla JPEG 0.95 olarak oluşturur;
galeriden seçilen orijinal dosyalar değişmeden, ayrı küçük önizlemeyle saklanır.
MIME eksikse bilinen fotoğraf uzantısı kullanılabilir; hatalı dosya diğer
geçerli fotoğrafların kaydını engellemez. Kamera izni yalnızca açık kamera
ekranında istenir, kapatıldığında veya sayfa gizlendiğinde akış durur.
Fiziksel iPhone kamera ve galeri davranışı TestFlight'ta ayrıca doğrulanmalıdır.

### Sahibinden ilan hazırlığı
Portföy detayında İlan Oluşturucu > Sahibinden hazırlığı sekmesi, yapılandırılmış
kategori, fiyat, konum, özellik, tapu alanları; düzenlenebilir açıklama/başlık,
zengin metin veya düz metin kopyalama ve orijinal fotoğraf ZIP'i sağlar.
Eksikleri belirtir, girilmeyen özellikleri tahmin etmez; özel müşteri, sahip,
tapu notu, tam adres ve komisyon bilgilerini otomatik kopyalamaz. Resmi API
entegrasyonu ve otomatik yayın yoktur. EİDS ve yayınlama portal üzerinden doğrulanır.

Kamera yakınlaştırma çubuğu yerine 0.5× / 1× / 2× / 3× / 4× kısayolları.
0.5× yalnız tarayıcının açıkça tanımladığı arka ultra geniş kamera veya
doğrulanmış cihaz zoomu aralığı destekliyorsa etkinleşir; yoksa devre
dışıdır. 2–4× dijital kadrajdır; sahte ultra geniş görüntü oluşturulmaz.

Safari/WebKit fotoğraf kaydetmede Blob/File hazırlama hatasına karşı yeni medya
kayıtları IndexedDB'de ArrayBuffer olarak tutulur. Eski Blob kayıtları doğrudan
okunur; ZIP, galeri, bulut eşitleme ve JSON yedeğinde orijinal MIME ve baytlar
yeniden Blob'a dönüştürülür. Depo silinmez veya yeniden oluşturulmaz.

### Team permissions and portfolio attribution (2026-12-24)
- Owner-managed team panel: viewer/editor roles, active and pending invitations, search, display name and optional membership-scoped encrypted JPEG avatar. Existing members and pending invites retain their prior editor access. New invitations default to viewer; owner explicitly selects editor if needed.
- All workspace and media writes check current server role; view-only clients have a separate local cache, a read-only browsing UI, and no upload capability. Role transitions are re-verified in connected sessions. Revocation removes server access but cannot erase previously exported data or screenshots.
- New shared portfolios record the authenticated account that first inserts the record on the server, plus optional employee name at that time. Edits cannot transfer attribution; pre-existing records without authors remain labeled unknown. Cards/list/detail and creator filters display the record author, never public listing text. Profile photos are available only in the owner's team management view.
- Verified with unit, migration and isolated API tests plus two-device mobile browser checks. Physical iPhone camera and native TestFlight build are separate device QA.
