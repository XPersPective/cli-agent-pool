# Gerektiğinde hata başvurusu

İlk tercih: pool_help {code:"KOD"}. Canlı giriş/kota: pool_get_quotas {routeId}.
Hatanın/task ID'sini koruyun; normal sorgularda bütün bu dosyayı yüklemeyin.

| Kod | Sonraki adım |
| --- | --- |
| AUTH_REQUIRED | İlgili resmî CLI girişini tamamlayın; quota/status ile yeniden kontrol edin. |
| VERIFICATION_REQUIRED | Google bu Antigravity hesabı için hesap doğrulaması istiyor. Sahip Ayarlar'daki **Doğrula** düğmesiyle accounts.google.com bağlantısını açıp doğrulamayı tamamlar; o hesap seçim dışıdır, diğer hesaplar çalışır. |
| QUOTA_COOLDOWN | Sağlayıcı üçüncü taraf veya bireysel kota sınırıyla reddetti (kota API'lerinde görünmez). O hesapta bu model ailesi `resetsAt` zamanına kadar atlanır; başka hesap veya aile kullanılır. |
| MODEL_UNAVAILABLE | Native CLI model/hesabı yükleyemedi; katalog ve CLI hesabını kontrol edin. Başka plan otomatik kullanılmaz. |
| CATEGORY_NOT_FOUND | pool_list_pools ile güncel ID alın; dış ajanlar yalnızca tanımlı kategorilerdeki modelleri kullanabilir. |
| MODEL_NOT_IN_POOL | İstenen model hiçbir havuz kategorisinde değil (veya seçilen kategoride yok); `pool_list_pools` ile havuz modelini seçin ya da sahibinden UI üzerinden havuza eklemesini isteyin. |
| NO_ROUTE | Tam model/route veya kategori, etkinlik ve kota durumunu kontrol edin. |
| PERMISSION_REQUIRED | Native CLI denied tool ve workspace izinlerini inceleyin. Bypass yok. |
| QUOTA_EXHAUSTED | Reset/bakiye beklenir; başka model yalnız çağıranın talimatı izin veriyorsa seçilir. |
| CREDITS_REQUIRED / SUBSCRIPTION_REQUIRED | Satıcı hesabı kredi/plan gerektiriyor; ücretli API fallback açılmaz. |
| BILLING_UNCONFIRMED / SETTINGS_NOT_TRUSTED | Sahibi UI bağlantı/native plan ayarlarını doğrular. |
| INVALID_REQUEST | Araç şeması, alanlar, desteklenen kind/effort kontrol edilir. |
| IDEMPOTENCY_CONFLICT | Anahtar farklı içerikte kullanılmış; eski göreve dönün veya yeni görev için yeni anahtar seçin. |
| MODEL_NOT_FOUND / ROUTE_DISABLED | İstenen model/rota katalogda yok veya kapalı; `pool_catalog` / `pool_list_connections` ile güncel durumu kontrol edin. |
| WORK_INCOMPLETE | Önce task raporu ve gerçek dosyalar incelenir. |
| INVALID_REPORT | Çıktı/dosyaları inceleyin; rapor formatını düzeltmek için işi yeniden koşturmayın. |
| CONFIG_CONFLICT | Owner UI güncel revizyonu alıp kendi değişikliğini yeniden uygular. |
| TIMEOUT / CANCELLED / INTERRUPTED | Mevcut task ve dosya değişiklikleri incelenir; started write otomatik tekrarlanmaz. |
| NETWORK_UNAVAILABLE / PROVIDER_OVERLOADED | Geçici ağ/sağlayıcı hatası; kısa bekleme sonrası yeniden deneyin veya başka sağlayıcı seçin. |
| OWNER_ONLY / PAID_ROUTE_DENIED / WORKSPACE_DENIED | Yetki, ücretli rota veya çalışma klasörü sınırını kontrol edin. |
| PREFLIGHT_REQUIRED / PREFLIGHT_FAILED / PREFLIGHT_EXPIRED | Director öncesi `cli-agent-pool preflight` çalıştırıp başarısız yetenekleri düzeltin. |
| QUOTA_BARRIER / SUPERSEDED_BY_HANDOFF | Director kota bariyeri veya halef devralması ile durduruldu; görevi ve kotayı inceleyin. |
| INVALID_WORKSPACE | Var olan mutlak bir çalışma klasörü seçin. |
| READ_PATH_DENIED | Okuma yolları sahibinin directorReadRoots kapsamındaki var olan mutlak dizinler olmalı; bypass yok. |
| UNSUPPORTED_TASK_KIND / UNSUPPORTED_ADAPTER | Rota bu görev türünü veya çalıştırma şablonunu (argsTemplate) desteklemiyor; pool_list_pools ile uygun model seçin. |
| ACCOUNT_UNSUPPORTED | Bu bağlantı izole hesap barındıramıyor (API/WSL veya adaptör sınırı); hesap yönetimi sahibin Ayarları'ndadır. |
| INVALID_EFFORT / MODEL_VARIANT_CONFLICT / CATALOG_EFFORT_CHANGED | Model eforu katalogla uyumsuz; pool_catalog geçerli eforu verir, çakışan havuz üyelikleri sahibince düzenlenir. |
| EXECUTABLE_MISSING / SHELL_SHIM_DENIED / SPAWN_FAILED | CLI çalıştırılabilir dosyası eksik/geçersiz veya shell kısayolu reddedildi; sahibi gerçek .exe/JS giriş dosyasını seçer. |
| START_TIMEOUT / ACK_TIMEOUT / IDLE_TIMEOUT | Görev/director başlatma, onay veya boşta kalma deadline'ını aştı; blockedBy ve görev kaydı incelenir. |
| INVALID_RESULT / PROTOCOL_ERROR / OUTPUT_LIMIT / CLI_FAILED / DISCOVERY_FAILED | CLI çıktısı geçersiz, taşmış, sınıflanmamış veya katalog okunamadı; errorDetail, CLI sürümü ve girişi incelenir. |
| SESSION_UNAVAILABLE / SESSION_UNSUPPORTED / SESSION_SCOPE_CHANGED | Takip oturumu kurulamadı: önceki görev oturum bildirmedi, devamı desteklemiyor veya kapsam (proje/kind/bağlantı/model) korunmalı. |
| TASK_IN_USE / INVALID_STATE / SHUTTING_DOWN | Görev bekleyen takip/aktif işlemce tutuluyor, geçiş duruma uymuyor veya havuz kapanıyor; yeniden bağlanıp görevi yeniden okuyun. |
| SECRET_MISSING / SECRET_LOST | Rota sırrı eksik veya servis yeniden başlatılırken kaybedilmiş; sahibi yönetim ayarından yapılandırır, durmuş görev incelenir. |
| PROJECT_REQUIRED / PROJECT_AMBIGUOUS / PROFILE_UNSUPPORTED / WORKSPACE_HELD_BY_PARENT / TASK_TOKEN_LOST | Director/alt işçi kuralları: Antigravity proje eşlemesi tek olmalı, işçi worktree'leri parent workspace dışına konur, eski task token kullanılmaz. |
| PROVIDER_RESTRICTION | Native sağlayıcı kısıtı geçerli; başka faturalama kaynağı kullanılmaz. |
| WORKSPACE_REVIEW_REQUIRED / MANUALLY_RESOLVED | Eski inceleme kayıtları; originalError/errorDetail incelenir, otomatik tekrar çalıştırılmaz. |
| DUPLICATE_ACCOUNT | Aynı CLI'da bu e-posta başka profilde bağlı; hesaplar sahibin Ayarları'ndan yönetilir. |

CLI Agent Pool çalışma klasörü kilidi veya karantina (`needs_review`) uygulamaz;
eşzamanlı yazma koordinasyonu çağıran orkestratöre aittir. Eski kayıtlar için
`cli-agent-pool resolve <task-id> --note` uyumluluk amacıyla durur. Gizlenen,
kapalı ve dışarı sunulmayan modellerin erişimi bu hata yollarıyla açılmaz.
