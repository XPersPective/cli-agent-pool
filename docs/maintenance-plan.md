# CLI Agent Pool — Bakım Planı (Tek Gerçek Kaynak)

Bu dosya projenin güncel durumunu ve bekleyen iş kuyruğunu tutar (Project Brain kullanılmaz). Tamamlanan eski sürüm kayıtları Git geçmişinde ve etiketlerde (`v1.0.0`–`v2.42.0`) saklanır; dosya token tasarrufu için yalnızca güncel ve eyleme dönük bilgileri içerir.

## Güncel Durum

- **Yayınlı sürüm:** `v2.44.2` (28 Aralık 2026) — yerel Pool (`127.0.0.1:43127`), Remote PWA (`127.0.0.1:43128`) ve GitHub Pages tanıtım sitesi (`https://xperspective.github.io/cli-agent-pool/`) güncel, varsayılan İngilizce + canlı `EN / TR` iki dilli.
- **Son doğrulama:** `npm test` **359/359** (0 başarısız), `npm run check`, `npm run secrets` (143 dosya, 0 bulgu), `npm audit` (0 açık).
- **Tek kaynak sözleşmeleri:**
  - Mimari & sınırlar: [docs/architecture.md](architecture.md), [docs/agent-api.md](agent-api.md), [docs/errors.md](errors.md), [skills/cli-agent-pool/SKILL.md](../skills/cli-agent-pool/SKILL.md)
  - UI tasarım sistemi: [PRODUCT.md](../PRODUCT.md), [DESIGN.md](../DESIGN.md), [web/tokens.css](../web/tokens.css) (Pool ve Remote tarafından `/tokens.css` olarak paylaşılır)
  - Paylaşılan UI durum/efor/kota/oturum/yerelleştirme mantığı: [web/pool-state.js](../web/pool-state.js), [web/categories.js](../web/categories.js), [web/i18n.js](../web/i18n.js)
- **`v2.44.2`:** `GET /api/quotas` ortak Gemini penceresinde genel `gemini` adı yerine gerçekten ölçülen havuz modellerini yazar; adı düz metinle eşleştiren istemciler Argon'u ortak kotaya saymaz.
- **`v2.44.1`:** `gemini-helium` kotası hep `unknown` görünüyordu; ortak Gemini penceresi yalnız adı yazılı modelleri kapsıyordu. Artık kendi kotası olmayan her Gemini modelini (sonradan çıkacaklar dahil) kapsar; Argon ve kendi kotası bildirilen modeller (`excludeModels`) ayrı kalır (`test/agy-usage.test.js`).
- **`v2.44.0`:** Ana uygulama (**Pool Dashboard `web/`** ve **Remote PWA `remote/public/`**) ile tanıtım sitesi (`site/`) artık **varsayılan İngilizce (`en`) + canlı `EN / TR` iki dilli**. Paylaşılan XSS-güvenli `web/i18n.js` modülü `src/web.js` ve `remote/server.js` üzerinden `/i18n.js` olarak sunulur; kod, prompt, çıktı, model/rota ID ve e-postalar çevrilmeden korunur (`test/i18n.test.js`).
- **`v2.43.0`:** Statik GitHub Pages tanıtım sitesi (`site/` + `.github/workflows/pages.yml` — `Mona Sans` + `IBM Plex Mono`, Koyu/Açık tema, `TR/EN` geçişi, 4 sekmeli etkileşimli konsol önizlemesi, canlı yönlendirme topolojisi, `MODEL_NOT_IN_POOL` test kutusu ve aranabilir 16+ adaptör kataloğu), `scripts/check.js` kapsamına `site/` eklenmesi, gereksiz boş `Microsoft/` klasörünün temizlenmesi ve derin gizlilik/anahtar denetimi.
- **`v2.42.3`:** Birleşik Antigravity oturumunu yalnız CLI'nin kendi OAuth istemcisi yenileyebiliyor; Google Pool'un isteğine `unauthorized_client` diyor ve Pool girişten bir saat sonra hesabı yanlışlıkla "oturum yok" sayıyordu. Artık `agyLogin` bir kez `agy models` çalıştırır (model kullanmaz), CLI oturumu yeniler; yalnız CLI giriş isterse `auth_required` olur.
- **`v2.42.2`:** Antigravity CLI 1.6 birleşik Google girişi oturumu `antigravity-oauth-token-unified` dosyasına ve `gemini:antigravity-unified` Windows kaydına yazıyor; Pool yalnız eski adı aradığı için başarılı giriş "oturum yok" görünüyor ve hesap eklenemiyordu. `src/agy-token.js` iki adı tek yerde tanır, en son yazılan geçerlidir (`test/agy-token.test.js`).
- **Son teslim edilen ana yetenekler (`v2.40.1`–`v2.42.0`):**
  - Sıfır sızıntılı devre dışı bağlantı izolasyonu (kapalı hesap/araç havuz, katalog, gizlenenler, API/MCP/Remote ve `NO_ROUTE` çıktılarından tamamen dışlanır; ayarlar ve üyelikler korunur).
  - Harici API görev başlatma gecikmesi giderildi (`selectLive` önbellekten 0 ms kabul, bilgi amaçlı yerel rotalarda gereksiz alt süreç yok, 5 dk `authCacheTtlMs`, metin/yanıt görevlerinde 2.5 sn `postResultExitMs`).
  - `conversationId` bazlı çok turlu oturum gruplaması (aktif ve tamamlanmış çağrılar için Pool ve Remote `Çağrılar` ekranında), kompakt token-verimli `SKILL.md` ve `API rehberi`.
  - Sabit `conversationId` ile oturum sürekliliği; varsayılan sınırsız görev süresi (`timeoutSeconds: 0`), canlılık takibi, temiz süreç-ağacı iptali, GitHub semver etiketli otomatik güncelleme ve `DESIGN.md` UI standardizasyonu.

## Bekleyen Kuyruk Görevleri

Şu anda bekleyen kuyruk görevi yok.

## Açık Dış / İsteğe Bağlı İzleme Maddeleri

- [ ] Kurulu ancak etkileşimli giriş/doğrulama veya etkin rota bekleyen sağlayıcıların canlı kabulü (Claude Code, ZCode, Qwen, MiniMax, WSL Antigravity): [GitHub #2](https://github.com/XPersPective/cli-agent-pool/issues/2).
- [ ] Gelecek CI bakımında `.github/workflows` içindeki `checkout`, `setup-node` ve `setup-python` eylem sürümlerinin güncellenmesi.

## Kalıcı Kurallar ve Yayın Kapısı

- Bağımsız yerel servis (`127.0.0.1:43127`); resmî CLI oturumu yeniden kullanılır, kimlik bilgisi kopyalanmaz, CLI izinleri atlanmaz, `paid_api` otomatik fallback olarak açılmaz, süreçler shell-free (`runProcess` + `supervisor.py`) çalışır.
- Çalışma verisi (SQLite, config, token, gizli anahtarlar) repo dışında yerel uygulama veri dizininde tutulur; bu dosyaya ham görev/hesap/token yazılmaz.
- Yeni UI değişiklikleri [DESIGN.md](../DESIGN.md) ve [web/tokens.css](../web/tokens.css) sözleşmesine uymalı ve masaüstü (`1440×900`) + mobil (`390×844`) Koyu/Açık temalarda gerçek ekran görüntüsüyle doğrulanmalıdır.
- Yayın akışı: `npm version <x.y.z> --no-git-tag-version` → `npm test`, `npm run check`, `npm run secrets`, `npm audit` → `vX.Y.Z: <özet>` commit + etiket + `git push origin main vX.Y.Z` → `npm run setup` (veya `node bin/pool.js install`).
