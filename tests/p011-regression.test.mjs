import assert from "node:assert/strict";
import { evaluateGuard, isProgressText, DENIALS } from "../lib/guard.js";
import { apply } from "../index.js";

// P0: accepted progress variants (including the real-session "（续）" suffix)
for (const text of [
  "步骤 3/5（续）：已读配置 → 下一步修改",
  "步骤 3/5(续): read -> next",
  "步骤 3：已读 → 下一步",
  "第 3 步：已读 → 下一步",
  "Step 1/3: read -> next",
  "进展：已读完，下一步测试",
  "进度：50%",
]) assert.equal(isProgressText(text), true, "should accept: " + text);
assert.equal(isProgressText("步骤 3/5："), false);

const ev = (type, data = {}) => ({ type, data });
const assistant = (text) => ev("assistant/message", { message: { role: "assistant", content: [{ type: "text", text }] } });
const plan = "施工单：做什么=测试；预计=1分钟；后台=否";
const tr = ev("tool/result", { message: { role: "tool", isError: false } });
assert.equal(evaluateGuard([ev("turn/start"), assistant(plan), tr, assistant("步骤 3/5（续）：已读 → 下一步")]), undefined);
assert.equal(evaluateGuard([ev("turn/start"), assistant(plan), tr, assistant("只有工具调用")]), DENIALS.PROGRESS_REQUIRED);

function makeCtx() {
  const state = { guard: null, section: null, logs: [] };
  const ctx = {
    effect(fn) { fn(); },
    tools: { guard(fn) { state.guard = fn; return () => {}; } },
    systemPrompt: { section(opts) { state.section = opts; return () => {}; } },
    logger: { warn() {}, info(fmt, ...args) { state.logs.push(String(fmt).replace(/%s/g, () => String(args.shift()))); } },
  };
  return { ctx, state };
}
const exec = (events, opts = {}) => ({ name: "read", arguments: {}, agent: { session: { id: opts.id ?? "s1", header: { origin: opts.origin }, snapshotEvents: () => events } } });

// P1: skipOrigins (default unchanged, opt-in subagent/side skip)
const a = makeCtx();
apply(a.ctx, { skipOrigins: ["subagent", "side"] });
assert.equal(a.state.guard(exec([ev("turn/start"), assistant("no plan")], { origin: "subagent" })), undefined);
assert.equal(a.state.guard(exec([ev("turn/start"), assistant("no plan")], { origin: "side" })), undefined);
assert.match(a.state.guard(exec([ev("turn/start"), assistant("no plan")], { origin: "main" })), /^PROCESS_GUARD_PLAN_REQUIRED/);
const b = makeCtx();
apply(b.ctx, {});
assert.match(b.state.guard(exec([ev("turn/start"), assistant("no plan")], { origin: "subagent" })), /^PROCESS_GUARD_PLAN_REQUIRED/);

// P1: debug logs reasons without message content
const c = makeCtx();
apply(c.ctx, { debug: true });
assert.equal(c.state.guard(exec([ev("turn/start", { turn: 2 }), assistant(plan)], { id: "abc" })), undefined);
assert.match(c.state.guard(exec([ev("turn/start", { turn: 2 }), assistant("no plan")], { id: "abc" })), /^PROCESS_GUARD_PLAN_REQUIRED/);
const logs = c.state.logs.join("\n");
assert.match(logs, /session=abc/);
assert.match(logs, /tool=read/);
assert.match(logs, /decision=allow/);
assert.match(logs, /decision=PROCESS_GUARD_PLAN_REQUIRED/);
assert.equal(logs.includes("no plan"), false);
console.log("process-guard 0.1.1 regression: PASS (P0 formats + P1 skipOrigins/debug)");
