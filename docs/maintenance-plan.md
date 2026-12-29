# CLI Agent Pool — Tek Gerçek Kaynak (Anayasa ve Proje Durumu)

> **Çalışma Anayasası (Tüm Ajanlar İçin Zorunlu):**
> Bu dosya projenin tek yaşayan durum, mimari özet ve iş kuyruğu belgesidir (Project Brain kullanılmaz; ikinci bir durum/plan/inceleme dosyası oluşturulmaz).
> 1. Yeni bir görev geldiğinde **3. Yapılacaklar** bölümüne eklenir (kapsamlı kod incelemesi istenirse o da önce buraya yazılır).
> 2. Görev tamamlandığında işaretlenir; mimariyi, modül sınırlarını, güvenliği veya davranışı etkiliyorsa **1. Mevcut Durum** güncellenir.
> 3. Tamamlanan `[x]` maddeler **3. Yapılacaklar** listesinden temizlenir — böylece dosya asla şişmez; tarihçe Git geçmişi ve etiketlerde saklanır.

---

## 1. Mevcut Durum

- **Güncel sürüm:** `v2.45.0` (29 Aralık 2026) · Node `>=24.7.0`, yalnızca 2 çalışma zamanı bağımlılığı (`@modelcontextprotocol/sdk`, `zod`), frontend build adımı yok.
- **Bağımsız yerel kontrol düzlemi:**
  - **Pool servisi (`127.0.0.1:43127`):** `src/server.js` (tek `poolTools` tablosu ile HTTP `/api/*`, `/mcp`, `/manage`, `/ui`), `src/http-api.js`, `src/rpc.js` (24 ajan aracının tamamıyla eşit), `src/pool.js`, `src/routing.js`, `src/catalog.js`, `src/store.js` (`node:sqlite` WAL + tek-yazıcı kilidi), `src/config.js` (atomik kayıt + revizyon kontrolü), `src/process.js` + `src/supervisor.py` (shell-free süreç ağacı + izinli ortam değişkenleri).
  - **Adaptör ve kota katmanı:** `src/adapters.js` çekirdeği + ayrıştırılmış `src/adapters/diagnostics.js` (olay/hata/oturum ayrıştırma) ve `src/adapters/catalog-merge.js` (katalog birleştirme ve filtre göçü); `src/quotas.js` (gömülü OAuth sırrı yok — süresi dolan Antigravity oturumları resmî `agy` CLI'a devredilir), `src/profiles.js`, `src/agy-token.js`, `src/zcode-plan.js`, `src/daemon.js` (Windows + POSIX çapraz platform `resolveRuntimeRoot`).
  - **Remote PWA (`remote/`, varsayılan `127.0.0.1:43128`, Tailscale açık tercihle):** `remote/server.js` + ayrıştırılmış `remote/tailscale.js`, `remote/http-utils.js`, `remote/pool-projection.js`, `remote/turn-journal.js` (kesinti sonrası tek görev kurtarma), `remote/store.js`, `remote/public/chat-drafts.js`, `remote/public/theme-init.js`, `remote/public/redeem.js`.
  - **Paylaşılan arayüz & yerelleştirme tek kaynakları:** `web/tokens.css` (WCAG AA+ renk/tipografi/odak belirteçleri, `DESIGN.md` + `.impeccable/design.json` ile senkron), `web/pool-state.js` (kota eşikleri `%20/%50`, efor, `ADAPTER_LABELS`, `cleanModelDisplayName` — Pool ve Remote tarafından doğrudan paylaşılır), `web/categories.js`, `web/i18n.js` (varsayılan `en` + canlı `EN/TR`, kullanıcı içeriğini çeviriden korur).
  - **Ajan skill sözleşmesi:** `skills/cli-agent-pool/SKILL.md` ve `skills/cli-agent-pool/references/operations.md` canlı sunucu şemalarıyla testle (`test/skill-contract.test.js`) hizalı; `npm run setup` ile Skills Manager üzerinden tüm kurulu ajanlara dağıtılır.
  - **Derin teknik referanslar:** [architecture.md](architecture.md), [agent-api.md](agent-api.md), [errors.md](errors.md), [director-tasks.md](director-tasks.md), [PRODUCT.md](../PRODUCT.md), [DESIGN.md](../DESIGN.md).
- **Güvenlik ve faturalandırma duvarları:**
  - `MODEL_NOT_IN_POOL` + `freeOnly` + açık `paid_api` zorunluluğu (ücretsiz rotada elle seçilen ücretli model dahi reddedilir; otomatik ücretli fallback yok).
  - Resmî CLI oturumları yerinde kullanılır, kimlik bilgisi kopyalanmaz; `scripts/secrets.js` (`GOCSPX-` dahil) her commit/yayında çalışır.
  - HTTP gövde boyut sınırları etkin: Pool `/api/*` ve `/mcp` `16 MiB`, `/manage` ve `/ui` `4 MiB`; Remote varsayılan `2 MiB`, sohbet gönderimi `/r/chats/:id/send` `24 MiB` (`413 REQUEST_TOO_LARGE`).
  - Remote CSP tüm sayfalarda katı `script-src 'self'` uygular (`'unsafe-inline'` script yok); Pool ve Remote'ta `innerHTML` yasak.
- **Son doğrulama (`v2.45.0`):** `npm test`, `npm run check`, `npm run secrets`, `npm audit` (0 açık) ve tam tarayıcı/erişilebilirlik doğrulamaları güncel.

---

## 2. Hedef ve Misyon

**Misyon:** Tek bir makinedeki tüm resmî AI CLI'larını (Antigravity, Codex, Claude Code, OpenCode, ZCode, Qwen, Kimi, MiniMax, MiMo, Qoder, Ollama, LM Studio, özel CLI/API) kimlik bilgisi kopyalamadan, güvenlik/izin/ücret sınırlarını koruyarak **tek bir güvenilir yerel kontrol düzlemi**, **yüksek verimli ajan arayüzü (`HTTP/MCP/CLI/RPC/Skill`)** ve **masaüstü/mobil Remote eşlikçisi** altında birleştirmek.

**Hedef Mimari İlkeler:**
- **Sıfır sürpriz güvenlik ve maliyet:** Fail-closed havuz duvarı, açık `paid_api` onayı, shell-free süreç yönetimi, bounded bellek/HTTP sınırları, sızdırmaz gizli anahtar yönetimi.
- **Modüler, şişmeyen kod tabanı:** Tek sorumluluklu küçük ES modülleri; Pool ve Remote arasında kopyalanmamış tek kaynaklı durum/sunum/tasarım sistemi; ölü kod ve ikili gerçeklik barındırmama.
- **Tek merkezden yönetilen UI Element & Tema Kataloğu (bir sonraki UI fazı):** Mevcut arayüzün gücü korunarak tüm UI öğelerinin (model kartları, mini/normal/detaylı kart varyasyonları — mini kartta dahi kota yenilenme tarihi görünür — açılır menü arka planları, butonlar, durum rozetleri, diyaloglar, tema ve fontlar) tek bir ortak bileşen kataloğunda toplanması; tek noktadan değiştirildiğinde hem Pool hem Remote'un anında güncellenmesi ve kullanıcıya Ayarlar'dan seçilebilir kart/yerleşim varyasyonları sunulması.

---

## 3. Yapılacaklar

- [ ] **UI Element & Tema Kataloğu (Pool + Remote tek çatı):** Mevcut arayüzdeki tüm UI öğelerini (açılır menüler ve arka planları, butonlar, durum/kota rozetleri, diyaloglar, model kartları) tek merkezli ortak bir bileşen/tema kataloğunda topla; mini/kompakt/detaylı model kart varyasyonlarını (mini kartta yenilenme zamanı dahil) ve seçilebilir yerleşim varyasyonlarını Ayarlar'dan kullanıcı tercihine aç.
- [ ] **Frontend modülerleştirme & ölü kod temizliği:** `web/app.js` ve `remote/public/app.js` monolitlerini yerel ES modüllerine böl; eski `needs_review` / `resolveInspected` kalıntılarını ve gereksiz 3 katmanlı filtre tekrarını sadeleştir.
- [ ] **OpenCode 2.x desteği & adaptör ayrıştırması:** `src/adapters.js` içindeki sağlayıcı yürütme/kota yollarını adaptör modüllerine böl ve OpenCode 2.x CLI + OpenAI-uyumlu özel API yuvası için tam destek ekle.
- [ ] **Remote depolama ölçeklenebilirliği:** `remote/store.js` tek JSON yazımını uzun sohbet geçmişlerinde ölçeklenecek şekilde `node:sqlite` (veya sohbet-bazlı kalıcı depolama) yapısına geçir (mevcut `remote-state.json` otomatik göçüyle).
- [ ] **Cross-platform CI, self-update bütünlüğü ve canlı kabul:** `.github/workflows/ci.yml` içine `macos-latest` ekle, `installReleaseTag` için release SHA-256 doğrulaması kur, fiziksel telefon Tailscale/HTTPS ve [GitHub #2](https://github.com/XPersPective/cli-agent-pool/issues/2) canlı sağlayıcı kabulünü tamamla.
