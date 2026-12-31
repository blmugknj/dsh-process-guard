import assert from "node:assert/strict";
import { apply } from "../index.js";
import { DENIALS, PROTOCOL, buildProtocol } from "../lib/guard.js";

function makeCtx() {
  const state = { guard: null, section: null };
  const ctx = {
    effect(fn) { fn(); },
    tools: { guard(fn) { state.guard = fn; return () => { state.guard = null; }; } },
    systemPrompt: { section(opts) { state.section = opts; return () => { state.section = null; }; } },
    logger: { warn() {} },
  };
  return { ctx, state };
}
const ev = (type, data = {}) => ({ type, data });
const assistant = (text) => ev("assistant/message", { message: { role: "assistant", content: [{ type: "text", text }] } });
const toolResult = (isError) => ev("tool/result", { message: { role: "tool", isError }, error: isError ? { code: "X" } : undefined });
const plan = "施工单：做什么=测试；预计=1分钟；后台=否";
const progress = "步骤 1/2：已读 → 下一步";
function exec(events, extra = {}) { return { name: "read", arguments: {}, parent: undefined, agent: { session: { snapshotEvents: () => events } }, ...extra }; }

const { ctx, state } = makeCtx();
apply(ctx, { progressEvery: 1 });
assert.equal(state.section.name, "process-guard:protocol");
assert.equal(state.section.order, 95);
assert.equal(typeof state.section.text, "function");
assert.equal(state.section.text({ session: { header: { agentPreset: "standard" } } }), buildProtocol(1));
assert.equal(typeof state.guard, "function");
assert.match(state.guard(exec([ev("turn/start")])), /^PROCESS_GUARD_PLAN_REQUIRED/);
assert.match(state.guard(exec([ev("turn/start"), assistant("直接干")])), /^PROCESS_GUARD_PLAN_REQUIRED/);
assert.equal(state.guard(exec([ev("turn/start"), assistant(plan)])), undefined);
assert.match(state.guard(exec([ev("turn/start"), assistant(plan), toolResult(false), assistant("没有进度")])), /^PROCESS_GUARD_PROGRESS_REQUIRED/);
assert.equal(state.guard(exec([ev("turn/start"), assistant(plan), toolResult(false), assistant(progress)])), undefined);
assert.match(state.guard(exec([ev("turn/start"), assistant(plan), toolResult(true), toolResult(true), toolResult(true), assistant(progress)])), /^PROCESS_GUARD_STOP_AFTER_FAILURES/);
assert.equal(state.guard(exec([ev("turn/start"), assistant("直接干")], { parent: { id: "p" } })), undefined);
assert.equal(state.guard({ name: "read", arguments: {} }), undefined);

const off = makeCtx();
apply(off.ctx, { injectProtocol: false });
assert.equal(off.state.section, null);
assert.match(off.state.guard(exec([ev("turn/start")])), /^PROCESS_GUARD_PLAN_REQUIRED/);
const disabled = makeCtx();
apply(disabled.ctx, { enabled: false });
assert.equal(disabled.state.guard(exec([ev("turn/start")])), undefined);
// fail-open on internal errors (default) and optional fail-closed
let warnings = 0;
const boomCtx = makeCtx();
boomCtx.ctx.logger.warn = () => { warnings += 1; };
apply(boomCtx.ctx, {});
const boomExec = { name: "read", arguments: {}, parent: undefined, agent: { session: { snapshotEvents() { throw new Error("boom"); } } } };
assert.equal(boomCtx.state.guard(boomExec), undefined);
assert.equal(warnings, 1);
const closedCtx = makeCtx();
apply(closedCtx.ctx, { failOpenOnInternalError: false });
assert.match(closedCtx.state.guard(boomExec), /^PROCESS_GUARD_ERROR:/);
console.log("process-guard apply harness: PASS (18 assertions)");
