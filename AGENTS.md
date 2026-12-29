# CLI Agent Pool

## Tek Dosya, Tek Gerçek Anayasası

Bu projede tüm yapay zekâ ajanları tek bir yaşayan durum ve iş dosyasıyla çalışır: `docs/maintenance-plan.md`.
- Hiçbir ajan depoda ikinci bir durum, plan, denetim veya inceleme dosyası oluşturmaz.
- `docs/maintenance-plan.md` yalnızca üç ana bölümden oluşur:
  1. **Mevcut Durum** — Canlı sürüm, mimari sınırlar, modül haritası ve doğrulama durumu.
  2. **Hedef ve Misyon** — Ürünün amacı, değişmez kurallar ve hedeflenen mimari.
  3. **Yapılacaklar** — Yalnızca aktif iş kuyruğu.
- Çalışma kuralı: Yeni bir görev verildiğinde önce **Yapılacaklar** bölümüne ekle; görev tamamlandığında işaretle, mimariyi veya davranışı etkiliyorsa **Mevcut Durum** bölümünü güncelle ve ardından tamamlanan işaretli maddeleri **Yapılacaklar** listesinden temizle (dosya asla şişmesin; tarihçe Git geçmişindedir). Kullanıcı isterse kapsamlı kod incelemesi de yine önce **Yapılacaklar**'a yazılarak yürütülür.

## Çekirdek Kurallar

- Değişiklik yapmadan önce `README.md`, `docs/architecture.md` ve `docs/maintenance-plan.md` dosyalarını oku.
- Ürün bağımsızdır; dış host/harness (DeepSeek Harness, Hermes vb.) gerektirmez. Project Brain bağımlılık veya iş akışı olarak kullanılmaz.
- Kurulu resmî CLI oturumlarını yerinde yeniden kullan; kimlik bilgilerini kopyalama.
- Çalışma verileri (SQLite, config, token, gizli anahtarlar) repo dışında yerel uygulama veri dizininde tutulur.
- API faturalandırması yalnızca kullanıcının açıkça `paid_api` olarak yapılandırdığı rotalarda geçerlidir; asla otomatik fallback yapma ve yerel CLI izin kontrollerini devre dışı bırakma.
- Süreçleri shell-free başlat ve muhafazakâr yeniden deneme davranışını koru.
- Önemsiz olmayan her mantık için çalıştırılabilir `node:test` testi yaz. Push öncesi `npm test`, `npm run check`, `npm run secrets` ve `npm audit` çalıştır. Runtime config, hesap kimliği, prompt, görev sonucu, tarayıcı çıktısı veya token commit etme.

## Yayın Akışı

Kullanıcıya görünür her özellik veya düzeltmede `npm version <x.y.z> --no-git-tag-version` ile `package.json` ve `package-lock.json` sürümünü yükselt (panel güncelleme düğmesi kurulu sürüm ile çalışan sürümü karşılaştırır). `vX.Y.Z: <özet>` mesajıyla commit et, `vX.Y.Z` etiketiyle `origin main`'e gönder, ardından `npm run setup` (veya `node bin/pool.js install`) ile makineyi ve Skills Manager dağıtımını güncelle. Mimari değişikliği `docs/maintenance-plan.md` içinde **Mevcut Durum** bölümüne işle.
