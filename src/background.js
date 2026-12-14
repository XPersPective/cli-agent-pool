// Server-side upkeep that must not depend on an open panel tab:
// - quota refresh for every enabled route (auth_required, verification_required and unknown
//   included), so a finished login or Google verification shows up without a manual live check;
// - catalog discovery at start-up and every 6 hours, so new CLI models arrive with their
//   original IDs (marked "new", uncategorized) and vanished ones are marked unavailable;
// - release tag update checks (and automatic self-update + restart when autoUpdate is enabled).
export const QUOTA_REFRESH_INTERVAL_MS = 10 * 60_000;
export const CATALOG_REFRESH_INTERVAL_MS = 6 * 3600_000;
export const UPDATE_CHECK_INTERVAL_MS = 15 * 60_000;

export function startBackgroundMaintenance({
  pool,
  runCatalogScan,
  runUpdateCheck,
  quotaIntervalMs = QUOTA_REFRESH_INTERVAL_MS,
  catalogIntervalMs = CATALOG_REFRESH_INTERVAL_MS,
  updateIntervalMs = UPDATE_CHECK_INTERVAL_MS,
  initialQuotaDelayMs = 20_000,
  initialCatalogDelayMs = 45_000,
  initialUpdateDelayMs = 30_000,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  onError = () => {},
} = {}) {
  let stopped = false;
  const timers = new Set();
  const running = new Set();

  const schedule = (name, delay, interval, task) => {
    const timer = setTimer(async () => {
      timers.delete(timer);
      if (stopped) return;
      if (!running.has(name)) {
        running.add(name);
        try { await task(); } catch (error) { onError(name, error); } finally { running.delete(name); }
      }
      if (!stopped) schedule(name, interval, interval, task);
    }, delay);
    timer?.unref?.();
    timers.add(timer);
  };

  const refreshQuotas = () => pool.refreshAllQuotas();
  const refreshCatalogs = async () => {
    if (typeof runCatalogScan === 'function') await runCatalogScan();
  };
  const checkUpdates = async () => {
    if (typeof runUpdateCheck === 'function') await runUpdateCheck();
  };
  if (quotaIntervalMs > 0) schedule('quotas', initialQuotaDelayMs, quotaIntervalMs, refreshQuotas);
  if (catalogIntervalMs > 0 && runCatalogScan) schedule('catalog', initialCatalogDelayMs, catalogIntervalMs, refreshCatalogs);
  if (updateIntervalMs > 0 && runUpdateCheck) schedule('update', initialUpdateDelayMs, updateIntervalMs, checkUpdates);

  return {
    refreshQuotas,
    refreshCatalogs,
    checkUpdates,
    stop() {
      stopped = true;
      for (const timer of timers) clearTimer(timer);
      timers.clear();
    },
  };
}
