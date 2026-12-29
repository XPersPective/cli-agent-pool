// Shared EN/TR localization layer for CLI Agent Pool (web/) and CLI Agent Remote (remote/public/).
// Default language is English ('en') so fresh installs always open in English, with instant
// lossless switching between English and Turkish persisted in localStorage.
// Untrusted content (model output, prompts, code blocks, emails, route/model IDs) is never translated.

export const LANG_STORAGE_KEY = 'cli-agent-pool-lang';
export const SUPPORTED_LANGS = Object.freeze(['en', 'tr']);

const TR_TO_EN = new Map([
  ['Diğer filtreler', 'More filters'],
  ['Palet', 'Palette'],
  ['Renk paleti', 'Color palette'],
  ['Arduvaz Stüdyo', 'Slate Studio'],
  ['Adaçayı & Keten', 'Sage & Linen'],
  ['Nordik Karbon', 'Nordic Carbon'],
  ['Arduvaz', 'Slate'],
  ['Adaçayı', 'Sage'],
  ['Karbon', 'Carbon'],
  ['Kart', 'Card'],
  ['Model kart görünümü', 'Model card view'],
  ['Standart', 'Standard'],
  ['Kompakt', 'Compact'],
  ['Mini + Yenilenme', 'Mini + Reset'],
  ['Satır', 'Row'],
  ['Yerleşim', 'Layout'],
  ['Yerleşim düzeni', 'Layout style'],
  ['Odaklı', 'Focused'],
  ['Yan Kategoriler', 'Side Categories'],
  ['UI öğe ve tema kataloğu', 'UI element & theme catalog'],
  ['Palet ve Kart Yoğunluğu', 'Palette & Card Density'],
  ['Ortak UI kataloğu üzerinden Pool ve Remote renk paleti ile kart yoğunluğunu seçin.', 'Choose the shared Pool and Remote color palette and card density from the UI catalog.'],
  ['Kart yoğunluğu', 'Card density'],
  ['Açılır Menüler & Seçiciler', 'Dropdowns & Selectors'],
  ['Düğmeler', 'Buttons'],
  ['Durum & Kota Rozetleri', 'Status & Quota Badges'],
  ['Model Kart Varyasyonları', 'Model Card Variations'],
  ['Diyalog & Güvenli Onay', 'Dialogs & Safe Confirmation'],
  ['Birincil', 'Primary'],
  ['İkincil', 'Secondary'],
  ['Tehlikeli', 'Danger'],
  ['İlk odak: Vazgeç', 'Initial focus: Cancel'],
  ['Esc: Kapat', 'Esc: Close'],
  ['Bu tarayıcı', 'This browser'],
  ['Yerel servis', 'Local service'],
  ['API anahtarını girin.', 'Enter the API key.'],
  ['Devam etmek için plan türünü onaylayın.', 'Confirm the plan type to continue.'],
  ['Etiketleri denetle', 'Check for updates'],
  ['Kotalar', 'Quotas'],
  ['Otomatik Model', 'Automatic model'],
  ['Otomatik güncelleme açıldı.', 'Automatic updates enabled.'],
  ['Otomatik güncelleme kapatıldı.', 'Automatic updates disabled.'],
  ['Havuz modelleri yükleniyor…', 'Loading pool models…'],
  ['Havuz modelleri yüklenemedi.', 'Pool models could not be loaded.'],
  ['Havuzda model yok.', 'This pool has no models.'],
  ['Seçili model bu havuzda yok.', 'The selected model is unavailable in this pool.'],
  ['Havuzları Aç', 'Open pools'],
  ['Eşleşen model yok.', 'No models match.'],
  ['Aramayı temizle', 'Clear search'],
  ['Gönderim için uygun model yok.', 'No model is eligible for sending.'],
  ['Ölçüm yok', 'No measurement'],
  ['Servise ulaşılamıyor.', 'Service is unreachable.'],
  ['Bağlantı kontrol ediliyor…', 'Checking the connection…'],
  ['Bu cihaz', 'This device'],
  ['Havuz yönetimi', 'Pool management'],
  ['QR oluşturuluyor…', 'Generating QR code…'],
  ['QR kodu hazır.', 'QR code ready.'],
  ['QR kodu oluşturulamadı.', 'Could not generate the QR code.'],
  ['QR kodunun süresi doldu. Yeni bir kod üretin.', 'The QR code has expired. Generate a new code.'],
  ['Güncellemeler', 'Updates'],
  ['Kurulu sürüm', 'Installed version'],
  ['Yüklü sürüm', 'Installed version'],
  ['Yeniden başlatma bekliyor', 'Restart pending'],
  ['Uygulama güncellemeleri', 'Application updates'],
  ['Açıkken yeni bir GitHub sürüm etiketi (vX.Y.Z) çıktığında görevler boşta ise indirilir, kurulur ve servis otomatik yeniden başlatılır. Kapalıyken yalnız bildirim gösterilir; "Güncelle"ye tıkladığınızda güncellenip yeniden başlar.', 'When enabled, a new GitHub release is installed when idle and the service restarts. Otherwise you receive a notification and can update manually.'],
  ['Yalnızca GitHub sürüm etiketi (vX.Y.Z) yükseltildiğinde güncelleme algılanır; sıradan commit/push değişiklikleri güncellemeyi tetiklemez.', 'The updater checks for new GitHub release tags (vX.Y.Z). Regular commits do not trigger updates.'],
  ['Bağlantı ve kotalar', 'Connections and quotas'],
  ['Etkin', 'Active'],
  ['Tamamlanan', 'Completed'],
  ['Durdurulan', 'Stopped'],
  ['5s', '5h'],
  ['1g', '1d'],
  ['7g', '7d'],
  ['30g', '30d'],
  // Navigation & shell (Pool)
  ['Modellere geç', 'Skip to models'],
  ['Ana ekranlar', 'Primary views'],
  ['Modeller', 'Models'],
  ['Çağrılar', 'Calls'],
  ['Ayarlar', 'Settings'],
  ['Değişiklikleri geri al', 'Discard changes'],
  ['Değişiklikleri kaydet', 'Save changes'],
  ['Bağlantı ve kotaları yenile', 'Refresh connections and quotas'],
  ['Remote Sohbet', 'Remote Chat'],
  ['CLI Agent Remote sohbet ve telefon QR penceresini aç', 'Open CLI Agent Remote chat and phone QR window'],
  ['Güncelle', 'Update'],
  ['Kurulumu, kısayolları ve skill dağıtımını yenile; sürüm değişirse servis otomatik yeniden başlar', 'Refresh install, shortcuts, and skill deployment; restarts automatically if the version changed'],
  ['Güvenli çıkış', 'Safe exit'],
  ['Arka plan servisini güvenli şekilde kapat ve çık', 'Safely shut down the background service and exit'],
  ['Bağlanıyor', 'Connecting'],
  ['Bağlanıyor…', 'Connecting…'],
  ['Bağlantıyı yenile / yeniden bağlan', 'Refresh / reconnect'],
  ['Windows arka plan konsol izni', 'Windows background console permission'],
  ["Windows 11'de arka plan CLI kontrollerinin boş terminal hatası (0x800700e8) açmasını önlemek için Varsayılan Konsol ayarına izin verin.", 'Allow the Default Console setting on Windows 11 to prevent background CLI checks from throwing empty terminal errors (0x800700e8).'],
  ['İzin Ver ve Düzelt', 'Allow & Fix'],
  ['Bildirimi kapat', 'Dismiss notification'],
  ['Kimlik bilgileri ve API anahtarları yalnızca bilgisayarınızdaki yerel veri klasöründe tutulur.', 'Credentials and API keys are stored strictly in the local data directory on this computer.'],
  ['Dil', 'Language'],
  ['Dil / Language', 'Language'],
  ['Türkçe', 'Turkish'],

  // Pool view toolbar & filters
  ['Ajan havuzu', 'Agent pool'],
  ['Görünüm', 'View'],
  ['Kota ve durum filtresi', 'Quota and status filter'],
  ['Tüm durumlar / kotalar', 'All statuses / quotas'],
  ['Hazır (kotası bilinen)', 'Ready (known quota)'],
  ['Kotası bilinen (tümü)', 'Known quota (all)'],
  ['Kotası ≥ %50', 'Quota ≥ 50%'],
  ['Kotası < %20', 'Quota < 20%'],
  ['5 saatlik kotası ≥ %50', '5h quota ≥ 50%'],
  ['Haftalık kotası ≥ %50', 'Weekly quota ≥ 50%'],
  ['Kotası okunamıyor', 'Quota unavailable'],
  ['Sorunlular (Giriş / Abonelik / Kota %0)', 'Issues (Auth / Subscription / 0% quota)'],
  ['Giriş / Abonelik sorunu olanlar', 'Auth / subscription issues'],
  ['Yalnızca etkin modeller', 'Enabled models only'],
  ['Devre dışı modeller', 'Disabled models'],
  ['Kapalı modelleri göster', 'Show disabled models'],
  ['Kapalı modelleri gizle', 'Hide disabled models'],
  ['Etkin bağlantılardaki devre dışı bırakılmış modelleri göster/gizle', 'Show/hide disabled models on active connections'],
  ['Normal (açık kotalı) ve Mini kart görünümü arasında geçiş yap', 'Toggle between Normal (expanded quotas) and Mini card view'],
  ['Gizlenenler', 'Hidden'],

  // Pool & Catalog & Hidden panels
  ['Havuzlarım', 'My Pools'],
  ['Havuzlar', 'Pools'],
  ['Havuz üyeleri', 'Pool members'],
  ['Havuz görünümü', 'Pool view'],
  ['Araç / Abonelik / Model ailesi', 'Tool / Subscription / Model family'],
  ['Araç / Abonelik / Neden & Aile', 'Tool / Subscription / Reason & Family'],
  ['E-postaya göre', 'By email'],
  ['Tümünü bir arada (Filtresiz)', 'All combined (Unfiltered)'],
  ['+ Kategori ekle', '+ Add category'],
  ['Kategori ekle, yeniden adlandır, sırala veya kaldır', 'Add, rename, reorder, or remove categories'],
  ['Havuz ödeme türü filtresi', 'Pool billing filter'],
  ['Tüm ödeme türleri', 'All billing types'],
  ['Abonelik', 'Subscription'],
  ['Token planı', 'Token plan'],
  ['Yalnız ücretsiz', 'Free only'],
  ['Hesap kredisi', 'Account credits'],
  ['Ücretli API', 'Paid API'],
  ['Ücretli API modelleri', 'Paid API models'],
  ['Havuz sıralaması', 'Pool sort order'],
  ['Model sıralaması', 'Model sort order'],
  ['Gizlenenler sıralaması', 'Hidden sort order'],
  ['Özel sıra (Elle ↑/↓)', 'Custom order (Manual ↑/↓)'],
  ['Model ailesi (Argon…)', 'Model family (Argon…)'],
  ['Sağlayıcı yan yana', 'Group by provider'],
  ['E-posta yan yana', 'Group by email'],
  ['Kota % (Yüksek → Düşük)', 'Quota % (High → Low)'],
  ['Kota % (Düşük → Yüksek)', 'Quota % (Low → High)'],
  ['5 saatlik kota %', '5h quota %'],
  ['Haftalık kota %', 'Weekly quota %'],
  ['Havuz kategorisine göre', 'By pool category'],
  ['Sorunlular önce', 'Issues first'],
  ['Havuzda model ara', 'Search models in pool'],
  ['Havuzda model, sağlayıcı veya e-posta ara…', 'Search model, provider, or email in pool…'],
  ['Havuz toplu işlemleri', 'Pool batch actions'],
  ['Havuz araç, abonelik ve model ailesi filtreleri', 'Pool tool, subscription, and model family filters'],
  ['Model kataloğu', 'Model Catalog'],
  ['Model Kataloğu', 'Model Catalog'],
  ['Katalog görünümü', 'Catalog view'],
  ['Ücretsiz veya ücretli modelleri filtrele', 'Filter free or paid models'],
  ['Katalogda model ara', 'Search models in catalog'],
  ['Model, sürüm veya e-posta ara…', 'Search model, version, or email…'],
  ['Katalog toplu işlemleri', 'Catalog batch actions'],
  ['Katalog araç, abonelik ve model ailesi filtreleri', 'Catalog tool, subscription, and model family filters'],
  ['Kaydırılabilir model kataloğu', 'Scrollable model catalog'],
  ['Gizlenenler görünümü', 'Hidden view'],
  ['Ayarlarda filtrelenenler', 'Filtered in Settings'],
  ['Gizlenenlerde model ara', 'Search hidden models'],
  ['Gizlenen modellerde model, e-posta veya araç ara…', 'Search hidden model, email, or tool…'],
  ['Gizlenenler toplu işlemleri', 'Hidden batch actions'],
  ['Gizlenen model filtreleri', 'Hidden model filters'],
  ['Gizlenen modeller', 'Hidden models'],

  // Calls view
  ['Model çağrıları', 'Model Calls'],
  ['Etkin çağrılarda 2 sn, diğer zamanlarda 5 sn arayla yenilenir', 'Refreshes every 2s while active, every 5s when idle'],
  ['Çağrı özeti', 'Call summary'],
  ['Çağrılarda ara', 'Search calls'],
  ['Model, istemci veya araç ara…', 'Search model, client, or tool…'],
  ['Çağrı durumu filtresi', 'Call state filter'],
  ['Tüm durumlar', 'All states'],
  ['Etkin çağrılar', 'Active calls'],
  ['Tamamlananlar', 'Succeeded'],
  ['Başarısız / Zaman aşımı', 'Failed / Timed out'],
  ['Durdurulanlar', 'Cancelled'],
  ['İnceleme bekleyenler', 'Needs review'],
  ['Son çağrılar', 'Recent calls'],
  ['Geçmişi yönet', 'Manage history'],
  ['Silinecek çağrılar', 'Calls to delete'],
  ['Bitmiş çağrılar', 'Finished calls'],
  ['Başarılı çağrılar', 'Succeeded calls'],
  ['Başarısız ve iptal edilen çağrılar', 'Failed and cancelled calls'],
  ['Geçmişi temizle', 'Clear history'],
  ['Geçmişi Temizle', 'Clear History'],
  ['İnceleme bekleyenler dahil tümünü temizle', 'Clear all including needs-review'],
  ['Daha fazla göster', 'Show more'],

  // Settings view (Pool)
  ['Tema', 'Theme'],
  ['Sistem', 'System'],
  ['Açık', 'Light'],
  ['Koyu', 'Dark'],
  ['Uygulama ve güncellemeler', 'App & updates'],
  ['Bağlantı ve hesap ayarları', 'Connection & account settings'],
  ['Bağlantılarda ara', 'Search connections'],
  ['Bağlantı, CLI veya e-posta ara…', 'Search connection, CLI, or email…'],
  ['Bağlantı durumu filtresi', 'Connection status filter'],
  ['Tüm bağlantılar', 'All connections'],
  ['Etkin bağlantılar', 'Enabled connections'],
  ['Giriş / kota sorunlular', 'Auth / quota issues'],
  ['Kapalı bağlantılar', 'Disabled connections'],
  ['Modelleri tara ve aktar', 'Scan & import models'],
  ['Kotaları yenile', 'Refresh quotas'],
  ['Antigravity izinlerini eşitle', 'Sync Antigravity permissions'],
  ['API rehberi', 'API Guide'],
  ['Ajana verilecek en kısa yol: okuma uçları token istemez.', 'Shortest path for agents: read endpoints require no token.'],
  ['Okuma uçları', 'Read endpoints'],
  ['token gerekmez', 'no token'],
  ['Servis durumu, model ve görev sayıları', 'Service health, model and task counts'],
  ['Havuz kategorileri;', 'Pool categories;'],
  ['tek kategorinin modelleri', 'models for one category'],
  ['Bağlantı başına önbelleklenmiş kota (canlı sorgu:', 'Cached quota per connection (live query:'],
  ['Görev için model önerisi (göndermeden)', 'Model recommendation without submitting'],
  ['Servis haritası veya tek hata kodunun açıklaması', 'Service map or explanation for one error code'],
  ['Desteklenen yetenekler ve', 'Supported capabilities and'],
  ['bağlantı özeti', 'connection summary'],
  ['Görev uçları', 'Task endpoints'],
  ['Gövde:', 'Body:'],
  ['(varsayılan zaman aşımı: sınırsız)', '(default timeout: unlimited)'],
  ['Görev durumu/sonucu; iptal için', 'Task state/result; to cancel use'],
  ['Aynı oturuma takip mesajı:', 'Follow-up message in same session:'],
  ['(eski geçmişi tekrar yapıştırmayın)', '(never paste prior transcript)'],
  ['Aynı oturuma takip mesajı (yalnızca yeni', 'Follow-up message in same session (only new'],
  ['Herhangi bir havuz aracı (gövde = argümanlar)', 'Any pool tool (body = arguments)'],
  ['tokenu kendi yönetir', 'manages token automatically'],
  ['Yalnız ücretsiz modeller (aynı seçenek', 'Free models only (same flag works for'],
  ['için de geçerlidir)', 'as well)'],
  ['Bağlantılar, kotalar, havuzlar ve katalog özeti', 'Connections, quotas, pools, and catalog summary'],
  ['Tek bağlantının önbellek veya canlı kotası', 'Cached or live quota for one connection'],
  ['Kategori modelleri; katalog için', 'Category models; for full catalog use'],
  ['Model ayrıntısı; hata kodu için', 'Model details; for error codes use'],
  ['Özel API sağlayıcısı ekle (Anthropic veya OpenAI uyumlu)', 'Add custom API provider (Anthropic or OpenAI compatible)'],
  ['Sağlayıcı şablonu', 'Provider template'],
  ['Özel bağlantı', 'Custom connection'],
  ['Gemini Developer API · ücretsiz katman', 'Gemini Developer API · free tier'],
  ['DeepSeek API · ayrı bakiye', 'DeepSeek API · separate balance'],
  ['Bağlantı kimliği', 'Connection ID'],
  ['Örnek: qwen-api, zai-api, deepseek-api, openrouter-api', 'e.g. qwen-api, zai-api, deepseek-api, openrouter-api'],
  ['API yuvası / protokolü', 'API slot / protocol'],
  ['Anthropic uyumlu (Claude Code üzerinden çalışır)', 'Anthropic-compatible (runs via Claude Code)'],
  ['OpenAI uyumlu (OpenCode üzerinden çalışır)', 'OpenAI-compatible (runs via OpenCode)'],
  ['Ödeme / plan türü', 'Billing / plan type'],
  ['Token planı / Abonelik API', 'Token plan / Subscription API'],
  ['Ücretsiz kredi / Deneme', 'Free credits / Trial'],
  ['Ücretsiz API', 'Free API'],
  ['Ücretli API (kullandıkça öde)', 'Paid API (pay-as-you-go)'],
  ['Örnek: https://dashscope-intl.aliyuncs.com/apps/anthropic', 'e.g. https://dashscope-intl.aliyuncs.com/apps/anthropic'],
  ['API Anahtarı (yalnızca yerel diske yazılır, tekrar gösterilmez)', 'API Key (write-only on local disk, never shown again)'],
  ['Model kimlikleri (virgülle ayırın)', 'Model IDs (comma-separated)'],
  ['Örnek: qwen3.8-max-preview, GLM-5.3, deepseek-v4', 'e.g. qwen3.8-max-preview, GLM-5.3, deepseek-v4'],
  ['API sağlayıcısını ekle', 'Add API provider'],
  ['Özel CLI aracı ekle (herhangi bir komut satırı programı)', 'Add custom CLI tool (any command-line executable)'],
  ['Örnek: my-agent-cli', 'e.g. my-agent-cli'],
  ['Çalıştırılabilir dosya yolu (.exe veya .js/.mjs/.cjs)', 'Executable path (.exe or .js/.mjs/.cjs)'],
  ['Örnek: C:\\path\\to\\agent.exe', 'e.g. C:\\path\\to\\agent.exe'],
  ['Argüman şablonu (boşlukla ayırın; {model}, {effort}, {workspace}, {prompt})', 'Args template (space-separated; {model}, {effort}, {workspace}, {prompt})'],
  ['Örnek: run --model {model} --cwd {workspace}', 'e.g. run --model {model} --cwd {workspace}'],
  ['Günlük / ücretsiz kredi', 'Daily / free credits'],
  ['Ücretsiz / Yerel', 'Free / Local'],
  ['Örnek: default, custom-model-1', 'e.g. default, custom-model-1'],
  ['Özel CLI aracını ekle', 'Add custom CLI tool'],

  // Dialogs (Pool & Remote)
  ['Görev / kota ayrıntısı', 'Task / quota details'],
  ['Kapat', 'Close'],
  ['Model filtresi', 'Model filters'],
  ['Filtreleri kapat', 'Close filters'],
  ['Havuza ekle', 'Add to pool'],
  ['Havuz seçimini kapat', 'Close pool selector'],
  ['Efor', 'Effort'],
  ['Kategoriler', 'Categories'],
  ['Kategorileri kapat', 'Close categories'],
  ['Yeni kategori adı', 'New category name'],
  ['Kategori adı (ör. Argon Hızlı, Kodlama)', 'Category name (e.g. Argon Fast, Coding)'],
  ['Kategori ekle', 'Add category'],
  ['Hazır kategori önerileri', 'Quick category presets'],
  ['İşlemi onayla', 'Confirm action'],
  ['İptal', 'Cancel'],
  ['Vazgeç', 'Cancel'],
  ['Onayla', 'Confirm'],
  ['Onay', 'Confirm'],
  ['Kaldır', 'Remove'],

  // Remote PWA static shell & views
  ['Sohbetler ve Gezinme', 'Chats and Navigation'],
  ['+ Yeni Sohbet', '+ New Chat'],
  ['+ Yeni', '+ New'],
  ['Bölümler', 'Sections'],
  ['Sohbet', 'Chat'],
  ['Havuzlar & Katalog', 'Pools & Catalog'],
  ['Projeler & Sohbetler', 'Projects & Chats'],
  ['Projeler ve Sohbetler', 'Projects and Chats'],
  ['Telefon Bağla (QR)', 'Pair Phone (QR)'],
  ['← Sohbet', '← Chat'],
  ['← Sohbete Dön', '← Back to Chat'],
  ['Yeni sohbet', 'New chat'],
  ['Projesiz sohbet', 'No project chat'],
  ['Projesiz (Sohbet)', 'No project (Chat)'],
  ['CLI Agent Pool durumu ve kotalar', 'CLI Agent Pool status and quotas'],
  ['Ayarlar, Klasörler, Tema ve QR', 'Settings, Folders, Theme, and QR'],
  ['Ajan Sohbeti', 'Agent Chat'],
  ['CLI Agent Pool servisi kapalı.', 'CLI Agent Pool service is stopped.'],
  ['Görev göndermek için arka plan servisini başlatabilirsiniz.', 'You can start the background service to send tasks.'],
  ['Servisi Başlat', 'Start Service'],
  ['Mikrofon için HTTPS bağlantısına geçin.', 'Switch to HTTPS to use the microphone.'],
  ['Oturumunuz otomatik taşınır, yeni QR kod gerekmez.', 'Your session transfers automatically — no new QR code needed.'],
  ["HTTPS'ye Geç", 'Switch to HTTPS'],
  ['HTTPS’ye Geç', 'Switch to HTTPS'],
  ['HTTPS Aç', 'Enable HTTPS'],
  ['Proje seçmeden doğrudan sohbet edebilir, doküman (.md/.txt/kod) ekleyebilir veya giriş alanının üstünden bir proje seçerek kodlama görevleri verebilirsiniz.', 'Chat directly without selecting a project, attach documents (.md/.txt/code), or pick a project folder above the input for coding tasks.'],
  ['Projeyi özetle', 'Summarize project'],
  ['Testleri kontrol et', 'Check tests'],
  ['Kod incelemesi yap', 'Review code'],
  ['Aynı sohbette yeni mesajı kayıtlı oturuma iletir', 'Sends new messages in this chat to the saved session'],
  ['Bağlam: Yeni sohbet', 'Context: New chat'],
  ['Mesaj girişi', 'Message input'],
  ['Bir şey sorun, doküman yapıştırın veya görev verin…', 'Ask anything, attach a document, or assign a task…'],
  ['Doküman ekle (.md, .txt, kod…)', 'Attach document (.md, .txt, code…)'],
  ['Doküman ekle', 'Attach document'],
  ['Model Seç', 'Select Model'],
  ['Sesle yazdır', 'Voice dictation'],
  ['Sesle yazdır (Türkçe)', 'Voice dictation'],
  ['Gönder', 'Send'],
  ['Dinleniyor… Konuşmayı bitirince mikrofon düğmesine tekrar dokunun.', 'Listening… Tap the microphone again when finished.'],
  ['Sohbetler', 'Chats'],
  ['Proje klasörüne göre gruplanmış sohbetleriniz.', 'Your chats grouped by project folder.'],
  ['Çağrılar ve Görev Geçmişi', 'Calls and Task History'],
  ['Etkin çağrılar önce gösterilir. Liste en fazla 60 kayıt içerir.', 'Active calls appear first. Shows up to 60 records.'],
  ['Yenile', 'Refresh'],
  ['Havuzlar, Katalog ve Kotalar', 'Pools, Catalog, and Quotas'],
  ['Havuzlara model ekleyip çıkarın, tüm kataloğu ve canlı kotaları yönetin.', 'Add or remove models in pools and manage the full catalog and live quotas.'],
  ['Kotaları Güncelle', 'Refresh Quotas'],
  ['Havuz yönetimi sekmeleri', 'Pool management tabs'],
  ['Havuz veya katalogda ara', 'Search pool or catalog'],
  ['Model, araç veya e-posta ara…', 'Search model, tool, or email…'],
  ['Ayarlar ve Servis Kontrolü', 'Settings and Service Control'],
  ['Ayarlar & Güvenlik', 'Settings & Security'],
  ['Paylaşılan disk/klasörler, tema, servis kontrolü ve telefon eşleştirme.', 'Shared drives/folders, theme, service controls, and phone pairing.'],
  ['Paylaşılan Klasörler', 'Shared Folders'],
  ['Tüm diski (ör. D:\\) veya proje klasörlerinizi seçin; altındaki tüm projeler sohbette açılır. Bu liste Remote klasör gezginini belirler; alt CLI araçlarının disk/komut izinleri ilgili aracın kendi ayarlarından yönetilir.', 'Pick an entire drive (e.g. D:\\) or project folders so sub-projects appear in chat. This only controls the Remote folder browser; CLI disk/command permissions stay managed by each CLI.'],
  ['Klasör Seç', 'Choose Folder'],
  ['Görünüm (Tema)', 'Appearance (Theme)'],
  ['Varsayılan koyu temadır; açık veya sistem temasına anında geçebilirsiniz.', 'Dark theme is default; switch to Light or System instantly.'],
  ['Varsayılan İngilizcedir; Türkçe ve İngilizce arasında anında geçiş yapabilirsiniz.', 'English is default; switch between English and Turkish instantly.'],
  ['Tema seçimi', 'Theme selector'],
  ['CLI Agent Pool Servisi', 'CLI Agent Pool Service'],
  ['Durum yükleniyor…', 'Loading status…'],
  ['Başlat', 'Start'],
  ['Yeniden Başlat', 'Restart'],
  ['Güvenli Durdur', 'Safe Stop'],
  ['Eşleştirilmiş Cihazlar', 'Paired Devices'],
  ['QR kodu yalnızca ilk okutma için 5 dakika geçerlidir. Bir kez eşleşen cihaz ağdan düşmez; siz aşağıdan kaldırana kadar kalıcı oturumda (1 yıl) kalır.', 'The QR code expires after 5 minutes for first pairing. Once paired, a device stays signed in (1 year) until you revoke it below.'],
  ['QR Oluştur', 'Generate QR'],
  ['Tailscale Ağ Güvenliği & HTTPS', 'Tailscale Network Security & HTTPS'],
  ['Ağ bilgisi kontrol ediliyor…', 'Checking network status…'],
  ['HTTPS açıkken telefon mikrofonu, pano kopyalama ve Ana Ekrana Ekle tam çalışır; QR kod otomatik olarak güvenli HTTPS adresinizle üretilir.', 'With HTTPS enabled, mobile mic, clipboard copy, and Add to Home Screen work fully; QR codes automatically use your HTTPS URL.'],
  ['Önerilen Tailscale ACL (Yalnızca port 43128 açık)', 'Recommended Tailscale ACL (port 43128 only)'],
  ['ACL Kuralını Kopyala', 'Copy ACL Rule'],
  ['Alt menü', 'Bottom navigation'],
  ['Model & Efor', 'Model & Effort'],
  ['Model, sağlayıcı veya havuz ara', 'Search model, provider, or pool'],
  ['Kotaları Gör', 'View Quotas'],
  ['Canlı Kotalar', 'Live Quotas'],
  ['Sohbete dön', 'Back to chat'],
  ['Proje Klasörü Seç', 'Select Project Folder'],
  ['Bilgisayardan Seç', 'Pick from Computer'],
  ['↑ Üst', '↑ Up'],
  ['Kök klasörler', 'Root folders'],
  ['Favorilere ekle/çıkar', 'Add/remove favorite'],
  ['Favori', 'Favorite'],
  ['Bu Klasörü Seç', 'Select This Folder'],
  ['Paylaşılan & Favori Kökler (içine girmek için tıklayın)', 'Shared & Favorite Roots (click to open)'],
  ['Klasörler / Sürücüler', 'Folders / Drives'],
  ['Doküman', 'Document'],
  ['Kopyala', 'Copy'],
  ['İndir', 'Download'],
  ['Telefon Eşleştir (Tek Kullanımlık)', 'Pair Phone (One-Time)'],
  ['Ağ kontrol ediliyor…', 'Checking network…'],
  ['Eşleştirme QR kodu', 'Pairing QR code'],
  ['Eşleştirme bağlantısı', 'Pairing link'],
  ['Yeni QR Üret', 'New QR Code'],
  ['Görev Detayı', 'Task Details'],
  ['1. Telefonunuzun normal', '1. Open your phone camera app'],
  ['Kamera', 'Camera'],
  ['Ana ekrana ekle', 'Add to Home Screen'],
  ['diyerek uygulama gibi kullanın.', 'to install as an app.'],

  // Dynamic JS phrases & labels (Pool + Remote + pool-state + capabilities)
  ['(Kapalı)', '(Disabled)'],
  ['(Önizleme yok)', '(No preview)'],
  ['(Ücretsiz)', '(Free)'],
  ['30 gün', '30 days'],
  ['7 gün', '7 days'],
  ['Aylık', 'Monthly'],
  ['Haftalık', 'Weekly'],
  ['Kısa dönem', 'Short window'],
  ['API anahtarı girin', 'Enter API key'],
  ['Adı kaydet', 'Save name'],
  ['Adım', 'Step'],
  ['Anahtarı kaydet', 'Save key'],
  ['Araç', 'Tool'],
  ['Araçlar', 'Tools'],
  ['Araç hatası', 'Tool error'],
  ['Araştırma kaynakları', 'Research sources'],
  ['Argüman şablonunu girin.', 'Enter args template.'],
  ['Ayarlarda filtrelenen tüm modeller geri yüklendi.', 'All models filtered in Settings have been restored.'],
  ['Aynı oturum', 'Same session'],
  ['Aynı oturuma mesaj', 'Message same session'],
  ['Ayrıntılar', 'Details'],
  ['Aç', 'Open'],
  ['Aşağı taşı (özel sıra)', 'Move down (custom order)'],
  ['Yukarı taşı (özel sıra)', 'Move up (custom order)'],
  ['Bağlam: Aynı Oturum', 'Context: Same Session'],
  ['Bağlam: Kapalı', 'Context: Off'],
  ['Bağlam: Sırada', 'Context: Queued'],
  ['Bağlam: Takip', 'Context: Follow-up'],
  ['Bağlamı sıfırlamak için yeni bir sohbet açın.', 'Open a new chat to reset context.'],
  ['Bağlantı', 'Connection'],
  ['Bağlantı / Kota hatası', 'Connection / Quota error'],
  ['Bağlantı bulunamadı.', 'Connection not found.'],
  ['Bağlantı kapalı', 'Connection disabled'],
  ['Bağlantı yeniden kuruldu.', 'Connection restored.'],
  ['Bağlantı yenilendi.', 'Connection refreshed.'],
  ['Bağlantı yenileniyor…', 'Refreshing connection…'],
  ['Bağlantı yok', 'Disconnected'],
  ['Bağlantı yok · Yeniden bağlanmak için tıklayın', 'Disconnected · Click to reconnect'],
  ['Bağlantı ayarlarından bu aracın plan türünü doğrulayın.', 'Verify this tool’s plan type in connection settings.'],
  ['Bağlantıyı etkinleştirir veya kapatır; değişiklik anında kaydedilir.', 'Enables or disables this connection immediately.'],
  ['Bağlantıyı ve kota durumunu kontrol et', 'Check connection and quota status'],
  ['Bağlı', 'Connected'],
  ['Bağlı · Yenilemek için tıklayın', 'Connected · Click to refresh'],
  ['Başarılı', 'Succeeded'],
  ['Başarısız', 'Failed'],
  ['Başlatılıyor', 'Starting'],
  ['Başlıyor', 'Starting'],
  ['Başka bir havuz kategorisine de ekle', 'Also add to another pool category'],
  ['Bitiş', 'Ended'],
  ['Boş çalışma kapasitesi bekleniyor', 'Waiting for available worker capacity'],
  ['Bu abonelikte henüz çekilmiş model yok.', 'No models discovered on this subscription yet.'],
  ['Bu aboneliğe manuel yeni model kimliği ekle', 'Manually add a model ID to this subscription'],
  ['Bu bağlantı kimliği zaten tanımlı.', 'This connection ID already exists.'],
  ['Bu bağlantıda gizle', 'Hide on this connection'],
  ['Bu havuzda henüz model yok', 'No models in this pool yet'],
  ['Bu hesabın/modelin kullanım kotası tükendi.', 'Usage quota exhausted for this account/model.'],
  ['Bu klasörü listeden kaldır', 'Remove this folder from list'],
  ['Bu modeli ve bağlı olduğu bağlantıyı etkinleştir', 'Enable this model and its connection'],
  ['Bu sohbete devam etmek için bağlamı açın veya yeni sohbet başlatın.', 'Enable context or start a new chat to continue.'],
  ['Bu çağrı sonuç metni bildirmedi.', 'This call did not return result text.'],
  ['Bu görünümde açılabilir kota ayrıntısı yok', 'No expandable quota details in this view'],
  ['Bu ücretli API için kategori isteklerinde kullanıma izin ver', 'Allow this paid API for category requests'],
  ['CLI Agent Pool başlatıldı.', 'CLI Agent Pool started.'],
  ['CLI Agent Pool başlatılıyor…', 'Starting CLI Agent Pool…'],
  ['CLI Agent Pool servisi güvenli şekilde kapatıldı.', 'CLI Agent Pool shut down safely.'],
  ['CLI Agent Pool servisi kapalı', 'CLI Agent Pool is stopped'],
  ['CLI Agent Pool servisi kapalı. Önce servisi başlatın.', 'CLI Agent Pool is stopped. Start the service first.'],
  ['CLI Agent Remote penceresi açıldı.', 'CLI Agent Remote window opened.'],
  ['CLI başlatma', 'CLI startup'],
  ['CLI çalışması', 'CLI runtime'],
  ['CLI çıktı verdi', 'CLI produced output'],
  ['CLI çıktısı kaydedilmedi.', 'No CLI output recorded.'],
  ['CLI varsayılanı', 'CLI default'],
  ['CLI’ın bildirdiği model', 'Model reported by CLI'],
  ['Canlı (denetimli alt süreç)', 'Live (supervised subprocess)'],
  ['Canlı kotalar sorgulanıyor…', 'Fetching live quotas…'],
  ['Cihaz erişimini iptal et', 'Revoke device access'],
  ['Daha eski kayıtları yükle', 'Load older records'],
  ['Devam doğrulanamadı', 'Continuation unverified'],
  ['Devre dışı', 'Disabled'],
  ['Devre dışı bırak', 'Disable'],
  ['devre dışı bırak', 'disable'],
  ['Değişen dosyalar', 'Changed files'],
  ['Diğer', 'Other'],
  ['Doküman kopyalandı.', 'Document copied.'],
  ['Dokümanı kaldır', 'Remove document'],
  ['Dosya araçları', 'File tools'],
  ['Dosyayı önizle / indir', 'Preview / download file'],
  ['Doğrula', 'Verify'],
  ['Doğrulanmadı', 'Unverified'],
  ['Düşük', 'Low'],
  ['En yüksek', 'Maximum'],
  ['Yüksek', 'High'],
  ['Orta', 'Medium'],
  ['Hafif', 'Light'],
  ['Çok yüksek', 'Very high'],
  ['E-postasız / API', 'No email / API'],
  ['En az bir model kimliği girin.', 'Enter at least one model ID.'],
  ['Engeller / kalan işler', 'Blockers / remaining items'],
  ['Engelleyen görev', 'Blocking task'],
  ['Engelleyen Çağrıyı Gör', 'View Blocking Call'],
  ['Etkin token planı doğrulandı', 'Active token plan verified'],
  ['Etkinleştir', 'Enable'],
  ['etkinleştir', 'enable'],
  ['etkinleştirildi', 'enabled'],
  ['kapatıldı', 'disabled'],
  ['açıldı', 'opened'],
  ['Eşitlenecek ek Antigravity profili bulunamadı.', 'No additional Antigravity profiles to sync.'],
  ['Eşleştirme bağlantısı kopyalandı.', 'Pairing link copied.'],
  ['Filtreli (Katalog/Havuz dışı)', 'Filtered (Outside Catalog/Pool)'],
  ['Filtreye uyan bağlantı yok', 'No connections match the filter'],
  ['Geri yükle', 'Restore'],
  ['Geçersiz havuz ayarı.', 'Invalid pool setting.'],
  ['Giriş / Abonelik sorunlu', 'Auth / Subscription issue'],
  ['Giriş durumunu kontrol et', 'Check login status'],
  ['Giriş gerekli', 'Sign in required'],
  ['Giriş penceresi bilgisayarda açıldı.', 'Sign-in window opened on host.'],
  ['Giriş yap', 'Sign in'],
  ['Giriş yapılmamış hesap', 'Signed-out account'],
  ['Google hesap doğrulaması gerekli', 'Google account verification required'],
  ['Google bu hesap için tarayıcıda doğrulama istiyor.', 'Google requires browser verification for this account.'],
  ['Gönderen', 'Submitted by'],
  ['Gönderenin tanımı', 'Submitter description'],
  ['Gönderilmeden iptal edildi', 'Cancelled before dispatch'],
  ['Görev', 'Task'],
  ['Görev bilgileri ve saatler', 'Task info and timings'],
  ['Görev iptal ediliyor.', 'Cancelling task.'],
  ['Görev kimliği', 'Task ID'],
  ['Görev servis yeniden başlatıldığı için kesildi.', 'Task interrupted by service restart.'],
  ['Görev yarıda kesildi.', 'Task interrupted.'],
  ['Görev zaman aşımına ulaştı.', 'Task timed out.'],
  ['Görsel / Çoklu ortam', 'Vision / Multimodal'],
  ['Görünen ad', 'Display name'],
  ['Görünen ad (boşsa e-posta)', 'Display name (email if blank)'],
  ['Göster', 'Show'],
  ['Güncel', 'Up to date'],
  ['Denetlenmedi', 'Not checked'],
  ['Güncelleme denetlenemedi.', 'Could not check for updates.'],
  ['Güncelleme indiriliyor ve kuruluyor…', 'Downloading and installing update…'],
  ['Güncelleme iptal edildi.', 'Update cancelled.'],
  ['Güncelleme kontrol ediliyor ve uygulanıyor…', 'Checking and applying update…'],
  ['Güncelleme ve yeniden başlatma', 'Update and restart'],
  ['Güncelleniyor…', 'Updating…'],
  ['Güvenli HTTPS oturumu hazırlanıyor…', 'Preparing secure HTTPS session…'],
  ['Güvenli kapatıldı', 'Safely stopped'],
  ['Güvenli çıkış iptal edildi.', 'Safe exit cancelled.'],
  ['Hata detayı', 'Error details'],
  ['Havuz veya efor seçimi geçersiz.', 'Invalid pool or effort selection.'],
  ['Havuzdaki tüm modeller', 'All pooled models'],
  ['Havuzdan çıkar', 'Remove from pool'],
  ['Havuzu Seç', 'Select Pool'],
  ['Hazır', 'Ready'],
  ['Günlük', 'Daily'],
  ['Tahmini', 'Estimated'],
  ['Limit hatasından', 'From a limit error'],
  ['Ölçülen', 'Measured'],
  ['OpenCode ücretsiz günlük hak', 'OpenCode free daily allowance'],
  ['Hazırlanıyor', 'Preparing'],
  ['Hazırlık', 'Preparation'],
  ['Henüz bağlantı eklenmemiş', 'No connections added yet'],
  ['Henüz bir havuzda değil', 'Not in any pool yet'],
  ['Henüz sohbet yok', 'No chats yet'],
  ['Henüz tamamlanan çağrı yok.', 'No completed calls yet.'],
  ['Henüz taranmış model yok', 'No discovered models yet'],
  ['Henüz çağrı kaydı yok', 'No call records yet'],
  ['Hesabı değiştir', 'Switch account'],
  ['Hesabı değiştir / Yeniden giriş yap', 'Switch account / Sign in again'],
  ['Hesap ayarlarına git', 'Go to account settings'],
  ['Hesap kotası', 'Account quota'],
  ['Hızlı', 'Fast'],
  ['Hızlı ekle:', 'Quick add:'],
  ['Kapalı', 'Off'],
  ['Kartı sürükleyip bırakarak sırala', 'Drag and drop card to reorder'],
  ['Katalogda eşleşen model bulunamadı', 'No matching models in catalog'],
  ['Kategori adı gerekli.', 'Category name is required.'],
  ['Kategori kaldırıldı; modeller katalogda korunur.', 'Category removed; models remain in catalog.'],
  ['Kategoriyi kaldır', 'Remove category'],
  ['Kaydedilecek API anahtarını girin.', 'Enter an API key to save.'],
  ['Kaydedilmemiş değişiklikler geri yüklendi. Kaydedebilir veya vazgeçebilirsiniz.', 'Unsaved changes restored. Save or discard them.'],
  ['Kayıtlı anahtar var (değiştirmek için yeni anahtar yazın)', 'Key saved (enter a new key to replace)'],
  ['Kayıttan sonra', 'After save'],
  ['Kimlik bilgisi kayıtlı', 'Credentials stored'],
  ['Klasör kaldırıldı.', 'Folder removed.'],
  ['Klasör paylaşımdan kaldırıldı.', 'Folder removed from shared list.'],
  ['Konuşma kimliği', 'Conversation ID'],
  ['Kopyalanamadı', 'Copy failed'],
  ['Kopyalanamadı.', 'Copy failed.'],
  ['Kopyalandı', 'Copied'],
  ['Kota ayrıntılarını gizle', 'Hide quota details'],
  ['Kota ayrıntılarını göster', 'Show quota details'],
  ['Kota ayrıntısı yok', 'No quota details'],
  ['Kota bilgisi bu bağlantıda bilinmiyor', 'Quota is unknown for this connection'],
  ['Kota henüz sorgulanmadı', 'Quota not queried yet'],
  ['Kota okunamıyor', 'Quota unavailable'],
  ['Kota sorgulanıyor…', 'Checking quota…'],
  ['Kota tükendi (%0)', 'Quota exhausted (0%)'],
  ['Kota yüzdesi bildirilmiyor', 'Quota percentage not reported'],
  ['Kota yüzdesi yok', 'No quota percentage'],
  ['Kotalar güncellendi.', 'Quotas refreshed.'],
  ['Kotaları gizle', 'Hide quotas'],
  ['Kotaları göster', 'Show quotas'],
  ['Kotası okunamayan', 'Quota unavailable'],
  ['Kotayı kontrol et', 'Check quota'],
  ['Kotayı yenile', 'Refresh quota'],
  ['Kullanılamıyor', 'Unavailable'],
  ['Kuyruğa girdi', 'Queued'],
  ['Kısa', 'Short'],
  ['Kısmi', 'Partial'],
  ['Limitler sorgulanıyor…', 'Checking limits…'],
  ['Masaüstüyle paylaşımlı', 'Shared with desktop'],
  ['Model değişikliği kaydedildi.', 'Model update saved.'],
  ['Model kapalı', 'Model disabled'],
  ['Model kataloğuna git', 'Go to model catalog'],
  ['Model kimliği girin.', 'Enter a model ID.'],
  ['Model kotası', 'Model quota'],
  ['Model sürümlerini yenile', 'Refresh model versions'],
  ['Modeli test etmeden önce kaydedin.', 'Save before testing the model.'],
  ['Modelleri devre dışı bırak', 'Disable models'],
  ['Native CLI yetenekleri · istek text/read/write seçer', 'Native CLI capabilities · request picks text/read/write'],
  ['okuma / yazma', 'read / write'],
  ['Otomatik güncelleme', 'Auto-update'],
  ['Oturum açılıyor', 'Opening session'],
  ['Oturum değişti', 'Session changed'],
  ['Oturum doğrulanmadı', 'Session unverified'],
  ['Oturum kimliği', 'Session ID'],
  ['Oturum kullanılamıyor', 'Session unavailable'],
  ['Oturum kullanılamıyor. Yeni sohbet açın.', 'Session unavailable. Start a new chat.'],
  ['Paylaşılan Disk / Klasör Ekle', 'Add Shared Drive / Folder'],
  ['Plan doğrulanmadı', 'Plan unverified'],
  ['Pool aldı', 'Received by Pool'],
  ['Proje klasörü olmadan sohbetler', 'Chats without a project folder'],
  ['Sağlayıcı', 'Provider'],
  ['Sağlayıcı kotası', 'Provider quota'],
  ['Servis kapalı', 'Service stopped'],
  ['Servis yeniden başlatılıyor…', 'Restarting service…'],
  ['Seç', 'Select'],
  ['Seçilen modeller kaydedildi.', 'Selected models saved.'],
  ['Seçim için asgari kalan kota (%)', 'Minimum remaining quota for selection (%)'],
  ['Seçimi temizle', 'Clear selection'],
  ['Sohbet kaldırıldı.', 'Chat removed.'],
  ['Sohbeti kaldır', 'Remove chat'],
  ['Son CLI çıktısı', 'Latest CLI output'],
  ['Son çağrı kota nedeniyle reddedildi', 'Last call rejected due to quota'],
  ['Son çıktıdan beri', 'Since last output'],
  ['Süre bilinmiyor', 'Duration unknown'],
  ['Süre doldu', 'Expired'],
  ['Süreler sunucuda ölçülür.', 'Timings are measured on the server.'],
  ['Süreç durumu', 'Process state'],
  ['Sürücüler & Kök klasörler', 'Drives & Root folders'],
  ['Sıfır bağlam', 'Zero context'],
  ['Sınıflandırılmamış', 'Unclassified'],
  ['Sınırsız', 'Unlimited'],
  ['Sırada', 'Queued'],
  ['Sıradan çıkar', 'Remove from queue'],
  ['Tailscale ACL kopyalandı.', 'Tailscale ACL copied.'],
  ['Tailscale HTTPS tüneli açılıyor…', 'Opening Tailscale HTTPS tunnel…'],
  ['Takip mesajı', 'Follow-up message'],
  ['Tamamlandı', 'Completed'],
  ['Tüm aileler', 'All families'],
  ['Tüm gizlenen modeller geri yüklendi.', 'All hidden models restored.'],
  ['Tüm havuz kategorilerindeki modelleri tek ekranda göster', 'Show models from all pool categories in one view'],
  ['Tüm hesaplar', 'All accounts'],
  ['Tüm çağrı geçmişini temizle', 'Clear all call history'],
  ['Tümü', 'All'],
  ['Tümünü Göster', 'Show All'],
  ['Tümünü seç', 'Select all'],
  ['Tümünü temizle', 'Clear all'],
  ['Uyarı', 'Warning'],
  ['Varsayılan', 'Default'],
  ['Varsayılan efor', 'Default effort'],
  ['Yeniden giriş', 'Re-login'],
  ['Yeniden giriş yap', 'Sign in again'],
  ['Yeniden yükle', 'Reload'],
  ['Yeterli boş bellek bekleniyor', 'Waiting for free memory'],
  ['Yine de güncelle', 'Update anyway'],
  ['Yüklenen', 'Loaded'],
  ['Zaman aşımı', 'Timed out'],
  ['aynı hesap', 'same account'],
  ['az önce', 'just now'],
  ['bu klasör', 'this folder'],
  ['kısayollar güncellendi', 'shortcuts updated'],
  ['skill dağıtıldı', 'skill deployed'],
  ['Çalışma klasörü', 'Workspace'],
  ['Çalışma modu', 'Execution mode'],
  ['Çalıştırılmadı', 'Not run'],
  ['Çalışıyor', 'Running'],
  ['Çalışıyor (ayrıntılar için tıkla)', 'Running (click for details)'],
  ['Çağrı bilgisi', 'Call details'],
  ['Çağrı devam ediyor; sonuç burada güncellenecek.', 'Call in progress; output will update here.'],
  ['Çağrı geçmişi temizlendi.', 'Call history cleared.'],
  ['Çağrı geçmişini temizle', 'Clear call history'],
  ['Çağrı kaydı silindi.', 'Call record deleted.'],
  ['Çağrı silindi.', 'Call deleted.'],
  ['Çağrı süreleri', 'Call timings'],
  ['Çağrıyı sil', 'Delete call'],
  ['Çıkar', 'Remove'],
  ['Özel API', 'Custom API'],
  ['Özel araç', 'Custom tool'],
  ['Özel sıralama kaydedildi.', 'Custom order saved.'],
  ['Ücretsiz', 'Free'],
  ['Ücretsiz kredi', 'Free credits'],
  ['İcra raporu', 'Execution report'],
  ['İcra · dosya / araç', 'Execute · files / tools'],
  ['Yanıt / okuma', 'Response / read'],
  ['Yanıt · analiz', 'Response · analysis'],
  ['İlerleme', 'Progress'],
  ['İlk CLI çıktısı', 'First CLI output'],
  ['İlk CLI çıktısı bekleniyor', 'Waiting for first CLI output'],
  ['İlk işlem olayı', 'First event'],
  ['İlk oturum', 'First session'],
  ['İlk çıktıya kadar', 'Time to first output'],
  ['İncele', 'Inspect'],
  ['İnceleme', 'Review'],
  ['İnceleme gerekli', 'Review required'],
  ['İnceleme kapatıldı.', 'Review dismissed.'],
  ['İncelemeyi kapat', 'Dismiss review'],
  ['İptal Et', 'Cancel'],
  ['İptal edildi', 'Cancelled'],
  ['İptal ediliyor', 'Cancelling'],
  ['İptal isteği gönderildi.', 'Cancellation requested.'],
  ['İstek', 'Prompt'],
  ['İstek metni bulunmuyor.', 'No prompt text available.'],
  ['İstemci', 'Client'],
  ['İzinleri eşitle', 'Sync permissions'],
  ['İzole oturuma geç', 'Switch to isolated session'],
  ['İzole profil', 'Isolated profile'],
  ['İçine girmek için tıklayın', 'Click to open'],
  ['İşlem adımları', 'Execution steps'],
  ['İşlem tamamlanamadı. Yeniden deneyin.', 'Operation failed. Please try again.'],
  ['Şimdi güncelle / yenile', 'Update / refresh now'],
  ['Şu anda çalışan çağrı yok.', 'No active calls right now.'],
  ['Bazı model kotaları tükendi', 'Some model quotas are exhausted'],
  ['✓ Seçili', '✓ Selected'],
  ['✓ Seçili Havuz', '✓ Selected Pool'],
  ['✓ İncelemeyi Kapat', '✓ Dismiss Review'],
  ['● Çalışıyor', '● Running'],
  ['⬇ .md İndir', '⬇ Download .md'],
  ['⬇ İndir', '⬇ Download'],
  ['👁️ Doküman Gör', '👁️ View Document'],
  ['📁 Klasör Seç', '📁 Choose Folder'],
  ['🔑 Giriş', '🔑 Sign in'],
  ['🔒 Giriş gerekli', '🔒 Sign in required'],
  ['🔓 Engelleyen Kilidi Aç', '🔓 Clear Blocking Lock'],
  ['🔓 Proje Kilidini Aç', '🔓 Unlock Project'],
  ['⏳ Çağrı başlatılmak üzere sırada bekliyor…', '⏳ Waiting in queue to start…'],
  ['Tüm <select> seçenekleri ve açılır menü arka planları tek noktadan yönetilir.', 'All <select> option menus and dropdown popover backgrounds are managed from one catalog.'],
  ['Birincil, ikincil ve tehlikeli eylem rolleri ile ortak odak halkası.', 'Primary, secondary, and danger action roles with a shared focus ring.'],
  ['%20 / %50 eşikleri ve mini kartlarda dahi görünen yenilenme zamanı.', 'Consistent 20% / 50% thresholds and visible reset timestamps even in mini cards.'],
  ['Standart, Kompakt, Mini + Yenilenme ve Satır görünümleri Ayarlar’dan seçilir.', 'Choose Standard, Compact, Mini + Reset, or Row card layouts from Settings.'],
  ['Tehlikeli onaylarda ilk odak Vazgeç düğmesindedir; Esc ile güvenli çıkış.', 'Destructive confirmation dialogs focus Cancel first and exit safely on Escape.'],
  ['Palet ve Kart Yoğunluğu', 'Palette & Card Density'],
  ['Ortak UI kataloğu üzerinden Pool ve Remote renk paleti ile kart yoğunluğunu seçin.', 'Choose the shared Pool and Remote color palette and card density from the UI catalog.'],
  ['Arduvaz', 'Slate'],
  ['Adaçayı', 'Sage'],
  ['Karbon', 'Carbon'],
  ['Kart yoğunluğu', 'Card density'],
  ['Renk paleti', 'Color palette'],
  ['Okyanus Mürekkebi', 'Ocean Ink'],
  ['Sıcak Grafit', 'Warm Graphite'],
  ['Okyanus', 'Ocean'],
  ['Grafit', 'Graphite'],
  ['Sistem / Inter', 'System / Inter'],
  ['Geometrik Sans', 'Geometric Sans'],
  ['Okuma Sans', 'Humanist Sans'],
  ['Teknik Aksanlı', 'Technical Accent'],
  ['Kompakt (13px)', 'Compact (13px)'],
  ['Standart (14px)', 'Standard (14px)'],
  ['Rahat (15px)', 'Comfortable (15px)'],
  ['Yumuşak (8px)', 'Soft (8px)'],
  ['Keskin (4px)', 'Sharp (4px)'],
  ['Hap (999px)', 'Pill (999px)'],
  ['Klasik Köşeli', 'Classic Subtle'],
  ['Alt Çizgili', 'Underlined'],
  ['Yuvarlak Hap', 'Rounded Pill'],
  ['Ultra Mini', 'Ultra Mini'],
  ['Üst Arama', 'Top Search'],
  ['Kart: Standart', 'Card: Standard'],
  ['Kart: Kompakt', 'Card: Compact'],
  ['Kart: Mini + Yenilenme', 'Card: Mini + Reset'],
  ['Kart: Ultra Mini', 'Card: Ultra Mini'],
  ['Kart: Satır', 'Card: Row'],
  ['Yerleşim: Standart', 'Layout: Standard'],
  ['Yerleşim: Odaklı', 'Layout: Focused'],
  ['Yerleşim: Yan Kategoriler', 'Layout: Side Categories'],
  ['Yerleşim: Üst Arama', 'Layout: Top Search'],
  ['Seçili Yapılandırma', 'Active Configuration'],
  ['Değişiklikler anında Pool ve Remote arayüzüne uygulanır.', 'Changes apply immediately across both Pool and Remote.'],
  ['Varsayılanlara dön', 'Reset to defaults'],
  ['Yazı Tipi (Font)', 'Font Family'],
  ['Yazı Ölçeği', 'Type Scale'],
  ['Düğme Stili', 'Button Style'],
  ['Filtre & Sekme Çipleri', 'Filter & Tab Chips'],
  ['Model Kart Varyasyonu', 'Model Card Variant'],
  ['Yerleşim Düzeni', 'Layout Variant'],
  ['Açılır Menüler & Kart Yüzeyi', 'Dropdowns & Card Surface'],
  ['Durum, Kota & Test Rozetleri', 'Status, Quota & Test Badges'],
  ['Kart içi ve dışı tüm <select> menüleri bulundukları yüzeyle tutarlı arka plan kullanır.', 'All <select> dropdowns inside and outside cards use surface-coherent backgrounds.'],
  ['%20 / %50 kota eşikleri, minimal yenilenme zamanı ve yeşil/kırmızı son test rozeti.', '20% / 50% quota thresholds, minimal reset time, and green/red last test badge.'],
  ['Standart, Kompakt, Mini + Yenilenme, Ultra Mini ve Satır görünümleri tek noktadan yönetilir.', 'Standard, Compact, Mini + Reset, Ultra Mini, and Row cards managed from one place.'],
  ['Oto-güncelle', 'Auto-update'],
  ['Denetle', 'Check'],
  ['Özel', 'Custom'],
  ['Test…', 'Testing…'],
  ['● Test…', '● Testing…'],
]);

const PATTERN_RULES = [
  [/^(Yüklenen|Etkin|Tamamlanan|Başarısız|Durdurulan|İnceleme):\s*(\d+)$/, (_, label, count) => translateText(label, 'en') + ': ' + count],
  [/^(\d+) model eşleşti\.$/, (_, count) => count === '1' ? '1 matching model.' : count + ' matching models.'],
  [/^Yüklenen (v[\d.]+)$/, 'Installed $1'],
  [/^Servis sürümü: (v[\d.]+)$/, 'Service version: $1'],
  [/^Çalışan sürüm: (v[\d.]+)$/, 'Running version: $1'],
  [/^Son GitHub etiketi: (v[\d.]+)$/, 'Latest GitHub tag: $1'],
  [/^Yeni etiket: (v[\d.]+)$/, 'New tag: $1'],
  [/^Yeniden başlatma bekliyor \((v[\d.]+)\)$/, 'Restart pending ($1)'],
  [/^Güncelsiniz \((v[\d.]+)\)\.$/, 'Up to date ($1).'],
  [/^Yeni sürüm etiketi bulundu: (v[\d.]+)\.$/, 'New version available: $1.'],
  [/^Güncelle ve yeniden başlat \((v[\d.]+)\)$/, 'Update and restart ($1)'],
  [/^((?:5s|1g|7g|30g) )?%([\d.,]+) kalan(?: · Yenilenme: (.+))?$/, (_, period, value, reset) =>
    (period ? translateText(period, 'en') : '') + value + '% left' + (reset ? ' · Resets: ' + reset : '')],
  [/^(?:· )?(?:(?:5s|1g|7g|30g) %[\d.,]+(?: |$))+$/, text =>
    text.replace(/(5s|1g|7g|30g) %([\d.,]+)/g, (_, period, value) => translateText(period, 'en') + ' ' + value + '%')],
  [/^(\d+)\s*sn\s*önce$/, '$1s ago'],
  [/^(\d+)\s*dk\s*önce$/, '$1m ago'],
  [/^(\d+)\s*sa\s*önce$/, '$1h ago'],
  [/^(\d+)\s*gün\s*önce$/, '$1d ago'],
  [/^(\d+)\s*saatlik$/, '$1h'],
  [/^(\d+)\s*saat$/, '$1h'],
  [/^(\d+)\s*gün$/, '$1d'],
  [/^(\d+)\s*model$/, '$1 models'],
  [/^(\d+)\s*bağlantı$/, '$1 connections'],
  [/^(\d+)\s*seçili$/, '$1 selected'],
  [/^(\d+)\s*etkin$/, '$1 active'],
  [/^(\d+)\s*görev$/, '$1 tasks'],
  [/^Toplam\s+(\d+)\s*model$/, 'Total $1 models'],
  [/^Havuz:\s*(.+)$/, (_, v) => `Pool: ${translateText(v, 'en')}`],
  [/^Efor:\s*(.+)$/, (_, v) => `Effort: ${translateText(v, 'en')}`],
  [/^Durum:\s*(.+)$/, (_, v) => `Status: ${translateText(v, 'en')}`],
  [/^Yenilenme:\s*(.+)$/, 'Resets: $1'],
  [/^≈(\d+) istek$/, '≈$1 requests'],
  [/^Bugün yaklaşık (\d+) istek \(tahmini\) · sağlayıcı limiti yayımlamıyor$/, 'About $1 requests today (estimate) · the provider does not publish the limit'],
  [/^OpenCode (\d+) henüz desteklenmiyor; havuz görevleri için OpenCode 1\.x kurun\.$/, 'OpenCode $1 is not supported yet; install OpenCode 1.x for pool tasks.'],
  [/^Sıra:\s*(.+)$/, 'Order: $1'],
  [/^Gizlenenler\s+(\d+)$/, 'Hidden $1'],
  [/^Kullanılamıyor\s*·\s*(.+)$/, (_, v) => `Unavailable · ${translateText(v, 'en')}`],
  [/^(.+?)\s*—\s*giriş yapılmamış hesap$/, '$1 — signed-out account'],
];

const SKIP_SELECTOR = 'code, pre, textarea, script, style, [data-no-i18n], .message-body, .output-text, .code-block, .doc-content, .task-output, .prompt-text, .report-files, .model-memberships, .call-text';
const ATTRS = ['title', 'aria-label', 'placeholder'];

const origText = new WeakMap();
const origAttrs = new WeakMap();
const listeners = new Set();

let currentLang = null;

function readStoredLang() {
  try {
    const val = globalThis.localStorage?.getItem(LANG_STORAGE_KEY);
    if (val === 'tr' || val === 'en') return val;
  } catch { /* ignore storage restrictions */ }
  return 'en';
}

export function getLang() {
  if (currentLang === 'en' || currentLang === 'tr') return currentLang;
  currentLang = readStoredLang();
  return currentLang;
}

export function translateText(input, lang = getLang()) {
  if (lang === 'tr' || typeof input !== 'string' || !input) return input;
  const trimmed = input.trim();
  if (!trimmed) return input;

  const exact = TR_TO_EN.get(trimmed);
  if (exact) {
    const lead = input.match(/^\s*/)?.[0] || '';
    const trail = input.match(/\s*$/)?.[0] || '';
    return `${lead}${exact}${trail}`;
  }

  for (const [re, replacement] of PATTERN_RULES) {
    if (re.test(trimmed)) {
      const lead = input.match(/^\s*/)?.[0] || '';
      const trail = input.match(/\s*$/)?.[0] || '';
      const out = typeof replacement === 'function' ? trimmed.replace(re, replacement) : trimmed.replace(re, replacement);
      return `${lead}${out}${trail}`;
    }
  }
  return input;
}

export function t(keyOrTr, fallback = '') {
  const lang = getLang();
  if (lang === 'tr') return keyOrTr;
  const hit = translateText(keyOrTr, 'en');
  return hit !== keyOrTr ? hit : (fallback || keyOrTr);
}

function shouldSkipElement(el) {
  if (!el || el.nodeType !== 1) return false;
  if (typeof el.matches === 'function' && el.matches(SKIP_SELECTOR)) return true;
  if (typeof el.closest === 'function' && el.closest(SKIP_SELECTOR)) return true;
  return false;
}

function applyTextNode(node, lang) {
  if (!node || node.nodeType !== 3) return;
  const parent = node.parentElement;
  if (!parent || shouldSkipElement(parent)) return;

  const current = node.nodeValue || '';
  if (!current.trim()) return;

  let base = origText.get(node);
  // A retained DOM node can receive a new count, status or version while
  // either language is active. Only our own last translation is reversible.
  if (base === undefined || (current !== base && current !== translateText(base, 'en'))) {
    base = current;
    origText.set(node, base);
  }
  const next = lang === 'en' ? translateText(base, 'en') : base;
  if (next !== current) node.nodeValue = next;
}

function applyElementAttrs(el, lang) {
  if (!el || el.nodeType !== 1) return;
  if (shouldSkipElement(el)) return;

  let saved = origAttrs.get(el);
  for (const attr of ATTRS) {
    if (!el.hasAttribute?.(attr)) continue;
    const current = el.getAttribute(attr) || '';
    if (!saved) {
      saved = Object.create(null);
      origAttrs.set(el, saved);
    }
    if (saved[attr] === undefined || (current !== saved[attr] && current !== translateText(saved[attr], 'en'))) {
      saved[attr] = current;
    }
    const next = lang === 'en' ? translateText(saved[attr], 'en') : saved[attr];
    if (next !== current) el.setAttribute(attr, next);
  }
}

export function applyI18n(root = globalThis.document?.body, lang = getLang()) {
  if (!root || !globalThis.document) return;
  globalThis.document.documentElement.lang = lang;

  const walk = (node) => {
    if (node.nodeType === 3) {
      applyTextNode(node, lang);
      return;
    }
    if (node.nodeType !== 1) return;
    applyElementAttrs(node, lang);
    if (shouldSkipElement(node)) return;
    for (let child = node.firstChild; child; child = child.nextSibling) {
      walk(child);
    }
  };
  walk(root);
}

let activeObserver = null;
let translatorRoot = null;

export function installDomTranslator(root = globalThis.document?.body) {
  if (!root || typeof MutationObserver !== 'function') return () => {};
  translatorRoot = root;
  const lang = getLang();
  applyI18n(root, lang);

  if (activeObserver) activeObserver.disconnect();
  let translating = false;
  activeObserver = new MutationObserver((mutations) => {
    if (translating) return;
    const activeLang = getLang();
    if (activeLang !== 'en') return;
    translating = true;
    try {
      for (const m of mutations) {
        if (m.type === 'characterData') {
          applyTextNode(m.target, activeLang);
        } else if (m.type === 'attributes') {
          applyElementAttrs(m.target, activeLang);
        } else if (m.type === 'childList') {
          for (const added of m.addedNodes) {
            if (added.nodeType === 3) applyTextNode(added, activeLang);
            else if (added.nodeType === 1) applyI18n(added, activeLang);
          }
        }
      }
    } finally {
      translating = false;
    }
  });

  activeObserver.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  });

  return () => {
    activeObserver?.disconnect();
    activeObserver = null;
  };
}

export function onLangChange(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setLang(next) {
  const lang = next === 'tr' ? 'tr' : 'en';
  currentLang = lang;
  try { globalThis.localStorage?.setItem(LANG_STORAGE_KEY, lang); } catch { /* ignore */ }
  if (globalThis.document) {
    globalThis.document.documentElement.lang = lang;
    applyI18n(translatorRoot || globalThis.document.body, lang);
  }
  for (const fn of listeners) {
    try { fn(lang); } catch { /* ignore listener errors */ }
  }
  return lang;
}

export function syncLangControls() {
  const lang = getLang();
  const doc = globalThis.document;
  if (!doc) return;
  doc.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
    btn.textContent = lang === 'en' ? 'TR' : 'EN';
    btn.setAttribute('aria-label', lang === 'en' ? 'Türkçeye geç' : 'Switch to English');
    btn.setAttribute('title', lang === 'en' ? 'Switch to Turkish (Türkçe)' : 'İngilizceye geç (English)');
  });
  doc.querySelectorAll('[data-lang-select]').forEach((sel) => {
    if (sel.value !== lang) sel.value = lang;
  });
  doc.querySelectorAll('[data-lang-btn]').forEach((btn) => {
    const active = btn.getAttribute('data-lang-btn') === lang;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

export function bindLangControls() {
  const doc = globalThis.document;
  if (!doc) return;
  doc.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => setLang(getLang() === 'en' ? 'tr' : 'en'));
  });
  doc.querySelectorAll('[data-lang-select]').forEach((sel) => {
    sel.addEventListener('change', (e) => setLang(e.target.value));
  });
  doc.querySelectorAll('[data-lang-btn]').forEach((btn) => {
    btn.addEventListener('click', () => setLang(btn.getAttribute('data-lang-btn')));
  });
  onLangChange(syncLangControls);
  syncLangControls();
}
