import assert from "node:assert/strict";
import { apply } from "../index.js";
import { buildProtocol, evaluateGuard, DENIALS, DEFAULT_PROGRESS_EVERY } from "../lib/guard.js";

assert.equal(DEFAULT_PROGRESS_EVERY, 0);
assert.match(buildProtocol(), /不再强制逐次播报/);
assert.match(buildProtocol(1), /每次调用工具前，先用一两句自然语言/);
assert.match(buildProtocol(0), /不再强制逐次播报/);
assert.match(buildProtocol(), /写在同一个回复里/);
assert.match(buildProtocol(), /合并进同一次 run_code/);

const ev = (type, data = {}) => ({ type, data });
const assistant = (text) => ev("assistant/message", { message: { role: "assistant", content: [{ type: "text", text }] } });
const plan = "施工单：做什么=compact 测试；预计=1分钟；后台=否";
const progress = "步骤 1/5：已读 → 下一步";
const tr = () => ev("tool/result", { message: { role: "tool", isError: false } });
function withSteps(n, finalText = "继续执行") {
  const out = [ev("turn/start", { turn: 1 }), assistant(plan)];
  for (let i = 1; i <= n; i++) out.push(tr(), assistant(i === n ? finalText : "继续执行"));
  return out;
}
// default compact semantics for evaluateGuard when progressEvery:5
assert.equal(evaluateGuard(withSteps(4), { progressEvery: 5 }), undefined);
assert.equal(evaluateGuard(withSteps(5), { progressEvery: 5 }), DENIALS.PROGRESS_REQUIRED);
assert.equal(evaluateGuard(withSteps(5), { progressEvery: 0 }), undefined);
assert.equal(evaluateGuard(withSteps(1), { progressEvery: 1 }), DENIALS.PROGRESS_REQUIRED);
assert.equal(evaluateGuard(withSteps(4).concat([tr(), assistant(progress)]), { progressEvery: 5 }), undefined);

function makeCtx() {
  const state = { guard: null, section: null };
  const ctx = {
    effect(fn) { fn(); },
    tools: { guard(fn) { state.guard = fn; return () => {}; } },
    systemPrompt: { section(opts) { state.section = opts; return () => {}; } },
    logger: { warn() {}, info() {} },
  };
  return { ctx, state };
}
const exec = (events) => ({ name: "run_code", arguments: {}, parent: undefined, agent: { session: { snapshotEvents: () => events } } });
// index default is 5: one follow-up tool message without progress is allowed; protocol text matches 5
const a = makeCtx();
apply(a.ctx, {});
assert.match(a.state.section.text({ session: { header: { agentPreset: "standard" } } }), /不再强制逐次播报/);
assert.equal(a.state.guard(exec(withSteps(1))), undefined);
assert.equal(a.state.guard(exec(withSteps(10))), undefined);
// explicit strict mode remains available
const b = makeCtx();
apply(b.ctx, { progressEvery: 1 });
assert.match(b.state.section.text({ session: { header: { agentPreset: "standard" } } }), /每次调用工具前，先用一两句自然语言/);
assert.equal(b.state.guard(exec(withSteps(1))), DENIALS.PROGRESS_REQUIRED);
// 0 disables progress requirement, keeps plan and stop-after-failures
const c = makeCtx();
apply(c.ctx, { progressEvery: 0 });
assert.match(c.state.section.text({ session: { header: { agentPreset: "standard" } } }), /不再强制逐次播报/);
assert.equal(c.state.guard(exec(withSteps(10))), undefined);
assert.match(c.state.guard(exec([ev("turn/start"), assistant("没有施工单")])), /^PROCESS_GUARD_PLAN_REQUIRED/);
console.log("process-guard 0.1.2 compact tests: PASS (progressEvery default 0 / opt-in 5 / 1)");
