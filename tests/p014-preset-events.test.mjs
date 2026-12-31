import assert from "node:assert/strict";
import { apply } from "../index.js";
import { buildProtocol, latestPreset, DENIALS } from "../lib/guard.js";

const ev = (type, data = {}) => ({ type, data });
const selected = (agentPreset) => ev("agent-preset/selected", { agentPreset });
assert.equal(latestPreset([selected("deep-ptc"), selected("standard"), selected("deep-ptc")], "standard"), "deep-ptc");
assert.equal(latestPreset([selected("standard")], "deep-ptc"), "standard");
assert.equal(latestPreset([], "standard"), "standard");
assert.equal(latestPreset(undefined, "standard"), "standard");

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
function session(events, header = { agentPreset: "standard" }) { return { id: "s", header, snapshotEvents: () => events }; }
function exec(s) { return { name: "run_code", arguments: {}, parent: undefined, agent: { session: s } }; }
const a = makeCtx();
apply(a.ctx, {});
// Header says standard (created there), but later event selected deep-ptc (actual current preset) -> skip
const deepEvents = [ev("turn/start"), selected("deep-ptc"), { type: "assistant/message", data: { message: { role: "assistant", content: [{ type: "text", text: "直接干" }] } } }];
const sDeep = session(deepEvents);
assert.equal(a.state.section.text({ session: sDeep }), "");
assert.equal(a.state.guard(exec(sDeep)), undefined);
// Last selected event wins: standard after deep-ptc -> enforce and show protocol
const backEvents = [ev("turn/start"), selected("deep-ptc"), selected("standard"), { type: "assistant/message", data: { message: { role: "assistant", content: [{ type: "text", text: "直接干" }] } } }];
const sStd = session(backEvents);
assert.equal(a.state.section.text({ session: sStd }), buildProtocol(0));
assert.match(a.state.guard(exec(sStd)), /^PROCESS_GUARD_PLAN_REQUIRED/);
// Fallback header when no selection events
const sHeader = session([ev("turn/start"), { type: "assistant/message", data: { message: { role: "assistant", content: [{ type: "text", text: "直接干" }] } } }], { agentPreset: "deep-ptc" });
assert.equal(a.state.section.text({ session: sHeader }), "");
assert.equal(a.state.guard(exec(sHeader)), undefined);
console.log("process-guard 0.1.4 preset-event tests: PASS (latest agent-preset/selected overrides stale header)");
