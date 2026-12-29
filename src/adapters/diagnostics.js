import { PoolError, redact } from '../config.js';
import { agyUsageWindows, extractGoogleVerificationUrl } from '../quotas.js';

export const MAX_ROUTE_MODELS = 300;
export const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;

export function classifyFailure(message) {
  if (/requires? usage credits|usage credits (?:are )?(?:required|exhausted)|no (?:remaining )?usage credits/i.test(message)) return 'CREDITS_REQUIRED';
  if (/current subscription does not have access|active subscription (?:is )?required|no resource package|(?:code|err|status)\D{0,10}1113\b/i.test(message)) return 'SUBSCRIPTION_REQUIRED';
  if (/only (?:available|usable|supported) (?:within|in official)|only use official|unsupported client|client.{0,40}not allowed/i.test(message)) return 'PROVIDER_RESTRICTION';
  if (/unauthorized|unauthenticated|not logged in|login required|failed to authenticate|oauth session expired|session expired|token expired|invalid_grant|refresh_token_expired|invalid.{0,20}(?:api.?key|token)|(?:http|status|code|error)\s*[:=]?\s*401\b/i.test(message)) return 'AUTH_REQUIRED';
  if (/rate.?limit|quota.{0,20}(?:exceeded|exhausted|limit|reached)|exceeded.{0,20}quota|resource_exhausted|insufficient_quota|usage_limit_reached|free usage limit reached|credit balance is too low|insufficient.{0,20}(?:credit|balance)|(?:http|status|code|error)\s*[:=]?\s*429\b/i.test(message)) return 'QUOTA_EXHAUSTED';
  if (/model.{0,30}(?:not found|unavailable|not exist|not supported)|unknown model|unrecognized[_ ]model|select a model/i.test(message)) return 'MODEL_UNAVAILABLE';
  if (/workspace.{0,20}trust|permission check failed|native permission denied|tool permission denied/i.test(message)) return 'PERMISSION_REQUIRED';
  if (/\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|UND_ERR_CONNECT_TIMEOUT)\b|fetch failed|socket hang up|tls handshake timeout|(?:dial|read|write) tcp\b|wsarecv|wsasend|i\/o timeout|connection reset by peer|broken pipe|network issue connecting to the server|network (?:is )?(?:unreachable|unavailable)|Post "https?:\/\/[^"]+": EOF/i.test(message)) return 'NETWORK_UNAVAILABLE';
  if (/overloaded_error|service_unavailable|temporarily unavailable|server is overloaded|(?:http|status|code)\s*[:=]?\s*(?:502|503|504|529)\b/i.test(message)) return 'PROVIDER_OVERLOADED';
  return 'CLI_FAILED';
}

export function antigravityEligibilityFailure(message) {
  const raw = String(message || '');
  if (!/eligibility check failed:\s*your current account is not eligible for antigravity|your current account is not eligible for antigravity\b/i.test(raw)) return null;
  const verificationUrl = extractGoogleVerificationUrl(raw);
  return {
    error: 'VERIFICATION_REQUIRED',
    ...(verificationUrl ? { verificationUrl } : {}),
    detail: 'Google bu Antigravity hesabı için hesap doğrulaması istiyor. Tarayıcıda doğrulamayı tamamlayın.',
  };
}

// `agy -p /usage --output-format json`: exit 0 with the usage report, or exit 1 with a JSON
// error such as the Google eligibility check (Verify your account ... accounts.google.com).
export function parseAgyUsageResult(result) {
  const stdout = typeof result?.output === 'string' ? result.output : '';
  const stderr = typeof result?.stderr === 'string' ? result.stderr : '';
  let report = null;
  try { report = JSON.parse(stdout); }
  catch {
    const fragment = stdout.match(/\{[\s\S]*\}/);
    if (fragment) { try { report = JSON.parse(fragment[0]); } catch { report = null; } }
  }
  const errorText = typeof report?.error === 'string' ? report.error : report?.error ? JSON.stringify(report.error) : '';
  const eligibility = antigravityEligibilityFailure(`${errorText}
${stdout}
${stderr}`);
  if (eligibility) {
    return { verificationRequired: true, ...(eligibility.verificationUrl ? { verificationUrl: eligibility.verificationUrl } : {}), note: eligibility.detail, windows: [] };
  }
  if (result?.code !== 0 || !report) return { verificationRequired: false, windows: [] };
  return { verificationRequired: false, windows: agyUsageWindows(report) };
}

export function parseQoderModels(output) {
  const lines = output.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.shift() !== 'MODEL' || !lines.length || lines.some(line => !/^[a-zA-Z0-9][a-zA-Z0-9_.:+/-]{0,99}$/.test(line))) {
    throw new PoolError(classifyFailure(output) === 'AUTH_REQUIRED' ? 'AUTH_REQUIRED' : 'DISCOVERY_FAILED', 'Qoder model kataloğu alınamadı; qodercli login ve --list-models çıktısını kontrol edin.');
  }
  return [...new Set(lines)].slice(0, MAX_ROUTE_MODELS).map(id => ({ id, name: id, efforts: [], free: false }));
}

function shortDurationLabel(seconds) {
  const secs = Math.max(0, Math.round(Number(seconds) || 0));
  if (secs >= 3600 && secs % 60 === 0) {
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    return mins ? `${hrs} sa ${mins} dk` : `${hrs} saat`;
  }
  if (secs >= 60) {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return rem ? `${mins} dk ${rem} sn` : `${mins} dk`;
  }
  return `${secs} sn`;
}

export function summarizeToolTarget(params) {
  if (!params || typeof params !== 'object') return '';
  const pick = (...keys) => {
    for (const key of keys) {
      const value = params[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return '';
  };
  const cmd = pick('CommandLine', 'command', 'cmd');
  if (cmd) return cmd.replace(/\s+/g, ' ').slice(0, 96);
  const filePath = pick('Path', 'path', 'file_path', 'TargetFile', 'AbsolutePath', 'SearchPath', 'DirectoryPath', 'cwd');
  if (filePath) {
    const parts = filePath.replace(/\\/g, '/').split('/').filter(Boolean);
    return (parts.length > 2 ? parts.slice(-2).join('/') : filePath).slice(0, 96);
  }
  const query = pick('Query', 'query', 'Pattern', 'pattern', 'url', 'Url');
  if (query) return query.replace(/\s+/g, ' ').slice(0, 80);
  return '';
}

export function summarizeEventStep(adapter, event) {
  if (!event || typeof event !== 'object') return null;
  if (adapter === 'agy' && event.event === 'step_update') {
    const step = event.step_update;
    if (!step || typeof step !== 'object') return null;
    const idx = Number.isInteger(step.step_index) ? `#${step.step_index} ` : '';
    const toolName = step.tool_info?.name || step.tool_name || '';
    const params = step.tool_info?.parameters || step.tool_info?.input || step.tool_info?.arguments || step.tool_input;
    const target = summarizeToolTarget(params);
    if (step.state === 'ERROR') {
      const errMsg = String(step.tool_info?.error?.message || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const label = `${idx}${toolName || step.step_type || 'adım'} hatası${errMsg ? `: ${errMsg}` : ''}`;
      return { summary: redact(label).slice(0, 180), key: `agy:${step.step_index ?? ''}:err:${toolName}`, emit: true };
    }
    if (toolName) {
      const label = `${idx}${toolName}${target ? `: ${target}` : ''}`;
      const isStart = step.state === 'ACTIVE' || step.state === 'RUNNING' || step.state === 'DONE';
      return { summary: redact(label).slice(0, 180), key: `agy:${step.step_index ?? ''}:${toolName}`, emit: isStart };
    }
    if (step.step_type === 'thinking' || step.step_type === 'planner') {
      return { summary: `${idx}düşünüyor…`, key: `agy:${step.step_index ?? ''}:think`, emit: true };
    }
    if (step.step_type === 'agent_response') {
      return { summary: `${idx}yanıt hazırlanıyor…`, key: `agy:${step.step_index ?? ''}:resp`, emit: true };
    }
    return null;
  }
  if (adapter === 'codex' && (event.type === 'item.started' || event.type === 'item.completed') && event.item) {
    const item = event.item;
    if (item.type === 'command_execution' && item.command) {
      const cmd = String(item.command).replace(/\s+/g, ' ').trim().slice(0, 96);
      return { summary: redact(`Komut: ${cmd}`).slice(0, 180), key: `codex:${item.id || cmd}`, emit: event.type === 'item.started' };
    }
    if (item.type === 'file_change') {
      const target = Array.isArray(item.changes) && item.changes[0]?.path ? summarizeToolTarget({ path: item.changes[0].path }) : '';
      return { summary: redact(`Dosya düzenleme${target ? `: ${target}` : ''}`).slice(0, 180), key: `codex:${item.id || target}`, emit: true };
    }
    if (item.type === 'mcp_tool_call' && item.tool) {
      return { summary: redact(`Araç: ${item.tool}`).slice(0, 180), key: `codex:${item.id || item.tool}`, emit: event.type === 'item.started' };
    }
    if (item.type === 'reasoning') {
      return { summary: 'Düşünüyor…', key: `codex:${item.id || 'reasoning'}:think`, emit: true };
    }
    return null;
  }
  if ((adapter === 'claude' || adapter === 'qoder' || adapter === 'qwen') && event.type === 'assistant' && Array.isArray(event.message?.content)) {
    const toolBlock = event.message.content.find(block => block?.type === 'tool_use' && block.name);
    if (toolBlock) {
      const target = summarizeToolTarget(toolBlock.input);
      const label = `${toolBlock.name}${target ? `: ${target}` : ''}`;
      return { summary: redact(label).slice(0, 180), key: `${adapter}:${toolBlock.id || label}`, emit: true };
    }
    const thinkingBlock = event.message.content.find(block => block?.type === 'thinking');
    if (thinkingBlock) {
      return { summary: 'Düşünüyor…', key: `${adapter}:${event.message?.id || 'thinking'}:think`, emit: true };
    }
    return null;
  }
  if ((adapter === 'opencode' || adapter === 'mimo') && event.part?.type === 'tool' && event.part.tool) {
    const target = summarizeToolTarget(event.part.state?.input);
    const label = `${event.part.tool}${target ? `: ${target}` : ''}`;
    return { summary: redact(label).slice(0, 180), key: `${adapter}:${event.part.callID || label}`, emit: true };
  }
  if ((adapter === 'opencode' || adapter === 'mimo') && event.part?.type === 'reasoning') {
    return { summary: 'Düşünüyor…', key: `${adapter}:${event.part.id || 'reasoning'}:think`, emit: true };
  }
  return null;
}

export function formatStopReasonDetail(stopReason, { timeoutSeconds = 0, lastStepSummary = '', stderr = '' } = {}) {
  const stepNote = lastStepSummary ? ` Son aktif adım: ${lastStepSummary}` : '';
  if (stopReason === 'TIMEOUT') {
    const dur = timeoutSeconds ? shortDurationLabel(timeoutSeconds) : 'belirlenen süre';
    return redact(`Görev ${dur} zaman aşımına ulaştı.${stepNote}`).slice(0, 600);
  }
  if (stopReason === 'IDLE_TIMEOUT') {
    return redact(`Ajan uzun süre çıktı üretmediği için durduruldu.${stepNote}`).slice(0, 600);
  }
  if (stopReason === 'OUTPUT_LIMIT') {
    return redact(`CLI çıktı boyut sınırını aştı.${stepNote}`).slice(0, 600);
  }
  if (stopReason === 'CANCELLED') {
    return redact(`Görev iptal edildi.${stepNote}`).slice(0, 600);
  }
  if (stopReason === 'SPAWN_FAILED') {
    const err = String(stderr || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    return redact(`CLI süreci başlatılamadı.${err ? ` ${err}` : ''}`).slice(0, 600);
  }
  return redact(`${stopReason}.${stepNote}`).slice(0, 600);
}

export function extractSessionId(adapter, event) {
  if (!event || typeof event !== 'object') return '';
  let raw = '';
  if (adapter === 'agy') raw = event.init?.conversation_id || event.step_update?.conversation_id || event.result?.conversation_id || event.conversation_id || '';
  else if (adapter === 'codex') raw = event.thread_id || event.session_id || '';
  else if (adapter === 'opencode' || adapter === 'mimo') raw = event.sessionID || event.part?.sessionID || event.session_id || '';
  else if (adapter === 'mcode') raw = event.sessionId || event.session_id || event.result?.sessionId || '';
  else raw = event.session_id || event.sessionId || event.conversation_id || '';
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return trimmed && SESSION_ID_PATTERN.test(trimmed) ? trimmed : '';
}

export function cleanStderrDiagnostic(stderr) {
  const raw = String(stderr || '').trim();
  if (!raw) return '';
  // OpenCode structured logs place the real error before a long escaped Bun stack trace in `cause="..."`.
  const logErrors = [...raw.matchAll(/(?:^|\s)level=ERROR\b[^\r\n]*?\berror="((?:\\.|[^"\\])+)"/g)]
    .map(match => match[1].replace(/\\"/g, '"').replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (logErrors.length) return logErrors.at(-1);
  // Strip trailing JS/Bun stack frames (`at fn (file:line:col)`) when a real error precedes them.
  const withoutStack = raw.replace(/(?:\\n|\r?\n)\s*at\s+[^\r\n]+/g, '').trim();
  return withoutStack || raw;
}
