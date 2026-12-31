import { buildProtocol, evaluateGuard, latestPreset } from "./lib/guard.js";

export const name = "process-guard";
export const inject = ["tools", "systemPrompt"];

export function apply(ctx, rawConfig = {}) {
  const config = {
    enabled: rawConfig?.enabled !== false,
    injectProtocol: rawConfig?.injectProtocol !== false,
    failOpenOnInternalError: rawConfig?.failOpenOnInternalError !== false,
    progressEvery: Number.isInteger(rawConfig?.progressEvery) && rawConfig.progressEvery >= 0 ? rawConfig.progressEvery : 0,
    debug: rawConfig?.debug === true,
    skipOrigins: Array.isArray(rawConfig?.skipOrigins) ? rawConfig.skipOrigins.filter((x) => typeof x === 'string') : [],
    skipPresets: Array.isArray(rawConfig?.skipPresets) ? rawConfig.skipPresets.filter((x) => typeof x === 'string') : ["deep-ptc", "ptc"],
    maxConsecutiveFailures: Number.isInteger(rawConfig?.maxConsecutiveFailures) ? rawConfig.maxConsecutiveFailures : 3,
  };
  ctx.effect(() => {
    const disposers = [];
    disposers.push(ctx.tools.guard((execution) => {
      try {
        if (!config.enabled) return undefined;
        if (!execution || execution.parent) return undefined;
        const session = execution.agent?.session;
        if (!session || typeof session.snapshotEvents !== "function") return undefined;
        const header = session.header;
        const origin = header?.origin;
        if (origin && config.skipOrigins.includes(origin)) return undefined;
        const events = session.snapshotEvents();
        const preset = latestPreset(events, header?.agentPreset);
        if (preset && config.skipPresets.includes(preset)) return undefined;
        const verdict = evaluateGuard(events, {
          enabled: config.enabled,
          maxConsecutiveFailures: config.maxConsecutiveFailures,
          progressEvery: config.progressEvery,
        });
        if (config.debug) {
          let turn = '?';
          for (let i = events.length - 1; i >= 0; i--) {
            if (events[i]?.type === 'turn/start') { turn = events[i]?.data?.turn ?? '?'; break; }
          }
          ctx.logger?.info?.('process-guard: session=%s origin=%s turn=%s tool=%s decision=%s', session.id ?? '?', origin ?? 'main', turn, execution.name, verdict ? String(verdict).split(':')[0] : 'allow');
        }
        return verdict;
      } catch (error) {
        ctx.logger?.warn?.("process-guard: evaluation failed: %s", error);
        if (config.failOpenOnInternalError) return undefined;
        return "PROCESS_GUARD_ERROR: " + String(error?.message || error);
      }
    }));
    if (config.injectProtocol) {
      try {
        const dispose = ctx.systemPrompt.section({
          name: "process-guard:protocol",
          order: 95,
          text: (context) => {
            const session = context?.session;
            const header = session?.header;
            const origin = header?.origin;
            if (origin && config.skipOrigins.includes(origin)) return "";
            let preset = header?.agentPreset;
            if (session && typeof session.snapshotEvents === "function") {
              try { preset = latestPreset(session.snapshotEvents(), preset); } catch {}
            }
            if (preset && config.skipPresets.includes(preset)) return "";
            return buildProtocol(config.progressEvery);
          },
        });
        if (typeof dispose === "function") disposers.push(dispose);
      } catch (error) {
        ctx.logger?.warn?.("process-guard: systemPrompt.section failed: %s", error);
      }
    }
    return () => {
      for (const dispose of disposers.reverse()) {
        try { if (typeof dispose === "function") dispose(); } catch {}
      }
    };
  });
}
