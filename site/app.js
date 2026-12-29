(() => {
  const I18N = {
    tr: {
      skip: 'İçeriğe atla',
      'nav.console': 'Konsol',
      'nav.routing': 'Mimari',
      'nav.features': 'Özellikler',
      'nav.adapters': 'Adaptörler',
      'nav.install': 'Kurulum',
      'nav.star': 'Star',
      'nav.starLink': 'Yıldız vermek için CLI Agent Pool GitHub deposunu aç',
      'hero.releaseNote': 'Çoklu Antigravity OAuth & konuşma gruplama yayında',
      'hero.title': 'Tüm yerel AI CLI’larınız için tek kontrol düzlemi.',
      'hero.lead': 'Codex, Claude Code, Antigravity, OpenCode, ZCode, Qwen, MiniMax, Kimi, LM Studio ve Ollama aboneliklerinizi kimlik bilgisi kopyalamadan tek bir yerel MCP görev havuzunda birleştirin. Canlı kota izleyin, katı havuz duvarları koyun ve sürpriz API faturasını tarihe gömün.',
      'hero.ctaInstall': 'Hızlı Kurulum',
      'hero.ctaStar': 'GitHub’da Yıldızla',
      'hero.m1': '16+ CLI Adaptörü',
      'hero.m2': 'Sıfır Token Kopyalama',
      'hero.m3': 'Yalnızca 127.0.0.1',
      'hero.m4': 'Node ≥ 24.7 · Python ≥ 3.11',
      'hero.m5': 'Sadece 2 Runtime Paket',
      copy: 'Kopyala',
      copied: 'Kopyalandı',
      'console.tabPools': 'Havuzlar',
      'console.tabQuotas': 'Canlı Kota',
      'console.tabCalls': 'Çağrılar',
      'console.tabRemote': 'Remote PWA',
      'console.sample': 'Örnek görünüm',
      'marquee.label': 'Zaten kullandığınız abonelik, token planı ve yerel modellerle kutudan çıktığı gibi çalışır',
      'routing.title': 'Bir çağrı nasıl yönlendirilir?',
      'routing.sub': 'Ücretli API sızıntısını engelleyen, kotası dolan hesabı atlayan ve havuz dışı modeli anında reddeden katı yerel yönlendiriciyi canlı test edin.',
      'routing.mAuto': 'Otomatik Havuz (medium)',
      'routing.mFree': '--free-only Modu',
      'routing.mBlocked': 'Havuz Dışı İstek',
      'routing.mCooldown': 'Kota Cooldown Geçişi',
      'bento.title': 'Güçlü yerel mimari, gereksiz karmaşa yok.',
      'bento.sub': 'Gerçek geliştiricilerin her gün yaşadığı çoklu hesap, kota körlüğü ve API faturası problemlerini kökten çözer.',
      'bento.c1.t': 'Dağınık terminallerden tek hassas havuza',
      'bento.c1.d': 'Aynı makinedeki tüm AI aboneliklerinizi tek SQLite kuyruğuna ve tek karar noktasına indirgeyin.',
      'bento.before': 'Pool Olmadan',
      'bento.after': 'CLI Agent Pool ile',
      'bento.b1': 'Her araç için ayrı pencere, ayrı oturum, ayrı komut',
      'bento.b2': 'Görev bitmeden patlayan görünmez 5s / 7g kota limitleri',
      'bento.b3': 'İstemci config dosyalarına saçılan hassas API anahtarları',
      'bento.b4': 'Farkında olmadan ücretli API’ye düşen pahalı fallback’ler',
      'bento.a1': 'Tek yerel 127.0.0.1:43127 MCP/CLI/HTTP adresi',
      'bento.a2': 'Canlı kota okuma, otomatik cooldown ve yedek rota seçimi',
      'bento.a3': 'Bellek içi oturum okuma; sıfır token kopyalama',
      'bento.a4': 'paid_api varsayılan kilitli; --free-only garantisi',
      'bento.c2.t': 'Fail-closed havuz duvarı',
      'bento.c2.d': 'Bir havuza eklenmemiş model dış ajanlara görünmez ve doğrudan çağrılsa bile sunucu tarafından reddedilir.',
      'bento.c3.t': 'Beş açık faturalama katmanı',
      'bento.c3.d': 'Ücretli API rotaları asla gizli fallback olarak kullanılmaz; her zaman en alt sıradadır.',
      'bento.c4.t': 'İzole çoklu hesap profilleri',
      'bento.c4.d': 'Aynı araçta birden fazla aboneliği birbirine karışmadan paralel çalıştırın. Kopya girişler DUPLICATE_ACCOUNT ile engellenir.',
      'bento.c5.t': 'Sıfır kimlik kopyalama',
      'bento.c5.d': 'Resmî CLI depolarındaki jetonlar yalnızca tek istek için bellekte okunur; diske, config’e veya tarayıcıya asla yazılmaz.',
      'bento.v1': 'Resmî CLI Store',
      'bento.v2': 'RAM (1 istek)',
      'bento.c6.t': 'Shell-free süreç gözetmeni ve konuşma sürekliliği',
      'bento.c6.d': 'Python gözetmeni Windows Job Object (gizli masaüstü izolasyonu) veya POSIX process group ile alt süreçleri güvenle yönetir. Varsayılan zaman aşımı sınırsızdır; iptal edildiğinde tüm süreç ağacı temiz kapanır ve conversationId ile eski metni tekrarlamadan aynı oturuma devam edilir.',
      'lc.q': 'Kabul · 2ms',
      'lc.s': 'Job Object',
      'lc.r': 'Canlı akış',
      'lc.ok': 'Doğrulandı',
      'iface.title': 'Tek servis, dört standart arayüz.',
      'iface.sub': 'Servis kapalı olsa bile masaüstü kısayoluna tıkladığınızda, Skill veya MCP stdio çağırdığınızda arka plan motoru otomatik başlar.',
      'iface.flagsLabel': 'Komutu özelleştir:',
      'adapters.title': '16+ desteklenen adaptör & özel API yuvası',
      'adapters.sub': 'Kurulu araçları tek komutla tarar; listede olmayan herhangi bir CLI veya OpenAI/Anthropic uyumlu API’yi güvenli şablonlarla ekler.',
      'adapters.search': 'Adaptör, model veya mod ara...',
      'filter.all': 'Tümü',
      'filter.sub': 'Abonelik',
      'filter.token': 'Token Plan',
      'filter.free': 'Ücretsiz / Yerel',
      'filter.custom': 'Özel API & CLI',
      'sec.title': 'Varsayılan olarak kapalı, kanıtlanabilir güvenlik.',
      'sec.sub': 'Host eklentisi veya bulut aracısı yok. Her güvenlik sınırı yerel süreçte açıkça doğrulanır.',
      'sec.r1.k': 'Loopback & Origin Koruması',
      'sec.r1.v': 'Çekirdek servis yalnızca 127.0.0.1:43127 üzerinde dinler. Yabancı Origin ve Host başlıkları reddedilir; panel tek kullanımlık link sonrası HttpOnly / SameSite=Strict oturum çerezi kullanır.',
      'sec.r2.k': 'Sıfır Kimlik Kopyalama',
      'sec.r2.v': 'Resmî CLI oturumları yalnızca bellekte okunur; config.json, MCP veya tarayıcıya asla yazılmaz. Özel API anahtarları salt-yazılır secrets/*.key dosyalarında tutulur.',
      'sec.r3.k': 'Shell-Free Süreç Yürütme',
      'sec.r3.v': 'Tüm alt süreçler shell kullanmadan başlatılır. Windows Job Object (gizli masaüstü izolasyonu) veya POSIX process group ile tam süreç-ağacı iptali uygulanır.',
      'sec.r4.k': 'Native CLI İzinleri Korunur',
      'sec.r4.v': 'Hiçbir adaptörde izin atlama bayrağı açılmaz. Görev gönderimi yeni proje izni oluşturmaz; okuma, metin ve yazma kapsamı hem havuz hem CLI tarafından denetlenir.',
      'sec.r5.k': 'XSS-Free Çıktı & Temiz Depo',
      'sec.r5.v': 'Model çıktıları yalnızca DOM textContent ile işlenir. SQLite veritabanı, görev geçmişi ve gizli anahtarlar repo dışında yerel uygulama veri dizininde tutulur.',
      'sec.r6.k': 'Otomatik Test & Gizlilik Kapısı',
      'sec.r6.v': 'Her sürüm node:test (425+ test), syntax kontrolü, gizli anahtar taraması (npm run secrets) ve npm audit ile doğrulanır.',
      'install.title': 'İki dakikada yayına alın.',
      'install.sub': 'Tek kurulum komutu global paketi yükler, kurulu tüm CLI’ları tarar, Masaüstü/Başlat kısayolunu açar ve Skills Manager yeteneğini dağıtır.',
      'install.s1.t': 'Klonla ve kur',
      'install.s1.d': 'Depoyu çekin, bağımlılıkları güvenle yükleyin ve otomatik kurulumu çalıştırın.',
      'install.s2.t': 'Konsolu aç',
      'install.s2.d': 'Masaüstündeki CLI Agent Pool kısayoluna tıklayın veya terminalden açın.',
      'install.s3.t': 'Ajanlarını bağla',
      'install.s3.d': 'Herhangi bir MCP istemcisini stdio ile bağlayın veya CLI’dan doğrudan görev gönderin.',
      'cta.title': '12 terminal penceresini kapatın. Tek yerel havuz çalıştırın.',
      'cta.sub': 'Projeyi beğendiyseniz GitHub’da bir yıldız vererek geliştirme sürecine ve yeni CLI adaptörlerine destek olun.',
      'cta.star': 'GitHub’da Yıldız Ver',
      'cta.copy': 'Kurulum Komutunu Kopyala',
      'footer.note': 'Bağımsız yerel AI CLI görev havuzu · v2.46.0',
      'footer.arch': 'Mimari',
      'footer.api': 'Ajan API',
      'footer.sec': 'Güvenlik',
    },
    en: {
      skip: 'Skip to content',
      'nav.console': 'Console',
      'nav.routing': 'Architecture',
      'nav.features': 'Features',
      'nav.adapters': 'Adapters',
      'nav.install': 'Install',
      'nav.star': 'Star',
      'nav.starLink': 'Open the CLI Agent Pool GitHub repository to give it a star',
      'hero.releaseNote': 'Multi-account Antigravity OAuth & conversation grouping live',
      'hero.title': 'One local control plane for every AI CLI you own.',
      'hero.lead': 'Unify Codex, Claude Code, Antigravity, OpenCode, ZCode, Qwen, MiniMax, Kimi, LM Studio, and Ollama under a single local MCP task pool without copying a single credential. Track live quotas, enforce strict pool walls, and eliminate surprise API bills.',
      'hero.ctaInstall': 'Quick Install',
      'hero.ctaStar': 'Star on GitHub',
      'hero.m1': '16+ CLI Adapters',
      'hero.m2': 'Zero Token Copy',
      'hero.m3': '127.0.0.1 Loopback',
      'hero.m4': 'Node ≥ 24.7 · Python ≥ 3.11',
      'hero.m5': 'Only 2 Runtime Deps',
      copy: 'Copy',
      copied: 'Copied',
      'console.tabPools': 'Pools',
      'console.tabQuotas': 'Live Quotas',
      'console.tabCalls': 'Calls',
      'console.tabRemote': 'Remote PWA',
      'console.sample': 'Sample preview',
      'marquee.label': 'Works out of the box with the subscriptions, token plans, and local models you already run',
      'routing.title': 'How a single task gets routed',
      'routing.sub': 'Test the fail-closed local router live — see how it blocks paid API leaks, skips cooling-down accounts, and rejects unpooled models.',
      'routing.mAuto': 'Auto Pool (medium)',
      'routing.mFree': '--free-only Mode',
      'routing.mBlocked': 'Unpooled Request',
      'routing.mCooldown': 'Quota Cooldown Failover',
      'bento.title': 'Serious local architecture. Zero bloat.',
      'bento.sub': 'Fixes multi-account chaos, blind quota exhaustion, and surprise API billing directly on your own machine.',
      'bento.c1.t': 'From scattered terminals to one precision pool',
      'bento.c1.d': 'Collapse every AI subscription on your host into one SQLite queue and one decision gate.',
      'bento.before': 'Without Pool',
      'bento.after': 'With CLI Agent Pool',
      'bento.b1': 'Separate windows, logins, and flags for every single CLI',
      'bento.b2': 'Invisible 5h / 7d quotas failing mid-task',
      'bento.b3': 'Sensitive API keys scattered across client configs',
      'bento.b4': 'Silent fallbacks routing straight into metered paid APIs',
      'bento.a1': 'One local 127.0.0.1:43127 MCP / CLI / HTTP endpoint',
      'bento.a2': 'Live quota telemetry, cooldowns, and healthy route failover',
      'bento.a3': 'In-memory session reuse with zero token copying',
      'bento.a4': 'paid_api locked by default + strict --free-only guard',
      'bento.c2.t': 'Fail-closed pool boundary',
      'bento.c2.d': 'Unassigned catalog models stay invisible to external agents and fail closed with MODEL_NOT_IN_POOL.',
      'bento.c3.t': 'Five explicit billing tiers',
      'bento.c3.d': 'Metered paid_api routes never activate as implicit fallbacks — they always sit locked at the bottom.',
      'bento.c4.t': 'Isolated multi-account profiles',
      'bento.c4.d': 'Run multiple subscriptions per CLI side-by-side without collisions. Duplicate sign-ins are blocked with DUPLICATE_ACCOUNT.',
      'bento.c5.t': 'Zero credential copying',
      'bento.c5.d': 'Official CLI tokens are read in memory for a single request and never written to config, MCP, or browser.',
      'bento.v1': 'Official CLI Store',
      'bento.v2': 'RAM (1 request)',
      'bento.c6.t': 'Shell-free supervision & session continuity',
      'bento.c6.d': 'The Python supervisor owns Windows Job Objects or POSIX process groups for clean process-tree teardown. Tasks run without forced cutoffs, and conversationId continues turns without replaying prior text.',
      'lc.q': 'Admitted · 2ms',
      'lc.s': 'Job Object',
      'lc.r': 'Live stream',
      'lc.ok': 'Verified',
      'iface.title': 'One local daemon. Four standard interfaces.',
      'iface.sub': 'Even when stopped, clicking the desktop shortcut or calling via Skill or MCP stdio automatically starts the background daemon.',
      'iface.flagsLabel': 'Toggle flags:',
      'adapters.title': '16+ built-in adapters & custom API slots',
      'adapters.sub': 'Discovers installed tools in one command, plus safe templates for any custom CLI or OpenAI/Anthropic-compatible API.',
      'adapters.search': 'Search adapter, model, or mode...',
      'filter.all': 'All',
      'filter.sub': 'Subscription',
      'filter.token': 'Token Plan',
      'filter.free': 'Free / Local',
      'filter.custom': 'Custom API & CLI',
      'sec.title': 'Fail-closed by default. Verifiably local.',
      'sec.sub': 'No host plugins, no cloud relay. Every boundary is enforced on your own machine.',
      'sec.r1.k': 'Loopback & Origin Enforcement',
      'sec.r1.v': 'Core service listens strictly on 127.0.0.1:43127. Foreign Origin and Host headers are rejected; dashboard uses one-time links exchanged for HttpOnly / SameSite=Strict cookies.',
      'sec.r2.k': 'Zero Credential Copying',
      'sec.r2.v': 'Official CLI sessions are read in memory only and never written to config.json, MCP, or browser. Custom API keys live in write-only secrets/*.key files.',
      'sec.r3.k': 'Shell-Free Process Execution',
      'sec.r3.v': 'Every subprocess runs without a shell. Windows Job Objects (hidden desktop isolation) or POSIX process groups guarantee clean tree teardown.',
      'sec.r4.k': 'Native CLI Permissions Preserved',
      'sec.r4.v': 'Permission bypass flags are never enabled. Task submission never creates project grants; read, text, and write scopes stay enforced.',
      'sec.r5.k': 'XSS-Free Output & Clean Repo',
      'sec.r5.v': 'Untrusted model output renders strictly through DOM textContent. SQLite state, history, and secrets stay outside the repository.',
      'sec.r6.k': 'Automated Tests & Secret Gate',
      'sec.r6.v': 'Every release passes node:test (425+ tests), syntax checks, secret scanning (npm run secrets), and npm audit.',
      'install.title': 'Running locally in two minutes.',
      'install.sub': 'One setup command installs the global CLI, discovers installed AI CLIs, adds the Desktop/Start shortcut, and deploys the Skills Manager skill.',
      'install.s1.t': 'Clone and install',
      'install.s1.d': 'Clone the repo, install dependencies safely, and run automated setup.',
      'install.s2.t': 'Open the console',
      'install.s2.d': 'Click the CLI Agent Pool desktop shortcut or launch from your terminal.',
      'install.s3.t': 'Connect your agents',
      'install.s3.d': 'Attach any MCP client over stdio or dispatch directly from the CLI.',
      'cta.title': 'Close 12 terminal windows. Run one local pool.',
      'cta.sub': 'If CLI Agent Pool saves you time or money, drop a star on GitHub to support future adapters and releases.',
      'cta.star': 'Star on GitHub',
      'cta.copy': 'Copy Install Command',
      'footer.note': 'Standalone local AI CLI task pool · v2.46.0',
      'footer.arch': 'Architecture',
      'footer.api': 'Agent API',
      'footer.sec': 'Security',
    },
  };

  const MARQUEE_ITEMS = [
    ['CX', 'Codex'],
    ['CC', 'Claude Code'],
    ['AG', 'Antigravity'],
    ['OC', 'OpenCode'],
    ['ZC', 'ZCode / GLM'],
    ['QW', 'Qwen CLI'],
    ['MC', 'MiniMax Code'],
    ['MX', 'MiniMax CLI'],
    ['KM', 'Kimi Code'],
    ['QD', 'Qoder'],
    ['MM', 'Xiaomi MiMo'],
    ['OR', 'OmniRoute'],
    ['LM', 'LM Studio'],
    ['OL', 'Ollama'],
    ['AD', 'Aider'],
    ['KC', 'Kilo Code'],
    ['HM', 'Hermes'],
    ['DS', 'DeepSeek API'],
    ['GM', 'Gemini API'],
    ['RT', 'OpenRouter'],
  ];

  const POOL_DATA = {
    high: [
      { mg: 'CX', tone: 'accent', name: 'gpt-5.4 · high', route: 'codex-local', billTr: 'Abonelik', billEn: 'Subscription', q: [['5s', 84], ['7g', 68]] },
      { mg: 'CC', tone: 'accent', name: 'claude-opus-4-6 · high', route: 'claude-local', billTr: 'Abonelik', billEn: 'Subscription', q: [['5s', 62], ['7g', 44]] },
      { mg: 'AG', tone: 'accent', name: 'gemini-4-argon · high', route: 'agy-local', billTr: 'Abonelik', billEn: 'Subscription', q: [['5s', 91], ['7g', 77]] },
    ],
    medium: [
      { mg: 'CC', tone: 'accent', name: 'claude-sonnet-4-6 · med', route: 'claude-acc2', billTr: 'Abonelik', billEn: 'Subscription', q: [['5s', 79], ['7g', 71]] },
      { mg: 'QW', tone: 'info', name: 'qwen3.8-max · med', route: 'qwen-local', billTr: 'Token Plan', billEn: 'Token Plan', q: [['5s', 88], ['7g', 82]] },
      { mg: 'ZC', tone: 'warn', name: 'zcode-default · med', route: 'zcode-local', billTr: 'Token Plan', billEn: 'Token Plan', q: [['5s', 34], ['7g', 56]] },
    ],
    low: [
      { mg: 'AG', tone: 'ok', name: 'gemini-3-flash · low', route: 'agy-local', billTr: 'Abonelik', billEn: 'Subscription', q: [['5s', 96], ['7g', 92]] },
      { mg: 'MC', tone: 'warn', name: 'MiniMax-M3 · low', route: 'mcode-local', billTr: 'Günlük Kredi', billEn: 'Free Credits', q: [['5s', 72]] },
      { mg: 'KM', tone: 'info', name: 'kimi-k3-256k · low', route: 'kimi-local', billTr: 'Token Plan', billEn: 'Token Plan', q: [['5s', 65], ['7g', 80]] },
    ],
    free: [
      { mg: 'OC', tone: 'ok', name: 'opencode/free-router', route: 'opencode-free', billTr: 'Ücretsiz', billEn: 'Free', q: [['24s', 100]] },
      { mg: 'OL', tone: 'ok', name: 'qwen2.5-coder:32b', route: 'ollama-local', billTr: 'Yerel GPU', billEn: 'Local GPU', q: [['GPU', 100]] },
      { mg: 'LM', tone: 'ok', name: 'lmstudio/local', route: 'lmstudio-local', billTr: 'Yerel GPU', billEn: 'Local GPU', q: [['GPU', 100]] },
    ],
  };

  const ADAPTERS = [
    { mg: 'CX', tone: 'accent', name: 'Codex', id: 'codex', modes: ['subscription'], tags: ['subscription'], dTr: 'Canlı model/efor keşfi (models_cache.json + app-server) ve 5s/7g kota', dEn: 'Live model/effort discovery + app-server 5h/7d quotas', login: 'codex login' },
    { mg: 'CC', tone: 'accent', name: 'Claude Code', id: 'claude', modes: ['subscription', 'token_plan', 'paid_api'], tags: ['subscription', 'token_plan', 'custom'], dTr: 'Control init ile exact model kimlikleri + OAuth 5s/7g kota, çoklu profil', dEn: 'Exact model IDs via control init + OAuth 5h/7d quotas, multi-profile', login: 'claude auth login' },
    { mg: 'AG', tone: 'accent', name: 'Antigravity', id: 'agy', modes: ['subscription'], tags: ['subscription'], dTr: 'Cloud Code + /usage paralel kota (Gemini, Claude/GPT, Argon), native Windows profil', dEn: 'Parallel Cloud Code & /usage quotas (Gemini, Claude/GPT, Argon), Windows profiles', login: 'agy' },
    { mg: 'OC', tone: 'ok', name: 'OpenCode', id: 'opencode', modes: ['free', 'token_plan', 'paid_api'], tags: ['free', 'token_plan', 'custom'], dTr: 'Otomatik ücretsiz model keşfi + OpenAI uyumlu özel API yuvası', dEn: 'Auto free-model discovery + OpenAI-compatible custom API slot', login: 'opencode providers login' },
    { mg: 'ZC', tone: 'info', name: 'ZCode / Z.AI', id: 'zcode', modes: ['token_plan', 'free'], tags: ['token_plan', 'free'], dTr: 'Varsayılan GLM + Z.AI monitor 5s/haftalık kota ve izole hesap ayarı', dEn: 'Default GLM + Z.AI monitor 5h/weekly quota and isolated account config', login: 'zcode login zai' },
    { mg: 'QW', tone: 'info', name: 'Qwen CLI', id: 'qwen', modes: ['token_plan', 'free'], tags: ['token_plan', 'free'], dTr: '~/.qwen/settings.json çoklu sağlayıcı keşfi ve stream-json yürütme', dEn: '~/.qwen/settings.json multi-provider discovery and stream-json execution', login: 'qwen' },
    { mg: 'MC', tone: 'warn', name: 'MiniMax Code', id: 'mcode', modes: ['token_plan', 'free_credits'], tags: ['token_plan', 'free'], dTr: 'Token Plan kotası + MiniMax Credits desteği (standard/lightweight mod)', dEn: 'Token Plan quota + MiniMax Credits support (standard/lightweight)', login: 'mcode login --region global' },
    { mg: 'MX', tone: 'info', name: 'MiniMax CLI', id: 'mmx', modes: ['token_plan', 'subscription'], tags: ['token_plan', 'subscription'], dTr: 'mmx quota show Token Plan kotası ve mmx auth status doğrulaması', dEn: 'mmx quota show Token Plan quota and auth status verification', login: 'mmx auth login --recommend' },
    { mg: 'KM', tone: 'info', name: 'Kimi Code', id: 'kimi', modes: ['token_plan', 'subscription'], tags: ['token_plan', 'subscription'], dTr: '~/.kimi-code/config.toml model keşfi ve Kimi kullanım kotası', dEn: '~/.kimi-code/config.toml model discovery and usage quota', login: 'kimi login --region global' },
    { mg: 'QD', tone: 'ok', name: 'Qoder', id: 'qoder', modes: ['free_credits', 'free'], tags: ['free'], dTr: 'qodercli status native giriş ve --list-models exact kataloğu', dEn: 'qodercli status native auth and --list-models exact catalog', login: 'qodercli login' },
    { mg: 'MM', tone: 'info', name: 'Xiaomi MiMo', id: 'mimo', modes: ['token_plan', 'subscription'], tags: ['token_plan', 'subscription'], dTr: '~/.mimocode yerel CLI ve model keşfi', dEn: '~/.mimocode local CLI and model discovery', login: 'mimo providers login' },
    { mg: 'OR', tone: 'ok', name: 'OmniRoute', id: 'omniroute', modes: ['token_plan', 'free'], tags: ['token_plan', 'free'], dTr: 'Yerel OmniRoute yönlendirici keşfi', dEn: 'Local OmniRoute router discovery', login: 'omniroute' },
    { mg: 'LM', tone: 'ok', name: 'LM Studio', id: 'lmstudio', modes: ['free'], tags: ['free'], dTr: 'lms ls --json yerel GPU model kataloğu (sıfır maliyet)', dEn: 'lms ls --json local GPU catalog (zero cost)', login: 'lms status' },
    { mg: 'OL', tone: 'ok', name: 'Ollama', id: 'ollama', modes: ['free'], tags: ['free'], dTr: '~/.ollama/models yerel GPU model kataloğu (sıfır maliyet)', dEn: '~/.ollama/models local GPU catalog (zero cost)', login: 'ollama list' },
    { mg: 'AK', tone: 'accent', name: 'Aider / Kilo / Hermes', id: 'aider · kilocode · hermes', modes: ['subscription', 'free'], tags: ['subscription', 'free'], dTr: 'Otomatik ikili keşfi ve shell kullanmayan güvenli yürütme', dEn: 'Auto binary discovery and shell-free execution', login: 'native CLI' },
    { mg: 'AP', tone: 'warn', name: 'Custom API & CLI', id: 'anthropic · openai · custom', modes: ['paid_api', 'token_plan', 'free'], tags: ['custom'], dTr: 'DeepSeek, Gemini, OpenRouter veya argsTemplate ile özel CLI aracı', dEn: 'DeepSeek, Gemini, OpenRouter or argsTemplate custom CLI', login: 'secrets/*.key' },
  ];

  const TOPO_MODES = {
    auto: {
      activeEdges: ['codex', 'claude', 'agy', 'out-mcp'],
      activeNodes: { codex: 'hot', claude: 'hot', agy: 'hot', 'out-mcp': 'hot', opencode: 'dim', paid: 'dim', 'out-cli': 'dim', 'out-http': 'dim', 'out-pwa': 'dim' },
      gates: ['pass', 'pass', 'pass'],
      pill: '200 · ROUTED → agy-local',
      pillErr: false,
      claudeMeta: 'subscription · 62%',
      sumTr: 'Havuz: medium · En yüksek sağlıklı kota seçildi (Antigravity 91%). paid_api kilitli kaldı.',
      sumEn: 'Pool: medium · Picked highest healthy quota (Antigravity 91%). paid_api stayed locked.',
      json: `{\n  "routeId": "agy-local",\n  "modelId": "gemini-4-argon",\n  "effort": "medium",\n  "billing": "subscription",\n  "quotaRemaining": 91,\n  "paidApiFallback": false\n}`,
    },
    free: {
      activeEdges: ['opencode', 'out-cli'],
      freeEdges: true,
      activeNodes: { opencode: 'hot-free', 'out-cli': 'hot-free', codex: 'dim', claude: 'dim', agy: 'dim', paid: 'dim', 'out-mcp': 'dim', 'out-http': 'dim', 'out-pwa': 'dim' },
      gates: ['pass', 'pass', 'pass'],
      pill: '200 · FREE ONLY → ollama-local',
      pillErr: false,
      claudeMeta: 'subscription · skipped',
      sumTr: 'Katı sıfır-maliyet kuralı devrede. Yalnızca free ve yerel GPU modelleri seçilebilir.',
      sumEn: 'Strict zero-cost guard active. Only free and local GPU models are eligible.',
      json: `{\n  "routeId": "ollama-local",\n  "modelId": "qwen2.5-coder:32b",\n  "billing": "free",\n  "freeOnly": true,\n  "costEstimate": "$0.00"\n}`,
    },
    blocked: {
      activeEdges: [],
      blockedEdges: ['paid'],
      activeNodes: { paid: 'err', codex: 'dim', claude: 'dim', agy: 'dim', opencode: 'dim', 'out-mcp': 'dim', 'out-cli': 'dim', 'out-http': 'dim', 'out-pwa': 'dim' },
      gates: ['fail', 'pass', 'fail'],
      coreErr: true,
      pill: '403 · MODEL_NOT_IN_POOL',
      pillErr: true,
      claudeMeta: 'subscription · 62%',
      sumTr: 'Havuz dışı model veya kilitli paid_api rotası doğrudan reddedildi.',
      sumEn: 'Unpooled model or locked paid_api route rejected immediately.',
      json: `{\n  "error": "MODEL_NOT_IN_POOL",\n  "message": "Model must belong to an owner-curated pool category.",\n  "fallbackUsed": false\n}`,
    },
    cooldown: {
      activeEdges: ['codex', 'out-http'],
      blockedEdges: ['claude'],
      activeNodes: { claude: 'err', codex: 'hot', 'out-http': 'hot', agy: 'dim', opencode: 'dim', paid: 'dim', 'out-mcp': 'dim', 'out-cli': 'dim', 'out-pwa': 'dim' },
      gates: ['pass', 'pass', 'pass'],
      pill: '200 · FAILOVER → codex-local',
      pillErr: false,
      claudeMeta: 'QUOTA_COOLDOWN · 18m',
      sumTr: 'Claude geçici kota reddi verdi (QUOTA_COOLDOWN). Yeni iş başlamadan Codex rotasına aktarıldı.',
      sumEn: 'Claude reported temporary cooldown (QUOTA_COOLDOWN). New job cleanly routed to Codex.',
      json: `{\n  "skipped": [{ "routeId": "claude-local", "reason": "QUOTA_COOLDOWN" }],\n  "selected": { "routeId": "codex-local", "modelId": "gpt-5.4", "quotaRemaining": 84 },\n  "retryAfterStart": false\n}`,
    },
  };

  function readPreference(key) {
    try { return window.localStorage.getItem(key); } catch { return null; }
  }

  function savePreference(key, value) {
    try { window.localStorage.setItem(key, value); } catch { /* preferences remain active for this page */ }
  }

  let lang = readPreference('cap_site_lang') === 'tr' ? 'tr' : 'en';
  let theme = readPreference('cap_site_theme') || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  let consoleView = 'pools';
  let activePool = 'high';
  let activeOs = 'win';
  let activeTopo = 'auto';
  let activeIface = 'mcp';
  let activeFilter = 'all';
  let searchQuery = '';
  let cliFlags = new Set(['execute']);

  function t(k) {
    return (I18N[lang] && I18N[lang][k]) || I18N.en[k] || k;
  }

  function applyTheme(next) {
    theme = next === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    savePreference('cap_site_theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f6f8fc' : '#080a0f');
  }

  function applyLang(next) {
    lang = next === 'en' ? 'en' : 'tr';
    document.documentElement.lang = lang;
    savePreference('cap_site_lang', lang);
    document.title = lang === 'en'
      ? 'CLI Agent Pool — One local control plane for every AI CLI you own'
      : 'CLI Agent Pool — Tüm yerel AI CLI’larınız için tek kontrol düzlemi';
    const btn = document.getElementById('langToggle');
    if (btn) btn.textContent = lang === 'en' ? 'TR' : 'EN';

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria-label')));
    });

    if (lang === 'en') {
      document.querySelectorAll('.ladder-row small').forEach((el, i) => {
        const labels = ['Priority', 'Daily credits', 'Fixed quota', 'Official CLI', 'Locked'];
        if (labels[i]) el.textContent = labels[i];
      });
    } else {
      document.querySelectorAll('.ladder-row small').forEach((el, i) => {
        const labels = ['Öncelikli', 'Günlük', 'Sabit kota', 'Resmî CLI', 'Kilitli'];
        if (labels[i]) el.textContent = labels[i];
      });
    }

    renderConsole();
    renderTopo();
    renderInterface();
    renderAdapters();
    renderWall('pooled');
  }

  function buildMarquee() {
    const track = document.getElementById('marqueeTrack');
    if (!track) return;
    const frag = document.createDocumentFragment();
    [...MARQUEE_ITEMS, ...MARQUEE_ITEMS].forEach(([code, name]) => {
      const chip = document.createElement('div');
      chip.className = 'marquee-chip';
      const span = document.createElement('span');
      span.textContent = code;
      chip.append(span, document.createTextNode(name));
      frag.append(chip);
    });
    track.replaceChildren(frag);
  }

  function quotaTone(p) {
    return p >= 50 ? 'ok' : p >= 20 ? 'warn' : 'danger';
  }

  function renderConsole() {
    const stage = document.getElementById('consoleStage');
    if (!stage) return;

    if (consoleView === 'pools') {
      const wrap = document.createElement('div');
      const bar = document.createElement('div');
      bar.className = 'pools-toolbar';

      const pills = document.createElement('div');
      pills.className = 'pool-pills';
      const defs = [
        ['high', lang === 'en' ? 'High' : 'Yüksek'],
        ['medium', lang === 'en' ? 'Medium' : 'Orta'],
        ['low', lang === 'en' ? 'Light' : 'Hafif'],
        ['free', lang === 'en' ? 'Free' : 'Ücretsiz'],
      ];
      defs.forEach(([id, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = id === activePool ? 'pool-pill active' : 'pool-pill';
        b.textContent = label;
        b.addEventListener('click', () => {
          activePool = id;
          renderConsole();
        });
        pills.append(b);
      });

      const simBtn = document.createElement('button');
      simBtn.type = 'button';
      simBtn.className = 'btn btn-primary btn-sm';
      simBtn.textContent = lang === 'en' ? 'Simulate Dispatch' : 'Görevi Simüle Et';

      bar.append(pills, simBtn);

      const grid = document.createElement('div');
      grid.className = 'model-cards-grid';
      const items = POOL_DATA[activePool] || POOL_DATA.high;
      let bestIdx = 0;
      let bestPct = -1;
      items.forEach((it, i) => {
        if (it.q[0][1] > bestPct) {
          bestPct = it.q[0][1];
          bestIdx = i;
        }
      });

      items.forEach((item, idx) => {
        const card = document.createElement('div');
        card.className = idx === bestIdx ? 'm-card chosen' : 'm-card';

        const head = document.createElement('div');
        head.className = 'm-card-head';

        const titleWrap = document.createElement('div');
        titleWrap.className = 'm-card-title';
        const mg = document.createElement('span');
        mg.className = `monogram ${item.tone}`;
        mg.textContent = item.mg;
        const txt = document.createElement('div');
        const nm = document.createElement('div');
        nm.className = 'm-name';
        nm.textContent = item.name;
        const rt = document.createElement('div');
        rt.className = 'm-route';
        rt.textContent = item.route;
        txt.append(nm, rt);
        titleWrap.append(mg, txt);

        const badge = document.createElement('span');
        badge.className = `badge ${item.tone}`;
        badge.textContent = lang === 'en' ? item.billEn : item.billTr;
        head.append(titleWrap, badge);

        const qList = document.createElement('div');
        qList.className = 'q-list';
        item.q.forEach(([period, pct]) => {
          const row = document.createElement('div');
          row.className = 'q-row';
          const pEl = document.createElement('span');
          pEl.className = 'q-period';
          pEl.textContent = period;
          const trk = document.createElement('div');
          trk.className = 'q-track';
          const fill = document.createElement('div');
          fill.className = `q-fill ${quotaTone(pct)}`;
          fill.style.width = `${pct}%`;
          trk.append(fill);
          const pctEl = document.createElement('span');
          pctEl.className = 'q-pct';
          pctEl.textContent = `${pct}%`;
          row.append(pEl, trk, pctEl);
          qList.append(row);
        });

        card.append(head, qList);
        grid.append(card);
      });

      const dBar = document.createElement('div');
      dBar.className = 'dispatch-bar';
      const dTop = document.createElement('div');
      dTop.className = 'dispatch-top';
      const cmd = document.createElement('code');
      cmd.className = 'dispatch-cmd';
      const extra = activePool === 'free' ? ', freeOnly: true' : '';
      cmd.textContent = `pool_submit({ group: "${activePool}", kind: "write", mode: "execute"${extra} })`;
      dTop.append(cmd);

      const dSteps = document.createElement('div');
      dSteps.className = 'dispatch-steps';
      const chosen = items[bestIdx];
      const makeStep = (label, status, tone) => {
        const s = document.createElement('div');
        s.className = 'd-step';
        const st = document.createElement('strong');
        st.textContent = label;
        const sp = document.createElement('span');
        sp.className = tone;
        sp.textContent = status;
        s.append(st, sp);
        return s;
      };
      dSteps.append(
        makeStep(lang === 'en' ? '1. Admitted' : '1. Kabul', `${chosen.route} · 2ms`, 'ok'),
        makeStep(lang === 'en' ? '2. Quota Check' : '2. Kota', `${bestPct}% healthy`, 'ok'),
        makeStep(lang === 'en' ? '3. Supervisor' : '3. Gözetmen', 'outcomeVerified', 'info')
      );

      simBtn.addEventListener('click', () => {
        const all = dSteps.querySelectorAll('span');
        all.forEach((s) => { s.textContent = '...'; s.className = 'info'; });
        setTimeout(() => { all[0].textContent = `${chosen.route} · 2ms`; all[0].className = 'ok'; }, 160);
        setTimeout(() => { all[1].textContent = `${bestPct}% healthy`; all[1].className = 'ok'; }, 380);
        setTimeout(() => { all[2].textContent = 'succeeded'; all[2].className = 'ok'; }, 640);
      });

      dBar.append(dTop, dSteps);
      wrap.append(bar, grid, dBar);
      stage.replaceChildren(wrap);
      return;
    }

    if (consoleView === 'quotas') {
      const grid = document.createElement('div');
      grid.className = 'quota-matrix';
      const accounts = [
        { name: 'Codex · acc-1', sub: 'codex-local', badge: 'OK', bt: 'ok', q: [['5s', 84], ['7g', 68]], reset: lang === 'en' ? 'Resets in 2h 14m' : 'Yenilenme: 2s 14dk' },
        { name: 'Claude · Max', sub: 'claude-local', badge: 'OK', bt: 'ok', q: [['5s', 62], ['7g', 44]], reset: lang === 'en' ? 'Resets in 3h 08m' : 'Yenilenme: 3s 08dk' },
        { name: 'Antigravity · Gemini', sub: 'agy-local', badge: 'OK', bt: 'ok', q: [['5s', 91], ['7g', 77]], reset: lang === 'en' ? 'Resets in 4h 22m' : 'Yenilenme: 4s 22dk' },
        { name: 'Antigravity · Argon', sub: 'gemini-4-argon', badge: 'OK', bt: 'accent', q: [['5s', 88], ['7g', 80]], reset: lang === 'en' ? 'Separate bucket' : 'Ayrı kota kovası' },
        { name: 'Z.AI · GLM Plan', sub: 'zcode-local', badge: lang === 'en' ? 'Low' : 'Düşük', bt: 'warn', cls: 'warn-state', q: [['5s', 28], ['7g', 56]], reset: lang === 'en' ? 'Resets in 42m' : 'Yenilenme: 42dk' },
        { name: 'Antigravity · acc-2', sub: 'agy-acc2', badge: 'VERIFY', bt: 'danger', cls: 'err-state', q: [['5s', 0]], reset: 'VERIFICATION_REQUIRED' },
      ];
      accounts.forEach((acc) => {
        const card = document.createElement('div');
        card.className = `q-card ${acc.cls || ''}`;
        const h = document.createElement('div');
        h.className = 'q-card-head';
        const l = document.createElement('div');
        const t1 = document.createElement('div');
        t1.className = 'q-card-title';
        t1.textContent = acc.name;
        const s1 = document.createElement('div');
        s1.className = 'q-card-sub';
        s1.textContent = acc.sub;
        l.append(t1, s1);
        const b = document.createElement('span');
        b.className = `badge ${acc.bt}`;
        b.textContent = acc.badge;
        h.append(l, b);

        const ql = document.createElement('div');
        ql.className = 'q-list';
        acc.q.forEach(([p, pct]) => {
          const r = document.createElement('div');
          r.className = 'q-row';
          const pe = document.createElement('span');
          pe.className = 'q-period';
          pe.textContent = p;
          const tk = document.createElement('div');
          tk.className = 'q-track';
          const fl = document.createElement('div');
          fl.className = `q-fill ${quotaTone(pct)}`;
          fl.style.width = `${pct}%`;
          tk.append(fl);
          const pc = document.createElement('span');
          pc.className = 'q-pct';
          pc.textContent = `${pct}%`;
          r.append(pe, tk, pc);
          ql.append(r);
        });

        const rs = document.createElement('div');
        rs.className = 'q-reset';
        rs.textContent = acc.reset;
        card.append(h, ql, rs);
        grid.append(card);
      });
      stage.replaceChildren(grid);
      return;
    }

    if (consoleView === 'calls') {
      const list = document.createElement('div');
      list.className = 'calls-list';
      const calls = [
        {
          title: lang === 'en' ? 'Refactor auth middleware + run unit tests' : 'Auth middleware düzenle + birim testleri çalıştır',
          meta: 'conv_9f2a · codex-local · gpt-5.4 · mode: execute',
          badge: 'succeeded',
          bt: 'ok',
          legend: lang === 'en' ? ['accept 2ms', 'queue 4ms', 'cli 18.4s', 'verified ✓'] : ['kabul 2ms', 'kuyruk 4ms', 'cli 18.4s', 'doğrulandı ✓'],
        },
        {
          title: lang === 'en' ? 'Review PR diff for security regressions' : 'PR diff güvenlik gerileme incelemesi',
          meta: 'conv_4b1c · agy-local · gemini-4-argon · kind: read',
          badge: 'running',
          bt: 'info',
          legend: lang === 'en' ? ['accept 1ms', 'queue 0ms', 'first line 0.9s', 'streaming...'] : ['kabul 1ms', 'kuyruk 0ms', 'ilk satır 0.9s', 'akış aktif...'],
        },
        {
          title: lang === 'en' ? 'Summarize release notes in TR/EN' : 'Sürüm notlarını TR/EN özetle',
          meta: 'conv_77e0 · ollama-local · qwen2.5-coder:32b · freeOnly',
          badge: 'succeeded',
          bt: 'ok',
          legend: lang === 'en' ? ['accept 1ms', 'queue 0ms', 'cli 4.2s', 'cost $0.00'] : ['kabul 1ms', 'kuyruk 0ms', 'cli 4.2s', 'maliyet $0.00'],
        },
      ];
      calls.forEach((c) => {
        const g = document.createElement('div');
        g.className = 'call-group';
        const top = document.createElement('div');
        top.className = 'call-top';
        const left = document.createElement('div');
        const tt = document.createElement('div');
        tt.className = 'call-title';
        tt.textContent = c.title;
        const mm = document.createElement('div');
        mm.className = 'call-meta';
        mm.textContent = c.meta;
        left.append(tt, mm);
        const bg = document.createElement('span');
        bg.className = `badge ${c.bt}`;
        bg.textContent = c.badge;
        top.append(left, bg);

        const wf = document.createElement('div');
        wf.className = 'waterfall';
        ['accept', 'queue', 'run', 'done'].forEach((k) => {
          const seg = document.createElement('div');
          seg.className = `wf-seg ${k}`;
          wf.append(seg);
        });

        const lg = document.createElement('div');
        lg.className = 'wf-legend';
        c.legend.forEach((l) => {
          const sp = document.createElement('span');
          sp.textContent = l;
          lg.append(sp);
        });

        g.append(top, wf, lg);
        list.append(g);
      });
      stage.replaceChildren(list);
      return;
    }

    // Remote PWA view
    const wrap = document.createElement('div');
    wrap.className = 'remote-showcase';
    const info = document.createElement('div');
    info.className = 'remote-info';
    const h3 = document.createElement('h3');
    h3.textContent = lang === 'en' ? 'Your local pool, right in your pocket.' : 'Yerel havuzunuz cebinizde.';
    const p = document.createElement('p');
    p.textContent = lang === 'en'
      ? 'CLI Agent Remote (127.0.0.1:43128) pairs your phone or laptop browser over optional Tailscale HTTPS without exposing the core Pool port.'
      : 'CLI Agent Remote (127.0.0.1:43128), çekirdek havuz portunu dışarı açmadan isteğe bağlı Tailscale HTTPS ile telefon veya masaüstü tarayıcınızdan güvenli erişim sağlar.';
    const ul = document.createElement('ul');
    ul.className = 'remote-points';
    (lang === 'en'
      ? ['One-time device pairing code & CSRF protection', 'Same DESIGN.md tokens, Dark & Light themes', 'Manage pools, inspect calls, and continue chats']
      : ['Tek seferlik cihaz eşleştirme kodu ve CSRF koruması', 'Aynı DESIGN.md token sistemi, Koyu ve Açık tema', 'Havuz yönetimi, canlı çağrı takibi ve sohbet sürekliliği']
    ).forEach((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      ul.append(li);
    });
    info.append(h3, p, ul);

    const phone = document.createElement('div');
    phone.className = 'phone-frame';
    const notch = document.createElement('div');
    notch.className = 'phone-notch';
    const ph = document.createElement('div');
    ph.className = 'phone-head';
    const pht = document.createElement('span');
    pht.textContent = 'CLI Agent Remote';
    const phb = document.createElement('span');
    phb.className = 'badge ok';
    phb.textContent = 'Paired';
    ph.append(pht, phb);

    const b1 = document.createElement('div');
    b1.className = 'chat-bubble user';
    b1.textContent = lang === 'en' ? 'Run tests on main and summarize failures.' : 'Testleri çalıştır ve hataları özetle.';
    const b2 = document.createElement('div');
    b2.className = 'chat-bubble bot';
    b2.textContent = lang === 'en' ? 'codex-local · 350/350 passed in 4.8s. Zero warnings.' : 'codex-local · 350/350 test geçti (4.8s). Hata yok.';

    const pnav = document.createElement('div');
    pnav.className = 'phone-nav';
    (lang === 'en' ? ['Chat', 'Calls', 'Quotas'] : ['Sohbet', 'Çağrılar', 'Kotalar']).forEach((lbl, idx) => {
      const s = document.createElement('span');
      if (idx === 0) s.className = 'active';
      s.textContent = lbl;
      pnav.append(s);
    });

    phone.append(notch, ph, b1, b2, pnav);
    wrap.append(info, phone);
    stage.replaceChildren(wrap);
  }

  function renderTopo() {
    const mode = TOPO_MODES[activeTopo] || TOPO_MODES.auto;
    const claudeMeta = document.getElementById('topoClaudeMeta');
    if (claudeMeta) claudeMeta.textContent = mode.claudeMeta;

    document.querySelectorAll('.topo-path').forEach((path) => {
      const edge = path.getAttribute('data-edge');
      path.classList.remove('active', 'active-free', 'blocked');
      if (mode.activeEdges?.includes(edge)) {
        path.classList.add(mode.freeEdges ? 'active-free' : 'active');
      }
      if (mode.blockedEdges?.includes(edge)) {
        path.classList.add('blocked');
      }
    });

    document.querySelectorAll('.topo-node').forEach((node) => {
      const id = node.getAttribute('data-node');
      node.classList.remove('dim', 'hot', 'hot-free', 'err');
      const cls = mode.activeNodes[id];
      if (cls) node.classList.add(cls);
    });

    const core = document.getElementById('topoCore');
    core?.classList.toggle('err', Boolean(mode.coreErr));

    const gateIds = ['gatePool', 'gateQuota', 'gateBill'];
    gateIds.forEach((gid, idx) => {
      const el = document.getElementById(gid);
      if (!el) return;
      el.classList.remove('pass', 'fail');
      el.classList.add(mode.gates[idx]);
    });

    const pill = document.getElementById('topoStatusPill');
    if (pill) {
      pill.textContent = mode.pill;
      pill.classList.toggle('err', Boolean(mode.pillErr));
    }
    const sum = document.getElementById('topoOutputSummary');
    if (sum) sum.textContent = lang === 'en' ? mode.sumEn : mode.sumTr;
    const out = document.getElementById('topoOutputJson');
    if (out) out.textContent = mode.json;
  }

  function renderWall(kind) {
    const screen = document.getElementById('wallScreen');
    if (!screen) return;
    if (kind === 'pooled') {
      screen.textContent = `GET /api/select?group=medium\n\n200 OK\n{\n  "routeId": "codex-local",\n  "modelId": "gpt-5.4",\n  "pool": "medium",\n  "effort": "medium"\n}`;
      screen.style.color = 'var(--success)';
    } else {
      screen.textContent = `POST /api/tasks { modelId: "experimental-v9" }\n\n403 FORBIDDEN\n{\n  "error": "MODEL_NOT_IN_POOL",\n  "message": "${lang === 'en' ? 'Add model to a pool category first.' : 'Önce modeli bir havuz kategorisine ekleyin.'}"\n}`;
      screen.style.color = 'var(--danger)';
    }
  }

  function appendHighlightedCode(container, lines) {
    const frag = document.createDocumentFragment();
    lines.forEach((tokens, idx) => {
      tokens.forEach(([cls, text]) => {
        if (!cls) {
          frag.append(document.createTextNode(text));
        } else {
          const sp = document.createElement('span');
          sp.className = cls;
          sp.textContent = text;
          frag.append(sp);
        }
      });
      if (idx < lines.length - 1) frag.append(document.createTextNode('\n'));
    });
    container.replaceChildren(frag);
  }

  function renderInterface() {
    const titleEl = document.getElementById('ifaceTitle');
    const descEl = document.getElementById('ifaceDesc');
    const ptsEl = document.getElementById('ifacePoints');
    const flagBox = document.getElementById('cliFlagBox');
    const viewEl = document.getElementById('ifaceCodeView');
    const rawEl = document.getElementById('ifaceCodeRaw');
    if (!viewEl || !rawEl) return;

    if (flagBox) flagBox.hidden = activeIface !== 'cli';

    let title = '';
    let desc = '';
    let pts = [];
    let lines = [];

    if (activeIface === 'mcp') {
      title = lang === 'en' ? 'Standard MCP (Streamable HTTP & stdio)' : 'Standart MCP (Streamable HTTP & stdio)';
      desc = lang === 'en'
        ? 'Any coding CLI or editor connects to one shared local SQLite task owner. No provider credentials are ever placed in client config.'
        : 'Herhangi bir kodlama CLI’ı veya editör tek yerel SQLite görev sahibine bağlanır. İstemci config dosyasına asla anahtar yazılmaz.';
      pts = lang === 'en'
        ? ['pool_list_pools exposes owner-curated pools only', 'pool_get_task(compact: true) keeps token usage low', 'stdio proxy auto-boots daemon if stopped']
        : ['pool_list_pools yalnızca onaylı havuzları döndürür', 'pool_get_task(compact: true) ile düşük token tüketimi', 'Servis kapalıysa stdio proxy otomatik başlatır'];
      lines = [
        [['tok-comment', '# Add to Codex or any MCP client']],
        [['tok-cmd', 'codex'], ['', ' mcp add cli-agent-pool '], ['tok-flag', '--'], ['', ' node bin/pool.js stdio']],
        [],
        [['tok-comment', '# Bounded agent-only flow']],
        [['tok-key', 'pool_list_pools'], ['', '()']],
        [['tok-key', 'pool_submit'], ['', '({ '], ['tok-flag', 'group'], ['', ': '], ['tok-str', '"medium"'], ['', ', '], ['tok-flag', 'kind'], ['', ': '], ['tok-str', '"write"'], ['', ', '], ['tok-flag', 'mode'], ['', ': '], ['tok-str', '"execute"'], ['', ' })']],
        [['tok-key', 'pool_get_task'], ['', '({ taskId, '], ['tok-flag', 'compact'], ['', ': '], ['tok-str', 'true'], ['', ' })']],
      ];
    } else if (activeIface === 'cli') {
      title = lang === 'en' ? 'CLI & Skills Manager Integration' : 'CLI & Skills Manager Entegrasyonu';
      desc = lang === 'en'
        ? 'Run pooled tasks directly from your terminal or agent skills. Toggle flags below to build your exact command.'
        : 'Doğrudan terminalden veya ajan yeteneklerinden havuz görevi çalıştırın. Aşağıdaki bayraklarla komutu özelleştirin.';
      pts = lang === 'en'
        ? ['Zero-cost guarantee via --free-only', 'Multi-turn continuity with --conversation ID', 'Auto-deployed SKILL.md via npm run setup']
        : ['--free-only ile katı sıfır-maliyet garantisi', '--conversation ID ile oturum sürekliliği', 'npm run setup yeteneği tüm ajanlara dağıtır'];
      const cmdLines = [
        [['tok-comment', '# Dispatch a task through the pool']],
        [['tok-cmd', 'cli-agent-pool'], ['', ' run '], ['tok-flag', '--group'], ['', ' '], ['tok-str', cliFlags.has('free') ? 'free' : 'medium']],
      ];
      if (cliFlags.has('execute')) cmdLines.push([['', '  '], ['tok-flag', '--kind'], ['', ' write '], ['tok-flag', '--mode'], ['', ' execute']]);
      if (cliFlags.has('free')) cmdLines.push([['', '  '], ['tok-flag', '--free-only']]);
      if (cliFlags.has('conv')) cmdLines.push([['', '  '], ['tok-flag', '--conversation'], ['', ' '], ['tok-str', 'conv_9f2a']]);
      cmdLines.push([['', '  '], ['tok-flag', '--workspace'], ['', ' '], ['tok-str', '"D:\\projects\\app"']]);
      cmdLines.push([['', '  '], ['tok-flag', '--prompt'], ['', ' '], ['tok-str', '"Implement the feature and run tests"']]);
      lines = cmdLines;
    } else if (activeIface === 'http') {
      title = lang === 'en' ? 'Zero-Handshake Local HTTP API' : 'Düşük Gecikmeli Yerel HTTP API';
      desc = lang === 'en'
        ? 'Query cached catalogs, pools, and live quotas straight over loopback without MCP handshake overhead.'
        : 'MCP handshake yükü olmadan doğrudan loopback üzerinden katalog, havuz ve canlı kota sorgulayın.';
      pts = lang === 'en'
        ? ['Strictly bound to 127.0.0.1 loopback', 'Redacts account emails on unauthenticated calls', 'Returns compact JSON ready for orchestrators']
        : ['Yalnızca 127.0.0.1 loopback üzerinde çalışır', 'Token’sız çağrılarda e-posta adresleri gizlenir', 'Orkestratörler için kompakt JSON döndürür'];
      lines = [
        [['tok-cmd', 'GET'], ['', ' http://127.0.0.1:43127/api/pools']],
        [['tok-cmd', 'GET'], ['', ' http://127.0.0.1:43127/api/quotas']],
        [['tok-cmd', 'GET'], ['', ' http://127.0.0.1:43127/api/select'], ['tok-flag', '?kind=write&group=high']],
        [['tok-cmd', 'GET'], ['', ' http://127.0.0.1:43127/api/model'], ['tok-flag', '?route=codex-local&model=gpt-5.4']],
      ];
    } else {
      title = lang === 'en' ? 'CLI Agent Remote (Companion PWA)' : 'CLI Agent Remote (Yardımcı PWA)';
      desc = lang === 'en'
        ? 'Chat with pooled models and inspect live calls from paired phones or laptops over optional Tailscale HTTPS.'
        : 'Çekirdek portu açmadan, eşleştirilmiş telefon veya bilgisayardan isteğe bağlı Tailscale HTTPS ile erişin.';
      pts = lang === 'en'
        ? ['Default 127.0.0.1:43128 · opt-in Tailscale bind', 'One-time pairing code + CSRF protection', 'Mobile bottom bar & desktop sidebar PWA']
        : ['Varsayılan 127.0.0.1:43128 · isteğe bağlı Tailscale', 'Tek seferlik eşleştirme kodu + CSRF koruması', 'Mobil alt çubuk ve masaüstü yan menülü PWA'];
      lines = [
        [['tok-comment', '# Localhost only']],
        [['tok-cmd', 'cli-agent-pool'], ['', ' remote']],
        [],
        [['tok-comment', '# Opt-in encrypted Tailscale access']],
        [['tok-cmd', 'cli-agent-pool'], ['', ' remote '], ['tok-flag', '--host'], ['', ' '], ['tok-str', 'tailscale']],
      ];
    }

    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc;
    if (ptsEl) {
      const f = document.createDocumentFragment();
      pts.forEach((p) => {
        const li = document.createElement('li');
        li.textContent = p;
        f.append(li);
      });
      ptsEl.replaceChildren(f);
    }

    appendHighlightedCode(viewEl, lines);
    rawEl.textContent = viewEl.textContent;
  }

  function renderAdapters() {
    const grid = document.getElementById('adapterGrid');
    if (!grid) return;
    const q = searchQuery.trim().toLowerCase();
    const list = ADAPTERS.filter((a) => {
      if (activeFilter !== 'all' && !a.tags.includes(activeFilter)) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.modes.join(' ').toLowerCase().includes(q) ||
        a.dTr.toLowerCase().includes(q) ||
        a.dEn.toLowerCase().includes(q)
      );
    });

    const frag = document.createDocumentFragment();
    list.forEach((a) => {
      const card = document.createElement('article');
      card.className = 'ad-card';

      const top = document.createElement('div');
      top.className = 'ad-top';
      const mg = document.createElement('span');
      mg.className = `monogram ${a.tone}`;
      mg.textContent = a.mg;
      const meta = document.createElement('div');
      const nm = document.createElement('div');
      nm.className = 'ad-name';
      nm.textContent = a.name;
      const id = document.createElement('div');
      id.className = 'ad-id';
      id.textContent = a.id;
      meta.append(nm, id);
      top.append(mg, meta);

      const desc = document.createElement('p');
      desc.className = 'ad-desc';
      desc.textContent = lang === 'en' ? a.dEn : a.dTr;

      const modes = document.createElement('div');
      modes.className = 'ad-modes';
      a.modes.forEach((m) => {
        const b = document.createElement('span');
        const tone = m === 'free' ? 'ok' : m === 'paid_api' ? 'warn' : m === 'subscription' ? 'accent' : 'neutral';
        b.className = `badge ${tone}`;
        b.textContent = m;
        modes.append(b);
      });

      const loginBtn = document.createElement('button');
      loginBtn.type = 'button';
      loginBtn.className = 'ad-login-btn';
      loginBtn.setAttribute('aria-label', `${lang === 'en' ? 'Copy login command' : 'Giriş komutunu kopyala'}: ${a.login}`);
      loginBtn.setAttribute('title', a.login);
      const code = document.createElement('code');
      code.textContent = a.login;
      const iconWrap = document.createElement('span');
      iconWrap.className = 'ad-login-icon';
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '9');
      rect.setAttribute('y', '9');
      rect.setAttribute('width', '13');
      rect.setAttribute('height', '13');
      rect.setAttribute('rx', '2');
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');
      svg.append(rect, path);
      iconWrap.append(svg);
      loginBtn.append(code, iconWrap);
      loginBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(a.login);
          loginBtn.classList.add('copied');
          iconWrap.textContent = '✓';
          setTimeout(() => {
            loginBtn.classList.remove('copied');
            iconWrap.replaceChildren(svg);
          }, 1200);
        } catch {
          /* ignore */
        }
      });

      card.append(top, desc, modes, loginBtn);
      frag.append(card);
    });

    grid.replaceChildren(frag);
  }

  async function fetchLiveStars() {
    try {
      const res = await fetch('https://api.github.com/repos/XPersPective/cli-agent-pool', {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.stargazers_count === 'number' && data.stargazers_count > 0) {
        const text = String(data.stargazers_count);
        ['navStarCount', 'heroStarCount'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) {
            el.textContent = text;
            el.hidden = false;
          }
        });
      }
    } catch {
      /* offline or rate-limited — silent graceful fallback */
    }
  }

  function setupInteractions() {
    document.getElementById('themeToggle')?.addEventListener('click', () => {
      applyTheme(theme === 'dark' ? 'light' : 'dark');
    });

    document.getElementById('langToggle')?.addEventListener('click', () => {
      applyLang(lang === 'tr' ? 'en' : 'tr');
    });

    document.getElementById('heroOsTabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-os]');
      if (!btn) return;
      activeOs = btn.getAttribute('data-os');
      document.querySelectorAll('#heroOsTabs .cmd-os-tab').forEach((b) => {
        const act = b === btn;
        b.classList.toggle('active', act);
        b.setAttribute('aria-selected', String(act));
      });
      const code = document.getElementById('heroInstallCmd');
      if (code) {
        code.textContent = activeOs === 'win'
          ? 'git clone https://github.com/XPersPective/cli-agent-pool.git; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; Set-Location cli-agent-pool; npm ci --ignore-scripts; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run setup'
          : 'git clone https://github.com/XPersPective/cli-agent-pool.git && cd cli-agent-pool && npm ci --ignore-scripts && npm run setup';
      }
    });

    document.getElementById('consoleViewTabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-view]');
      if (!btn) return;
      consoleView = btn.getAttribute('data-view');
      document.querySelectorAll('#consoleViewTabs .view-tab').forEach((b) => {
        const act = b === btn;
        b.classList.toggle('active', act);
        b.setAttribute('aria-selected', String(act));
      });
      renderConsole();
    });

    document.getElementById('topoModeBtns')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-topo]');
      if (!btn) return;
      activeTopo = btn.getAttribute('data-topo');
      document.querySelectorAll('#topoModeBtns .topo-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderTopo();
    });

    document.getElementById('wallTesterBtns')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-wall]');
      if (!btn) return;
      document.querySelectorAll('#wallTesterBtns .wall-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderWall(btn.getAttribute('data-wall'));
    });

    document.getElementById('ifaceTabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-iface]');
      if (!btn) return;
      activeIface = btn.getAttribute('data-iface');
      document.querySelectorAll('#ifaceTabs .ide-tab').forEach((b) => {
        const act = b === btn;
        b.classList.toggle('active', act);
        b.setAttribute('aria-selected', String(act));
      });
      renderInterface();
    });

    document.getElementById('cliFlagBox')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-flag]');
      if (!btn) return;
      const fl = btn.getAttribute('data-flag');
      if (cliFlags.has(fl)) cliFlags.delete(fl);
      else cliFlags.add(fl);
      btn.classList.toggle('active', cliFlags.has(fl));
      renderInterface();
    });

    document.getElementById('adapterFilters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      activeFilter = btn.getAttribute('data-filter');
      document.querySelectorAll('#adapterFilters .filter-chip').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderAdapters();
    });

    document.getElementById('adapterSearch')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderAdapters();
    });

    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-copy-target]');
      if (!btn) return;
      const target = document.getElementById(btn.getAttribute('data-copy-target'));
      if (!target) return;
      try {
        await navigator.clipboard.writeText(target.textContent.trim());
        const prev = btn.textContent;
        btn.classList.add('copied');
        btn.textContent = t('copied');
        setTimeout(() => {
          btn.classList.remove('copied');
          btn.textContent = prev;
        }, 1400);
      } catch {
        /* ignore */
      }
    });

    // Pointer spotlight on bento cards
    document.querySelectorAll('.bento-card.spotlight').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    });

    // Scroll progress bar
    const progress = document.getElementById('scrollProgress');
    window.addEventListener('scroll', () => {
      if (!progress) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const pct = max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0;
      progress.style.width = `${pct}%`;
    }, { passive: true });

    // Scroll reveal
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
  }

  buildMarquee();
  applyTheme(theme);
  applyLang(lang);
  setupInteractions();
  fetchLiveStars();
})();
