// Pure evaluation logic for dsh-process-guard (no host dependencies).

export const DEFAULT_PROGRESS_EVERY = 0;

export function buildProtocol(progressEvery = DEFAULT_PROGRESS_EVERY) {
  const every = Number.isInteger(progressEvery) && progressEvery >= 0 ? progressEvery : DEFAULT_PROGRESS_EVERY;
  const progressRule = every === 0
    ? "开头说明之后不再强制逐次播报；卡住、失败或计划变化时随时说明。"
    : every === 1
      ? "每次调用工具前，先用一两句自然语言说明当前目标或刚拿到什么、下一步做什么。"
      : "默认每 " + every + " 次工具调用至少写一次简短的进度说明；其余步骤可直接继续调用工具。卡住、失败或计划变化时随时说明。";
  return [
    "【PROCESS GUARD · 进度要求】",
    "本回合首次调用工具前，用自然的短句或要点说明目标和下一步。说明和工具调用写在同一个回复里。",
    progressRule,
    "独立操作尽量合并进同一次 run_code 或同一批工具调用。",
    "本回合连续 3 个真实工具错误（PROCESS_GUARD 自身拒绝不计）后必须停手说明。",
  ].join("\n");
}

export const PROTOCOL = buildProtocol(DEFAULT_PROGRESS_EVERY);

export const DENIALS = {
  PLAN_REQUIRED:
    "PROCESS_GUARD_PLAN_REQUIRED: 还没写这一步的可见说明。先用一两句自然语言说明要做什么或下一步，再调用工具（不需要固定前缀）。",
  PROGRESS_REQUIRED:
    "PROCESS_GUARD_PROGRESS_REQUIRED: 当前回复没有可见进度说明。调用工具前先用一两句自然语言写清刚查到什么、下一步做什么（不需要固定前缀）。",
  STOP_AFTER_FAILURES:
    "PROCESS_GUARD_STOP_AFTER_FAILURES: 本回合已连续 3 次真实工具错误（PROCESS_GUARD 自身拒绝不计）。先停止重试，说明失败原因、已尝试的方法和下一步建议，等用户决定。",
};

const PLAN_START_RE = /^\s*(?:[-*]\s*)?施工单\s*[：:]/;
const PLAN_LOOKAHEAD_LINES = 3;
const PROGRESS_RE = /(?:^|\n)\s*(?:[-*]\s*)?(?:(?:步骤|Step)\s*\d+(?:\s*[\/／]\s*\d+)?(?:[（(【\[][^）)】\]\n]{0,16}[）)】\]])?|第\s*\d+\s*步|进展|进度)\s*[：:][^\n]*\S/i;

export function extractAssistantText(event) {
  const content = event?.data?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const out = [];
  for (const block of content) {
    if (typeof block === "string") { out.push(block); continue; }
    if (block && typeof block.text === "string" && (block.type === undefined || block.type === "text" || block.type === "output_text")) {
      out.push(block.text);
    }
  }
  return out.join("\n").trim();
}

export function isPlanText(text) {
  if (typeof text !== "string") return false;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!PLAN_START_RE.test(lines[i])) continue;
    const block = lines.slice(i, i + 1 + PLAN_LOOKAHEAD_LINES).join("\n");
    if (/预计/.test(block) && /后台/.test(block)) return true;
  }
  return false;
}
export function isProgressText(text) {
  return typeof text === "string" && PROGRESS_RE.test(text);
}

export function isSubstantiveText(text) {
  if (typeof text !== "string") return false;
  const plain = text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`]*`/g, " ").replace(/\s+/g, "");
  const meaningful = plain.replace(/[\p{P}\p{S}]/gu, "");
  return meaningful.length >= 8;
}

export function latestPreset(events, fallback) {
  if (Array.isArray(events)) {
    for (let i = events.length - 1; i >= 0; i--) {
      const event = events[i];
      if (event?.type === "agent-preset/selected") {
        const preset = event?.data?.agentPreset ?? event?.data?.preset;
        if (typeof preset === "string" && preset.length > 0) return preset;
      }
    }
  }
  return fallback;
}

function isErrorResult(event) {
  const data = event?.data;
  const message = data?.message;
  return Boolean(data?.error || message?.isError || message?.error);
}

function isGuardDenial(event) {
  try {
    const data = event?.data;
    const message = data?.message;
    const text = typeof message?.content === 'string' ? message.content : JSON.stringify(message?.content ?? data ?? '');
    return /PROCESS_GUARD_(?:PLAN_REQUIRED|PROGRESS_REQUIRED|STOP_AFTER_FAILURES|ERROR)/.test(text ?? '');
  } catch {
    return false;
  }
}

export function evaluateGuard(events, options = {}) {
  if (options.enabled === false) return undefined;
  if (!Array.isArray(events) || events.length === 0) return DENIALS.PLAN_REQUIRED;

  let start = events.findLastIndex(e => e?.type === "turn/start");
  if (start < 0) start = Math.max(0, events.findLastIndex(e => e?.type === "user/message"));

  const progressEvery = Number.isInteger(options.progressEvery) && options.progressEvery >= 0 ? options.progressEvery : 1;
  let sinceProgress = 0;
  let foundProgress = false;
  for (let i = events.length - 1; i >= start; i--) {
    if (events[i]?.type !== "assistant/message") continue;
    if (isSubstantiveText(extractAssistantText(events[i]))) { foundProgress = true; break; }
    sinceProgress++;
  }
  if (!foundProgress) return DENIALS.PLAN_REQUIRED;
  if (progressEvery > 0 && sinceProgress >= progressEvery) return DENIALS.PROGRESS_REQUIRED;

  const maxFailures = Number.isInteger(options.maxConsecutiveFailures) ? options.maxConsecutiveFailures : 3;
  if (maxFailures > 0) {
    let streak = 0;
    for (let i = events.length - 1; i >= start; i--) {
      const event = events[i];
      if (event?.type !== "tool/result") continue;
      if (isGuardDenial(event)) continue;
      if (isErrorResult(event)) streak += 1;
      else break;
    }
    if (streak >= maxFailures) return DENIALS.STOP_AFTER_FAILURES;
  }
  return undefined;
}
