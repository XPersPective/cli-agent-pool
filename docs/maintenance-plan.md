# CLI Agent Pool — Bakım Planı ve Kanıt Kaydı

Bu dosya projenin **tek gerçek kaynağıdır** (Project Brain kullanılmaz). Her anlamlı adımdan sonra güncellenir; ilgili kod değişikliğiyle aynı commit'te taşınır.

## 1. Özet

- **Ürün:** Yerel, kimliği doğrulanmış AI CLI'larını (Codex, Claude, Antigravity, Qoder, Qwen, ZCode, MiniMax, Kimi, OpenCode vb.) tek görev havuzunda toplayan bağımsız yerel servis; HTTP API + MCP (stdio), masaüstü panel (`web/`), mobil/masaüstü Remote PWA (`remote/`), web sohbet/tarayıcı aktarımı, ajan/director yönlendirmesi.
- **Sürüm:** 2.35.2 (bu dosyanın yeniden yapılandırıldığı andaki paket sürümü).
- **Genel sağlık: SARI.** CI `Verify` işi her iki ayakta (ubuntu + windows) push'ta yeşil — CI-01 (4 ubuntu test hatası, v2.35.3) ve CI-02 (Windows preflight-safety worktree path-form hatası) doğrulandı. Kalan: görev yürütme / hesap kalıcılığı / servis sürekliliği derin doğrulaması (Aşama 3–5) ve canlı hesap doğrulamaları (§7).
- **Tek cümlelik hedef:** Servis 7/24 kesintisiz ve sağlıklı çalışsın; verilen görevler gerçekten ve güvenilir şekilde tamamlansın; hesap/giriş kalıcılığı sağlam olsun; panel/remote/web/API/MCP/dokümanlar tek gerçek kaynağa hizalı ve tekrarsız olsun.

## 2. Kalıcı Mimari Kurallar (Değişmezler)

- Bağımsız yerel servis (`127.0.0.1:43127`, tek kullanımlık dashboard token + `HttpOnly`/`SameSite=Strict` çerez). DeepSeek Harness, Hermes, Project Brain veya Freebuff bağımlılığı yoktur; bunlar yalnızca sıradan istemciler olabilir.
- Resmî CLI oturumu yeniden kullanılır; kimlik bilgisi kopyalanmaz, loglanmaz, CLI dosya/aracı izinleri atlanmaz ve `paid_api` otomatik fallback olarak açılmaz.
- Çalışma durumu repo dışında yerel uygulama veri dizininde tutulur (`CLI_AGENT_POOL_HOME` / `%LOCALAPPDATA%\cli-agent-pool` / `~/.local/share/cli-agent-pool`).
- Tüm süreç çağrıları shell-free yapılır (`runProcess` + `supervisor.py` Job Object / process group; arka planda gizli masaüstü `CliAgentPoolBg` + `CREATE_NO_WINDOW`; yalnız resmî `openCliLogin` görünür pencere açar).
- UI-only "Tümünü Göster" (`__all__`) ve `all` hiçbir zaman dış `/api/pools` veya MCP havuzu olarak verilmez (`isCategoryId`).
- Önemsiz olmayan her mantık için çalıştırılabilir `node:test` testi vardır. Push öncesi `npm test`, `npm run check`, `npm run secrets`, `npm audit` geçer.
- Kullanıcıya görünen her özellik/düzeltme `npm version <x.y.z> --no-git-tag-version` ile sürüm yükseltir; commit mesajı `vX.Y.Z: <özet>` biçimindedir; AI co-author satırı eklenmez.
- Not (ortam kısıtı): Arena oturumu `arena/f8dbf28d-cli-agent-pool` dalına sabitlidir; bu oturumdaki commit'ler `origin main` yerine bu dala push edilir (bkz. Devir Notu).

## 3. Mevcut Durum

| Bileşen | Bugünkü durum | Kanıt |
| --- | --- | --- |
| Servis/daemon (`src/daemon.js`, `src/server.js`, `bin/pool.js serve`) | Sağlıklı: tek örnek kilidi (`Store.owner` `POOL_ALREADY_RUNNING`), `/api/health`, otomatik başlatma (`ensure`), gizli arka plan başlatma testleri geçiyor; tek dosyalık çalışma günlüğü yok (stdio `ignore`), log birikimi sorunu yok | `test/mcp-timeout-resilience.test.js`, `test/hidden-console.test.js`, `test/dashboard-launch.test.js` |
| Görev motoru (`src/pool.js`, `src/lifecycle.js`, `src/store.js`) | Sağlıklı: durum makinesi `queued→starting→running→succeeded/failed/timed_out/cancelled`; watchdog (ack/start/idle/quota-barrier/supersede); capacity (maxActiveTasks + bellek); kesintiye uğrayan görevler açılışta `INTERRUPTED` ile kapanır | `test/lifecycle.test.js` (14), `test/pool-workflow.test.js`, `test/director.test.js` |
| Hesap/giriş kalıcılığı (`src/accounts.js`, `src/profiles.js`, `src/web.js` yönetim) | Sağlıklı: izole profiller, atomik config yazımı (tmp+fsync+rename+revizyon), kopya hesap reddi; WSL izin aynalamasında Linux bozuk (CI-01) | `test/accounts.test.js`, `test/session-recovery.test.js`, `test/multi-account-and-ui.test.js` |
| Masaüstü panel (`web/`) | Sağlıklı: tek durum kaynağı `pool-state.js`, ayar imzası + kaydırma koruması, model kaydetme testleri | `test/model-save.test.js`, `test/settings-stability.test.js`, `test/dialog-routing.test.js` |
| Remote (`remote/`) | Sağlıklı: eşleştirme/çerez/CSRF testleri var; klasör kaldırma testi Linux'ta case-duyarlılığı yüzünden kırmızı (CI-01) | `test/remote.test.js` |
| Web durumu (`src/web.js`, `src/web-transfer.js`, `web/web-transfer.js`) | Sağlıklı: sağlayıcı listesi, 32 MiB aktarım sınırı, dış veri işaretleme | `test/http-api.test.js`, `test/remote.test.js` |
| API/MCP (`src/http-api.js`, `src/stdio.js`, `src/rpc.js`) | Sağlıklı: anında stdio handshake, otomatik yeniden bağlanma, katman zaman aşımı hizası | `test/mcp.test.js`, `test/http-api.test.js`, `test/mcp-timeout-resilience.test.js` |
| Ajan/director (`src/director.js`, `src/preflight.js`) | Sağlıklı: preflight önbelleği, exit hook kalıcılığı, token bağlama | `test/director.test.js`, `test/preflight-safety.test.js`, `test/subagents.test.js` |
| Kota/katalog (`src/quotas.js`, `src/catalog.js`, `src/routing.js`) | Sağlıklı: bayat kota sıralaması, havuz-odaklı keşif, efor sıralaması | `test/stale-quota-ranking.test.js`, `test/catalog.test.js`, `test/groups.test.js`, `test/quotas.test.js` |
| Dokümanlar | **Sarı:** agent-api.md'de 2.32/2.34 öncesi eski sınırlar; Project Brain/Freebuff anlatımı AGENTS.md bağımsızlık kuralıyla çelişiyor; README sürüm günlüğüyle dolu (DOC-01..03) | bu dosya §5 |
| Depo hijyeni | Temiz: 120 izlenen dosya, çöp yok; kök `-` dosyası bu kopyada yok (kullanıcı makinesinde kontrol edilecek) | `npm run secrets` (120 dosya), `git ls-files` |

## 4. Hedef Durum (kabul kriterleri)

- **CI:** `Verify` işinin ubuntu + windows ayakları push'ta yeşil (`npm test`, `check`, `secrets`, `audit`). Testler platform-bağımsız veya bilinçli `skip` etiketli olur.
- **Görev yürütme (B):** Her görev durumu açık durum makinesinde; sonsuz sessiz bekleme yalnızca `progressUnknown` ile görünür; her hata `docs/errors.md` koduyla döner. Etkin sağlayıcı başına en az bir küçük gerçek görev canlıda tamamlanır ve panel/remote/API aynı sonucu gösterir (canlı doğrulama, §7).
- **Hesap kalıcılığı (C):** Hesap ekle → servis yeniden başlat → güncelle akışında kayıt korunur; eşzamanlı yazım ve migrasyon testleri vardır; Linux/WSL aynalama Windows'la aynı sonucu verir.
- **Servis sürekliliği (A):** Zorla süreç öldürme → otomatik toparlanma; güncelleme butonu temiz yeniden başlatma; uzun çalışmada sınırsız büyüyen dizin yok (olaylar görev kaydıyla birlikte silinir, çalışma günlüğü dosyası tutulmaz).
- **Panel/Remote/Web/API/MCP (D–G):** Aynı bilgi tek yerde; durum tek kaynaktan; panel ile remote aynı API ve durum modelini kullanır; `docs/agent-api.md` gerçek şemalarla birebir aynıdır.
- **Dokümanlar (I):** README kurulum/kullanım odaklı ve sürüm günlüğüsüz; Project Brain/Freebuff anlatımı bağımsızlık kuralına uygun; tekrarlar tek yere indirgenir.
- **Hijyen (J):** Kök `-` dosyasının oluşum kaynağı bulunur ve kapatılır (kullanıcı makinesi).

## 5. Sorun Kaydı

| ID | Alan | Belirti | Kök neden | Önem | Durum | Düzelten commit | Kanıt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CI-01 | CI/test | GitHub Actions `Verify` ubuntu ayağı `npm test`'te kırmızı (son 5+ push); 4 test Linux'ta düşüyor: (1) `accounts.test.js` WSL agy izin aynalaması `projects: 0` döndürüyordu; (2) `remote.test.js` v2.25.0 klasör kaldırma case-sensitivity; (3) `subagents.test.js` 67 eşzamanlı görev ana makine belleği tavanına takılıyordu (`totalMemory` stub yok); (4) `mcp-timeout-resilience` getQuota/selectLive race zamanlayıcıları `unref()` olduğundan event-loop boşalınca await eden taraf asılı kalıyordu (tek seferlik CLI bağlamında aynı risk) | Windows-only doğrulama; Linux'ta `fileURLToPath('file:///d%3A/...')` geçerli yol döndürüp ilk dalın null'unu gizliyordu; test fixture'ları ortam varsayımlı; unref'li race timer await eden tarafı yetim bırakıyordu | P0 | doğrulandı | v2.35.3 (bu dal) | yerel `npm test` 280/280 (0 başarısız, 5 Windows-only skip), `check`/`secrets` (120 dosya)/`audit` (0 açık) yeşil; CI ubuntu push sonrası yeşil |
| DOC-01 | Dokümanlar | `docs/agent-api.md`: "ayrıştırıcı tavanı 32.768 karakterdir" ve "7 gün / 500 kayıt" ifadeleri 2.32.0 (sınırlar kaldırıldı) ve 2.34.0 (tamamlanan kayıtlar otomatik silinmez) davranışıyla çelişiyor | 2.32/2.34 değişikliğinde bu satırlar güncellenmemiş | P2 | doğrulandı | v2.36.0 (bu dal) | agent-api.md: tavan/ expiry ifadeleri kaldırıldı; operations.md ve SKILL hizalandı |
| DOC-02 | Dokümanlar | `docs/architecture.md` ilk paragrafı ve `docs/director-tasks.md` Project Brain'i yetkili sözleşme/relay sahibi gibi anlatıyor; README'de "Project Brain ve Freebuff" bölümü var — AGENTS.md "Project Brain bağımlılığı/iş akışı yok" kuralıyla çelişiyor | Eski 1.x–2.2 dönem metinleri temizlenmemiş | P2 | doğrulandı | v2.36.0 (bu dal) | architecture.md ilk paragraf yeniden yazıldı; director-tasks.md Brain sahipliği çağırana alındı; operations.md/SKILL temiz; grep: yalnız README bağımsızlık bildirimi kaldı |
| DOC-03 | Dokümanlar | README çok sayıda sürüme özgü başlık içeriyor (1.3.0, 1.5.0, 2.6.0, 2.7.0, 2.8.0 …); sürüm geçmişi README yerine bu dosyanın arşivinde olmalı | README kronolojik büyümüş | P2 | doğrulandı | v2.36.0 (bu dal) | README 489→401 satır: sürüm başlıkları kaldırıldı, UI özellikleri sürümsüz bölümlere indirildi, sağlayıcı notları birleştirildi; arşiv bu dosyada |
| HYG-01 | Depo hijyeni | Kullanıcı makinesinde repo kökünde kazara oluşan `-` adlı dosya (bu kopyada yok) | Muhtemelen bir komutun yanlış yönlendirilmiş argümanı; üreten komut henüz tespit edilmedi | P3 | açık | — | `git ls-files` (kopyada yok); kullanıcı makinesinde kontrol gerekli |
| CI-02 | CI/test | `test/preflight-safety.test.js` worktree testi yalnızca windows-latest'te düşüyordu: `nativeSettingsFiles(...)` çıktısının `<root>\.git\config` içerdiği assertion'ı false dönüyordu | Kaynak `repositorySettings()` doğru (marker→gitdir→commondir→common config zinciri yerelde doğrulandı); hata test karşılaştırmasındaydı: git uzun-form yol yazıyor (`C:\Users\runneradmin\...`), Node `mkdtempSync(tmpdir())` 8.3 kısa-form üretiyor (`C:\Users\RUNNER~1\...`) → dize `includes` eşleşmiyor. `realpathSync` tabanlı karşılaştırma da yetersiz kaldı (run 47578259200); düzeltme: `statSync` dev/ino dosya kimliği (win32'de case-insensitive dize fallback) | P0 | doğrulandı | test commit'i `f8cef64` (bu dal, sürüm numarasız) | CI run `47579366366` ubuntu+windows yeşil; yerel `node --test test/preflight-safety.test.js` 6/6; tanı kanalı: geçici branch-capture run `47577076618` çıktısını okuttu, sonra kaldırıldı |
| ERR-01 | API/MCP/doküman | `docs/errors.md` 30 kod listeliyordu; görev yüzeyinde dönen 20+ kod (oturum, başlatma deadline'ı, workspace doğrulama, katalog/efor, CLI çıktı sınıfları, director/alt işçi kuralları) belgede ve `pool_help`'te yoktu; `service-help.js` çıkarımlı kodlarda genel fallback'e düşüyordu | Doc `pool_help`'in bir yansıması olarak senkron tutulmuyordu; sürükleyici kayıt testi yoktu. Düzeltme: `serviceHelpActions` dışa açıldı ve 19 kod için eylem metni eklendi; `docs/errors.md` tüm aracı-yüzlü kodları kapsıyor; `test/error-reference.test.js` üç yönlü sürükleyici kayıt testi (görev yüzeyi PoolError kodları ⊆ pool_help; girişler şekilli; doc kodları birebir) | P0 | doğrulandı | v2.37.0 (bu dal) | `npm test` 283/283 (3 yeni test dahil), check/secrets/audit yeşil; Aşama 3'ün hata kodu hizası maddesi kapandı |
| AUD-01 | Kod incelemesi | İlk serbest taramada kod sürükleyici sorun bulunamadı (atomik yazım, revizyon çatışması, tek örnek kilidi, süreç temizliği mevcut); derinlemesine inceleme §6 aşamalarında sürüyor | — | P3 | üzerinde çalışılıyor | — | bu dosya §6 |

## 6. Aşamalar / Yol Haritası

- [x] **Aşama 0 — maintenance-plan yeniden yapılandırma + ilk tarama (CI-01, DOC-01..03, HYG-01, AUD-01 kayda girdi)** (kod değişikliği yok)
- [x] **Aşama 1 — CI yeşil (CI-01, P0):** `windowsUriToWsl` null dal düzeltmesi + mevcut test kilidi; getQuota/selectLive race timer referanslı; runProcess kill/exit-grace timer'ları referanslı (await eden taraf asılı kalamaz); remote klasör testi platform-duyarlı; subagents fixture `totalMemory` stub'ı. v2.35.3, `npm test` 280/280, `check`/`secrets`/`audit` yeşil; commit + push yapıldı, CI doğrulaması push sonrası izlenir. Windows ayağı ayrıca `test/preflight-safety.test.js` worktree path-form hatasıyla düşüyordu (CI-02); test `statSync` dev/ino dosya-kimliği karşılaştırmasına alındı ve CI yeşil doğrulandı (run `47579366366`); geçici branch-capture tanı adımı ve `contents: write` izni kaldırıldı.
- [x] **Aşama 2 — Doküman hizalama (DOC-01..03, P2):** agent-api.md güncel davranış (sınırsız rapor, kayıtlar silinene kadar saklanır); architecture.md/director-tasks.md/operations.md Project Brain/Freebuff sahiplik anlatısı bağımsızlık kuralına çevrildi; README sürüm-başlıksız, kurulum/kullanım odaklı, tekrarsız (489→401 satır). v2.36.0, `npm test` 280/280, `check`/`secrets`/`audit` yeşil.
- [ ] **Aşama 3 — Görev yürütme güvenilirliği derinlemesine (B, P0):** submit→admission→routing→adapter→process→parse→artifact→SSE→follow-up zinciri canlı simülasyon; iptal/tekrar/oturum devamı uçları testli. **Hata kodları hizalandı (ERR-01, v2.37.0):** `pool_help` 19 eksik aracı-yüzlü kod için eylem metni aldı, `docs/errors.md` tüm görev yüzeyi kodlarını kapsıyor, `test/error-reference.test.js` sürükleyici kayıt testi ekildi. Kalan: yeniden kuyruğa alma (SESSION_BUSY queueWait) ve idle-timeout davranışının canlı/sentetik sonda doğrulanması.
- [ ] **Aşama 4 — Hesap/giriş kalıcılığı derinlemesine (C, P0):** eşzamanlı config yazımı, migrasyon, profil eşleşmesi, checkAuth önbelleği senaryoları testli.
- [ ] **Aşama 5 — Servis sürekliliği (A, P0):** zorla öldürme → toparlanma, güncelleme → temiz yeniden başlatma doğrulaması (bu ortamda Linux benzetimi; Windows canlı adımları §7'de).
- [ ] **Aşama 6 — API/MCP + ajan davranışı hizalama (G/H, P1):** şema ↔ doc eşleme, çift kod yolu birleştirme.
- [ ] **Aşama 7 — Panel/Remote tekrar temizliği (D/E, P2):** aynı bilgi tek yerde; panel-remote çelişki taraması.
- [ ] **Aşama 8 — Serbest genel değerlendirme (§9) ve devir notu güncellemesi.**

## 7. Açık Dış / Canlı Doğrulama Maddeleri

- [ ] Gerçek çoklu hesap (`codex`, `claude`, `agy`, `zcode`, `qwen`, `mmx`, `mcode`, `opencode`) canlı girişleri sonrasında tekil model çağrısı / kota okuma doğrulaması (bu havuz dış hesap kimliği saklamadan yalnızca resmî CLI oturumu varsa okur).
- [ ] Ek Antigravity hesaplarının Windows dışında tam kimlik izolasyonu için WSL dosya-tabanlı token yolunun kullanıcı oturumlarıyla yeniden doğrulanması.
- [ ] Windows ana makinede: zorla süreç öldürme → otomatik toparlanma; panel Güncelle → temiz yeniden başlatma; birkaç saatlik dayanıklılık (soak) çalışması.
- [ ] Her etkin sağlayıcı için küçük gerçek görevin ("bir dosyayı oku ve özetle") panel/remote/API'de aynı sonuçla tamamlanması.
- [ ] Kullanıcı makinesinde kök `-` dosyasının varlığı ve oluşum kaynağının tespiti (HYG-01).

## 8. Devir Notu

- **Ortam:** Bu oturum Arena sandbox'ında çalışır; Node 22.22.3 (repo `engines >=24.7` ister; Node 24 ile Windows'ta doğrulandı), Linux, GitHub'a erişim var. `node bin/pool.js install` (Windows kısayolları) ve canlı CLI hesap işlemleri bu ortamda yapılamaz.
- **Dal kısıtı:** Arena oturumu `arena/f8dbf28d-cli-agent-pool` dalına sabittir; commit'ler bu dala push edilir. `main`e geçiş/merge, oturum dalının PR akışıyla yapılmalıdır (AGENTS.md'deki `git push origin main` adımı bu ortamda bu dal üzerinden yürütülür).
- **Son yapılan iş:** `docs/maintenance-plan.md` 9 bölümlü yapıya alındı; ilk tarama bulguları sorun kaydına girildi; CI-01 (ubuntu `npm test` kırmızı) kök nedenleriyle düzeltildi ve v2.35.3 olarak doğrulandı (`npm test` 280/280, `check`/`secrets`/`audit` yeşil). DOC-01..03 v2.36.0 ile doğrulandı; CI-02 (Windows preflight-safety worktree path-form) `statSync` dosya-kimliği karşılaştırmasıyla doğrulandı — CI ubuntu+windows yeşil (run `47579366366`), geçici branch-capture tanı kanalı kaldırıldı. ERR-01 (hata kodu hizalama: pool_help + docs/errors.md + sürükleyici kayıt testi) v2.37.0 ile doğrulandı (283/283).
- **Sıradaki adım:** Aşama 3 (görev yürütme güvenilirliği, B/P0): submit→admission→routing→adapter→process→parse→artifact→SSE→follow-up zincirinin canlı simülasyonu; iptal/yeniden deneme/oturum devamı uçları; hata kodlarının `docs/errors.md` ile hizası. Bu Linux ortamında `node bin/pool.js serve` ile sentetik CLI rotası üzerinden uçtan uca doğrulama; Windows canlı hesap doğrulamaları §7'de açık kaldı.
- **Bilinen riskler:** (1) Node 22/24 test çalıştırıcı farkı (`unref` timer + event-loop boşalması) tek seferlik CLI bağlamlarında asılı kalma riski taşıyor; (2) canlı hesap doğrulamaları bu ortamda yapılamıyor; (3) Windows yol-formu çeşitliliği (8.3 kısa ad ↔ uzun ad, harf büyüklüğü) dize-tabanlı yol karşılaştırmalarını sessizce bozabilir — yeni testlerde dosya kimliği (`statSync` dev/ino) kullanılmalı.
- **Yarım kalan:** Aşama 3–8 açıklar; AUD-01 derinlemesine inceleme aşama ilerledikçe beslenecek.

## 9. Genel Değerlendirme

- (Aşama 8'de doldurulacak: güçlü yönler, en büyük 5 risk, önerilen sonraki 3 adım.)

## 10. Sürüm Geçmişi (arşiv)

Kronolojik kanıt kaydı; sürüm numarasına göre sıralı, tekrarlar birleştirilmiş. Ayrıntılı güncel durum §3–§9'dadır.

- **1.0.0–1.9.x:** Havuz çekirdeği, 10+ native CLI adaptörü, kendi kota katmanı (`src/quotas.js`), izole Pool seçici ve `modelFilters`; 1.4–1.9 döneminde modelCard DOM birliği, klasör seçici GUI yardımcısı, çalışma alanı composer'ı, execute alt ajan protokolü v1 (opt-in), Qoder native giriş/katalog, capabilities/kinds ayrımı ve paginated `pool_catalog` tamamlandı. Doğrulama: dönemin `npm test`/`check`/`secrets`/`audit` kayıtları.
- **2.0.0–2.5.0:** Kategori/katalog sözleşmesi + eski seçim modlarının migrasyonu, global/per-route worker tavanlarının kaldırılması (128 eşzamanlı doğrulandı), çağrı geçmişi 7 gün/500 kayıt sınırı (2.34.0'da kaldırıldı), çoklu hesap profilleri, Argon kota grubu, `pb-director/1` gözetim/preflight, Windows `.acl-hardened` önbelleği (~59.9s→~0.49s açılış), `light-dark()` koyu-öncelikli arayüz (166/166 test).
- **2.6.0:** Arka plan terminal gizleme (`windowsHide`, `CREATE_NO_WINDOW`), UI-only `__all__` koruması, çok boyutlu sıralama + elle `order`, iki tonlu sorun kartları, kategorize Gizlenenler, Güncelle/Güvenli çıkış (169/169).
- **2.7.0:** Tüm adaptörlerden otomatik canlı model çekme (`scan_import` + `autoSyncCatalogs`), Hydrogen/Fable aileleri + Antigravity kota penceresi eşlemesi, Ayarlar hesap modeli filtresi (`reason: 'settings'`) (170/170).
- **2.8.0:** Araç → Abonelik → Model ailesi filtre zinciri, gruplu Ayarlar ekranı (171/171).
- **2.9.0:** Tümü altında abonelik şeridi, koyu tema okunabilirliği, kısa metinler, üst çubuk düzeni, güncelleme sonrası otomatik yeniden başlatma (`waitForServiceVersion`).
- **2.10.0:** Ayar sadeleştirme, panelde API rehberi, yetenek rozetleri, tarama model adı tazeleme.
- **2.11.0:** Tarama yeni bağlantı kurmaz (silinen abonelik geri gelmez), model adı/effort tazelemesi kaydedilir.
- **2.12.0 (+2.12.1):** Hiyerarşi ağacı görünümü, seçim yolu satırı, form yüzeyleri; API rehberi yer tutucu düzeltmesi.
- **2.13.0:** Düz hiyerarşi satırları, bağlantı aç/kapalı anahtarı (anında kayıt).
- **2.14.0:** Ayarlar/liste çizim kalıcılığı (`settingsViewSignature`, `withStableView`); canlı kaydırma kanıtı.
- **2.15.0–2.15.3:** OpenCode kota çözümlemesi (Go/OpenRouter/Zen), `informational` bağlantı rozetleri, ok kalabalığı temizliği, kota düğmesi gerçek durum hesabı (197→199/199).
- **2.16.0:** Bağımlılık güncellemesi, eski git etiketlerinin budanması, dağıtım doğrulaması (199/199).
- **2.17.0:** Çoklu hesap izolasyonu (`cli_auth_credentials_store=file`), Credential Manager e-posta okuma, izole giriş/`finish_switch` akışı, `executableArgv` doğrudan `codex.exe`, bağlantı yenileme düğmesi, üçlü görünüm→Normal/Mini temeli (206/206).
- **2.18.0:** Normal/Mini tek geçiş, ince kota çubukları, çift tık genişletme, onay pencereleri (`askConfirm`), katalog üst özeti.
- **2.19.0:** Panel onay/ekleme kilidi düzeltmesi (`plainButton`/`confirmedButton`), Windows pythonw izolasyonu (`venvlauncher` çözümü), 300 model sınırı, hata sınıflandırma (`NETWORK_UNAVAILABLE`/`AUTH_REQUIRED`/`MODEL_UNAVAILABLE`), otomatik güncelleme bildirimi; `argsTemplate` `effort: default` hatası düzeltmesi (2.29.1'de tamlandı) ve zaman aşımı/izin notları.
- **2.20.0:** `remote/` bağımsız PWA (43128, Tailscale opt-in), saf JS QR, HMAC cihaz çerezi, çoklu sohbet (`remote-state.json`), koyu/açık/sistem tema (218/218).
- **2.21.0 (+2.21.1):** Çift tıklanabilir `CLI Agent Remote` kısayolu, `/r/manage` (`pair_local`, `shutdown`), `spawnDetachedHidden` (pythonw + `CREATE_NO_WINDOW`), `fix-console` (0x800700e8), QR önizleme koruması + `SameSite=Lax` handoff sayfası (220/220).
- **2.22.0:** `effort: 'default'` kökten giderildi, olay/hata biçimlendirme, projesiz=sohbet, Antigravity tarzı model/kota seçicisi, paylaşılan klasörler, mobil alt menü (221/221).
- **2.23.0–2.23.4:** `[object Object]` klasör seçici düzeltmesi, açılır-kapanır kategoriler, Remote havuz/katalog/çağrı yönetimi (`/r/pool/membership`, `DELETE /r/tasks/:id`), doküman ekleme/önizleme (`/r/file`), `workspaceRoots` senkronizasyonu, TopMost klasör seçici, koyu tema kontrastı, proje çubuğu sadeleştirme (222/222).
- **2.24.0:** Proje sohbeti doğal yazma (zorunlu execute JSON kaldırıldı), izole `remote-chat-sandbox`, kuyruk nedeni + tek tık kilit açma, ham JSON gizleme (223/223).
- **2.25.0–2.25.2:** Proje kilidi/karantina tamamen kaldırıldı (tam paralel), Remote doğrudan proje modu, klasör gezgini "Tamam" onayı, 1 yıllık cihaz oturumu, dinamik Tailscale algılama + canlı dinleyici, Win11 önplana getirme (223/223).
- **2.26.0–2.26.1:** `submitLive` sıfır-beklemeli kota önbelleği (2.5 sn tavan), sabit `C:\repositories` kaldırıldı, tam klasör kaldırma, `/api/select` + `pool_select` hızlandırma (224/224).
- **2.27.0:** Oturum/giriş durumu anında güncelleme (bayat `auth_required` temizliği), OpenCode üyelik koruması taramada, projesiz sohbet bağlamı, HTTP pano kopyalama, 60 sn `checkAuth` önbelleği (225/225).
- **2.28.0:** Otomatik Tailscale HTTPS (telefon mikrofonu + güvenlik duvarı aşımı), mobil geri tuşu (`popstate`) (225/225).
- **2.29.0 (+2.29.2, 2.29.3):** Okunaklı adım özetleri, süresiz oturumlar (`timeoutSeconds: 0`), aynı modelde native oturum devamlılığı (`extractSessionId`/`persistSession`), alt navbar aktif sekme, dayanıklı SSE, HTTPS'ye geç; kalıcı `v2` imzalı panel çerezi + otomatik yenileme, kısayoldan oturum kurtarma; gizli masaüstü izolasyonu (`CliAgentPoolBg`), `wincred.py` saf ctypes; ayrıca 2.29.1 `argsTemplate` effort notları (227→235/235).
- **2.30.0 (+2.30.1):** Kapsamlı güvenlik sertleştirmesi (sessionId doğrulama, `--` ayırıcı, `Object.create(null)` tablolar, Bearer zorunluluğu, env temizliği, sıkı izinler), çekirdek/supervisor/kota kararlılığı, Remote PWA düzeltmeleri, CI Windows csc derleme adımı; gizli masaüstünden başlatılan pencerenin `WinSta0\Default` sabitlemesi (247/247).
- **2.31.0:** Temiz model adları + efor sıralaması (`cleanModelDisplayName`, `sortEfforts`), Antigravity kopya hesap koruması (`duplicate_account`), Remote onaylı sohbet silme, mobil kompakt model çubuğu (248/248).
- **2.31.1:** Anında stdio MCP handshake + tembel/otomatik yeniden bağlanma, timeout katman hizası (stdio 15s/30s/120s, server 130s), izole profil `CLI_AGENT_POOL_HOME`/`runtime-path` çözümlemesi (253/253).
- **2.31.2:** Supervisor stdin kilidi + büyük yazım iptali, `runProcess` kesin sonlanma (`finish()` idempotent), post-result çıkış penceresi (15 sn), stdio restart yarışı, `managementRequest`/`apiRequest` yapılandırılabilir zaman aşımı (257/257).
- **2.31.3:** `winlogin.py` `WinSta0\Default` etkileşimli giriş başlatıcısı (PowerShell kaldırıldı), bekleyen profil yeniden kullanımı (258/258).
- **2.31.4:** Event-loop/dosya sistemi donmalarının giderilmesi (snapshot önbelleği), panel DOM kilitlenme koruması, arka plan kota yenilemesi (259/259).
- **2.32.0:** Girdi/çıktı boyut sınırları ve görev/HTTP/MCP/panel varsayılan zaman aşımları kaldırıldı (`CALL_TOOL_TIMEOUT_MS = 2_147_483_647`, `requestTimeout = 0`) (260/260).
- **2.33.0:** Havuz-odaklı model keşfi: dış ajanlar yalnız havuz kategorilerindeki modelleri görür/çalıştırır (`pooledModels`, `MODEL_NOT_IN_POOL` 403), owner `probeModel`/`catalog_models` korundu (260/260).
- **2.33.1:** Kota sıralaması Codex açlığı giderildi (son bilinen kota 6 saate kadar sayılır), `cross-spawn` audit düzeltmesi (261/261).
- **2.33.2:** Tükenmiş/oturumsuz rota kova sıralaması, Remote SSE `requestTimeout=0`, `403` eşlemeleri, setup otomatik yeniden başlatma, SKILL.md sınırsız girdi güncellemesi (265/265).
- **2.33.3:** Sessiz görevler için opsiyonel 30 dk idle iptali (`IDLE_TIMEOUT`); canlı UTC/local yanlış okuma sonrası varsayılan kapalıya alındı (268/268).
- **2.33.4:** Sessiz ama çalışan görevin doğru süre göstergesi; `node bin/pool.js install` + `/api/health` 2.33.4 kanıtı (267/267).
- **2.34.0:** HTTP/MCP/CLI/panel/Remote aynı görev kuyruğu; istek anahtarıyla geri bulma, sıradan iptal, önceki CLI kapanmadan ikinci tur başlatmama, kayıtlı native oturuma devam; bellek/kapasite ayarları (`maxActiveTasks`, `minFreeMemoryMiB`, `estimatedTaskMemoryMiB`); tamamlanan kayıtlar otomatik silinmez (273/273; 500 görevli sahte yürütücü senaryosu).
- **2.34.1:** Gemini Developer API ve DeepSeek resmî API şablonları (açık rota seçimi, bakiye ayrıştırması, anahtar sızıntısız), Codex/Claude/Antigravity plan kaynakları panelde; doğrudan ChatGPT plan yetkilendirmesi ve canlı sağlayıcı doğrulaması açık madde (275/275).
- **2.35.0:** Web sohbeti/tarayıcı çıktı aktarımı (`web open`, `web import`; ChatGPT/Gemini/Claude/DeepSeek/Qwen/Kimi/Flow), 32 MiB sınırı, `trust: external_data`, Edge/Playwright uçtan uca WAV doğrulaması (278/278).
- **2.35.1:** OpenCode ücretsiz metin çağrısında yapılandırılmış hata satırında erken kapanış + açık kota/model hatası; Node offline subprocess fixture (279/279).
- **2.35.2:** `freeOnly: true` görev şartı — ilk kabul, bekleme sonrası ve takipte yalnız `billing=free` rota; kategori adı faturalama beyanı sayılmaz (280/280).
- **2.35.3 (Arena oturum dalı):** CI-01 düzeltmeleri — `windowsUriToWsl` Linux'ta `file:///d%3A/...` için null yerine WSL yolu döndürür (WSL izin aynalaması iki platformda aynı); `Pool.getQuota`/`selectLive` race zamanlayıcıları ve `runProcess` kill/exit-grace zamanlayıcıları await eden süreç için referanslı (tek seferlik CLI bağlamında asılı kalma/sonuç kaybı riski kapandı); remote klasör kaldırma testi platform-duyarlı; subagents fixture `totalMemory` stub'ı. Kanıt: yerel `npm test` 280/280 (0 başarısız, 5 Windows-only skip), `check`, `secrets` (120 dosya), `audit` 0 açık.

- **2.36.0 (Arena oturum dalı):** DOC-01..03 doküman hizalama — agent-api.md 2.32/2.34 öncesi sınırları kaldırıldı (32.768 tavanı, 7 gün/500 kayıt); architecture.md ilk paragrafı ve director-tasks.md Project Brain/Freebuff sahiplik anlatısı "ürün bağımsız, relay çağırana ait" biçimine alındı; operations.md aynı hizada; README sürüm başlıklarından arındırılıp kurulum/kullanım odaklı tek anlatıma indirildi (489→401 satır), sağlayıcı davranış notları birleştirildi. Kanıt: `npm test` 280/280, `check`, `secrets` (120 dosya), `audit` 0 açık.
- **CI-02 (sürüm numarasız test commit'i `f8cef64`, Arena oturum dalı):** windows-latest'te `test/preflight-safety.test.js` worktree testi düşüyordu — git uzun-form yol yazarken Node `mkdtempSync` 8.3 kısa-form üretiyor, dize karşılaştırması eşleşmiyordu (kaynak `repositorySettings()` doğruydu). Tanı için geçici branch-capture adımı (`permissions: contents: write`, `ci-test-output.txt` commit'i) eklendi, run `47577076618` çıktısı okundu; `realpathSync` yaklaşımı yetersiz kaldı (run `47578259200`); test `statSync` dev/ino dosya-kimliği karşılaştırmasına alındı. Kanıt: CI run `47579366366` ubuntu+windows yeşil. Ardından capture adımı ve `contents: write` izni kaldırıldı; `ci-test-output.txt` `.gitignore`'a alındı.
- **2.37.0 (Arena oturum dalı):** ERR-01 — hata kodu hizalama. `src/service-help.js` `serviceHelpActions` olarak dışa açıldı ve 19 görev-yüzeyi kodu (INVALID_WORKSPACE/WORKSPACE_DENIED/READ_PATH_DENIED, UNSUPPORTED_TASK_KIND/UNSUPPORTED_ADAPTER, ACCOUNT_UNSUPPORTED, INVALID_EFFORT/MODEL_VARIANT_CONFLICT/CATALOG_EFFORT_CHANGED, TASK_IN_USE/INVALID_STATE/SHUTTING_DOWN, SESSION_UNAVAILABLE/SESSION_UNSUPPORTED/SESSION_SCOPE_CHANGED, DISCOVERY_FAILED, EXECUTABLE_MISSING/SHELL_SHIM_DENIED) için eylem/tool/bayrak metni aldı; `docs/errors.md` tüm aracı-yüzlü kodları kapsayacak biçimde genişletildi (30→~50 kod, gruplu satırlar); `test/error-reference.test.js` üç yönlü sürükleyici kayıt testi. Kanıt: `npm test` 283/283, `check`, `secrets` (121 dosya), `audit` 0 açık.
