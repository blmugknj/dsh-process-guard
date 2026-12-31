import assert from "node:assert/strict";
import { apply } from "../index.js";
import { buildProtocol, DENIALS } from "../lib/guard.js";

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
const ev = (type, data = {}) => ({ type, data });
const assistant = (text) => ev("assistant/message", { message: { role: "assistant", content: [{ type: "text", text }] } });
const plan = "施工单：做什么=测试；预计=1分钟；后台=否";
function exec(events, header) { return { name: "run_code", arguments: {}, parent: undefined, agent: { session: { id: "s", header, snapshotEvents: () => events } } }; }
function assemble(header) { return { session: { header } }; }
assert.equal(typeof buildProtocol, "function");
// default skipPresets = [deep-ptc, ptc]: guard allows unplanned tool calls in Deep PTC sessions
const a = makeCtx();
apply(a.ctx, {});
assert.equal(typeof a.state.section.text, "function");
assert.equal(a.state.section.text(assemble({ agentPreset: "deep-ptc" })), "");
assert.equal(a.state.section.text(assemble({ agentPreset: "ptc" })), "");
assert.equal(a.state.section.text(assemble({ agentPreset: "standard" })), buildProtocol(0));
assert.equal(a.state.section.text(assemble({})), buildProtocol(0));
assert.equal(a.state.guard(exec([ev("turn/start"), assistant("直接干")], { agentPreset: "deep-ptc" })), undefined);
assert.equal(a.state.guard(exec([ev("turn/start"), assistant("直接干")], { agentPreset: "ptc" })), undefined);
assert.match(a.state.guard(exec([ev("turn/start"), assistant("直接干")], { agentPreset: "standard" })), /^PROCESS_GUARD_PLAN_REQUIRED/);
assert.match(a.state.guard(exec([ev("turn/start"), assistant("直接干")], {})), /^PROCESS_GUARD_PLAN_REQUIRED/);
// Deep PTC with a valid plan still passes (skip is silent)
assert.equal(a.state.guard(exec([ev("turn/start"), assistant(plan)], { agentPreset: "deep-ptc" })), undefined);
// explicit override: skipPresets: [] keeps enforcing Deep PTC
const b = makeCtx();
apply(b.ctx, { skipPresets: [] });
assert.match(b.state.guard(exec([ev("turn/start"), assistant("直接干")], { agentPreset: "deep-ptc" })), /^PROCESS_GUARD_PLAN_REQUIRED/);
assert.equal(b.state.section.text(assemble({ agentPreset: "deep-ptc" })), buildProtocol(0));
// skipOrigins still independently suppresses both guard and protocol
const c = makeCtx();
apply(c.ctx, { skipOrigins: ["subagent"] });
assert.equal(c.state.section.text(assemble({ origin: "subagent", agentPreset: "standard" })), "");
assert.equal(c.state.guard(exec([ev("turn/start"), assistant("直接干")], { origin: "subagent", agentPreset: "standard" })), undefined);
assert.match(c.state.guard(exec([ev("turn/start"), assistant("直接干")], { origin: "main", agentPreset: "standard" })), /^PROCESS_GUARD_PLAN_REQUIRED/);
console.log("process-guard 0.1.3 skipPresets tests: PASS (default deep-ptc/ptc skipped, other presets enforced, overrides work)");
