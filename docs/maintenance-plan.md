# CLI Agent Pool — Bakım Planı (Tek Gerçek Kaynak)

Bu dosya projenin güncel durumunu ve bekleyen iş kuyruğunu tutar (Project Brain kullanılmaz). Tamamlanan eski sürüm kayıtları Git geçmişinde ve etiketlerde (`v1.0.0`–`v2.41.3`) saklanır; dosya token tasarrufu için yalnızca güncel ve eyleme dönük bilgileri içerir.

## Güncel Durum

- **Yayınlı sürüm:** `v2.41.3` (`cd5ed9a`, 14 Aralık 2026) — yerel Pool (`127.0.0.1:43127`) ve Remote PWA (`127.0.0.1:43128`) güncel ve sağlıklı.
- **Son doğrulama:** `npm test` **339/339** (0 başarısız, 0 atlanan), `npm run check`, `npm run secrets`, `npm audit` (0 açık), `impeccable detect --json --changed` (`[]` — 0 bulgu).
- **Tek kaynak sözleşmeleri:**
  - Mimari & sınırlar: [docs/architecture.md](architecture.md), [docs/agent-api.md](agent-api.md), [docs/errors.md](errors.md)
  - UI tasarım sistemi: [PRODUCT.md](../PRODUCT.md), [DESIGN.md](../DESIGN.md), [web/tokens.css](../web/tokens.css) (Pool ve Remote tarafından `/tokens.css` olarak paylaşılır)
  - Paylaşılan UI durum/efor/kota mantığı: [web/pool-state.js](../web/pool-state.js), [web/categories.js](../web/categories.js)
- **Son teslim edilen ana yetenekler (`v2.40.1`–`v2.41.3`):**
  - Sabit `conversationId` ile oturum sürekliliği; varsayılan sınırsız görev süresi (`timeoutSeconds: 0`), canlılık takibi ve temiz süreç-ağacı iptali.
  - Yalnız GitHub semver etiketlerine (`vX.Y.Z`) dayalı otomatik / tek tıkla güncelleme ve kilit-güvenli yeniden başlatma.
  - Pool-only yetki duvarı, `scope: "model"` kota doğruluğu, 8 düzeyli efor sıralaması (`none..ultra`), kullanılmayan web aktarımı yüzeyinin tam temizliği ve `DESIGN.md` + `web/tokens.css` UI standardizasyonu.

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
