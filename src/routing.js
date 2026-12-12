import { activeBillings } from './config.js';
import { activeQuotaWindows, isCooldownWindow, matchingQuotaWindows, quotaApplies } from '../web/pool-state.js';
import { supportsExecution } from './task-protocol.js';

export function rejectionReason(model, route, snapshot, request, inFlightCount = 0) {
  if (!model.enabled) return 'DISABLED';
  if (!activeBillings.has(model.billing)) return 'BILLING_UNCONFIRMED';
  if (request.freeOnly && model.billing !== 'free') return 'FREE_ROUTE_REQUIRED';
  if (route.api?.manualOnly && !request.routeId) return 'API_ROUTE_REQUIRED';
  if (model.billing === 'paid_api' && !request.routeId && !model.autoSelect) return 'PAID_ROUTE_REQUIRED';
  if (!model.kinds.includes(request.kind)) return 'KIND_UNSUPPORTED';
  if (request.mode === 'execute' && !supportsExecution(route)) return 'EXECUTION_UNSUPPORTED';
  if (request.effort && !model.efforts.includes(request.effort)) return 'EFFORT_UNSUPPORTED';
  const observed = snapshot ? Date.parse(snapshot.observedAt) : NaN;
  // Google verification blocks every task on the account until the owner verifies; background
  // refresh clears it. A provider cooldown (third-party / individual limit) holds until its reset,
  // however old the snapshot is, because /usage and Cloud Code never report it.
  if (snapshot?.status === 'verification_required' && Number.isFinite(observed) && Date.now() - observed < 6 * 3600_000) return 'VERIFICATION_REQUIRED';
  if (activeQuotaWindows(snapshot?.windows).some(window => isCooldownWindow(window) && quotaApplies(window, model.id))) return 'QUOTA_COOLDOWN';
  if (snapshot && !snapshot.stale && !snapshot.networkError && Number.isFinite(observed) && Date.now() - observed < 60_000) {
    if (snapshot.status === 'auth_required') return 'AUTH_REQUIRED';
    if (snapshot.subscription === 'none' && ['subscription', 'token_plan'].includes(route.billing)) return 'SUBSCRIPTION_REQUIRED';
    const baseReserve = Math.max(route.minRemainingPercent, request.minRemainingPercent ?? 0);
    const effectiveReserve = baseReserve > 0 && inFlightCount > 0 ? Math.max(baseReserve, Math.min(95, baseReserve + inFlightCount * 2)) : baseReserve;
    const accountLimited = snapshot.status === 'rate_limited' && snapshot.scope !== 'model';
    const now = Date.now();
    const modelWindowLimited = matchingQuotaWindows(snapshot, model.id).some(window => {
      if (window.remainingPercent == null) return false;
      const reset = typeof window.resetsAt === 'number' ? (window.resetsAt < 1e12 ? window.resetsAt * 1000 : window.resetsAt) : Date.parse(window.resetsAt);
      if (Number.isFinite(reset) && reset <= now) return false;
      return window.remainingPercent <= effectiveReserve;
    });
    if (accountLimited || modelWindowLimited) return 'QUOTA_RESERVE';
  }
  return null;
}

const explanations = {
  DISABLED: 'bağlantı veya model kapalı', BILLING_UNCONFIRMED: 'ödeme/plan türü doğrulanmamış',
  FREE_ROUTE_REQUIRED: 'yalnız ücretsiz model kullanımına izin verildi',
  PAID_ROUTE_REQUIRED: 'ücretli API için bağlantıyı açıkça seçin', KIND_UNSUPPORTED: 'istenen metin/okuma/yazma yeteneği yok',
  API_ROUTE_REQUIRED: 'bu API bağlantısı yalnızca açıkça seçildiğinde kullanılır',
  EXECUTION_UNSUPPORTED: 'adaptör icra modunu desteklemiyor', FIXED_EFFORT: 'istenen efor havuzun sabit eforuyla çakışıyor',
  EFFORT_UNSUPPORTED: 'istenen efor desteklenmiyor', AUTH_REQUIRED: 'CLI oturumu gerekli',
  SUBSCRIPTION_REQUIRED: 'bu CLI için gerekli plan yok', QUOTA_RESERVE: 'kota dolu veya kalan kota rezervin altında',
  VERIFICATION_REQUIRED: 'Google hesap doğrulaması gerekli',
  QUOTA_COOLDOWN: 'sağlayıcının üçüncü taraf veya bireysel kotası yenilenene kadar bekleniyor',
};

export function noRouteMessage(request, rejected) {
  const scope = request.group ? `${request.group} havuzunda` : 'havuz kategorilerinde';
  if (!rejected.size) return `Uygun model yok: ${scope} istenen bağlantı/model üyeliği bulunamadı; model gizlenmiş veya havuza eklenmemiş olabilir. Havuz üyeliğini ve model kimliğini kontrol edin.`;
  return `Uygun model yok (${scope}, ${request.mode || request.kind}): ` + [...rejected].map(([reason, count]) => `${explanations[reason]} (${count})`).join('; ') + '. Kullanıcı kuralları değiştirilmedi.';
}
