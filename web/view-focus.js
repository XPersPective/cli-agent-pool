// Pure ES helpers extracted from web/app.js for direct module testing and cleaner UI maintenance.

export const VIEW_CONTROLS = 'button, input, select, textarea, a[href], summary, [tabindex]';

export function getViewFocus(active, getById = id => (typeof document !== 'undefined' ? document.getElementById(id) : null)) {
  const owner = active?.closest('[data-view-key]');
  const scope = (owner?.parentElement || active?.parentElement)?.closest('[id]');
  const controlType = node => [node.tagName, node.type, [...node.classList].filter(name => name !== 'selected').join(' ')].join(':');
  const matchingControls = row => [...row.querySelectorAll(VIEW_CONTROLS)].filter(node => controlType(node) === controlType(active));
  const controlIndex = owner && owner !== active ? matchingControls(owner).indexOf(active) : -1;
  const label = active?.getAttribute('aria-label');

  return () => {
    if (!active || active.isConnected) return;
    const root = scope && getById(scope.id);
    const row = owner && root && [...root.querySelectorAll('[data-view-key]')].find(node => node.dataset.viewKey === owner.dataset.viewKey);
    const replacement = active.id ? getById(active.id)
      : row ? (owner === active ? row : matchingControls(row)[controlIndex] || row.querySelector('.model-select'))
      : !owner && label && root ? [...root.querySelectorAll(VIEW_CONTROLS)].find(node => node.getAttribute('aria-label') === label)
      : null;
    replacement?.focus({ preventScroll: true });
  };
}

export function handlePageTabKeys(event) {
  const tabs = [...event.currentTarget.querySelectorAll('[role=tab]')];
  const index = tabs.indexOf(event.target);
  if (index < 0) return;
  const next = {
    ArrowRight: (index + 1) % tabs.length,
    ArrowLeft: (index - 1 + tabs.length) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}

export function apiSettingsErrors({ id, baseUrl, modelNames, preset, apiKey, confirmed }, existingRoutes = []) {
  const errors = {};
  if (!id || !/^[a-z0-9][a-z0-9._-]{1,59}$/i.test(id)) {
    errors['api-id'] = 'Geçerli bir bağlantı kimliği girin (ör. qwen-api).';
  } else if (existingRoutes.some(r => r.id === id)) {
    errors['api-id'] = `"${id}" bağlantısı zaten var.`;
  }
  if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) errors['api-base-url'] = 'Geçerli bir http(s) API Base URL girin.';
  if (!modelNames.length) errors['api-models'] = 'En az bir model kimliği girin.';
  if (preset && !apiKey) errors['api-key'] = 'API anahtarını girin.';
  if (preset && !confirmed) errors['api-provider-confirm'] = 'Devam etmek için plan türünü onaylayın.';
  return errors;
}

export function setApiFieldError(id, message = '', getById = elId => (typeof document !== 'undefined' ? document.getElementById(elId) : null)) {
  const field = getById(id);
  const error = getById(`${id}-error`);
  if (field) {
    if (message) {
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', `${id}-error`);
    } else {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }
  }
  if (error) {
    error.textContent = message;
    error.hidden = !message;
  }
}
