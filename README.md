# CLI Agent Pool

Yerel AI CLI aboneliklerini, token planlarını, ücretsiz modelleri ve özel API sağlayıcılarını
MCP üzerinden ortak bir görev havuzunda kullanın. Kendi yerel web ekranı ve standart MCP
arayüzü vardır. DeepSeek Harness, Hermes veya Project Brain bağımlılığı yoktur.

**Kapsam:** Çekirdek havuz servisi yalnızca yerel `127.0.0.1:43127` üzerinde
çalışır ve yerel CLI/model havuzunu yönetir. İsteğe bağlı **`CLI Agent Remote`**
(`remote/`, varsayılan `127.0.0.1:43128`, Tailscale için `--host tailscale`)
eşleştirilmiş tarayıcı/mobil istemciler için yerel havuza köprü kuran yardımcı
PWA sunucusudur. Gemini CLI desteği kaldırılmıştır.

### Ajanlar için kısa kullanım

2.33.0: **katalog** yalnızca sahibinin UI üzerinden havuzlara model ekleyip çıkarması içindir; dış ajanların muhatap olduğu arka uç yüzeyi **yalnız havuz kategorileridir (`pools`)**. Bir havuz kategorisine eklenmemiş modeller ajan keşfinde gizlidir ve doğrudan çağrılırsa `MODEL_NOT_IN_POOL` ile reddedilir. Kullanıcı belirli bir kategori (`group`) seçtiğinde yalnız o kategori kullanılır. `pool_help` kısa haritayı, hata kodu verilirse yalnız o sorunun çözüm yolunu sunar. Boş keşif sorguları bütün modelleri dökmez.

Havuz belli ise doğrudan çalıştırın; kaynak kodu veya bütün kataloğu taramak gerekmez:

```powershell
cli-agent-pool run --client "Proje ajanı" --description "Uygulama koordinatörü" --mode execute --group medium --workspace "D:\projeler\uygulama" --prompt "İstenen değişikliği uygula ve ilgili kontrolleri çalıştır"
cli-agent-pool pools --group medium
```

İkinci komut yalnız kategori üyeleri bilinmiyorsa gerekir. MCP'de birincil keşif `pool_list_pools`, ardından `pool_submit` → `pool_get_task(compact:true)`; diğer kısa keşif araçları `pool_catalog` (yalnız havuzlu modellerde filtre) ve `pool_quota_overview`.
Ajanlar MCP handshake yükü olmadan doğrudan yerel HTTP API'yi (`http://127.0.0.1:43127/api`) de sorgulayabilir:
`GET /api/catalog`, `GET /api/pools`, `GET /api/quotas`, `GET /api/model?route=R&model=M`, `GET /api/select`, `GET /api/help`.
CLI'da `cli-agent-pool quotas`, `cli-agent-pool model`, `cli-agent-pool api` komutları aynı hızlı uç noktaları kullanır.
Seçim, kota kontrolü ve native araç kapsamı havuz tarafından uygulanır.
1.9.0 Qoder CLI native giriş, katalog, text/read/write ve execute desteği ekler.
Ücretsiz/hesap kredili modeller yalnız hesabın gerçek erişimi ve native billing
kurallarıyla çalışır; desktop girişi tek başına CLI oturumu değildir.

## Gereksinimler

- Node.js 24.7 veya üstü (`node:sqlite` bu sürümde deneysel).
- Python 3.11 veya üstü; ek Python paketi yok.
- En az bir desteklenen AI CLI (`codex`, `claude`, `opencode`, `zcode`, `qwen`, `mcode`, `mmx`, `kimi`, `mimo`, `agy`, `omniroute`, `lmstudio`, `ollama`, `aider`, `kilocode`, `hermes` veya özel `custom` CLI).
- Yönetim ekranı için güncel bir web tarayıcısı; başka bir ajan uygulaması gerekmez.

## Kurulum, Masaüstü Kısayolu ve Skill Entegrasyonu

GitHub üzerinden klonladıktan sonra tek komutla global kurulum, otomatik CLI taraması,
**Masaüstü / Başlat Menüsü kısayolu (`CLI Agent Pool`)** ve **Skills Manager skill dağıtımı** yapılır:

```powershell
npm ci --ignore-scripts
npm run setup
```

`npm run setup` (veya global kurulum sonrası `cli-agent-pool install`) şu işlemleri otomatik yapar:
1. Paketi global npm dizinine (`%APPDATA%\npm\node_modules\cli-agent-pool`) kurar; böylece uygulama kaynak kod klasöründen bağımsız çalışır ve `cli-agent-pool` komutu her yerden çağrılabilir.
2. `%LOCALAPPDATA%\cli-agent-pool` (veya `~/.local/share/cli-agent-pool`) veri dizinini oluşturur ve bilgisayardaki tüm kurulu AI CLI'ları ile modellerini (`discover` + `scan-import`) havuza aktarır.
3. **Masaüstüne (`Desktop`) ve Başlat Menüsüne `CLI Agent Pool` kısayolunu ekler.** Kısayola çift tıkladığınızda siyah terminal penceresi açmadan arka plan servisini otomatik ayağa kaldırır ve **CLI Agent Pool** yönetim ekranını bağımsız bir uygulama penceresi olarak açar (`cli-agent-pool open`).
4. Bilgisayarınızda **Skills Manager** kuruluysa `skills/cli-agent-pool/SKILL.md` yeteneğini (`cli-agent-pool`) merkezi kütüphaneye kaydeder ve tüm kodlama ajanlarına (`antigravity`, `claude_code`, `codex`, `zcode`, `qwen_code`, `opencode`, `kimi` vb.) otomatik dağıtır.

### Servis Kapalıyken Bile Otomatik Ayağa Kalkma (Auto-Start)

Havuz servisi o an çalışmıyor bile olsa:
- Masaüstündeki **`CLI Agent Pool`** kısayoluna tıkladığınızda,
- Veya herhangi bir yapay zeka **Skill** üzerinden (`cli-agent-pool status`, `cli-agent-pool select`, `cli-agent-pool run`) ya da **MCP** üzerinden (`cli-agent-pool stdio`) havuza istek gönderdiğinde,

arka plan servisi (`127.0.0.1:43127`) **otomatik olarak başlatılır** ve görevi kesintisiz yürütür.

**Not:** `%LOCALAPPDATA%\cli-agent-pool` veri dizinini repository, OneDrive veya başka bir senkronizasyon klasörü içine koymayın. Token değerlerini sohbete, komut satırı argümanlarına veya Git'e yapıştırmayın.

Yerel `config.json` içinde `routes` tanımlayabilir veya doğrudan
web yönetim ekranından bağlantı ekleyebilirsiniz:

```json
{
  "port": 43127,
  "python": "python",
  "routes": [{
    "id": "codex-local",
    "adapter": "codex",
    "executable": "C:\\path\\to\\codex.js",
    "enabled": false,
    "billing": "subscription",
    "models": []
  }]
}
```

```powershell
node bin/pool.js refresh-models codex-local
node bin/pool.js validate
node bin/pool.js serve
cli-agent-pool stop            # Güvenli çıkış (--force ile aktif görevler varken kapatır)
```

`refresh-models <route>` komutu tüm adaptörlerde yerel/canlı model kataloğunu yeniler;
OpenCode ve ZCode üzerindeki ücretsiz modelleri (`:free` veya `cost.input === 0`) otomatik
olarak `free` grubuna ayırır. Mevcut manuel gruplar korunur.

## Ödeme / Plan Türleri, Özel API ve Özel CLI Desteği

Her bağlantı (`route`) aşağıdaki `billing` modlarından biriyle tanımlanır:

- `subscription`: Resmî CLI aboneliği (ChatGPT Plus/Pro, `claude.ai` Max/Pro vb.).
- `token_plan`: Sabit kotalı/abonelikli coding veya token planları (ör. Z.AI GLM Coding Plan `zcode`, Qwen/DashScope Coding Plan, MiniMax Token Plan `mcode`/`mmx`, Kimi Coding Plan `kimi`).
- `free_credits`: Günlük veya promosyon kredi tanımlı hesaplar (MiniMax Code `mcode` hesabındaki MiniMax Credits gibi). `mcode` mevcut hesap kredileriyle çalışabilir; Token Plan varsa MiniMax Code önce plan kotasını kullanır. `mmx` resmi CLI ise Token Plan odaklıdır ve günlük MiniMax Code kredilerini doğrulamaz.
- `free`: Ücretsiz modeller (ör. OpenCode ücretsiz modelleri, ZCode `longcat:free`, yerel `lmstudio`/`ollama`).
- `paid_api`: Kullanım başına ücretli API. Varsayılan olarak otomatik model seçimine (`autoSelect: false`) girmez; yalnızca `routeId` açıkça seçildiğinde veya kullanıcı `autoSelect: true` açtığında kullanılır.

### Özel API (Anthropic veya OpenAI Yuvası) ve Özel CLI (`custom`) Ekleme

Web yönetim ekranındaki **"Özel API / Token Planı Ekle"** veya **"Özel CLI aracı ekle"** formundan:

1. **Anthropic Uyumlu (`api.protocol: "anthropic"`)**: Claude Code CLI üzerinden `ANTHROPIC_BASE_URL` ve `ANTHROPIC_AUTH_TOKEN` izole alt süreç ortamına enjekte edilir.
2. **OpenAI Uyumlu (`api.protocol: "openai"`)**: OpenCode CLI üzerinden `OPENCODE_CONFIG_CONTENT` ile özel sağlayıcı (`@ai-sdk/openai-compatible`) ve görev bazlı salt-okunur/yazma izinleri enjekte edilir.
3. **Özel CLI (`adapter: "custom"`)**: Listede olmayan herhangi bir CLI aracını `argsTemplate` yer tutucularıyla (`{model}`, `{effort}`, `{workspace}`, `{prompt}`, `{kind}`) shell kullanmadan havuza ekleyebilirsiniz.

API anahtarları `config.json` içine yazılmaz; yerel veri dizinindeki `secrets/<secretRef>.key`
dosyasında saklanır ve tarayıcıya veya MCP istemcilerine hiçbir zaman geri döndürülmez.

**Ayarlar → Özel API sağlayıcısı ekle** bölümündeki **Gemini Developer API** ve
**DeepSeek API** şablonları resmî API adresini ve bir başlangıç modelini girer.
Gemini için faturalandırması kapalı bir AI Studio projesinin anahtarını kullanın.
DeepSeek için ayrı Platform API bakiyesi gerekir. İki bağlantı da modele havuz
üyeliği verilmesini ve bağlantının açıkça seçilmesini ister. Bu API’ler OpenCode’un
yerel dosya araçlarıyla çalışır. Dosya kapsamını görev türü ve CLI izinleri belirler.
Web sohbeti kotası bu API’lere aktarılmaz.

**Ayarlar → Hesap planları ve web sohbetleri** altında Codex, Claude Code ve
Antigravity kullanım hakları ayrı gösterilir. Aynı anda farklı hesaplarla
çalışmak için her hesabı kendi resmî CLI oturumunda yetkilendirin.

## Web sohbeti ve medya çıktıları

Yerel panelde veya Remote’da **Ayarlar → Web çıktısı aktarımı** bölümünü açın. ChatGPT, Gemini, Claude, DeepSeek, Qwen ve Kimi için kendi tarayıcı hesabınızda istemi gönderin. Google Flow ve Google Flow Music’te ürettiğiniz dosyayı indirin. Diğer web araçlarından gelen dosyaları da aktarabilirsiniz.

Metni yapıştırın veya indirdiğiniz dosyayı seçin. Pool, çıktıyı seçtiğiniz proje altında yeni bir `web-output-…` klasörüne kaydeder. Remote yalnızca paylaşılan ya da izin listesine alınan klasörlere yazabilir. Bir CLI ajanına dönen dosya yolunu vererek aynı projede devam edebilirsiniz.

Bu akış sağlayıcının kendi web kullanım hakkıyla çalışır. Ücretsiz hak hesabınıza ve bölgenize bağlıdır. Pool’da bir API anahtarı veya sağlayıcı bağlantısı açmanız gerekmez. İstem gönderimi ve sonuç seçimi tarayıcıda kullanıcı tarafından yapılır. [Google Flow kullanım hakları](https://support.google.com/flow/answer/16353333) · [Flow çıktısını indirme](https://support.google.com/flow/answer/16935308) · [Flow Music çıktısını indirme](https://support.google.com/flow/answer/17084348)

```powershell
cli-agent-pool web providers
cli-agent-pool web import --provider flow --workspace "D:\projeler\ornek" --file "C:\Users\ben\Downloads\video.mp4"
```

## Sağlayıcı Kapsamı ve CLI Giriş Yönlendirmesi

| Adaptör | Desteklenen Plan / Modlar | Otomatik Keşif / Kota | CLI Giriş Komutu |
|---|---|---|---|
| **Codex** (`codex`) | `subscription` | Canlı model/efor keşfi (`~/.codex/models_cache.json` + `codex app-server`) | `codex login` |
| **Claude Code** (`claude`) | `subscription`, `token_plan`, `paid_api` | `claude auth status` + Anthropic OAuth kullanım kotası (5 saat / 7 gün). Abonelik çalıştırmaları kullanıcı ayarındaki uç nokta yönlendirmesini atlar | `claude auth login` |
| **OpenCode** (`opencode`) | `free`, `token_plan`, `subscription`, `paid_api` | `opencode models --verbose` ve `~/.config/opencode/opencode.json` keşfi | `opencode providers login` |
| **ZCode / Z.AI** (`zcode`) | `token_plan` (GLM Coding Plan), `free`, `subscription` | Tek model: ZCode içinde seçili varsayılan GLM (`-p` model bayrağı sunmaz) + Z.AI monitor kotası (5 saat / haftalık, plan seviyesi) | `zcode login zai` |
| **Qoder** (`qoder`) | `free_credits`, modele özel doğrulanmış `free` | `qodercli status -o json` native giriş; `--list-models` exact katalog. Credit bakiyesi bilinmiyor | `qodercli login` |
| **Qwen CLI** (`qwen`) | `token_plan`, `subscription`, `free` | `~/.qwen/settings.json` model keşfi (`qwen3.8-max`, `deepseek-v4` vb.) | `qwen` |
| **MiniMax Code** (`mcode`) | `token_plan`, `free_credits`, `subscription` | `~/.minimax/config.yaml` (`MiniMax-M3`, `MiniMax-M2.7`) keşfi + Token Plan kotası; günlük MiniMax Credits bakiyesi bu quota API'sinde görünmez | `mcode login --region global` |
| **MiniMax CLI** (`mmx`) | `token_plan`, `subscription` | `mmx quota show` Token Plan kotasını, `mmx auth status` giriş türünü gösterir; MiniMax Code günlük kredilerini göstermez | `mmx auth login --recommend --region=global` |
| **Kimi Code** (`kimi`) | `token_plan`, `subscription` | `~/.kimi-code/config.toml` (`kimi-code/k3-256k`) + Kimi Code kullanım kotası | `kimi login --region global` |
| **Xiaomi MiMo** (`mimo`) | `token_plan`, `subscription` | `~/.mimocode` CLI keşfi (`mimo-v2-pro`) | `mimo providers login` |
| **Antigravity** (`agy`) | `subscription` | `agy models` + Cloud Code grup (5 saat / haftalık) ve model kotası; Argon kotası bildirilmezse bilinmiyor | `agy` |
| **OmniRoute** (`omniroute`) | `token_plan`, `free` | Yerel OmniRoute yönlendirici keşfi | `omniroute` |
| **LM Studio / Ollama** (`lmstudio`, `ollama`) | `free` (yerel) | `lms ls --json` ve `~/.ollama/models` yerel model keşfi | `lms status` / `ollama list` |
| **Aider / Kilo / Hermes / Custom** (`aider`, `kilocode`, `hermes`, `custom`) | `subscription`, `token_plan`, `free` | Otomatik ikili keşfi ve şablon tabanlı (`argsTemplate`) güvenli yürütme | İlgili CLI komutu |

### Çoklu hesap (Codex, Claude, Antigravity, Qoder, Qwen, ZCode, MiniMax, Kimi)

Her hesap ayrı bir bağlantıdır (`route`): kendi girişi, kendi kotası, kendi model
ve efor listesi vardır. Ayarlar ekranındaki **Yeni hesap ekle** düğmesi `codex-acc2`,
`claude-acc2`, `agy-acc2` gibi yeni bir izole profil açar. Açılan resmî CLI
penceresinde hesaba bir kez giriş yapılır ve **Girişi tamamladım, ekle** düğmesine
basılır; aynı e-posta ile eklenmiş bir bağlantı zaten varsa (`DUPLICATE_ACCOUNT`)
kopya bağlantı eklenmez. Bağlantı kartlarında ve model kartlarında her hesabın
e-posta adresi (`email`) gösterilir ve istenmeyen bağlantılar **Bağlantıyı sil**
düğmesiyle kaldırılabilir.

| CLI | Hesap izolasyonu | Profil yeri |
|---|---|---|
| Codex | `CODEX_HOME` | `<veri dizini>/profiles/codex/<profil>` |
| Claude Code | `CLAUDE_CONFIG_DIR` | `<veri dizini>/profiles/claude/<profil>` |
| Antigravity | Native Windows dosya tabanlı token (`USERPROFILE`/`HOME` + `WSL_DISTRO_NAME=cli-agent-pool`) | `<veri dizini>/profiles/agy/<profil>` |

Windows `agy` varsayılan olarak girişi Credential Manager'daki tek `gemini:antigravity` kaydında
tutar; ancak `WSL_DISTRO_NAME=cli-agent-pool` ortam değişkeni verildiğinde resmî Windows `agy.exe`
Credential Manager'ı atlayarak profil `HOME` altındaki `.gemini/antigravity-cli/antigravity-oauth-token`
dosyasını kullanır ve tarayıcı OAuth girişini açık tutar. Böylece WSL veya ikinci Windows kullanıcısı
gerekmeden tüm Antigravity hesapları doğrudan Windows üzerinde, aynı anda paralel çalışır ve
Windows dosya sistemine tam hızda erişir.

Sahibin Windows'taki Antigravity proje izinleri, izinli dosya yolları, `trustedFolders.json`,
`config.json` ve `mcp_config.json` ayarları giriş, katalog yenileme, servis açılışı ve **İzinleri eşitle**
düğmesiyle tüm native profillere otomatik kopyalanır; görev gönderimi izin oluşturmaz, kimlik bilgisi
asla kopyalanmaz.

**Antigravity kotası ve Argon.** Tüm native Windows Antigravity hesaplarının (`agy-local` ve `agy-accN`)
kotası hem Cloud Code (`fetchAvailableModels`) hem de `agy -p /usage --output-format json` ile paralel
okunur: Gemini (Pro ve Flash), Claude/GPT ve ayrı kotalı **Gemini 4 Argon** (`gemini-4-argon`) için
5 saatlik ve haftalık kalan yüzde, yenilenme saati ve hesap e-postası (`email`) eksiksiz raporlanır.

Hangi hesaba ne zaman geçileceği havuzun işi değildir: çağıran sistem
`pool_get_quotas` ile her bağlantının kotasını okur, `pool_catalog` / `pool_list_connections`
çıktısındaki `routeId`, `account` ve `email` alanıyla hesabı kendisi seçer.

### Büyük model sağlayıcıları ve token planları

Havuz modellere her zaman bir CLI üzerinden bağlanır; böylece modelin kendi araçları ve izin
sistemi bozulmadan çalışır. Resmî CLI'ı olan sağlayıcılar (OpenAI Codex, Anthropic Claude Code,
Google Antigravity/Gemini Argon, Qwen, Z.AI ZCode, Kimi, MiniMax, Xiaomi MiMo) doğrudan kendi
adaptörüyle kullanılır. Resmî CLI'ı olmayan veya token planını API anahtarıyla veren sağlayıcılar
(DeepSeek, xAI Grok, Meta Muse Spark API, OpenRouter ücretli/ücretsiz, kendi sağlayıcınız)
**Özel API / Token Planı Ekle** ile eklenir: Anthropic uyumlu uç noktalar Claude Code CLI,
OpenAI uyumlu uç noktalar OpenCode CLI üzerinden çalışır. Z.AI/BigModel, OpenRouter ve MiniMax
anahtarlarında kota/bakiye otomatik okunur; diğerlerinde bilinmiyor olarak gösterilir.
OpenRouter'ın OpenCode'a kayıtlı anahtarı için bakiye ve ücretsiz model günlük istek sınırı
(kredi 10$ altındaysa 50, üstündeyse 1000) OpenCode kartında görünür. Meta Muse Code gibi kurulu
başka bir CLI **Özel CLI** şablonuyla (`argsTemplate`) eklenebilir; doğrulanmamış yerleşik
adaptör uydurulmaz.

Yönetim ekranındaki **Kota, Plan ve Kredi Durumu** bölümü her bağlantının plan türünü,
varsa kalan kota yüzdesini, API protokol yuvasını ve giriş yapılması gerektiğinde
çalıştırılacak CLI komutunu gösterir.

Herhangi bir mevcut yerel proje klasörü MCP veya CLI üzerinden doğrudan kullanılabilir.
Havuzda klasör kaydı veya proje başına ek izin gerekmez; native CLI izinleri korunur.

## MCP Bağlantısı

Endpoint: `http://127.0.0.1:43127/mcp`, taşıma: **Streamable HTTP**.
Kodlama araçları için en kolay yol, yerel erişim anahtarını kendisi okuyan **stdio bağlantısıdır**:

```powershell
codex mcp add cli-agent-pool -- node D:\repositories\cli-agent-pool\bin\pool.js stdio
```

Diğer MCP istemcilerinde komut `node`, argümanlar
`["D:/repositories/cli-agent-pool/bin/pool.js", "stdio"]` olur.
Bu bağlantı yeni bir havuz oluşturmaz; çalışan tek HTTP servisine bağlanır.
Stdio bağlantısı havuz kapalıysa otomatik başlatır. İstemci yapılandırmasına sağlayıcı anahtarı,
abonelik tokenı veya Pool erişim anahtarı yazılması gerekmez.

İki keşif girişi: `pool_list_pools` (kategoriler) ve `pool_catalog` (katalog).
Kısa harita/hata başvurusu `pool_help`; çalıştırma `pool_submit` ve `pool_get_task`.
Katalog ve kategori model sayfaları varsayılan 12, en fazla 40 kayıt döndürür.

`pool_submit` için `prompt`, `workspace`, `kind` (`text`, `read`, `write`) ve
`idempotencyKey` gerekir. İsteğe bağlı `routeId`, `modelId`, `group`, `effort`,
`timeoutSeconds` alanları vardır. Otomatik seçimde abonelik, token planı, günlük kredi
ve ücretsiz modeller her zaman `paid_api` bağlantıların önünde yer alır.

## Bağımsız Yönetim Ekranı

`serve` komutu bir MCP adresi ve ayrı bir `dashboard` bağlantısı yazdırır.
Dashboard bağlantısı tek kullanımlıktır; açıldıktan sonra adres temizlenir ve
kalıcı, kendiliğinden yenilenen (HttpOnly / SameSite=Strict) oturum çerezi kullanılır. Tarayıcıya sağlayıcı
credential'ı, API anahtarı veya kalıcı MCP/yönetim anahtarı verilmez.

Ekranda kurulu CLI'lar, CLI bağlantısı ekleme, Özel API / Token Planı ekleme (Anthropic
veya OpenAI yuvası), manuel model grupları, ücretsiz model/plan rozetleri,
model/efor seçimi, görev başlatma, iptal, geçmiş ve kota/giriş durumu bulunur.

### Havuz ve çalışma alanı

Açılış ekranındaki ana havuzlar **Yüksek / Orta / Hafif**. Bir havuza tıklayın;
aşağıdaki **Codex, Claude, Qwen, ZCode…** sekmelerinden modeli bulun, küçük **Ekle**
düğmesine basın; açılan pencerede eforu ve hedef havuzu seçin. Üstteki havuz görünümü
değişmez. Aynı model farklı
havuzlara farklı eforlarla eklenebilir. Çıkar düğmesi yalnızca seçili havuzdaki
üyeliği kaldırır. Araç kataloğu ve havuzlar ayrı hiyerarşilerdir.

Kategoriler UI'da oluşturulabilir, yeniden adlandırılabilir ve kaldırılabilir.
High/medium/low/free başlangıç kategorileridir; özel kategoriler de kullanılabilir.
Bir model birden fazla kategoride bulunabilir. Üyelikteki efor varsayılandır;
çağıran desteklenen başka eforu seçebilir. Katalog yalnızca sahibinin UI üzerinden
havuzlara model ekleyip çıkarması içindir; dış ajanlar yalnızca havuz kategorilerine
eklenmiş modelleri keşfedip çalıştırabilir (havuz dışı model `MODEL_NOT_IN_POOL` ile
reddedilir). Kullanıcı açıkça bir kategori (`group`) belirlediğinde yalnız o
kategori geçerlidir. Kategoriden çıkarmak modeli yönetim kataloğundan gizlemez;
kapalı/gizli veya havuz dışı modeller dışarıya verilmez.

Kullanıcı onayından sonra eklenen model ve bağlantısı etkinleşir; CLI ayarlarını
inceleme, yerel oturum ve ücretli API otomatik seçim izinleri geçerliliğini korur.
Ücretli API için mevcut açık `paid_api` / `autoSelect` kuralları aynen uygulanır.
Bağlantı ve tarama ayarları ayrı **Ayarlar** sayfasındadır; bağlantılar ve ekleme
formları kapalı başlar. Katalog sayfalanmaz: havuz ve katalog kartları aşağı doğru uzar; iç içe
kaydırma alanları yerine Modeller sayfası kaydırılır. Başlıktaki ok ile havuzun
veya kataloğun tamamı kapatılabilir; açık/kapalı tercihi hatırlanır. Kapalı
modellerin etkinleştirme ve giriş kontrolleri kartın içindedir.

Claude sürümleri, kullanıcı istemi göndermeden CLI kontrol protokolünün
`resolvedModel` alanından alınır. `opus` gibi alias kayıtları kesin kimliklerle
birleştirilir; mevcut havuz üyelikleri korunur. Diğer araçların da tam katalog
kimlikleri gösterilir. Sağlayıcı sürüm bildirmiyorsa numara uydurulmaz. Görev
ayrıntısı istenen kimlik, havuz ve eforu, CLI olaylarında bildirilmişse gerçek
çalışan model kimliğini ayrı gösterir.

Kotalar Normal ve Mini görünümlerde her zaman açık görünür: büyük kalan yüzdesi,
ince ilerleme çubuğu, kullanım ve yenilenme zamanı gösterilir. Kullanım yüzdeleri
hesap kotasıdır; hesap ortak kotası model başına ayrı bakiye gibi sunulmaz. Kota,
kapalı bağlantılar için de okunabilir.
Kotalar harici bir araç olmadan havuzun kendi `src/quotas.js` katmanında okunur: Codex
native app-server; Claude, Z.AI, Antigravity, Kimi, MiniMax ve OpenRouter kendi resmî
kullanım uç noktalarından. Kimlik bilgisi resmî CLI'ın kendi deposundan yalnızca bellekte
okunur; kopyalanmaz, yazılmaz, yenilenen jeton geri kaydedilmez. Jetonun süresi dolmuşsa
bu "giriş gerekli" sayılmaz (CLI bir sonraki çalıştırmada yeniler); yalnızca hiç oturum yoksa
giriş istenir.
Desteklenmeyen veya ulaşılamayan bilgiler açıkça belirtilir. Yeni işten önce uygun
bağlantıların kotaları 15 saniyelik önbellekle yenilenir. Kota doluysa yeni iş aynı
havuzdaki uygun alternatife atanabilir; başlamış iş otomatik tekrarlanmaz.

**Modelleri tara** öncesinde kaydetmek gerekmez. Yeni katalog kalıcı olarak alınır;
kaydedilmemiş havuz/efor/bağlantı seçimleri taslak olarak korunur ve kendiliğinden
kaydedilmez. Sonrasında **Havuzu kaydet** kullanılır.

**Çağrılar** ekranı çalışan işleri ve son 50 tamamlanan isteği okunabilir biçimde
izletir. Model kartındaki **Test et**, izole çalışma klasöründe kısa metin testi
başlatır; kota, plan, etkinlik ve manuel havuz kuralları geçerlidir. İstemci adı
bildirilmediyse tahmin edilmez. Sohbet/composer ve proje seçimi bu ekrandan kaldırıldı;
ajanlar çalışma kökünü MCP/CLI üzerinden göndermeye devam eder.

Tamamlanan çağrıların çıktıları siz veya yetkili çağıran silene kadar tutulur.
Tamamlanma sonrası ve saatlik temizlik kayıtları, olayları ve idempotency anahtarlarını siler.
Çağrılar ekranındaki “Tamamlananları temizle” düğmesi elle temizlik sağlar; aktif ve inceleme bekleyen işler korunur. Resmî web sohbeti bağlantıları Ayarlar'dadır; tarayıcı oturumu
otomatik CLI çalışanı veya ücretsiz API erişimi sayılmaz.

**Kaydet** yalnızca değişiklik olduğunda etkinleşir; **Vazgeç** kaydedilmemiş
havuz/ayar değişikliklerini geri alır. Aynı üyeliği tekrar eklemek çoğaltmaz ve
varsayılan olarak mevcut eforunu korur. Efor adları Türkçe gösterilir; API değerleri
(low/medium/high vb.) değişmez. Kota sorgu sonucu ekranda JSON yerine bilgi olarak gösterilir.

Bağlı ajanlar için örnekler ve hata kodları: [Ajan API rehberi](docs/agent-api.md).

### Project Brain ve Freebuff

1 Kasım 2026 yerel uyumluluk kontrolünde Claude Opus/Sonnet/Haiku 5.5,
Antigravity'nin katalogdaki beş modeli, Codex Astra ve MiniMax Code Flash kısa
metin yanıtı verdi. Bu, dosya araçlarının veya her hesabın erişiminin kanıtı değildir.
Model kataloğu hesap erişimi garantisi vermez: Sol/Luna için ChatGPT CLI erişimi,
Fable için ek kullanım kredisi, Qwen/ZCode için kota ayrı denetlenir. Native Claude
kataloğu Fable 5.1 bildirir; 5.5 adı uydurulmaz. `CREDITS_REQUIRED` ek kullanım
kredisi gerektiğini bildirir; ödeme açılmaz. MiniMax Code account credits rotası
`free_credits` kullanır; kota API'si bakiyeyi göstermediğinden gerçek `mcode`
çağrısı başarılı olana kadar kullanılabilirlik bilinmiyor kalır. Ayrı `mmx` CLI
Token Plan içindir ve MiniMax Code kredilerini kullanmaz/doğrulamaz.

ZCode `-p` yolu yalnızca `zcode-default` modelini kabul eder; belirli GLM veya
free sağlayıcısını ZCode içinde seçmek gerekir. Desteklenmeyen model pinleme
varsayılan modele sessizce dönmek yerine `MODEL_UNAVAILABLE` verir.
WorkBuddyAI masaüstü kurulumunun varlığı bağımsız CodeBuddy CLI çalıştığını
kanıtlamaz; gömülü giriş noktasında eksik modül hatası doğrulanmıştır.
MiniMax Code yazma görevleri artık dosya araçlarını açan `standard` modda çalışır;
gerçek dosya oluşturma ve içeriği ana süreçten okuma doğrulanmıştır. `smart` izin
politikası salt okunur olmadığından bu adaptörde bağımsız `read` görevi sunulmaz;
Pool başka uygun okuma çalışanını seçer. `text` görevleri `lightweight` kalır.

Project Brain 3.3.0+ ayrı skill olarak kalır; görev planını ve kalite kanıtlarını
yönetir. Varsayılan ajan keşfi ve görev yürütmesi bu Pool'a bağlanır. Servis kapalıysa
başlar; çağıranın kategori/model tercihi, desteklenen efor ve kota rezervleri
uygulanır. Kayıp yanıt aynı istek anahtarıyla, başlamış görev mevcut kimliğiyle okunur.
Başarısız yazma görevi otomatik tekrarlanmaz. Ek bir Project Brain bağımlılığı yoktur.

Qwen için giriş terminal TUI’sidir: `qwen` açın, `/auth` → QwenCloud → Token Plan → International seçin ([resmî giriş kılavuzu](https://github.com/QwenLM/qwen-code/blob/main/docs/users/configuration/auth.md)). Qwen anahtarı ve sağlayıcı ayarını kendi `~/.qwen/settings.json` dosyasına kaydeder; Pool’a geri token göndermez. Pool seçili sağlayıcıda anahtar yapılandırmasını gösterir; bu, girişin veya kotanın doğrulandığı anlamına gelmez. Gerçek erişim kısa model yanıtıyla doğrulanır. Hesap değiştirince Pool’daki **Hesabı değiştir** ile `/auth` akışını yeniden açıp **Kontrol et** ile yerel durumu yenileyin. Güncel Qwen CLI’da `qwen auth status` kaldırılmıştır.

`cli-agent-pool rpc`, stdin üzerinden `{tool, arguments}` JSON alır; editörden bağımsız
19 ajan aracına erişim sağlar. `cli-agent-pool mcp-config` ise tokensız stdio bağlantı
ayarını üretir. Freebuff Desktop/CLI bunu `~/.agents/mcp.json` üzerinden kullanabilir.
Freebuff burada istemcidir; desteklenmeyen otomatik model yürütmesi uydurulmaz.
Tencent WorkBuddy de Settings → MCP/Connectors üzerinden aynı Pool MCP sunucusunu
yerel istemci olarak ekleyebilir ([resmî connector kılavuzu](https://open.workbuddy.cn/en/docs/connector)). Bu istemciler sağlayıcı hesabını Pool’a aktaran
login adaptörleri değildir; kendi araç güven/onay pencereleri geçerli kalır. Bağlantı
sonrası WorkBuddy araçlarını etkinleştirin, Freebuff MCP bağlantısını yeniden yükleyin
ve `cli-agent-pool status` ile Pool’un bağlantı durumunu kontrol edin.

Ayarlar içindeki **Tema** menüsünden Açık / Koyu / Sistem seçilir; tercih bu tarayıcıda hatırlanır.
Uygulama sürümü üst çubukta görünür; MCP ve CLI aynı paket sürümünü bildirir.

## Güvenli Çalışma

- Yalnızca yerel `127.0.0.1` loopback bağlantısı; yabancı Origin ve Host başlıkları reddedilir (isteğe bağlı `remote/` PWA ayrı eşleştirme kodu ve CSRF koruması kullanır).
- Agent token'ı `/manage` yönetim arayüzünü kullanamaz ve API anahtarlarını okuyamaz.
- Subprocess oluşturma shell kullanmaz; prompt çoğu adaptörde stdin üzerinden, yalnızca bunu desteklemeyen CLI'larda (`zcode`, `kimi`, `aider` ve özel `argsTemplate`) güvenli argv öğesi olarak taşınır.
- Python supervisor Windows Job Object (ve arka planda gizli masaüstü izolasyonu) veya POSIX process group kullanır.
- Pool çalışma klasörü kilidi veya `needs_review` karantinası uygulamaz; başarısız/kesilen yazma işleri doğrudan `failed` olur ve eşzamanlı yazma koordinasyonu çağıran orkestratöre aittir.
- Otomatik tekrar ve yürütme başladıktan sonra otomatik fallback yoktur.

## Kontroller

```powershell
npm test
npm run check
npm run secrets
npm audit --audit-level=moderate
git config core.hooksPath .githooks
```

Mimari ve kabul sınırları: [docs/architecture.md](docs/architecture.md).
Gizlilik ve güvenlik: [SECURITY.md](SECURITY.md).

### Katalog filtreleri ve görünüm (1.3.0)

Model kartındaki **Gizle** ile yalnızca o bağlantıdaki tam modeli, aynı modelin tüm
bağlantılardaki efor varyantlarını veya bir model ailesini gizleyebilirsiniz.
**Gizlenenler → Göster** işlemi kuralı kaldırır. Filtreler diğer taslak ayarlardan
bağımsız olarak anında kaydedilir; ajan listeleri/seçimi ve yeniden tarama da bu
kurallara uyar. Model üyelikleri silinmez; filtre kaldırıldığında tekrar görünür.
Örnek modeller otomatik kara listeye alınmaz.

Katalog **Araçlara göre / Model ailesine göre** ve **A → Z / Z → A** görünür.
Aynı modelin farklı abonelikleri ayrı bağlantı kartlarıdır. Havuzlarım da araç veya
model ailesine göre sıralanabilir. Bölümleri açıp kapatma, kota görünümü, seçili
havuz/araç/aile ve sıralama bu tarayıcıda korunur. Havuz kartlarında da ince kota
çubukları vardır. Geniş ekranın tamamı kullanılır; daraltıp büyütmek düzeni geri açar.

Antigravity modelleri `agy models` çıktısından alınır; Claude ve GPT dahil yalnızca
CLI'ın gerçekten bildirdiği kimlikler eklenir. Eski sabit Gemini listesi kullanılmaz.

**Giriş gerekli** uyarısındaki **Giriş yap** Windows'ta resmî CLI'ı görünür bir
terminalde açar. Giriş kullanıcı tarafından tamamlanır; **Kontrol et** önbelleği
beklemeden durumu yeniden sorgular. API bağlantıları anahtar ayarlarına yönlenir.
Bilinmeyen oturum bilgisi giriş yapılmış gibi sunulmaz; Ayarlar'da giriş eylemi de vardır.

Kartlar katalogdan üyelik gerektirmeden test edilebilir; kategori eforu varsayılandır.
Tema Ayarlar'dadır; bağlantı noktası ve simgeli işlemler üst çubuğu sade tutar.

### Kartlar ve çağrı izleme (1.5.0)

Havuz ve katalog aynı kart düzenini, farklı yakın zemin tonlarını kullanır.
İç model kaydırması yerine sayfa aşağı uzar; panellerin okları açık/kapalı durumunu
gösterir. Gizleme/gösterme kuralları hemen ve diğer taslak ayarlardan bağımsız kaydedilir.

Antigravity'de aynı sürümün efor varyantları tek modelde toplanır; gerçek native CLI
kimlikleri efor eşlemesinde korunur. Çakışan eski havuz eforları sessizce silinmez.
Sağlayıcının açıkça Argon'a bağlamadığı Gemini kotası Argon kotası olarak gösterilmez.
Native CLI credential dosyası bulunması tek başına çalışan oturum kanıtı değildir.

Windows Codex çalıştırmaları çalışma kökünü ve yerel Windows sandbox backend'ini
explicit seçer; yazma workspace-write, diğer görevler read-only sınırında kalır.
Kullanıcı ayarlarını yüklememek Windows sandbox ayarını yanlışlıkla düşürmez.

Model ekleme, havuza ekleme/çıkarma ve havuz eforu değişiklikleri hemen kaydedilir.
Diğer ayarlardaki bekleyen değişiklikler bu işlemle kaydedilmez. Kaydedilmemiş
ayar taslağı aynı tarayıcıda sayfa yeniden açıldığında geri yüklenir; kaydetme veya
vazgeçme işlemi taslağı temizler.

### Uygulayan alt ajanlar ve paralel görevler

Kodlama işlerinde `--kind write --mode execute` (MCP: `kind: "write", mode: "execute"`)
kullanın. Alt ajan çağıran projenin `--workspace` yolunda araçlarla değişikliği yapar,
kontrolleri çalıştırır ve kısa dosya/test/engel raporu döndürür. Native CLI izinleri,
kota ve ödeme kuralları korunur. `pool_get_task` için `compact: true` token tüketimini
azaltır. Pool çalışma klasörü kilidi koymaz; paralel yazma için ayrı Git worktree ve
ardından tek entegrasyon görevi kullanmak çağıranın sorumluluğundadır. `--wait` bekleme
bütçesini, `--timeout` çalışan CLI süresini belirler (varsayılan `0` = süresiz). Ayrıntılar:
[Ajan protokolü](docs/agent-api.md).

### Dosya kapsamı (1.8)

Native kodlama CLI'larında eski metin-only model kaydı dosya araçlarını kapatmaz.
İstek `kind: text/read/write` seçer; `write + mode: execute` işi uygular ve kısa
rapor döndürür. Native CLI izinleri ve kotaları korunur. Ayarlardaki Dosya araçları
seçimiyle bağlantının kayıtlı model kapsamı ayrıca sınırlandırılabilir. Sohbet CLI'ı
(MMX vb.) dosya aracı sağlamıyorsa yazma yeteneği varmış gibi gösterilmez.
Antigravity metin görevlerinde slash genişletmesi kapalıyken etkisiz kalan
`--mode plan` yerine oturumluk `agentMode: plan` kullanılır; native izinler değişmez.


### Director profili ve hazırlık kontrolü (2.2.0)

Uzun süren director görevleri için `pool_capabilities` ile `pb-director/1`
desteğini sorgulayın. Sahip oturumundan `cli-agent-pool preflight --route ROUTE
--model MODEL --workspace "D:/project"` çalıştırın; başarısız yetenekler native
izin düzeltmesini gösterir. Ardından aynı kapsamla `profile:"director"`,
`kind:"write"`, `mode:"execute"` gönderilebilir. İsteğe bağlı çıkış kancası,
devralma/kuyruk/boşta kalma süreleri ve bellekte tutulan `secretEnv` desteklenir.
Relay yönetimi ve halef seçimi çağırana aittir; Pool ikinci relay oluşturmaz.
Ayrıntılar: [director tasarımı](docs/director-tasks.md).

### Yönetim ekranı düzeni, çok boyutlu sıralama, iki tonlu uyarılar ve Gizlenenler (2.6.0)

- **Yalnızca UI "Tümünü Göster"**: Havuzlarım özet şeridindeki **Tümünü Göster** kartı, havuza alınmış tüm kategorilerdeki modelleri tek ekranda filtreleyip yönetmenizi sağlar; dış ajanlara (`/api/pools` ve MCP `pool_list_pools`) hiçbir zaman kategori olarak sunulmaz (`isCategoryId` `all`/`__all__` reddeder).
- **Çok boyutlu sıralama ve elle özel sıra**: Hem Havuzlarım hem Model kataloğu `A → Z`, `Z → A`, `Özel sıra (Elle ↑/↓)` (kart üzerindeki `↑`/`↓` ve tutamaçtan sürükle-bırak ile kalıcı `order`/`member.order`), `Model ailesi (Argon…)`, `Sağlayıcı yan yana`, `E-posta yan yana`, `Kota % (Yüksek/Düşük)`, `5 saatlik kota %`, `Haftalık kota %`, `Havuz kategorisine göre` ve `Sorunlular önce` seçeneklerini destekler.
- **Görünür e-posta ve iki tonlu durum vurgusu**: Her kartta bağlı hesabın tam e-posta adresi (`model-email-badge`) kesilmeden ve büyük puntoyla gösterilir. Giriş/abonelik hatası veya %0 kotası olan modeller **kırmızı**, giriş sorunu olmayıp kotası okunamayanlar **sarı** kart rengi + açık metin rozetiyle ayrılır; tek tıkla **Devre dışı bırak / Etkinleştir** yapılabilir ve **Kapalıları da göster** düğmesiyle kapalı bağlantılar denetlenebilir.
- **Kategorize Gizlenenler ve seçici geri yükleme**: Katalog altındaki katlanabilir **Gizlenenler** paneli nedenine göre (`Giriş / Abonelik sorunlu`, `Kotası okunamayan`, `Elle gizlenen`), aileye, araca veya e-postaya göre gruplar; aile/genel kurallar bölünerek yalnızca seçili modeller tekil ya da topluca (`Kotası bilinmeyenleri geri yükle`, `Giriş sorunluları geri yükle`) geri yüklenebilir.
- **Arka plan penceresi yok, Tek Tık Güncelle & Güvenli Çıkış**: `src/supervisor.py` ve `src/preflight.js` Windows arka plan çağrılarında terminal penceresi açmaz; üst çubuktaki **Güncelle** kurulumu ve skill dağıtımını yeniler, **Güvenli çıkış** (ve `cli-agent-pool stop`) aktif görev kontrolüyle servisi kapatır.

### Otomatik canlı model çekme, Hydrogen/Fable eşleme ve Ayarlar model filtresi (2.7.0)

- **Çoklu adaptörde otomatik model çekme**: `scan_import` ve açılış senkronizasyonu (`autoSyncCatalogs`), Codex (`models_cache.json` + CLI önbellekleri), Claude, Antigravity, Qoder, OpenCode, MiMo, LM Studio ve Ollama için canlı kataloğu paralel çeker ve her bağlantının kendi rotasına ekler; yeni çıkan modeller varsayılan olarak sisteme dahil olur.
- **Hydrogen ve Fable aileleri + Antigravity kota eşlemesi**: `gemini-4-hydrogen` (ve diğer `hydrogen` / `fable` modelleri) kendi ailesinde sınıflandırılır; Antigravity `agy -p /usage` çıktısındaki `"Gemini Models"` kovası `hydrogen` modellerine ve `"Claude and GPT models"` kovası `fable` modellerine 5 saatlik / haftalık kota penceresi olarak bağlanır.
- **Ayarlarda hesaba bağlı modeller listesi ve dışlama filtresi**: **Ayarlar → Bağlantı ve hesap ayarları** altında her hesabın tüm kayıtlı ve yeni çekilen modelleri görünür bir liste (`route-models-panel`) olarak açılır; **Model sürümlerini yenile** ile doğrudan buradan yenilenir. İşaretlenen modeller `reason: "settings"` filtresiyle işaretlenerek Model kataloğu ve Havuzlara hiç girmez (yine de Modeller sayfasındaki **Gizlenenler → Ayarlarda filtrelenenler** altından görülebilir).

### İki katmanlı Araç → Abonelik sekmesi, birleşik Model Ailesi filtresi ve gruplu Ayarlar (2.8.0)

- **Araç → Abonelik → Model Ailesi hiyerarşisi**: Havuzlarım, Model kataloğu ve Gizlenenler panelleri üst satırda alfabetik **Araç** sekmelerini (`Antigravity`, `Claude`, `Codex`, `Qoder`, `Qwen`, `ZCode`…), bir araç seçildiğinde hemen altında o araca ait **Abonelik** alt sekmelerini (varsayılan `Tümü` seçili + e-posta / API / `Varsayılan abonelik`; gereksiz `-local` sonekleri kaldırıldı) ve son satırda **Model ailesi** filtrelerini (`Tüm aileler`, `Argon`, `Hydrogen`, `Fable`…) birlikte sunar.
- **Kaza önleyici Gizlenenler ekranı**: Tek tıkla yanlışlıkla gizleme kuralını silebilen `×` kural butonları kaldırıldı; modeller yalnızca bilinçli seçim (`Seçilenleri geri yükle` veya kart üzerindeki `Geri yükle`) ile kataloga geri alınır.
- **Araç bazlı sekmeli Ayarlar (`Ayarlar → Bağlantı ve hesap ayarları`)**: Her araç üstte alfabetik tek sekme olarak listelenir; alt sekmelerde o aracın tüm abonelikleri (e-posta, API veya `Varsayılan abonelik`), her aboneliğin kendi giriş/çıkış/kota kontrol çubuğu (`.subscription-session-bar`) ve model ailesine göre filtrelenebilen model onay listesi yer alır.
