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

## Sonraki çalışma

Arayüz çalışmasına dönüldüğünde önce kullanıcı akışını ve kabul ölçütlerini netleştirin. Tasarım önerisi onaylanmadı. Mevcut bileşenleri [mimari sözleşme](architecture.md) ve [ortak tema değişkenleri](../web/tokens.css) ile birlikte inceleyin.

| İşler | Kabul ölçütü |
|---|---|
| U01, U02, U03 | İngilizce eylemler tutarlı olsun. İlk açılış yeniden bağlanma bildirimi üretmesin. Boş havuzda gönderim kapansın ve uygun eylem gösterilsin. |
| U04, U06, U07, U08, U09 | Mobilde hesap ayırt edilsin, ilk model görülsün. İki temada kontrastı, liste ve sekme rollerini, yenileme sonrası odağı sınayın. |
| D02, D04, D05, D06 | Kota kartı plan ve durumu birer kez göstersin. Boş arama açıklansın. Efor seçiminde odak korunsun. QR alanının erişilebilir adı doğrulansın. |
| D07, D08, D09, D10 | Çalışan serviste Başlat sunulmasın. Hatalı ayarlar alan düzeyinde işaretlensin. Ortak yazı ailesi ve boyutu tüm bileşenlere ulaşsın. Bağlantı ayarları önceliklendirilsin. |
| S01, S02, S03, S04 | Tanıtım sitesinde mobil bağlantı adı, komutların klavyeyle erişimi, depolamasız kullanım ve temiz klasörden kurulum sınansın. |
