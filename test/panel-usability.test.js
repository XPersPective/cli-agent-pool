import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const panel = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');

function panelFunction(name, globals = {}) {
  const source = new RegExp(`^function ${name}\\([\\s\\S]+?^}`, 'm').exec(panel);
  assert.ok(source, `Pool panel defines ${name}`);
  return vm.runInNewContext(`${source[0]}\n${name}`, globals);
}

test('provider preset field errors are independent and the custom API key stays optional', () => {
  const apiSettingsErrors = panelFunction('apiSettingsErrors');
  const values = { id: 'provider', baseUrl: 'https://example.test', modelNames: ['model'], preset: true, apiKey: '', confirmed: false };
  assert.deepEqual(Object.keys(apiSettingsErrors(values, [])), ['api-key', 'api-provider-confirm']);
  assert.deepEqual(Object.keys(apiSettingsErrors({ ...values, confirmed: true }, [])), ['api-key']);
  assert.deepEqual(Object.keys(apiSettingsErrors({ ...values, preset: false }, [])), []);
  assert.deepEqual(Object.keys(apiSettingsErrors({ ...values, preset: false }, [{ id: 'provider' }])), ['api-id']);
});

test('an invalid provider field names its error and can clear just its own error', () => {
  const attributes = new Map();
  const field = {
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: key => attributes.delete(key),
  };
  const error = { hidden: true, textContent: '' };
  const setApiFieldError = panelFunction('setApiFieldError', { $: id => id === 'api-key' ? field : error });
  setApiFieldError('api-key', 'Enter the API key.');
  assert.equal(attributes.get('aria-invalid'), 'true');
  assert.equal(attributes.get('aria-describedby'), 'api-key-error');
  assert.equal(error.hidden, false);
  assert.equal(error.textContent, 'Enter the API key.');
  setApiFieldError('api-key');
  assert.equal(attributes.size, 0);
  assert.equal(error.hidden, true);
});

test('main tabs focus and activate the adjacent or boundary tab from the keyboard', () => {
  const handlePageTabKeys = panelFunction('handlePageTabKeys');
  const actions = [];
  const tabs = ['pool', 'calls', 'settings'].map(tab => ({
    focus: () => actions.push(`${tab}:focus`),
    click: () => actions.push(`${tab}:click`),
  }));
  const press = (from, key) => handlePageTabKeys({
    currentTarget: { querySelectorAll: () => tabs },
    target: tabs[from],
    key,
    preventDefault: () => actions.push('handled'),
  });
  press(2, 'ArrowRight');
  press(0, 'ArrowLeft');
  press(1, 'Home');
  press(1, 'End');
  press(2, 'Tab');
  assert.deepEqual(actions, [
    'handled', 'pool:focus', 'pool:click',
    'handled', 'settings:focus', 'settings:click',
    'handled', 'pool:focus', 'pool:click',
    'handled', 'settings:focus', 'settings:click',
  ]);
});

test('quota refresh restores the same model and account instead of the first matching button', () => {
  const didFocus = [];
  const scope = { id: 'pool-members' };
  const oldRow = { dataset: { viewKey: 'chosen-route/one-model' }, parentElement: { closest: () => scope } };
  const makeButton = name => ({
    tagName: 'BUTTON', type: 'button', classList: ['mini-btn'],
    focus: options => {
      assert.equal(options.preventScroll, true);
      didFocus.push(name);
    },
  });
  const active = {
    ...makeButton('old'),
    closest: () => oldRow,
    getAttribute: () => 'Test',
    isConnected: false,
  };
  oldRow.querySelectorAll = () => [active];
  const rows = ['other-route/one-model', 'chosen-route/one-model'].map(viewKey => ({
    dataset: { viewKey },
    querySelectorAll: () => [makeButton(viewKey)],
  }));
  const getViewFocus = panelFunction('getViewFocus', {
    viewControls: 'button',
    $: id => id === scope.id ? { querySelectorAll: () => rows } : null,
  });
  getViewFocus(active)();
  assert.deepEqual(didFocus, ['chosen-route/one-model']);
  active.isConnected = true;
  getViewFocus(active)();
  assert.deepEqual(didFocus, ['chosen-route/one-model'], 'existing focus is left intact');
});
