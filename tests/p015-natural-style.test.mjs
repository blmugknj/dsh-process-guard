import assert from "node:assert/strict";
import { buildProtocol, isSubstantiveText, evaluateGuard, DENIALS, DEFAULT_PROGRESS_EVERY } from "../lib/guard.js";

assert.equal(DEFAULT_PROGRESS_EVERY, 0);
assert.equal(isSubstantiveText("已检查配置和测试，下一步更新文档。"), true);
assert.equal(isSubstantiveText("读完上一轮结果，接下来核对依赖"), true);
assert.equal(isSubstantiveText("直接干"), false);
assert.equal(isSubstantiveText("好的。"), false);
assert.equal(isSubstantiveText("收到"), false);
assert.equal(isSubstantiveText("```js\nconst x = 1;\n```"), false);

const proto = buildProtocol();
assert.equal(proto.includes("施工单"), false);
assert.equal(proto.includes("步骤 x/y"), false);
assert.equal(proto.includes("进展："), false);
assert.match(proto, /自然的短句或要点/);
assert.match(proto, /首次调用工具前/);
assert.doesNotMatch(proto, /没有可见进度说明的工具调用会被拒绝/);
assert.match(proto, /不再强制逐次播报/);
assert.match(buildProtocol(1), /每次调用工具前，先用一两句自然语言/);
assert.match(buildProtocol(0), /不再强制逐次播报/);
assert.equal(DENIALS.PLAN_REQUIRED.includes("施工单"), false);
assert.equal(DENIALS.PROGRESS_REQUIRED.includes("步骤 x/y"), false);

const ev = (type, data = {}) => ({ type, data });
const assistant = (text) => ev("assistant/message", { message: { role: "assistant", content: [{ type: "text", text }] } });
const tr = () => ev("tool/result", { message: { role: "tool", isError: false } });
const naturalPlan = "我先核对配置和测试，再更新文档。";
assert.equal(evaluateGuard([assistant(naturalPlan), ev("user/message"), assistant("好的")], { progressEvery: 0 }), DENIALS.PLAN_REQUIRED);
assert.equal(evaluateGuard([ev("turn/start"), assistant(naturalPlan), ev("user/message"), assistant("好的")], { progressEvery: 0 }), undefined);
assert.equal(evaluateGuard([assistant(naturalPlan), tr(), assistant(""), assistant(naturalPlan), assistant("")], { progressEvery: 2 }), undefined);
assert.equal(evaluateGuard([ev("turn/start"), assistant(naturalPlan)], { progressEvery: 5 }), undefined);
assert.equal(evaluateGuard([ev("turn/start"), assistant(naturalPlan), tr(), assistant("配置已经核对完了，下一步修改文档。")], { progressEvery: 1 }), undefined);
assert.equal(evaluateGuard([ev("turn/start"), assistant(naturalPlan), tr(), assistant("好的。")], { progressEvery: 1 }), DENIALS.PROGRESS_REQUIRED);
assert.equal(evaluateGuard([ev("turn/start"), assistant("开始")], { progressEvery: 5 }), DENIALS.PLAN_REQUIRED);
console.log("process-guard 0.1.5 natural style tests: PASS (natural prose accepted, labels not required, short/empty rejected)");
