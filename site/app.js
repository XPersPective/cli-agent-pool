(() => {
const I18N = {
  tr: {
    skip: 'İçeriğe atla',
    'nav.features': 'Özellikler',
    'nav.adapters': 'Adaptörler',
    'nav.interfaces': 'MCP & API',
    'nav.security': 'Güvenlik',
    'nav.install': 'Kurulum',
    'hero.title': 'Tüm yerel AI CLI’larınız için tek hassas görev havuzu.',
    'hero.lead': 'Codex, Claude Code, Antigravity, OpenCode, ZCode, Qwen, MiniMax, Kimi, LM Studio ve Ollama aboneliklerinizi kimlik bilgisi kopyalamadan yerel 127.0.0.1:43127 servisinde birleştirin. Canlı kota izleyin, havuz sınırlarını belirleyin ve herhangi bir MCP istemcisinden güvenle görev gönderin.',
    'hero.ctaInstall': 'Hızlı Kurulum',
    'hero.ctaGithub': 'Kaynağı İncele',
    copy: 'Kopyala',
    copied: 'Kopyalandı',
    'hero.fact1.k': '16+ CLI Adaptörü',
    'hero.fact1.v': 'Otomatik yerel keşif & özel API yuvaları',
    'hero.fact2.k': 'Sıfır Kimlik Kopyalama',
    'hero.fact2.v': 'Resmî CLI oturumlarını yalnızca bellekte okur',
    'hero.fact3.k': 'Yalnızca 127.0.0.1',
    'hero.fact3.v': 'İsteğe bağlı Remote PWA & Tailscale köprüsü',
    'demo.badge': 'Örnek yerel görünüm',
    'demo.online': 'Servis hazır',
    'demo.poolHigh': 'Yüksek',
    'demo.poolMedium': 'Orta',
    'demo.poolLow': 'Hafif',
    'demo.poolFree': 'Ücretsiz',
    'demo.run': 'Görevi Simüle Et',
    'features.title': 'Havuz disiplini, canlı kota ve çoklu hesap izolasyonu',
    'features.sub': 'Dış ajanlar yalnızca sizin onayladığınız havuz kategorilerini görür. Katalog, bütçe ve izin sınırları sunucu tarafında kesin biçimde uygulanır.',
    'features.f1.t': 'Fail-closed havuz sınırı',
    'features.f1.d': 'Keşfedilen tüm modeller yalnızca yönetim kataloğunda durur. Bir havuz kategorisine eklenmemiş model ajan keşfinde görünmez; doğrudan çağrılırsa MODEL_NOT_IN_POOL ile reddedilir.',
    'features.f2.t': 'Harici araçsız canlı kota okuma',
    'features.f2.d': 'Codex app-server, Claude OAuth, Antigravity Cloud Code + Argon, Z.AI monitor, Kimi, MiniMax ve OpenRouter kotaları 5 saatlik ve haftalık pencerelerle doğrudan src/quotas.js üzerinden okunur.',
    'features.f3.t': 'İzole çoklu hesap profilleri',
    'features.f3.d': 'Codex (CODEX_HOME), Claude (CLAUDE_CONFIG_DIR) ve native Windows Antigravity profilleriyle aynı sağlayıcıda birden fazla hesabı paralel ve birbirine karışmadan çalıştırın.',
    'features.f4.t': 'Beş açık faturalama politikası',
    'features.f4.d': 'subscription, token_plan, free_credits, free ve paid_api. Ücretli API rotaları asla gizli fallback olarak devreye girmez; açık izin olmadan seçilmez.',
    'boundary.s1.t': '1. Yerel Katalog (Yalnızca Sahip)',
    'boundary.s1.b': 'Özel',
    'boundary.s1.d': 'Otomatik taranan tüm kurulu CLI’lar, çoklu hesaplar ve özel API rotaları.',
    'boundary.gate1': 'Sahip kürasyonu & efor ataması',
    'boundary.s2.t': '2. Onaylı Havuzlar (Pools)',
    'boundary.s2.b': 'Ajanlara Açık',
    'boundary.s2.d': 'Her kategori varsayılan efor, kota eşiği ve ödeme önceliğiyle korunur.',
    'boundary.gate2': 'Havuz dışı istek → MODEL_NOT_IN_POOL',
    'boundary.s3.t': '3. SQLite Kuyruk & İstemciler',
    'boundary.s3.d': 'Idempotency anahtarı, conversationId sürekliliği ve süreç-ağacı iptali tek kalıcı kuyrukta.',
    'adapters.title': 'Desteklenen CLI adaptörleri ve özel sağlayıcılar',
    'adapters.sub': 'Kurulu araçları tek komutla keşfeder; listede olmayan herhangi bir CLI veya OpenAI/Anthropic uyumlu API’yi güvenli şablonlarla ekler.',
    'filter.all': 'Tümü (16)',
    'filter.sub': 'Abonelik',
    'filter.token': 'Token Plan',
    'filter.free': 'Ücretsiz / Yerel',
    'filter.custom': 'Özel API & CLI',
    'table.adapter': 'Adaptör',
    'table.modes': 'Plan / Modlar',
    'table.discovery': 'Keşif & Kota',
    'table.login': 'Resmî Giriş',
    'iface.title': 'Tek servis, dört standart erişim yüzeyi',
    'iface.sub': 'Servis kapalıyken bile masaüstü kısayolu, Skill veya MCP istemcisi çağrı yaptığında arka plan motoru otomatik ayağa kalkar.',
    'sec.title': 'Varsayılan olarak kapalı ve güvenli mimari',
    'sec.sub': 'Üretim sınıfı yerel güvenlik sınırları: shell’siz süreç yönetimi, kimlik izolasyonu ve açık yetkilendirme.',
    'sec.r1.k': 'Loopback & Origin Koruması',
    'sec.r1.v': 'Çekirdek servis yalnızca 127.0.0.1:43127 üzerinde dinler. Yabancı Origin ve Host başlıkları reddedilir; panel tek kullanımlık bağlantı sonrası HttpOnly / SameSite=Strict oturum çerezi kullanır.',
    'sec.r2.k': 'Sıfır Kimlik Kopyalama',
    'sec.r2.v': 'Resmî CLI oturumları yalnızca bellekte okunur; config.json’a, MCP yanıtlarına veya tarayıcıya asla yazılmaz. Özel API anahtarları yalnızca yerel veri dizinindeki salt-yazılır secrets/*.key dosyalarında tutulur.',
    'sec.r3.k': 'Shell-Free Süreç Yürütme',
    'sec.r3.v': 'Tüm alt süreçler shell kullanmadan başlatılır. Python gözetmeni Windows Job Object (gizli masaüstü izolasyonu) veya POSIX process group ile tam süreç-ağacı iptali sağlar.',
    'sec.r4.k': 'Native CLI İzinleri Korunur',
    'sec.r4.v': 'Hiçbir adaptörde izin atlama bayrağı açılmaz. Görev gönderimi yeni proje izni oluşturmaz; okuma, metin ve yazma kapsamı hem havuz hem de resmî CLI tarafından denetlenir.',
    'sec.r5.k': 'XSS-Free Çıktı & Temiz Depo',
    'sec.r5.v': 'Model çıktıları güvenilmez metin olarak işlenir ve yalnızca DOM textContent ile gösterilir. SQLite veritabanı, görev geçmişi ve gizli anahtarlar repo dışında yerel uygulama veri dizininde yaşar.',
    'install.title': 'İki dakikada yerel kurulum',
    'install.sub': 'Tek kurulum komutu global paketi yükler, bilgisayarınızdaki tüm AI CLI’ları tarar, Masaüstü/Başlat kısayolunu oluşturur ve Skills Manager yeteneğini dağıtır.',
    'install.s1.t': 'Klonla ve kur',
    'install.s1.d': 'Depoyu klonlayın ve bağımlılıkları güvenli biçimde kurup otomatik kurulumu çalıştırın.',
    'install.s2.t': 'Yönetim ekranını aç',
    'install.s2.d': 'Masaüstündeki CLI Agent Pool kısayoluna tıklayın veya terminalden açın; arka plan servisi otomatik başlar.',
    'install.s3.t': 'Ajanlarını bağla',
    'install.s3.d': 'Herhangi bir MCP istemcisini stdio üzerinden bağlayın veya doğrudan CLI’dan görev gönderin.',
    'install.req3': 'Platform: Windows, macOS, Linux',
    'install.req4': 'Bağımlılık: Yalnızca 2 çalışma zamanı paketi',
    'footer.note': 'Bağımsız yerel AI CLI görev havuzu · v2.42.3',
    'footer.arch': 'Mimari',
    'footer.api': 'Ajan API',
    'footer.sec': 'Güvenlik',
  },
  en: {
    skip: 'Skip to content',
    'nav.features': 'Features',
    'nav.adapters': 'Adapters',
    'nav.interfaces': 'MCP & API',
    'nav.security': 'Security',
    'nav.install': 'Install',
    'hero.title': 'One precision task pool for all your local AI CLIs.',
    'hero.lead': 'Unify Codex, Claude Code, Antigravity, OpenCode, ZCode, Qwen, MiniMax, Kimi, LM Studio, and Ollama under a single local 127.0.0.1:43127 control plane without copying credentials. Monitor live quotas, curate strict model pools, and dispatch tasks from any MCP client.',
    'hero.ctaInstall': 'Quick Install',
    'hero.ctaGithub': 'View on GitHub',
    copy: 'Copy',
    copied: 'Copied',
    'hero.fact1.k': '16+ CLI Adapters',
    'hero.fact1.v': 'Auto local discovery & custom API slots',
    'hero.fact2.k': 'Zero Credential Copying',
    'hero.fact2.v': 'Reuses official CLI sessions in memory only',
    'hero.fact3.k': 'Loopback 127.0.0.1 Only',
    'hero.fact3.v': 'Optional Remote PWA & Tailscale bridge',
    'demo.badge': 'Sample local preview',
    'demo.online': 'Service ready',
    'demo.poolHigh': 'High',
    'demo.poolMedium': 'Medium',
    'demo.poolLow': 'Light',
    'demo.poolFree': 'Free',
    'demo.run': 'Simulate Dispatch',
    'features.title': 'Pool discipline, live quotas, and multi-account isolation',
    'features.sub': 'External agents only see the curated pool categories you approve. Catalog, billing, and native permission walls are enforced server-side.',
    'features.f1.t': 'Fail-closed pool boundary',
    'features.f1.d': 'Discovered models stay private in the owner catalog. Unassigned models are hidden from agent discovery and rejected with MODEL_NOT_IN_POOL if called directly.',
    'features.f2.t': 'Native live quota telemetry',
    'features.f2.d': 'Reads 5h and 7d quota windows directly via src/quotas.js for Codex app-server, Claude OAuth, Antigravity Cloud Code + Argon, Z.AI monitor, Kimi, MiniMax, and OpenRouter.',
    'features.f3.t': 'Isolated multi-account profiles',
    'features.f3.d': 'Run multiple accounts for Codex (CODEX_HOME), Claude (CLAUDE_CONFIG_DIR), and native Windows Antigravity side-by-side without mixing sessions or copying tokens.',
    'features.f4.t': 'Five explicit billing policies',
    'features.f4.d': 'subscription, token_plan, free_credits, free, and paid_api. Metered paid_api routes never activate as an implicit fallback.',
    'boundary.s1.t': '1. Local Catalog (Owner Only)',
    'boundary.s1.b': 'Private',
    'boundary.s1.d': 'All auto-discovered CLIs, multi-account routes, and custom API slots.',
    'boundary.gate1': 'Owner curation & default effort',
    'boundary.s2.t': '2. Curated Pools',
    'boundary.s2.b': 'Agent Visible',
    'boundary.s2.d': 'Each category enforces default effort, quota headroom, and billing order.',
    'boundary.gate2': 'Unpooled call → MODEL_NOT_IN_POOL',
    'boundary.s3.t': '3. SQLite Queue & Clients',
    'boundary.s3.d': 'Idempotency keys, conversationId continuity, and reliable process-tree cancellation in one local queue.',
    'adapters.title': 'Supported CLI adapters and custom providers',
    'adapters.sub': 'Automatically discovers installed tools in one command, plus safe templates for any custom CLI or OpenAI/Anthropic-compatible API.',
    'filter.all': 'All (16)',
    'filter.sub': 'Subscription',
    'filter.token': 'Token Plan',
    'filter.free': 'Free / Local',
    'filter.custom': 'Custom API & CLI',
    'table.adapter': 'Adapter',
    'table.modes': 'Plans / Modes',
    'table.discovery': 'Discovery & Quotas',
    'table.login': 'Official Login',
    'iface.title': 'One local service, four standard interfaces',
    'iface.sub': 'Even when stopped, clicking the desktop shortcut or calling via Skill or MCP stdio automatically boots the background service.',
    'sec.title': 'Fail-closed local security by design',
    'sec.sub': 'Production-grade local boundaries: shell-free execution, memory-only auth reuse, and strict origin checks.',
    'sec.r1.k': 'Loopback & Origin Enforcement',
    'sec.r1.v': 'Core service binds exclusively to 127.0.0.1:43127. Foreign Origin and Host headers are rejected; the dashboard uses one-time links exchanged for HttpOnly / SameSite=Strict session cookies.',
    'sec.r2.k': 'Zero Credential Copying',
    'sec.r2.v': 'Official CLI sessions are read in memory only and never written to config.json, MCP responses, or the browser. Custom API keys live in write-only local secrets/*.key files.',
    'sec.r3.k': 'Shell-Free Process Supervision',
    'sec.r3.v': 'Every subprocess launches without a shell. The Python supervisor uses Windows Job Objects or POSIX process groups for clean process-tree cancellation.',
    'sec.r4.k': 'Native CLI Permissions Preserved',
    'sec.r4.v': 'Permission bypass flags are never added. Submitting a task never creates project grants; read, text, and write scopes stay enforced by both Pool and the native CLI.',
    'sec.r5.k': 'XSS-Free Rendering & Clean Repo',
    'sec.r5.v': 'Model output is treated as untrusted text and rendered strictly via DOM textContent. SQLite state, task history, and secrets stay outside the repository.',
    'install.title': 'Local setup in two minutes',
    'install.sub': 'One command installs the global CLI, scans all local AI CLIs, creates the Desktop/Start Menu shortcut, and deploys the Skills Manager skill.',
    'install.s1.t': 'Clone and install',
    'install.s1.d': 'Clone the repository, install dependencies safely, and run the automated setup.',
    'install.s2.t': 'Open the console',
    'install.s2.d': 'Launch the CLI Agent Pool desktop shortcut or run open; the background daemon starts automatically.',
    'install.s3.t': 'Connect your agents',
    'install.s3.d': 'Attach any MCP client over stdio or dispatch tasks directly from the CLI.',
    'install.req3': 'Platforms: Windows, macOS, Linux',
    'install.req4': 'Dependencies: Only 2 runtime packages',
    'footer.note': 'Standalone local AI CLI task pool · v2.42.3',
    'footer.arch': 'Architecture',
    'footer.api': 'Agent API',
    'footer.sec': 'Security',
  },
};

const DEMO_POOLS = {
  high: [
    {
      model: 'gpt-5.4 · high',
      route: 'codex-local · subscription',
      billingTr: 'Abonelik',
      billingEn: 'Subscription',
      badgeTone: 'accent',
      quotas: [
        { p: '5s', pct: 84 },
        { p: '7g', pct: 68 },
      ],
    },
    {
      model: 'claude-opus-4-6 · high',
      route: 'claude-local · subscription',
      billingTr: 'Abonelik',
      billingEn: 'Subscription',
      badgeTone: 'accent',
      quotas: [
        { p: '5s', pct: 62 },
        { p: '7g', pct: 44 },
      ],
    },
    {
      model: 'gemini-4-argon · high',
      route: 'agy-local · subscription',
      billingTr: 'Abonelik',
      billingEn: 'Subscription',
      badgeTone: 'accent',
      quotas: [
        { p: '5s', pct: 91 },
        { p: '7g', pct: 77 },
      ],
    },
  ],
  medium: [
    {
      model: 'claude-sonnet-4-6 · medium',
      route: 'claude-acc2 · subscription',
      billingTr: 'Abonelik',
      billingEn: 'Subscription',
      badgeTone: 'accent',
      quotas: [
        { p: '5s', pct: 79 },
        { p: '7g', pct: 71 },
      ],
    },
    {
      model: 'qwen3.8-max · medium',
      route: 'qwen-local · token_plan',
      billingTr: 'Token Plan',
      billingEn: 'Token Plan',
      badgeTone: 'info',
      quotas: [
        { p: '5s', pct: 88 },
        { p: '7g', pct: 82 },
      ],
    },
    {
      model: 'zcode-default · medium',
      route: 'zcode-local · token_plan',
      billingTr: 'Token Plan',
      billingEn: 'Token Plan',
      badgeTone: 'info',
      quotas: [
        { p: '5s', pct: 34 },
        { p: '7g', pct: 56 },
      ],
    },
  ],
  low: [
    {
      model: 'gemini-3-flash · low',
      route: 'agy-local · subscription',
      billingTr: 'Abonelik',
      billingEn: 'Subscription',
      badgeTone: 'accent',
      quotas: [
        { p: '5s', pct: 96 },
        { p: '7g', pct: 92 },
      ],
    },
    {
      model: 'MiniMax-M3 · low',
      route: 'mcode-local · free_credits',
      billingTr: 'Günlük Kredi',
      billingEn: 'Free Credits',
      badgeTone: 'warn',
      quotas: [
        { p: '5s', pct: 72 },
      ],
    },
  ],
  free: [
    {
      model: 'opencode/free-router',
      route: 'opencode-local · free',
      billingTr: 'Ücretsiz',
      billingEn: 'Free',
      badgeTone: 'ok',
      quotas: [
        { p: '24s', pct: 100 },
      ],
    },
    {
      model: 'qwen2.5-coder:32b',
      route: 'ollama-local · free',
      billingTr: 'Yerel Model',
      billingEn: 'Local Model',
      badgeTone: 'ok',
      quotas: [
        { p: 'GPU', pct: 100 },
      ],
    },
  ],
};

const ADAPTERS = [
  {
    name: 'Codex',
    id: 'codex',
    modes: ['subscription'],
    tags: ['subscription'],
    discoveryTr: 'Canlı model/efor keşfi (~/.codex/models_cache.json + app-server) ve 5s/7g kota',
    discoveryEn: 'Live model/effort discovery (~/.codex/models_cache.json + app-server) and 5h/7d quotas',
    login: 'codex login',
  },
  {
    name: 'Claude Code',
    id: 'claude',
    modes: ['subscription', 'token_plan', 'paid_api'],
    tags: ['subscription', 'token_plan', 'custom'],
    discoveryTr: 'Control init ile exact model kimlikleri + Anthropic OAuth 5s/7g kota, çoklu profil',
    discoveryEn: 'Exact model IDs via control init + Anthropic OAuth 5h/7d quotas, multi-profile',
    login: 'claude auth login',
  },
  {
    name: 'Antigravity',
    id: 'agy',
    modes: ['subscription'],
    tags: ['subscription'],
    discoveryTr: 'agy models + Cloud Code & /usage paralel kota (Gemini, Claude/GPT, Argon), native çoklu profil',
    discoveryEn: 'agy models + parallel Cloud Code & /usage quotas (Gemini, Claude/GPT, Argon), native multi-profile',
    login: 'agy',
  },
  {
    name: 'OpenCode',
    id: 'opencode',
    modes: ['free', 'token_plan', 'subscription', 'paid_api'],
    tags: ['free', 'token_plan', 'subscription', 'custom'],
    discoveryTr: 'opencode models --verbose ile otomatik ücretsiz model keşfi + OpenAI uyumlu özel API yuvası',
    discoveryEn: 'Auto free-model discovery via opencode models --verbose + OpenAI-compatible custom API slot',
    login: 'opencode providers login',
  },
  {
    name: 'ZCode / Z.AI',
    id: 'zcode',
    modes: ['token_plan', 'free', 'subscription'],
    tags: ['token_plan', 'free', 'subscription'],
    discoveryTr: 'ZCode varsayılan GLM + Z.AI monitor 5s/haftalık kota ve izole hesap sağlayıcı yapılandırması',
    discoveryEn: 'ZCode default GLM + Z.AI monitor 5h/weekly quota and isolated account provider config',
    login: 'zcode login zai',
  },
  {
    name: 'Qwen CLI',
    id: 'qwen',
    modes: ['token_plan', 'subscription', 'free'],
    tags: ['token_plan', 'subscription', 'free'],
    discoveryTr: '~/.qwen/settings.json çoklu sağlayıcı model keşfi ve stream-json görev yürütme',
    discoveryEn: '~/.qwen/settings.json multi-provider model discovery and stream-json execution',
    login: 'qwen (/auth)',
  },
  {
    name: 'MiniMax Code',
    id: 'mcode',
    modes: ['token_plan', 'free_credits', 'subscription'],
    tags: ['token_plan', 'free', 'subscription'],
    discoveryTr: '~/.minimax/config.yaml keşfi + Token Plan kotası ve MiniMax Credits desteği',
    discoveryEn: '~/.minimax/config.yaml discovery + Token Plan quota and MiniMax Credits support',
    login: 'mcode login --region global',
  },
  {
    name: 'MiniMax CLI',
    id: 'mmx',
    modes: ['token_plan', 'subscription'],
    tags: ['token_plan', 'subscription'],
    discoveryTr: 'mmx quota show Token Plan kotası ve mmx auth status doğrulaması',
    discoveryEn: 'mmx quota show Token Plan quota and mmx auth status verification',
    login: 'mmx auth login --recommend',
  },
  {
    name: 'Kimi Code',
    id: 'kimi',
    modes: ['token_plan', 'subscription'],
    tags: ['token_plan', 'subscription'],
    discoveryTr: '~/.kimi-code/config.toml model keşfi ve Kimi Code kullanım kotası',
    discoveryEn: '~/.kimi-code/config.toml model discovery and Kimi Code usage quota',
    login: 'kimi login --region global',
  },
  {
    name: 'Qoder',
    id: 'qoder',
    modes: ['free_credits', 'free'],
    tags: ['free'],
    discoveryTr: 'qodercli status native giriş ve --list-models exact model kataloğu',
    discoveryEn: 'qodercli status native auth and --list-models exact catalog',
    login: 'qodercli login',
  },
  {
    name: 'Xiaomi MiMo',
    id: 'mimo',
    modes: ['token_plan', 'subscription'],
    tags: ['token_plan', 'subscription'],
    discoveryTr: '~/.mimocode yerel CLI ve model keşfi',
    discoveryEn: '~/.mimocode local CLI and model discovery',
    login: 'mimo providers login',
  },
  {
    name: 'OmniRoute',
    id: 'omniroute',
    modes: ['token_plan', 'free'],
    tags: ['token_plan', 'free'],
    discoveryTr: 'Yerel OmniRoute yönlendirici keşfi',
    discoveryEn: 'Local OmniRoute router discovery',
    login: 'omniroute',
  },
  {
    name: 'LM Studio',
    id: 'lmstudio',
    modes: ['free'],
    tags: ['free'],
    discoveryTr: 'lms ls --json yerel model kataloğu (sıfır maliyet)',
    discoveryEn: 'lms ls --json local model catalog (zero cost)',
    login: 'lms status',
  },
  {
    name: 'Ollama',
    id: 'ollama',
    modes: ['free'],
    tags: ['free'],
    discoveryTr: '~/.ollama/models yerel model kataloğu (sıfır maliyet)',
    discoveryEn: '~/.ollama/models local model catalog (zero cost)',
    login: 'ollama list',
  },
  {
    name: 'Aider / Kilo / Hermes',
    id: 'aider · kilocode · hermes',
    modes: ['subscription', 'token_plan', 'free'],
    tags: ['subscription', 'token_plan', 'free'],
    discoveryTr: 'Otomatik ikili keşfi ve shell kullanmayan güvenli yürütme',
    discoveryEn: 'Automatic binary discovery and shell-free execution',
    login: 'native CLI',
  },
  {
    name: 'Özel API & Özel CLI',
    id: 'anthropic · openai · custom',
    modes: ['paid_api', 'token_plan', 'free'],
    tags: ['custom'],
    discoveryTr: 'Anthropic/OpenAI yuvaları (DeepSeek, Gemini, OpenRouter vb.) veya argsTemplate özel CLI',
    discoveryEn: 'Anthropic/OpenAI slots (DeepSeek, Gemini, OpenRouter, etc.) or argsTemplate custom CLI',
    login: 'secrets/*.key',
  },
];

const INTERFACES = {
  mcp: {
    titleTr: 'Standart MCP (Streamable HTTP & stdio)',
    titleEn: 'Standard MCP (Streamable HTTP & stdio)',
    descTr: 'Codex, Claude Code, Antigravity, Cursor veya herhangi bir MCP istemcisi tek yerel SQLite görev sahibine bağlanır. İstemci dosyasına hiçbir sağlayıcı anahtarı yazılmaz.',
    descEn: 'Codex, Claude Code, Antigravity, Cursor, or any MCP client connects to the same local SQLite task owner. No provider keys are ever placed in client configs.',
    pointsTr: [
      'pool_list_pools ve pool_catalog yalnızca onaylı havuzları döndürür',
      'pool_submit + pool_get_task(compact: true) ile düşük token tüketimi',
      'Servis kapalıysa stdio proxy havuzu otomatik başlatır',
    ],
    pointsEn: [
      'pool_list_pools and pool_catalog expose curated pools only',
      'pool_submit + pool_get_task(compact: true) keeps token usage minimal',
      'stdio proxy auto-starts the background daemon if stopped',
    ],
    lang: 'PowerShell',
    code: `# Codex veya herhangi bir MCP istemcisine ekleyin
codex mcp add cli-agent-pool -- node D:\\repositories\\cli-agent-pool\\bin\\pool.js stdio

# MCP araç akışı
# 1) pool_list_pools()
# 2) pool_submit({ group: "medium", kind: "write", mode: "execute", workspace, prompt, idempotencyKey })
# 3) pool_get_task({ taskId, compact: true })`,
  },
  cli: {
    titleTr: 'CLI & Skills Manager Entegrasyonu',
    titleEn: 'CLI & Skills Manager Integration',
    descTr: 'Doğrudan terminalden veya ajan yeteneklerinden (SKILL.md) havuz sorgulayın, görev çalıştırın ve aynı sohbet oturumuna (conversationId) devam edin.',
    descEn: 'Query pools, run tasks, and continue multi-turn sessions via conversationId directly from your terminal or coding agent skills.',
    pointsTr: [
      '--free-only bayrağı ile katı sıfır-maliyet garantisi',
      '--conversation ID ile oturum sürekliliği (eski metin tekrarlanmaz)',
      'npm run setup yeteneği tüm kurulu ajanlara otomatik dağıtır',
    ],
    pointsEn: [
      'Strict zero-cost guarantee via --free-only',
      'Session continuity with --conversation ID without replaying raw text',
      'npm run setup automatically deploys SKILL.md to installed agents',
    ],
    lang: 'PowerShell',
    code: `# Havuzdaki bir modelle kodlama görevi çalıştır
cli-agent-pool run \\
  --client "Proje ajanı" \\
  --mode execute \\
  --kind write \\
  --group medium \\
  --workspace "D:\\projeler\\uygulama" \\
  --prompt "İstenen değişikliği uygula ve testleri çalıştır"

# Yalnızca ücretsiz modellerden seç
cli-agent-pool select --kind text --free-only`,
  },
  http: {
    titleTr: 'Düşük Gecikmeli Yerel HTTP API',
    titleEn: 'Low-Latency Local HTTP API',
    descTr: 'MCP handshake yükü olmadan doğrudan 127.0.0.1:43127/api uç noktalarından havuzları, canlı kotaları ve model seçimini sorgulayın.',
    descEn: 'Query pools, live quotas, and route selection directly over 127.0.0.1:43127/api without MCP handshake overhead.',
    pointsTr: [
      'GET /api/pools, /api/quotas, /api/catalog, /api/select, /api/help',
      'Yalnızca 127.0.0.1 loopback üzerinde çalışır',
      'Token’sız çağrılarda hesap e-posta adresleri otomatik gizlenir',
    ],
    pointsEn: [
      'GET /api/pools, /api/quotas, /api/catalog, /api/select, /api/help',
      'Strictly bound to 127.0.0.1 loopback',
      'Account emails are automatically redacted on unauthenticated calls',
    ],
    lang: 'HTTP',
    code: `GET http://127.0.0.1:43127/api/pools
GET http://127.0.0.1:43127/api/quotas
GET http://127.0.0.1:43127/api/select?kind=write&group=high
GET http://127.0.0.1:43127/api/model?route=codex-local&model=gpt-5.4`,
  },
  remote: {
    titleTr: 'CLI Agent Remote (Yardımcı PWA)',
    titleEn: 'CLI Agent Remote (Companion PWA)',
    descTr: 'Çekirdek havuz portunu dışarı açmadan, eşleştirilmiş telefon veya masaüstü tarayıcısından sohbet edin, çağrıları izleyin ve kotaları yönetin.',
    descEn: 'Chat with pooled models, inspect live calls, and check quotas from paired phones or desktop browsers without exposing the core Pool port.',
    pointsTr: [
      'Varsayılan 127.0.0.1:43128, isteğe bağlı Tailscale HTTPS (--host tailscale)',
      'Tek seferlik eşleştirme kodu ve CSRF koruması',
      'Masaüstü yan menü + mobil alt gezinme çubuğu (PWA)',
    ],
    pointsEn: [
      'Default 127.0.0.1:43128, opt-in Tailscale HTTPS (--host tailscale)',
      'One-time device pairing code and CSRF protection',
      'Responsive desktop sidebar + mobile bottom navigation PWA',
    ],
    lang: 'PowerShell',
    code: `# Yerel ağda veya Tailscale üzerinden yardımcı PWA'yı başlat
cli-agent-pool remote
cli-agent-pool remote --host tailscale`,
  },
};

let currentLang = localStorage.getItem('cap_site_lang') === 'en' ? 'en' : 'tr';
let currentTheme = localStorage.getItem('cap_site_theme') || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
let currentPool = 'high';
let currentFilter = 'all';
let currentIface = 'mcp';

function t(key) {
  return (I18N[currentLang] && I18N[currentLang][key]) || I18N.tr[key] || key;
}

function applyTheme(theme) {
  currentTheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', currentTheme);
  localStorage.setItem('cap_site_theme', currentTheme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', currentTheme === 'light' ? '#f5f7fb' : '#0c0f15');
}

function applyLang(lang) {
  currentLang = lang === 'en' ? 'en' : 'tr';
  document.documentElement.lang = currentLang;
  localStorage.setItem('cap_site_lang', currentLang);
  const langBtn = document.getElementById('langToggle');
  if (langBtn) langBtn.textContent = currentLang === 'tr' ? 'EN' : 'TR';

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const val = t(key);
    if (val) el.textContent = val;
  });

  renderDemoPool();
  renderAdapters();
  renderInterface();
}

function quotaTone(pct) {
  if (pct >= 50) return 'ok';
  if (pct >= 20) return 'warn';
  return 'danger';
}

function renderDemoPool(highlightIndex = -1) {
  const wrap = document.getElementById('demoCards');
  const rpc = document.getElementById('demoRpcText');
  if (!wrap) return;

  const items = DEMO_POOLS[currentPool] || DEMO_POOLS.high;
  if (rpc) {
    const extra = currentPool === 'free' ? ', freeOnly: true' : '';
    rpc.textContent = `pool_submit({ group: "${currentPool}", kind: "write", mode: "execute"${extra} })`;
  }

  const frag = document.createDocumentFragment();
  items.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = idx === highlightIndex ? 'demo-card selected-route' : 'demo-card';

    const top = document.createElement('div');
    top.className = 'demo-card-top';

    const left = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'demo-model';
    title.textContent = item.model;
    const meta = document.createElement('div');
    meta.className = 'demo-route-meta';
    meta.textContent = item.route;
    left.append(title, meta);

    const badges = document.createElement('div');
    badges.className = 'demo-badges';
    const b = document.createElement('span');
    b.className = `badge ${item.badgeTone}`;
    b.textContent = currentLang === 'en' ? item.billingEn : item.billingTr;
    badges.append(b);

    top.append(left, badges);

    const qWrap = document.createElement('div');
    qWrap.className = 'quota-rows';
    item.quotas.forEach((q) => {
      const row = document.createElement('div');
      row.className = 'quota-line';

      const period = document.createElement('span');
      period.className = 'quota-period';
      period.textContent = q.p;

      const track = document.createElement('div');
      track.className = 'quota-track';
      const fill = document.createElement('div');
      fill.className = `quota-fill ${quotaTone(q.pct)}`;
      fill.style.width = `${q.pct}%`;
      track.append(fill);

      const pct = document.createElement('span');
      pct.className = 'quota-pct';
      pct.textContent = `${q.pct}%`;

      row.append(period, track, pct);
      qWrap.append(row);
    });

    card.append(top, qWrap);
    frag.append(card);
  });

  wrap.replaceChildren(frag);
}

function renderTrace(steps) {
  const trace = document.getElementById('demoTrace');
  if (!trace) return;
  const frag = document.createDocumentFragment();
  steps.forEach((s) => {
    const row = document.createElement('div');
    row.className = 'trace-line';
    const left = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = s.label;
    left.append(strong, document.createTextNode(` · ${s.detail}`));
    const right = document.createElement('span');
    right.className = `trace-state ${s.tone}`;
    right.textContent = s.state;
    row.append(left, right);
    frag.append(row);
  });
  trace.replaceChildren(frag);
}

let simTimer = null;
function runSimulation() {
  if (simTimer) clearTimeout(simTimer);
  const items = DEMO_POOLS[currentPool] || DEMO_POOLS.high;
  let bestIdx = 0;
  let bestPct = -1;
  items.forEach((it, idx) => {
    const p = it.quotas[0]?.pct ?? 0;
    if (p > bestPct) {
      bestPct = p;
      bestIdx = idx;
    }
  });
  const chosen = items[bestIdx];
  renderDemoPool(bestIdx);

  const isEn = currentLang === 'en';
  renderTrace([
    {
      label: isEn ? 'Admission' : 'Kabul',
      detail: `${chosen.route.split(' · ')[0]} (${bestPct}%)`,
      state: 'queued · 2ms',
      tone: 'info',
    },
  ]);

  simTimer = setTimeout(() => {
    renderTrace([
      {
        label: isEn ? 'Admission' : 'Kabul',
        detail: `${chosen.route.split(' · ')[0]} (${bestPct}%)`,
        state: '2ms',
        tone: 'ok',
      },
      {
        label: isEn ? 'Supervisor' : 'Gözetmen',
        detail: `shell-free · ${chosen.model}`,
        state: 'running',
        tone: 'info',
      },
    ]);

    simTimer = setTimeout(() => {
      renderTrace([
        {
          label: isEn ? 'Admission' : 'Kabul',
          detail: `${chosen.route.split(' · ')[0]} (${bestPct}%)`,
          state: '2ms',
          tone: 'ok',
        },
        {
          label: isEn ? 'Result' : 'Sonuç',
          detail: `compact report · outcomeVerified=true`,
          state: 'succeeded',
          tone: 'ok',
        },
      ]);
    }, 520);
  }, 360);
}

function renderAdapters() {
  const tbody = document.getElementById('adapterRows');
  if (!tbody) return;
  const filtered = currentFilter === 'all'
    ? ADAPTERS
    : ADAPTERS.filter((a) => a.tags.includes(currentFilter));

  const frag = document.createDocumentFragment();
  filtered.forEach((a) => {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    const name = document.createElement('span');
    name.className = 'adapter-name';
    name.textContent = a.name;
    const id = document.createElement('span');
    id.className = 'adapter-id';
    id.textContent = a.id;
    tdName.append(name, id);

    const tdModes = document.createElement('td');
    const modeList = document.createElement('div');
    modeList.className = 'mode-list';
    a.modes.forEach((m) => {
      const b = document.createElement('span');
      const tone = m === 'free' ? 'ok' : m === 'paid_api' ? 'warn' : m === 'subscription' ? 'accent' : 'neutral';
      b.className = `badge ${tone}`;
      b.textContent = m;
      modeList.append(b);
    });
    tdModes.append(modeList);

    const tdDisc = document.createElement('td');
    tdDisc.className = 'discovery-cell';
    tdDisc.textContent = currentLang === 'en' ? a.discoveryEn : a.discoveryTr;

    const tdLogin = document.createElement('td');
    const code = document.createElement('code');
    code.textContent = a.login;
    tdLogin.append(code);

    tr.append(tdName, tdModes, tdDisc, tdLogin);
    frag.append(tr);
  });

  tbody.replaceChildren(frag);
}

function renderInterface() {
  const data = INTERFACES[currentIface] || INTERFACES.mcp;
  const titleEl = document.getElementById('ifaceTitle');
  const descEl = document.getElementById('ifaceDesc');
  const ptsEl = document.getElementById('ifacePoints');
  const langEl = document.getElementById('ifaceLang');
  const codeEl = document.getElementById('ifaceCode');

  if (titleEl) titleEl.textContent = currentLang === 'en' ? data.titleEn : data.titleTr;
  if (descEl) descEl.textContent = currentLang === 'en' ? data.descEn : data.descTr;
  if (langEl) langEl.textContent = data.lang;
  if (codeEl) codeEl.textContent = data.code;

  if (ptsEl) {
    const frag = document.createDocumentFragment();
    const pts = currentLang === 'en' ? data.pointsEn : data.pointsTr;
    pts.forEach((p) => {
      const li = document.createElement('li');
      li.textContent = p;
      frag.append(li);
    });
    ptsEl.replaceChildren(frag);
  }
}

function setupEvents() {
  document.getElementById('themeToggle')?.addEventListener('click', () => {
    applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
  });

  document.getElementById('langToggle')?.addEventListener('click', () => {
    applyLang(currentLang === 'tr' ? 'en' : 'tr');
  });

  document.getElementById('demoPoolTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pool]');
    if (!btn) return;
    currentPool = btn.getAttribute('data-pool');
    document.querySelectorAll('#demoPoolTabs .pool-tab').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    renderDemoPool();
    renderTrace([]);
  });

  document.getElementById('demoRunBtn')?.addEventListener('click', runSimulation);

  document.getElementById('adapterFilters')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    currentFilter = btn.getAttribute('data-filter');
    document.querySelectorAll('#adapterFilters .filter-chip').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderAdapters();
  });

  document.getElementById('ifaceTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-iface]');
    if (!btn) return;
    currentIface = btn.getAttribute('data-iface');
    document.querySelectorAll('#ifaceTabs .iface-tab').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    renderInterface();
  });

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy-target]');
    if (!btn) return;
    const targetId = btn.getAttribute('data-copy-target');
    const source = document.getElementById(targetId);
    if (!source) return;
    try {
      await navigator.clipboard.writeText(source.textContent.trim());
      btn.classList.add('copied');
      btn.textContent = t('copied');
      setTimeout(() => {
        btn.classList.remove('copied');
        btn.textContent = t('copy');
      }, 1500);
    } catch {
      /* Clipboard unavailable in non-secure context */
    }
  });
}

applyTheme(currentTheme);
applyLang(currentLang);
setupEvents();
runSimulation();
})();
