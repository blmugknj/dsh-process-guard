import { performance } from "node:perf_hooks";
import { evaluateGuard } from "../lib/guard.js";
const ev = (type, data = {}) => ({ type, data });
const assistant = (text) => ev("assistant/message", { message: { role: "assistant", content: [{ type: "text", text }] } });
const progress = "步骤 1/3：已读 → 下一步";
const plan = "施工单：做什么=bench；预计=1分钟；后台=否";
for (const events of [100, 1000, 10000, 50000]) {
  const list = [ev("turn/start"), assistant(plan)];
  for (let i = 1; i < events; i++) list.push(i % 2 ? ev("tool/result", { message: { isError: false } }) : assistant(progress));
  list.push(assistant(progress));
  const times = [];
  for (let r = 0; r < 10; r++) { const t = performance.now(); evaluateGuard(list); times.push(performance.now() - t); }
  times.sort((a, b) => a - b);
  console.log("events=" + events + " median_ms=" + times[5].toFixed(3) + " max_ms=" + times[9].toFixed(3));
}
