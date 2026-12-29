# CLI Agent Pool — Tek Gerçek Kaynak (Anayasa ve Proje Durumu)

> **Çalışma Anayasası (Tüm Ajanlar İçin Zorunlu):**
> Bu dosya projenin tek yaşayan durum, mimari özet ve iş kuyruğu belgesidir (Project Brain kullanılmaz; ikinci bir durum/plan/inceleme dosyası oluşturulmaz).
> 1. Yeni bir görev geldiğinde **3. Yapılacaklar** bölümüne eklenir (kapsamlı kod incelemesi istenirse o da önce buraya yazılır).
> 2. Görev tamamlandığında işaretlenir; mimariyi, modül sınırlarını, güvenliği veya davranışı etkiliyorsa **1. Mevcut Durum** güncellenir.
> 3. Tamamlanan `[x]` maddeler **3. Yapılacaklar** listesinden temizlenir — böylece dosya asla şişmez; tarihçe Git geçmişi ve etiketlerde saklanır.

---

## 1. Mevcut Durum

- **Güncel sürüm:** `v2.47.0` (30 Aralık 2026) · Node `>=24.7.0`, yalnızca 2 çalışma zamanı bağımlılığı (`@modelcontextprotocol/sdk`, `zod`), frontend build adımı yok.
- **Bağımsız yerel kontrol düzlemi:**
  - **Pool servisi (`127.0.0.1:43127`):** `src/server.js` (tek `poolTools` tablosu ile HTTP `/api/*`, `/mcp`, `/manage`, `/ui`), `src/http-api.js`, `src/rpc.js` (24 ajan aracının tamamıyla eşit), `src/pool.js`, `src/routing.js`, `src/catalog.js`, `src/store.js` (`node:sqlite` WAL + tek-yazıcı kilidi), `src/config.js` (atomik kayıt + revizyon kontrolü), `src/process.js` + `src/supervisor.py` (shell-free süreç ağacı + izinli ortam değişkenleri).
  - **Adaptör ve kota katmanı:** `src/adapters.js` yürütme/kota çekirdeği + ayrıştırılmış `src/adapters/specs.js` (adaptör tanımları, keşif, giriş komutları, ZCode/Qwen doğrulama), `src/adapters/diagnostics.js` (olay/hata/oturum ayrıştırma) ve `src/adapters/catalog-merge.js` (katalog birleştirme ve filtre göçü); `src/quotas.js` (gömülü OAuth sırrı yok — süresi dolan Antigravity oturumları resmî `agy` CLI'a devredilir), `src/profiles.js`, `src/agy-token.js`, `src/zcode-plan.js`, `src/daemon.js` (Windows + POSIX çapraz platform `resolveRuntimeRoot` + `installReleaseTag` SHA-256 tarball bütünlük doğrulaması).
  - **Remote PWA (`remote/`, varsayılan `127.0.0.1:43128`, Tailscale açık tercihle):** `remote/server.js` + ayrıştırılmış `remote/tailscale.js`, `remote/http-utils.js`, `remote/pool-projection.js`, `remote/turn-journal.js` (kesinti sonrası tek görev kurtarma), `remote/store.js` (`node:sqlite` WAL `remote.sqlite` + sohbet-bazlı O(1) artımlı yazım + eski `remote-state.json` otomatik göçü), `remote/public/chat-drafts.js`, `remote/public/send-policy.js`, `remote/public/theme-init.js`, `remote/public/redeem.js`.
  - **Tek Merkezli İnteraktif UI Bileşen & Tema Kataloğu (Pool + Remote tek çatı):** `web/tokens.css` (temel tasarım belirteçleri ve katman sırası `@layer reset, tokens, base, layout, components, utilities`, `DESIGN.md` + `.impeccable/design.json` ile senkron) + `web/ui-catalog.css` & `web/ui-catalog.js` (kartla tutarlı açılır menü / `<select>` / `<option>` yüzeyleri, 5 WCAG AA+ renk paleti: `studio` / `sage` / `carbon` / `ocean` / `graphite`, 4 yazı tipi, 3 yazı ölçeği, 3 düğme stili, 3 filtre çip stili [varsayılan `subtle` köşeli], 5 model kart varyasyonu: `detailed` / `compact` / `mini` [minimal `↻` kota yenilenme zamanıyla] / `ultra` / `row`, 4 yerleşim varyasyonu: `standard` / `focused` / `split` / `topsearch`; ana sayfadan anlık kart/yerleşim seçicileri, panel başlığında üst arama çubuğu, global kilitleme yapmayan kart-bazlı yeşil/kırmızı test rozetleri, tek satırlık kompakt Ayarlar güncelleme çubuğu, tek-araç seçiminde kapanmayan hesap paneli ve Ayarlar'da aktif seçimleri gösteren/sıfırlayan interaktif UI Bileşen Kataloğu), `web/view-focus.js`, `web/pool-state.js`, `web/categories.js`, `web/i18n.js` (varsayılan `en` + canlı `EN/TR`, kullanıcı içeriğini çeviriden korur).
  - **Ajan skill sözleşmesi ve CI:** `skills/cli-agent-pool/SKILL.md` ve `skills/cli-agent-pool/references/operations.md` canlı sunucu şemalarıyla testle (`test/skill-contract.test.js`) hizalı; `.github/workflows/ci.yml` `ubuntu-latest`, `windows-latest` ve `macos-latest` üzerinde doğrulama çalıştırır; `npm run setup` ile Skills Manager üzerinden tüm kurulu ajanlara dağıtılır.
  - **Derin teknik referanslar:** [architecture.md](architecture.md), [agent-api.md](agent-api.md), [errors.md](errors.md), [director-tasks.md](director-tasks.md), [PRODUCT.md](../PRODUCT.md), [DESIGN.md](../DESIGN.md).
- **Güvenlik ve faturalandırma duvarları:**
  - `MODEL_NOT_IN_POOL` + `freeOnly` + açık `paid_api` zorunluluğu (ücretsiz rotada elle seçilen ücretli model dahi reddedilir; otomatik ücretli fallback yok).
  - Resmî CLI oturumları yerinde kullanılır, kimlik bilgisi kopyalanmaz; `scripts/secrets.js` (`GOCSPX-` dahil) her commit/yayında çalışır.
  - HTTP gövde boyut sınırları etkin: Pool `/api/*` ve `/mcp` `16 MiB`, `/manage` ve `/ui` `4 MiB`; Remote varsayılan `2 MiB`, sohbet gönderimi `/r/chats/:id/send` `24 MiB` (`413 REQUEST_TOO_LARGE`).
  - Remote CSP tüm sayfalarda katı `script-src 'self'` uygular (`'unsafe-inline'` script yok); Pool ve Remote'ta `innerHTML` yasak.
  - Self-update tarball kurulumu `expectedSha256` / `x-checksum-sha256` doğrulamasından geçmeden `npm install` başlatmaz (`UPDATE_INTEGRITY_FAILED`).
- **Son doğrulama (`v2.47.0`):** `npm test`, `npm run check`, `npm run secrets`, `npm audit` (0 açık) ve tam tarayıcı/erişilebilirlik doğrulamaları (5 palet ve tüm varyasyonlarda 0 `axe-core` ihlali) güncel.

---

## 2. Hedef ve Misyon

**Misyon:** Tek bir makinedeki tüm resmî AI CLI'larını (Antigravity, Codex, Claude Code, OpenCode, ZCode, Qwen, Kimi, MiniMax, MiMo, Qoder, Ollama, LM Studio, özel CLI/API) kimlik bilgisi kopyalamadan, güvenlik/izin/ücret sınırlarını koruyarak **tek bir güvenilir yerel kontrol düzlemi**, **yüksek verimli ajan arayüzü (`HTTP/MCP/CLI/RPC/Skill`)** ve **masaüstü/mobil Remote eşlikçisi** altında birleştirmek.

**Hedef Mimari İlkeler:**
- **Sıfır sürpriz güvenlik ve maliyet:** Fail-closed havuz duvarı, açık `paid_api` onayı, shell-free süreç yönetimi, bounded bellek/HTTP sınırları, sızdırmaz gizli anahtar yönetimi, doğrulanmış güncelleme bütünlüğü.
- **Modüler, şişmeyen kod tabanı:** Tek sorumluluklu küçük ES modülleri; Pool ve Remote arasında kopyalanmamış tek kaynaklı durum/sunum/tasarım sistemi; ölü kod ve ikili gerçeklik barındırmama.
- **Tek merkezden yönetilen UI Element & Tema Kataloğu:** Mevcut arayüz kimliğini koruyarak tüm UI öğelerini (açılır menü arka planları, düğmeler, durum/kota rozetleri, diyaloglar, model kart ve yerleşim varyasyonları, renk paletleri) tek merkezli ortak katalogdan yönetmek; yapılan tek bir değişikliğin hem Pool hem Remote yüzeyine anında ve WCAG AA+ uyumlu yansımasını garanti etmek.

---

## 3. Yapılacaklar

- [ ] **OpenCode 2.x canlı doğrulama & sağlayıcı modülleri:** Makinede resmî OpenCode 2.x CLI kurulduğunda yürütme bayraklarını canlı doğrulayarak `UNSUPPORTED_VERSION` korumasını kontrollü şekilde aç; `src/adapters.js` içindeki kalan sağlayıcı çalıştırıcılarını alt modüllere ayır.
- [ ] **Kalan frontend orkestratör ayrıştırması:** `web/app.js` ve `remote/public/app.js` içindeki büyük görünüm/render bloklarını kademeli olarak daha küçük ES modüllerine böl.
- [ ] **Dış donanım & canlı sağlayıcı kabulü:** Fiziksel telefonda Tailscale/HTTPS akışını ve [GitHub #2](https://github.com/XPersPective/cli-agent-pool/issues/2) canlı sağlayıcı kabul matrisini doğrula.
