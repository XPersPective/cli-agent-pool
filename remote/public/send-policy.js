// Pure ES policy module extracted from remote/public/app.js for direct module testing.

export function remoteSendBlock({ availability, poolHealth, poolsLoaded, pools, selection }) {
  if (availability === 'loading') return 'loading';
  if (availability !== 'ready' || !poolHealth) return 'unreachable';
  if (poolHealth.status === 'stopped') return 'stopped';
  if (poolHealth.status !== 'ok') return 'unreachable';
  if (!poolsLoaded) return 'unavailable';
  const selected = selection.group ? pools.filter(pool => pool.id === selection.group) : pools;
  if (selection.group && !selected.length) return 'unavailable';
  const models = selected.flatMap(pool => pool.modelsLoaded === false ? [] : (pool.models || []));
  if (selection.modelId) {
    const match = models.some(model => model.modelId === selection.modelId &&
      (!selection.routeId || model.routeId === selection.routeId));
    if (match) return '';
  } else if (models.length) return '';
  if (selected.some(pool => pool.modelsLoaded === false || !Array.isArray(pool.models))) return 'unavailable';
  return selection.modelId ? 'missing' : 'empty';
}
