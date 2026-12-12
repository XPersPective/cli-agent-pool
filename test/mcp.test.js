import { rm } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { configSchema } from '../src/config.js';
import { Store } from '../src/store.js';
import { Pool } from '../src/pool.js';
import { createServer } from '../src/server.js';
import { ensureDaemon, runTaskFromCli } from '../src/daemon.js';
import { version } from '../src/version.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

async function application(t) {
  const savedPoolEnv = {};
  for (const key of ['CLI_AGENT_POOL_WORKER', 'CLI_AGENT_POOL_TASK_TOKEN', 'CLI_AGENT_POOL_TASK_ID']) {
    if (key in process.env) {
      savedPoolEnv[key] = process.env[key];
      delete process.env[key];
    }
  }
  const root = mkdtempSync(path.join(tmpdir(), 'pool-mcp-'));
  const executable = path.join(root, 'fake-codex.js');
  writeFileSync(executable, `if(process.argv.includes('login')){console.log('Logged in using ChatGPT')}else{process.stdin.resume();process.stdin.on('end',()=>{console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'verified result'}}));console.log(JSON.stringify({type:'turn.completed'}))})}`);
  const config = configSchema.parse({ workspaceRoots: [], routes: [{ id: 'test', adapter: 'codex', executable, enabled: true, billing: 'subscription', models: [{ id: 'test-model', alias: 'Test', group: 'high', kinds: ['read'] }] }] });
  const store = new Store(path.join(root, 'pool.sqlite'));
  const pool = new Pool(config, store, { directory: root });
  store.saveQuota('test', { status: 'available', windows: [], observedAt: new Date().toISOString() });
  const token = randomBytes(32).toString('hex');
  const managementToken = randomBytes(32).toString('hex');
  writeFileSync(path.join(root, 'config.json'), JSON.stringify(config));
  const app = createServer(pool, token, 0, { directory: root, token: managementToken });
  const address = await app.listen();
  config.port = address.port;
  writeFileSync(path.join(root, 'config.json'), JSON.stringify({ ...config, port: address.port }));
  writeFileSync(path.join(root, 'access-token'), token);
  writeFileSync(path.join(root, 'management-token'), managementToken);
  t.after(async () => {
    for (const [key, value] of Object.entries(savedPoolEnv)) process.env[key] = value;
    app.server.close(); app.server.closeAllConnections(); await pool.close(); store.close(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  return { root, pool, token, managementToken, app, url: new URL(`http://127.0.0.1:${address.port}/mcp`) };
}

test('CLI resolve talks to the running authenticated owner without opening a second Store', async t => {
 const {root,pool}=await application(t);
 pool.config.routes[0].models[0].kinds=['write'];pool.checkAuth=async()=>{};
 pool.execute=()=>({cancel(){},done:Promise.resolve({error:'PERMISSION_REQUIRED',detail:'run_command denied',result:'preserved native report'})});
 const task=pool.submit({prompt:'synthetic denial',workspace:root,kind:'write',idempotencyKey:'cli-resolve-live-owner'});
 for(let i=0;i<200 && pool.get(task.id).state!=='failed';i++)await delay(10);
 assert.equal(pool.get(task.id).state,'failed');
 // Backwards-compatible CLI resolve still works on any legacy needs_review record.
 pool.store.update(task.id,'needs_review','preserved native report','PERMISSION_REQUIRED');
 const {stdout}=await promisify(execFile)(process.execPath,[fileURLToPath(new URL('../bin/pool.js',import.meta.url)),'resolve',task.id,'--note','Inspected synthetic workspace.'],{env:{...process.env,CLI_AGENT_POOL_HOME:root},timeout:10000});
 assert.equal(JSON.parse(stdout).resolved,task.id);
 assert.equal(pool.get(task.id).state,'failed');assert.equal(pool.get(task.id).result,'preserved native report');
 assert.equal(pool.get(task.id).errorDetail,'run_command denied');
});

test('HTTP boundary rejects missing/wrong auth, foreign Host and browser Origin', async t => {
  const { url, token } = await application(t);
  const base = { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } };
  assert.equal((await fetch(url, base)).status, 401);
  assert.equal((await fetch(url, { ...base, headers: { ...base.headers, Authorization: 'Bearer wrong' } })).status, 401);
  assert.equal((await fetch(url, { ...base, headers: { ...base.headers, Authorization: `Bearer ${token}`, Origin: 'https://attacker.invalid' } })).status, 403);
  const foreignHost = await new Promise((resolve, reject) => {
    const request = http.request(url, { method: 'POST', headers: { ...base.headers, Authorization: `Bearer ${token}`, Host: 'attacker.invalid' } }, response => { response.resume(); resolve(response.statusCode); });
    request.on('error', reject); request.end('{}');
  });
  assert.equal(foreignHost, 403);
  assert.equal((await fetch(url, { ...base, headers: { ...base.headers, Authorization: `Bearer ${token}` }, body: '{' })).status, 400);
  // Large authenticated payloads (>256 KB) are accepted without artificial 413 body limits.
  const largeInvalidJson = await fetch(url, { ...base, headers: { ...base.headers, Authorization: `Bearer ${token}` }, body: ' '.repeat(300_000) + '{' });
  assert.equal(largeInvalidJson.status, 400);
});

test('auto-start reuses the authenticated daemon and never kills a conflicting listener', async t => {
  const { root, pool, app } = await application(t);
  const active = await ensureDaemon(root, pool.config);
  assert.equal(active.started, false);
  assert.equal(active.version, version);
  app.server.removeAllListeners('request');
  app.server.on('request', (request, response) => { request.resume(); response.writeHead(409); response.end('{}'); });
  await assert.rejects(ensureDaemon(root, pool.config), error => error.status === 409);
  assert.ok(app.server.listening);
});

test('standalone dashboard uses one-time login, signed HttpOnly cookie and same-origin CSRF checks', async t => {
  const { url, app, token } = await application(t);
  const rootURL = new URL('/', url);
  assert.equal((await fetch(rootURL)).status, 401);
  const pairingURL = app.uiURL();
  const login = await fetch(pairingURL, { redirect: 'manual' });
  assert.equal(login.status, 303);
  const setCookie = login.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Strict/);
  const cookie = setCookie.split(';')[0];
  assert.equal((await fetch(pairingURL, { redirect: 'manual' })).status, 401);
  const page = await fetch(rootURL, { headers: { Cookie: cookie } });
  assert.equal(page.status, 200); assert.match(await page.text(), /CLI Agent Pool/);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const post = (origin, session = cookie) => fetch(new URL('/ui', url), { method: 'POST', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ operation: 'snapshot' }) });
  assert.equal((await post('https://attacker.invalid')).status, 403);
  assert.equal((await post(url.origin, cookie.slice(0, -1) + 'x')).status, 403);
  const result = await post(url.origin); assert.equal(result.status, 200);
  const view = await result.json(); assert.deepEqual(view.installed.map(cli => cli.adapter), ['codex', 'claude', 'opencode', 'zcode', 'qoder', 'qwen', 'mcode', 'mmx', 'kimi', 'mimo', 'agy', 'omniroute', 'lmstudio', 'ollama', 'aider', 'kilocode', 'hermes']);
  assert.ok(!JSON.stringify(view).includes(token));
  assert.equal((await fetch(url, { method: 'POST', headers: { Cookie: cookie, Origin: url.origin, 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
});

test('stdio MCP connector shares the HTTP owner without putting secrets in tool configuration', async t => {
  const { root, pool } = await application(t);
  const client = new Client({ name: 'stdio-test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../bin/pool.js', import.meta.url)), 'stdio'], env: { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => ['PATH', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP'].includes(name))), CLI_AGENT_POOL_HOME: root }, stderr: 'pipe' }));
  t.after(() => client.close());
  assert.equal((await client.listTools()).tools.length, 25);
  const response = await client.callTool({ name: 'pool_submit', arguments: { prompt: 'Test through stdio', workspace: root, kind: 'read', clientLabel: 'Test', submitterDescription: 'stdio fixture', idempotencyKey: 'stdio-test-123' } });
  assert.ok(!response.isError);
  assert.equal(pool.list()[0].id, response.structuredContent.data.id);
});

test('browser session remains valid through a service restart on the same private capability', async t => {
  const { url, app, pool, token, root, managementToken } = await application(t);
  const login = await fetch(app.uiURL(), { redirect: 'manual' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  app.server.closeAllConnections();
  await new Promise(resolve => app.server.close(resolve));
  const replacement = createServer(pool, token, Number(url.port), { directory: root, token: managementToken });
  await replacement.listen();
  t.after(() => { replacement.server.close(); replacement.server.closeAllConnections(); });
  assert.equal((await fetch(new URL('/', url), { headers: { Cookie: cookie } })).status, 200);
});

test('agent token cannot manage policy; admin updates are revision-bound and pair_ui re-mints one-time login URL', async t => {
  const { url, token, managementToken, pool } = await application(t);
  const managementURL = new URL('/manage', url);
  const post = (bearer, body) => fetch(managementURL, { method: 'POST', headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await post(token, { operation: 'get' })).status, 401);
  assert.equal((await post(token, { operation: 'pair_ui' })).status, 401);
  const paired = await (await post(managementToken, { operation: 'pair_ui' })).json();
  assert.equal((await fetch(paired.dashboard, { redirect: 'manual' })).status, 303);
  assert.equal((await fetch(paired.dashboard, { redirect: 'manual' })).status, 401);
  const initial = await (await post(managementToken, { operation: 'get' })).json();
  initial.config.routes[0].enabled = false;
  const saved = await post(managementToken, { operation: 'save', ...initial });
  assert.equal(saved.status, 200); assert.equal(pool.config.routes[0].enabled, false);
  const conflict = await post(managementToken, { operation: 'save', ...initial });
  assert.equal(conflict.status, 409);
  assert.equal(pool.config.routes[0].enabled, false);
});

test('real MCP client discovers tools and executes shell-free fake CLI through persistent task pool', async t => {
  const { root, url, token, pool } = await application(t);
  const client = new Client({ name: 'pool-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  t.after(() => client.close());
  const tools = await client.listTools();
  assert.ok(tools.tools.some(tool => tool.name === 'pool_follow_up'));
  const input = { prompt: 'Read only', workspace: root, kind: 'read', clientLabel: 'Test', submitterDescription: 'MCP fixture', idempotencyKey: 'mcp-request-123' };
  const first = await client.callTool({ name: 'pool_submit', arguments: input });
  assert.ok(!first.isError);
  const task = first.structuredContent.data;
  assert.equal(task.prompt, undefined);
  assert.equal(task.events, undefined);
  const second = await client.callTool({ name: 'pool_submit', arguments: input });
  assert.equal(second.structuredContent.data.id, task.id);
  let result;
  for (let i = 0; i < 150; i++) {
    result = await client.callTool({ name: 'pool_get_task', arguments: { taskId: task.id } });
    if (result.structuredContent.data.state === 'succeeded') break;
    await delay(30);
  }
  assert.equal(result.structuredContent.data.result, 'verified result');
  assert.equal(pool.list().length, 1);
  assert.equal(pool.list()[0].result, undefined);
  const conflict = await client.callTool({ name: 'pool_submit', arguments: { ...input, prompt: 'different' } });
  assert.ok(conflict.isError); assert.match(conflict.content[0].text, /IDEMPOTENCY_CONFLICT/);
  const denied = await client.callTool({ name: 'pool_submit', arguments: { ...input, workspace: path.join(root, 'missing'), idempotencyKey: 'denied-request-123' } });
  assert.ok(denied.isError); assert.match(denied.content[0].text, /INVALID_WORKSPACE/);
});

test('MCP exposes pool-only discovery, custom category pages and strict pool/category enforcement', async t => {
  const {url,token,managementToken,root}=await application(t);
  const client=new Client({name:'categories-test',version:'1.0.0'});
  await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:{Authorization:'Bearer '+token}}}));t.after(()=>client.close());
  assert(!(await client.listTools()).tools.some(t=>t.name==='pool_assign_groups'));
  const map=(await client.callTool({name:'pool_help',arguments:{}})).structuredContent.data;
  assert(map.entries.pools);assert(map.entries.catalog);assert(!JSON.stringify(map).includes('selectionMode'));
  const manage=async body=>(await fetch(new URL('/manage',url),{method:'POST',headers:{Authorization:'Bearer '+managementToken,'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
  const view=await manage({operation:'get'});view.config.categories.push({id:'research',name:'Araştırma'});view.config.routes[0].models[0].memberships=[{group:'research'}];view.config.routes[0].models.push({id:'unassigned-model',alias:'Unassigned',group:'unassigned',kinds:['read'],efforts:[],memberships:[]});await manage({operation:'save',...view});
  const pools=(await client.callTool({name:'pool_list_pools',arguments:{}})).structuredContent.data;
  assert(pools.categories.some(c=>c.id==='research'&&c.count===1));assert(!('models' in pools));
  const page=(await client.callTool({name:'pool_list_pools',arguments:{group:'research'}})).structuredContent.data;
  assert.equal(page.models[0].modelId,'test-model');
  const selected=await client.callTool({name:'pool_select',arguments:{kind:'read',modelId:'test-model'}});
  assert.equal(selected.structuredContent.data.selected.modelId,'test-model');
  const unassignedSelect=await client.callTool({name:'pool_select',arguments:{kind:'read',modelId:'unassigned-model'}});
  assert.equal(JSON.parse(unassignedSelect.content[0].text).error.code,'MODEL_NOT_IN_POOL');
  const unassignedSubmit=await client.callTool({name:'pool_submit',arguments:{prompt:'Try unassigned',workspace:root,kind:'read',routeId:'test',modelId:'unassigned-model',clientLabel:'Test',submitterDescription:'MCP fixture',idempotencyKey:'mcp-unassigned-001'}});
  assert.equal(JSON.parse(unassignedSubmit.content[0].text).error.code,'MODEL_NOT_IN_POOL');
  const error=await client.callTool({name:'pool_select',arguments:{kind:'read',group:'missing'}});
  const payload=JSON.parse(error.content[0].text);assert.equal(payload.error.code,'CATEGORY_NOT_FOUND');assert.equal(payload.error.help.tool,'pool_help');
  assert(error.content[0].text.length<500);
});

test('CLI submits an unregistered project without changing owner configuration', async t => {
  const { root, pool } = await application(t);
  const project = mkdtempSync(path.join(tmpdir(), 'pool-unregistered-'));
  t.after(() => rm(project, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const before = JSON.stringify(pool.config);
  await assert.rejects(runTaskFromCli(root, { workspace: project, prompt: 'Read only', kind: 'read', freeOnly: true }), { code: 'NO_ROUTE' });
  assert.equal(pool.list().length, 0);
  const result = await runTaskFromCli(root, { workspace: project, prompt: 'Read only', kind: 'read', idempotencyKey: 'unregistered-cli-123' });
  assert.equal(result.state, 'succeeded');
  assert.equal(result.workspace, project);
  assert.equal(JSON.stringify(pool.config), before);
  assert.deepEqual(JSON.parse((await import('node:fs')).readFileSync(path.join(root, 'config.json'), 'utf8')).workspaceRoots, []);
});

test('CLI execute infers write and MCP compact result returns the validated report without duplicated output', async t => {
 const {root,pool}=await application(t);
 const report={status:'completed',summary:'Created artifact',files:[{path:'artifact.txt',change:'Created'}],checks:[{command:'content check',outcome:'passed'}],research:[],blockers:[]};
 pool.config.routes[0].models[0].kinds.push('write');
 writeFileSync(path.join(root,'fake-codex.js'),`if(process.argv.includes('login')){console.log('Logged in using ChatGPT')}else{let input='';process.stdin.on('data',c=>input+=c).on('end',()=>{if(!input.includes('subagent protocol v1'))process.exit(2);require('node:fs').writeFileSync('artifact.txt','done');console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:${JSON.stringify(JSON.stringify(report))}}}));console.log(JSON.stringify({type:'turn.completed'}));});}`);
 const result=await runTaskFromCli(root,{mode:'execute',workspace:root,prompt:'Implement the task',group:'high',idempotencyKey:'cli-execute-report-test',waitSeconds:5});
 assert.equal(result.state,'succeeded');assert.equal(result.kind,'write');assert.deepEqual(result.report,report);
 assert(!('prompt' in result));assert(!('events' in result));assert(!('result' in result));
 const fs=await import('node:fs');assert.equal(fs.readFileSync(path.join(root,'artifact.txt'),'utf8'),'done');
});
