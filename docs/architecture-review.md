# CLI Agent Pool 2.44.3 mimari düzeltmeleri

29 Aralık 2026 · Başlangıç sürümü 2.44.2 · Temel revizyon `43f9eb6`

Bu sürüm, ilk denetimdeki 44 işten 24'üne yönelik değişiklik içerir. On yüksek öncelikli bulgunun tamamı bu gruptadır. Aşağıdaki kayıtlar, ilk denetimde kullanılan kimlikleri korur. Kalan 20 iş arayüz ve tanıtım sitesi için ayrı tutuldu. Görsel tasarım kararı alınmadı. 2.45.0 adayının tamamı bu sürüme dahil edilmedi.

## Öncelikli düzeltmeler ve kanıt

| İzleme | Değişiklik | Doğrulama |
|---|---|---|
| R01 | Remote, isteğin anahtarını kabulden önce kaydeder. Görev kimliği, iki mesaj ve oturum aynı dosya değişiminde kalıcı olur. | Yazma kesintisi, yeniden açma ve iki tekrar sonunda bir görev, iki mesaj. Değişmiş içerikle aynı anahtar reddedildi. |
| R01 | Tarayıcı anahtarı kaybolduğunda bekleyen isteğin içeriği karşılaştırılır. Sorgu belirsiz kalırsa işlem korunur. | Görev varsa geri alındı. Görev yoksa açık yeniden gönderim ilk Pool anahtarını kullandı. Çevrimdışı sorguda yeni gönderim olmadı. |
| R02 | Canlı yazma hatasında değişiklik kaydı korunur. Zamanlanmış yeniden denemelerden sonra kapanışta son kayıt denenir. | Geçici yazma hatası ardından diskten yeniden açılan sohbette son durum okundu. |
| R03, R04, R05 | Metin, dosya okuma ve ekler sohbetle birlikte tutulur. Yanıt yalnız gönderilen sürümü ve ekleri temizler. Bekleyen taslak otomatik yenilemeyi engeller. | Sohbet değişimi, yanıt sırasında yeni metin ve ek, metinsiz ekle sürüm değişimi Chromium'da sınandı. |
| R06 | İçerik alanları çeviri dışında tutulur. | Türkçeden İngilizceye geçişte iki mesaj, sohbet başlığı ve özel kategori adı korundu. |
| K01 | Rota açıkça `paid_api` olmadığı sürece ücretli işaretlenen model elle seçilse bile reddedilir. | Sabit hedef ve ücretsiz seçim testlerinde gerçek bir sağlayıcı çağrılmadı. |
| K02, K12 | Canlı okuma önbelleği atlar. Dış yanıtta etkin havuz üyeleriyle kesişmeyen model kapsamı atılır. | Canlı okuyucu çağrısı sayıldı. Özet, canlı pencere ve kullanım listesinde gizli model yok. İç ölçümde kayıt korundu. |
| K03 | Desteklenmediği bilinen OpenCode ana sürümü seçime giremez. | Sahte CLI ve kayıtlı sürüm bilgisi ile denendi. OpenCode 2 desteği eklenmedi. |
| K04, K05, K06 | Kesin beklemeyi daha kısa bir ret kısaltamaz. Not gerçek bitişi izler. Ortak sınır sonradan eklenen ücretsiz modelleri de kapsar. | İki geliş sırası, son eksiz model, filtreleme ve başarılı sahip testi sınandı. |
| K07, K08 | OpenRouter'ın karma CLI ve doğrudan API kimlikleri ayrı eşleşir. Boş Gemini kapsamı genel hesap kotasına dönüşmez. | Benzer adlar, yanlış sağlayıcı, doğrudan API modeli ve Argon örnekleri ayrı sınandı. |
| K09, K10, K11 | Süresi geçen sıfır ölçümü tükenmiş gösterilmez. Pozitif kesir sıfıra çevrilmez. Boş Go ölçümü bilinmeyen değer kalır. | Sıfırlamanın bir saniye öncesi, tam anı ve sonrası ile %0,4 ve boş alan denendi. |
| U05, D03 | Bilinen kota filtresi gerçek bir ölçüm ister. Pool ve Remote %20 ve %50 eşiklerini ortak işlevden alır. | Bilgi amaçlı kayıtlar, eşik altı değerler ve sınıra yuvarlama kontrol edildi. |
| C01 | Standart girdideki RPC listesine görev arama ve takip çağrıları eklendi. | İki çağrı ismi de ayrıştırıcı tarafından kabul edildi. |
| C02 | Başarısız sürüm denetimi güncel görünmez. Son başarılı denetim zamanı ayrı tutulur. | Başarılı sorgu ardından bağlantı kesintisi, HTTP 429 ve boş etiket listesi sınandı. |
| C03 | İlk açılış yalnız yereldir. Port ve durdurma tercihi saklanır. Bir dizinde tek Remote yazıcısı çalışır. | Geçici profilde gerçek CLI açma ve durdurma, çakışan kilit, gecikmeli kapanış, eski sürüm ve sahte ağ algılayıcı sınandı. |
| D01 | Riskli onayda ilk odak vazgeçme eylemine gider. | 390×844 ve 1440×900 boyutlarında açık ve koyu temalarda art arda iki Enter geçmiş silme isteği üretmedi. |

## Tekrar çalıştırma

Depo kökünde aşağıdaki komutla odaklı kontroller çalışır. Genel test ve yayın kapısının sonucu [bakım planında](maintenance-plan.md) tutulur.

```powershell
node --test --test-concurrency=1 test/architecture-recovery.test.js test/remote-turns.test.js test/remote-endpoint.test.js test/opencode-free-quota.test.js
```

Tarayıcı denemeleri ağ istekleri taklit edilen yalıtılmış Chromium oturumlarında yapıldı. D01 için her iki ekran genişliğinde çağrı geçmişini açıp temizleme düğmesinde Enter'a iki kez basın. İsteğin gönderilmediğini ve pencerenin kapandığını doğrulayın. R03–R06 için bir sohbette metin ve dosya bırakıp diğerine geçin. Geri dönün, gönderim yanıtını geciktirin ve yeni bir ek seçin. Sonraki metnin ve ekin korunduğunu doğrulayın. Yalnız ek kalınca sürüm yenilemesi başlatın. İçeriği arayüz metniyle aynı bir mesajda dili değiştirin ve özgün metni karşılaştırın.

Gerçek ücretli API, fiziksel telefon ve dış ağ üzerinden Tailscale sınanmadı. Taslaklar sekme belleğindedir. Sekmeyi kapatmak veya elle yenilemek gönderilmemiş içeriği siler. Sunucunun gönderim kurtarması, önceden tek taraflı kaydedilmiş eski sohbetlere geriye dönük onarım uygulamaz.

## 2.44.4 kullanılabilirlik, site ve skill tamamlaması

İlk denetimdeki kalan 20 arayüz ve tanıtım sitesi bulgusunun tamamı (`U01–U04`, `U06–U09`, `D02`, `D04–D10`, `S01–S04`) ile ajan skill/RPC sözleşme açıkları `v2.44.4` sürümünde kapatıldı. Böylece ilk denetimdeki **44/44** bulgu doğrulanan testlerle tamamlandı.

| İzleme | Değişiklik | Doğrulama |
|---|---|---|
| U01, U02, U03 | Eksik İngilizce çeviriler ve zaman/sürüm kalıpları `web/i18n.js`'ye eklendi. İlk açılış "Bağlantı geri geldi" bildirimi yalnızca gerçek kopma sonrasıyla sınırlandı. Remote, `poolsLoaded` ve `modelsLoaded` ayrımıyla boş veya yüklenemeyen havuzda gönderimi kapatır. | `test/i18n.test.js`, `test/remote-usability.test.js`, `audit/ui-acceptance.mjs` (U03) |
| U04, U06, U07, U08, U09 | Mobilde hesap adı okunur satıra alındı; açık/koyu kontrast belirteçleri `web/tokens.css`, `DESIGN.md` ve `.impeccable/design.json` içinde eşitlendi; sekme/liste ARIA rolleri ve klavye ok navigasyonu düzeltildi; yenilemede odak `viewKey` ile korunuyor; mobilde ikincil filtreler açılır düğmeye alındı. | `test/design-system.test.js`, `test/panel-usability.test.js`, `audit/ui-acceptance.mjs` (51/51 axe taraması, 0 ihlal) |
| D02, D04–D10 | Remote kota kartında penceresiz plan/durum çakışması giderildi; boş model araması açıklandı; efor seçiminde odak korunuyor; QR erişilebilir adı düzeltildi; çalışan serviste Başlat devre dışı/gizli; sağlayıcı ayarları alan düzeyinde `aria-invalid` ile işaretleniyor; paylaşılan tipografi rolleri `rem` tabanlı ölçekleniyor; ayarlar `Bu cihaz` / `Havuz yönetimi` olarak gruplandı. | `audit/ui-acceptance.mjs` (16/16), `test/panel-usability.test.js` |
| S01–S04 | Tanıtım sitesinde mobil GitHub bağlantısına iki dilli erişilebilir ad eklendi, uzun komutlar satır sarıyor, `localStorage` engellendiğinde bellek içi varsayılanlarla çalışıyor ve hızlı kurulum temiz dizinden hata-durdurmalı ilerliyor. | `test/site-usability.test.js` |
| Skill & RPC | `skills/cli-agent-pool/SKILL.md` ve `web/index.html` takip mesajı sözleşmesine zorunlu `clientLabel`/`submitterDescription` alanları eklendi, `task ID --cancel` / `task --key` ile sahip-özel `stop` ayrıldı, `operations.md` içindeki `idleTimeoutSeconds:0..86400` düzeltildi ve `src/rpc.js` tüm `poolTools` araçlarını kapsayacak şekilde eşitlendi. | `test/skill-contract.test.js`, `test/rpc.test.js` |

### Sonraki döngü (Bağımsız denetim özeti)

Bağımsız mimari denetim sonucunda uygulamanın Windows yerel kontrol düzlemi + ajan arayüzü misyonunu güvenilir biçimde yerine getirdiği doğrulandı. Sonraki olgunlaştırma döngüsünün öncelikleri: HTTP/Remote gövde boyut sınırları ve CSP sertleştirmesi, `src/adapters.js` modülerleştirmesi + OpenCode 2.x desteği, `web/app.js` ile `remote/public/app.js` dosyalarının ES modüllerine bölünmesi ve kullanıcının seçeceği yeni arayüz düzeninin (`audit/arayuz-alternatifleri.html`) uygulanması.
