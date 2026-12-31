# @bmgn/dsh-process-guard

Host-only Cordis plugin: injects a short natural-language progress protocol (non-Deep PTC presets) and enforces visible progress at the monotonic `ctx.tools.guard()` layer.

- Output style is Deep-PTC-like natural prose: no fixed prefixes/labels (`施工单`, `步骤 x/y`, `进展:` are not required).
- First tool call of a turn requires a substantive visible message (at least 8 non-punctuation/non-space characters, excluding fenced/inline code).
- By default (`progressEvery: 0`), after the initial visible message no periodic progress message is required (avoids recurring hard-block retries; the initial visible message + stop-after-failures guard remain). Set `progressEvery: 5` to require a substantive progress message at most once every 5 assistant steps, or `1` for every-step strictness. Keep progress and the corresponding tool call in the same assistant reply, and batch independent steps into one `run_code` where possible.
- After 3 consecutive real `tool/result` errors in one turn (PROCESS_GUARD_* denials do not count), the next tool call is blocked with a stop-and-report message.
- Sub-calls (`execution.parent` present) and agent-less executions are not blocked.
- Deep PTC is excluded by default: the current preset is read from the latest `agent-preset/selected` session event (falling back to `session.header.agentPreset`; headers can remain `standard` when switched to deep-ptc). Sessions whose current preset is `deep-ptc` (or compat `ptc`) get neither guard nor protocol section; other presets remain enforced. Override with `skipPresets: []` to enforce Deep PTC too.
- Config: `enabled` (default true), `injectProtocol` (default true), `failOpenOnInternalError` (default true: log a warning and allow if the guard itself throws; false returns `PROCESS_GUARD_ERROR`), `progressEvery` (default 0 = no periodic progress requirement after the initial visible message; 5 = every 5 steps; 1 = every step), `maxConsecutiveFailures` (default 3; 0 disables), `skipPresets` (default ["deep-ptc","ptc"]), `skipOrigins` (default []), `debug` (default false: log session/origin/turn/tool/decision, never message content).

## Install

将本目录作为 DSH desktop profile 的本地依赖（`link:` 或 `file:`），把 `@bmgn/dsh-process-guard` 加入 `dsh.profile.bundles`，重新安装 profile 依赖并重启 DSH。

Test: `node tests/guard.test.mjs && node tests/apply-harness.mjs && node tests/p011-regression.test.mjs && node tests/p012-compact.test.mjs && node tests/p013-skip-presets.test.mjs && node tests/p014-preset-events.test.mjs && node tests/p015-natural-style.test.mjs`; benchmark: `node tests/bench.mjs`.
