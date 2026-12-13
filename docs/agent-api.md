# Kısa ajan haritası

MCP: `cli-agent-pool stdio`. HTTP API (`http://127.0.0.1:43127/api`), CLI ve stdin JSON RPC aynı yerel servisi paylaşır.
Normal kullanım repository taraması, `src/`/`docs/` okuması veya politika sorgusu gerektirmez.

## Hızlı HTTP API (MCP handshake ve ekstra token maliyeti olmadan)

Servis kapalıysa `cli-agent-pool ensure` komutu arka plan servisini otomatik başlatır.
Salt-okunur keşif uç noktaları `127.0.0.1` üzerinde ek anahtar gerektirmeden çalışır (hesap e-postası gibi kimlik alanları yalnızca Bearer `access-token` ile döndürülür):

| Amaç | HTTP İsteği | MCP Aracı / CLI |
| --- | --- | --- |
| Uç nokta haritası | `GET /api` | `cli-agent-pool api` |
| Servis sağlığı | `GET /api/health` | — |
| Katalog kaynakları (yalnız havuzlu) | `GET /api/catalog` | `pool_catalog {}` / `cli-agent-pool catalog` |
| Filtreli havuz model sayfası | `GET /api/catalog?billing=free&kind=write&q=flash&limit=12` | `cli-agent-pool catalog --billing free --kind write --query flash` |
| Birincil kategori özetleri | `GET /api/pools` | `pool_list_pools {}` / `cli-agent-pool pools` |
| Kategori modelleri | `GET /api/pools/research` | `pool_list_pools {group:"research"}` / `cli-agent-pool pools --group research` |
| Tek havuz modeli + cached kota | `GET /api/model?route=qoder-local&model=Qwen3.8-Flash` | `cli-agent-pool model --route qoder-local --model Qwen3.8-Flash` |
| Tüm cached kotalar | `GET /api/quotas` | `pool_quota_overview {}` / `cli-agent-pool quotas` |
| Canlı kota / giriş | `GET /api/quotas/qoder-local?live=1` (Bearer token) | `pool_get_quotas {routeId:"qoder-local"}` / `cli-agent-pool quotas --route qoder-local --live` |
| Model önerisi | `GET /api/select?kind=write&mode=execute` | `pool_select` / `cli-agent-pool select --mode execute` |
| Harita / hata yardımı | `GET /api/help?code=AUTH_REQUIRED` | `pool_help {code:"AUTH_REQUIRED"}` / `cli-agent-pool help-code --code AUTH_REQUIRED` |
| Tarayıcıda elle üretim ve çıktı aktarımı | `GET /api/web/providers` | `pool_web_providers {}` / `cli-agent-pool web providers` |
| Görev başlat / izle | `POST /api/tasks` · `GET /api/tasks/<id>` (Bearer token) | `pool_submit` · `pool_get_task` / `cli-agent-pool run` |
| Anahtarla görev bul | `GET /api/tasks/by-key?idempotencyKey=KEY` | `pool_find_task` / `cli-agent-pool task --key KEY` |
| Sohbetin son turuna mesaj | `POST /api/conversations/<id>/follow-up` | `pool_follow_up {conversationId, …}` / `cli-agent-pool run --conversation ID` |
| Aynı oturuma takip mesajı | `POST /api/tasks/<id>/follow-up` | `pool_follow_up` / `cli-agent-pool run --after ID` |
| Rapor dosyasını oku | `GET /api/tasks/<id>/file?file=PATH` | `pool_read_artifact` |
| Görevi ve kayıtlı çıktısını sil | `DELETE /api/tasks/<id>` | `pool_delete_task` / `cli-agent-pool task ID --delete` |
| Görev listesi / iptal | `GET /api/tasks?limit=20` · `POST /api/tasks/<id>/cancel` (Bearer token) | `pool_list_tasks` · `pool_cancel_task` |
| Yetenek sözleşmeleri / bağlantılar | `GET /api/capabilities` · `GET /api/connections` | `pool_capabilities` · `pool_list_connections` |
| Araç geçidi (herhangi bir pool aracı) | `POST /api/tools/<tool>` (Bearer token) | aynı aracın MCP karşılığı |

Sayfalarda nextOffset varsa sonraki sorgunun offset alanına koyun. Varsayılan
12, en fazla 40 kayıt; boş sorgular bütün modelleri dökmez. Dış ajanlar yalnız
sahip havuz kategorilerine eklenmiş modelleri görür; tam katalog yalnızca
sahip arayüzüne açıktır. Kategoriler bir modeli farklı varsayılan eforlarla
içerebilir. Her model kaydında exact modelId/routeId, araç kapsamı, efor ve
cached kota vardır. Kota bilinmiyorsa unknown; canlı kontrol ayrı sorgudur.
Önbellek kota özetinde `scope: "model"` kalan yüzdenin hesap genelindeki bir ortak bakiyeyi temsil etmediğini gösterir. Model ayrıntısından veya bağlantının ilgili kota penceresinden kullanılabilir kotayı okuyun.

### Web çıktısı

Keşif yanıtı `mode: "browser_handoff"`, `requiresHuman: true`, sağlayıcı adresleri ve dosya biçimlerini döndürür. Ajan, operatöre sağlayıcıyı ve hedef projeyi iletir. Operatör istemi tarayıcıda gönderir ve çıktıyı panelden veya `cli-agent-pool web import --provider ID --workspace MUTLAK_YOL --file DOSYA` komutuyla aktarır. Bu sağlayıcılar Pool model seçimine katılmaz.

Yerel operatör HTTP ile `POST /api/web/import` çağırabilir. `Authorization: Bearer <management-token>` ve `Content-Type: application/json` gerekir. JSON, `provider`, `workspace`, `name` ve tam olarak bir `text` veya `base64` alanı alır. Başarılı yanıt 201, `path`, `relativePath`, `size` ve `trust: "external_data"` döndürür. Boyut sınırı 32 MiB. Bir dosyayı işleyen ajan bunu dışarıdan gelen veri olarak ele alır.

## Çalıştırma

Birincil keşif `pool_list_pools` iledir; bilinen havuz modeli/kategori için
doğrudan `pool_submit`. `group` verildiğinde seçim kesinlikle o kategoriyle
sınırlandırılır (kullanıcının belirttiği kategori her şeyi ezer). Havuz
kategorilerinde olmayan modeller `MODEL_NOT_IN_POOL` ile reddedilir.
Desteklenen bir `request.effort` kategori varsayılanını geçersiz kılar.
Ücretsiz rota şartı için `freeOnly: true` kullanın. `pool_select`, `pool_submit`, `pool_follow_up`, `GET /api/select?kind=text&freeOnly=1` ve CLI `select` / `run --free-only` aynı kuralı uygular. Kategori adı tek başına ödeme türünü sınırlamaz. Görev kabulünde, yürütme öncesinde ve takip mesajlarında `billing=free` aranır.

Kota pencerelerini tek seferde almak için `GET /api/quotas?includeWindows=1` veya `pool_quota_overview {includeWindows:true}` kullanın. Varsayılan liste kısa kalır. Canlı sorgu gerektirmez.

Görev listesi ve ayrıntısındaki `timing` alanı sunucu ölçümüdür. `receivedAt` görev kabulünün başlangıcı, `created` kuyruk kaydıdır. `admissionMs` seçimi, `queueMs` kuyrukta geçen süreyi, `setupMs` izin ve çalıştırma hazırlığını, `runMs` ise adaptörün çalışmasından son duruma kadar geçen süreyi gösterir. `totalMs` bu dört aşamayı kapsar. Etkin görevde `elapsedMs` ve son etkinlikten bu yana geçen `silentMs` bulunur; `timeoutSeconds` `0` ise görev süresiz çalışır. Ağ ve arayüz yenilemesi dışarıda kalır.

`firstOutputMs` çalıştırmadan ilk boş olmayan CLI stdout satırına kadar geçen süredir ve `runMs` içindedir. Bir oturum olayı da bu ölçümü başlatabilir. İlk metin ya da token gecikmesi çıkarılamaz. `firstOutputAt`, `lastOutputAt` ve `firstEventAt` ayrı zamanlardır. `lastActivity` sessizlik denetiminde çalıştırma başlangıcını da kabul eder. Eksik ölçüm `null` döner. Eski görevde `receivedAt` yoksa toplam kuyruk kaydından başlar. Kesintide bitiş, kesintinin saptandığı an olabilir.

~~~json
{"prompt":"İstenen değişikliği uygula ve kontrol et.","workspace":"D:/projeler/uygulama","kind":"write","mode":"execute","routeId":"qoder-local","modelId":"Qwen3.8-Flash","clientLabel":"Proje ajanı","submitterDescription":"Uygulama koordinatörü","idempotencyKey":"implement-001"}
~~~

Kategori isteği için routeId/modelId yerine group kullanın. Text/read işleri
kind:text veya read; uygulama/değişiklik kind:write ve mode:execute kullanır.
Sonucu pool_get_task {taskId} ile okuyun: varsayılan compact, prompt/event dump yok.
Ayrıntı gerçekten gerekirse compact:false. report/gerçek dosyaları kontrol edin.
Yanıt kaybında aynı içerik ve anahtarla aynı göreve dönün; started write tekrar edilmez.

~~~sh
cli-agent-pool pools
cli-agent-pool pools --group research
cli-agent-pool catalog --billing free
cli-agent-pool catalog --view models --limit 8
cli-agent-pool run --client "Proje ajanı" --description "Uygulama koordinatörü" --mode execute --group research --workspace "/project" --prompt "Görevi uygula"
cli-agent-pool help-code --code AUTH_REQUIRED
~~~

RPC stdin biçimi: {"tool":"pool_catalog","arguments":{"billing":"free"}}.
Çağıranın workspace'i mutlak, mevcut yerel dizindir; ayrıca Pool kaydı gerekmez.

## Sorun çıkarsa

Hata kısa error.code/message ve pool_help yönlendirmesi verir. Normal keşifte
hata kılavuzu veya tam görev geçmişi yüklenmez. [Hata başvurusu](errors.md) yalnız
ilgili sorun için okunur. Başarısız veya yarım kalan yazma görevleri doğrudan
`failed` olur; otomatik replay veya başka modele kör tekrar yok. Kapalı/gizli
modeller hiçbir girişten verilmez. Ücretli API billing, native izinler, model
yetenekleri ve kota rezervleri geçerlidir; seçim/gruplama yetki modu yoktur.
Kategoriden çıkarma sahip UI kataloğunu silmez ama ajanın o modele erişimini
kapatır (`MODEL_NOT_IN_POOL`). Kategoriler UI'da oluşturulur, adlandırılır,
kaldırılır.

Birden fazla istemci aynı servisi kullanabilir; Pool çalışma klasörü kilidi veya
karantina (`needs_review`) uygulamaz, eşzamanlı yazma koordinasyonu çağırana
aittir. Native CLI dosya/komut araçlarını kullanır. Execute raporu JSON
status, summary, files, checks, research, blockers alanlarından oluşur; özet kısa
tutulur (girdi/çıktı için karakter tavanı veya varsayılan görev zaman aşımı yoktur).
Tam protokol ayrıntısı yalnız gerekirse paketli skill references/operations.md
dosyasında bulunur.

### Sohbet kimliği ve takip mesajları

Her sohbet için ilk görevden dönen `conversationId` değerini saklayın. Her yeni mesajda aynı sohbet kimliğini, yeni `prompt`, `clientLabel`, `submitterDescription` ve yeni `idempotencyKey` gönderin. Yalnız teslimi belirsiz aynı mesaj için aynı anahtarı tekrar kullanın. HTTP takip yolunda kimlik URL'dedir. MCP `pool_follow_up` çağrısında `conversationId` veya `taskId` alanlarından birini kullanın. `pool_submit` ve `POST /api/tasks` ile de `conversationId` verilebilir. Bu durumda ilk görevdeki workspace, kind ve mode korunmalıdır. `afterTaskId` ya da `sessionId` ile birleştirmeyin. Eski sohbet metnini veya önceki ekleri isteme eklemeyin.

Görev ayrıntısındaki `sessionStatus` ilk oturum açılışında `starting` ve kimlik bildirildiğinde `created` olur. Takipte `pending` beklemeyi, `confirmed` kimlik eşleşmesini, `unconfirmed` CLI'ın kimliği tekrar bildirmediğini, `skipped` başlatılmadan iptali gösterir. `changed` veya `unavailable` durumunda oturumu inceleyin. Pool farklı bir oturuma geçmişi kopyalamaz. Desteklenmeyen adaptörler `SESSION_UNSUPPORTED`, kayıp oturum `SESSION_UNAVAILABLE`, bilinmeyen veya tamamen silinmiş sohbet `NOT_FOUND` döndürebilir. Yeni sohbet açmak için kimliksiz ilk görev gönderin.

Bağımsız görevler bellek ve kapasite sınırına kadar paralel başlar. Aynı konuşmaya
takip mesajı sıraya alınır ve önceki CLI kapandıktan sonra kayıtlı oturumdan devam
eder. Sıradaki mesajı kendi görev kimliğiyle iptal edin. Görevlerin varsayılan
zaman sınırı yoktur. Çıktılar açıkça silinene kadar saklanır; tamamlanan kayıtlar
otomatik silinmez, temizlik yalnızca seçilen bitmiş çağrıları siler ve aktif
görevleri korur. Gerekli raporları dışarı kopyalayın; idempotency anahtarları
kayıt silinene kadar geçerlidir.


## Director mechanisms

`pool_capabilities` discovers `pb-director/1` and optional features. Director
profile, verified preflight, task linking, deadlines, quota-barrier/handoff
supervision, secret environment delivery and durable exit hooks are described in
[director design](director-tasks.md) and the packaged skill operations reference.
Relay decisions stay with the caller; Pool has no relay state machine.

`pool_preflight` accepts routeId, modelId, effort, workspace, capabilities,
readPaths, force; returns a cached result or `{id,taskId,state}`. Task retrieval
exposes `preflight` and `parentTaskId`, including compact mode. Status results
carry current, ready, checkedAt, retryAfter, error and capability details.
`pool_preflight_status` reads without a model call (requires Bearer token).
Worker bridges cannot run preflight/resolve (`pool_preflight`, `pool_preflight_status`,
`pool_resolve_task`) or create director lifecycle hooks; a valid running director
token can submit a preflight-ready successor (without attaching new
`onExit`/`secretEnv`) and acknowledge its own takeover (`pool_ack_task`).

Director optional fields are `onExit`, `ackDeadlineSeconds`,
`startDeadlineSeconds`, `idleTimeoutSeconds`, `stopOnQuotaBarrierPercent`,
`supersedesTaskId`, `secretEnv` (PB_ names only). See the design for limits and
restart semantics. The service injects `CLI_AGENT_POOL_TASK_ID`,
`CLI_AGENT_POOL_TASK_TOKEN` and `CLI_AGENT_POOL_WORKER` and strips/redacts
secret values before persistence. Never encode a secret in prompt or hook argv.
