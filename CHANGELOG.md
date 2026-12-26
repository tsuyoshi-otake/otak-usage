# Change Log

All notable changes to the "otak-usage" extension will be documented in this file.

## [1.26.28] - 2026-12-26

### Fixed

- Refresh Usage now rebuilds only the selected log directories. Switching directories keeps Claude settings backups, Codex managed settings, and pending usage updates separate. (#89)
- Invalid token counts are skipped without losing neighboring records. Unusual model names no longer interrupt cost calculations or disrupt the tooltip.
- Codex keeps the latest banked reset count, including zero, when an older rollout is read again. Idle sessions trigger fewer directory scans.
- Overlapping updates now share a single snapshot writer. An idle window that takes over scanning preserves the previous checkpoint for the next window.

## [1.26.27] - 2026-12-22

### Fixed

- Fixed inflated Codex cost estimates when a rate-limit update repeats the last token usage, a session replays older records, or a rollout is copied or moved. Separate requests with the same token counts still count when cumulative usage advances. (#77)
- Recalculate a shortened or replaced Codex or Claude transcript from its current contents. This update rebuilds the usage cache once from local logs to correct existing estimates. (#77)

## [1.26.26] - 2026-12-22

### Added

- Claude Opus 5.6 and Claude Sonnet 5.6 pricing (`claude-opus-5-6`, `claude-sonnet-5-6`): Opus $4 input / $20 output / $5 five-minute cache write / $8 one-hour cache write / $0.20 cache read and Sonnet $2 / $10 / $2.50 / $4 / $0.10 per million tokens, plus Opus 5.6 fast-mode rates ($8 / $40, cache multipliers stacked on the fast input price). Previously they matched the older `claude-opus-5` and `claude-sonnet-5` prefixes, which overstated Opus 5.6 at $5 / $25 with $0.50 cache reads and doubled the Sonnet 5.6 cache-read rate. No re-scan is needed because costs are computed at summary time. (#87)

## [1.26.25] - 2026-12-14

### Added

- GPT-6.3 Astra API-equivalent pricing (`gpt-6.3-astra`): $8 input / $0.40 cached input / $40 output per million tokens, with 2x input/cache and 1.5x output above 272K input tokens. Previously the model matched no entry and its usage showed no cost. Existing logs are re-ingested once to classify long-context usage. (#85)

## [1.26.24] - 2026-11-18

### Added

- GPT-6.2 Astra and GPT-6.2 Sol API-equivalent pricing (`gpt-6.2-astra`, `gpt-6.2-sol`): Astra $8 input / $0.40 cached input / $40 output and Sol $2 / $0.10 / $10 per million tokens, with 2x input/cache and 1.5x output above 272K input tokens. Previously neither id matched any pricing entry, so their Codex usage was shown as `n/a` and counted as $0. Existing logs are re-ingested once to classify long-context usage. Ultrafast and Fast-mode rates are not modeled. (#83)

## [1.26.23] - 2026-11-10

### Added

- Claude Fable 5.2 and Claude Mythos 5.2 pricing (`claude-fable-5-2`, `claude-mythos-5-2`): $8 input / $40 output / $10 five-minute cache write / $16 one-hour cache write / $0.20 cache read per million tokens, plus their fast-mode rates ($16 / $80, cache multipliers stacked on the fast input price). Previously Fable 5.2 matched the older `claude-fable-5` prefix and was overstated at $10 / $50 with $1.00 cache reads. Dated IDs resolve to the same entries, Fable 5.2 appears ahead of Fable 5.1 in model breakdowns, and no re-scan is needed because costs are computed at summary time. (#80)

## [1.26.22] - 2026-11-08

### Fixed

- Claude Sonnet 5.5 cache reads are now priced at the published $0.10 per million tokens (0.05x input) instead of $0.20, which had overstated that model's cost. Added Claude Mythos 5.1 with its published 0.025x cache-hit rate ($0.25) so it no longer falls back to Mythos 5's $1.00. Costs are computed at summary time, so no re-scan is needed. (#78)

## [1.26.21] - 2026-10-27

### Changed

- Increase the Claude Code Optimized default context window from 320k to 400k, with compaction at 340k (85%). Migrate previous shipped defaults once while preserving custom settings, their inherited values, and opt-outs. Codex stays at 320k / 272k.

## [1.26.20] - 2026-10-27

### Added

- GPT-6.1 Terra API-equivalent pricing: $1 input / $0.05 cached input / $5 output per million tokens, with 2x input/cache and 1.5x output above 272K input tokens. Existing logs are re-ingested once to classify long-context usage. (#76)

### Changed

- Force a one-time migration of saved Codex model defaults and explicit profile overrides to `gpt-6.1-terra` with `medium` reasoning effort, including installations already migrated to Luna and those with context optimization off. Preserve unrelated settings and later user choices; retry failed writes without marking migration complete. (#76)

## [1.26.19] - 2026-10-23

### Fixed

- Stop enabling experimental Codex context management, which caused some CLI versions to reject config.toml with "invalid type: map, expected a boolean". Automatically remove the legacy experimental flag and empty context-management containers on startup and Optimize changes, even when optimization is off. Keep unrelated settings and the numeric context-window/compaction controls. (#75)

## [1.26.18] - 2026-10-15

### Changed

- Both providers now default to a 320k context window with an 85% compaction target (272k tokens). Existing installations migrate once through otak-usage, including the previous Codex 272k / 231.2k and Claude 250k / 85% defaults. Custom pairs and their inherited unset values are preserved; providers opted out of optimization stay off. Optimize resolves bundled defaults immediately after an in-place update. (#74)

## [1.26.17] - 2026-10-14

### Fixed

- Claude Sonnet 5 is costed at $2 input / $10 output per million tokens (cache writes $2.50 / $4, cache reads $0.20) on every day again. The $3 / $15 increase scheduled for 2026-09-01 was withdrawn by Anthropic on 2026-08-10, so usage from September onward had been overstated by 1.5x. (#72)

## [1.26.16] - 2026-10-12

### Added

- Added Claude Haiku 5.5 API-equivalent pricing: $0.10 input, $0.01 cache reads, $0.125 / $0.20 cache writes (5-minute / 1-hour), and $0.50 output per million tokens. Requests whose prompt (input + cache reads + cache writes) exceeds 100K tokens bill every dimension at the published 5x rates ($0.50 / $0.05 / $0.625 / $1 / $2.50). Existing usage history is re-ingested once so earlier Haiku 5.5 requests are classified. (#71)

## [1.26.15] - 2026-10-05

### Added

- Added `otakUsage.disableFastModeOnStartup`, enabled by default, to migrate existing Claude Code and Codex CLI fast-mode defaults to standard mode at startup or leader acquisition while preserving unrelated configuration. The setting can be disabled to opt out. (#70)

## [1.26.14] - 2026-09-30

### Added

- Added GPT-6.1 Sol API-equivalent pricing: $2 input, $0.10 cached input, and $10 output per million tokens, with published long-context rates above 272K input tokens.
- Added Claude Sonnet 5.5 API-equivalent pricing: $2 input, $0.20 cache reads, $2.50/ $4 cache writes (5-minute / 1-hour), and $10 output per million tokens.

## [1.26.13] - 2026-09-25

### Fixed

- Retry the Codex 180k / 150k to 272k / 231.2k default migration for installations that already recorded the previous migration generation before the old pair was restored. The new generation runs once; later explicit 180k choices remain intact. (#69)

## [1.26.12] - 2026-09-25

### Fixed

- Codex Optimize now waits for the context-default migration before opening its picker and uses the extension's current defaults for unset settings even when VS Code still has the previous manifest defaults cached during an in-place update. Explicitly configured values retain their scope precedence. (#69)

## [1.26.11] - 2026-09-25

### Changed

- Codex context optimization now defaults to a 272k configured window and starts its context transition at 231.2k (85%). The 180k / 150k preset remains available. Upgrades migrate the previously shipped 180k / 150k default while preserving other chosen pairs and half-customized values; installations that skipped the 180k release retain their older inherited values. (#69)

## [1.26.10] - 2026-09-23

### Added

- Added GPT-6 Sol and Luna pricing, including their published 272K long-context rates, and Claude Opus 5.5 standard and fast-mode pricing.
- On the first leader sync, migrate an unset Codex model or the previous `gpt-6-sol` default to `gpt-6-luna` once. Explicitly configured models remain unchanged.

### Fixed

- Claude's status-bar percentage now uses its all-models 7d window, matching Codex's provider-wide weekly comparison. The model-scoped Fable cap remains available separately in the tooltip and limit alerts.

## [1.26.9] - 2026-09-08

### Fixed

- Codex context-default migration now also recognizes the previous 250k / 212.5k pair in `config.toml` when the extension-managed experimental context flag is enabled. That applied legacy configuration is force-migrated to the current 180k / 150k defaults even when its VS Code setting values alone look customized; other TOML pairs and disabled or missing experimental flags remain untouched. (#67)

## [1.26.8] - 2026-09-08

### Changed

- Codex context optimization now defaults to a 180k configured window with the context transition starting at 150k. Supported Codex setups can carry long-running work into fresh windows through experimental notes/history context management, while the 180k working set preserves useful prompt-cache continuity and room for substantial coding turns. Claude remains independently tuned at 250k / 85%, the 272k Codex preset remains available, and upgrades migrate the former 250k / 212.5k Codex default without changing user-selected pairs. (#66)

## [1.26.7] - 2026-09-08

### Added

- Claude subscription limits can now read the OAuth login from the macOS Keychain using Claude Code's service and account convention, including custom configuration directories. Credential lookup is bounded, access denial suppresses repeated prompts until an explicit refresh, and the tooltip explains missing, expired, malformed, denied, or unavailable credentials. (#64)

### Fixed

- Codex optimization now edits `config.toml` through a TOML parser, preserving quoted and dotted keys, inline tables, multiline strings, comments, and unrelated values. Unreadable or malformed files are no longer replaced. (#58)
- A failed or interrupted log read now rolls back usage totals together with file offsets and deduplication state, so the next scan cannot double-count partially processed Claude or Codex records. (#59)
- Codex limit windows and banked reset counts now expire independently, and snapshots are selected by their embedded event time within a bounded recent-file search instead of by file modification time alone. (#60, #61)
- Manual refresh waits for an active scan, coalesces repeated requests, and completes only after the replacement scan reaches its terminal state. (#62)
- Provider polling persists cooldowns across VS Code window leadership changes, honors `Retry-After`, coalesces concurrent requests, and applies bounded exponential backoff with jitter. (#63)

## [1.26.6] - 2026-09-05

### Added

- Codex context optimization now also pins Astra's experimental context management in `config.toml` as `[features.context_management] experimental_mode = true`. The same Optimize toggle still owns the window keys; turning it off removes the flag as well.

## [1.26.5] - 2026-09-05

### Added

- Claude rate limits now include the model-scoped weekly Fable window from the same `/api/oauth/usage` payload the 5-hour and all-models bars already use. The tooltip and copied summary list it as `7d Fable`, limit alerts fire for it on its own, and the status-bar percentage follows whichever weekly window is more used.
- Codex limits now show the banked rate-limit reset count from ChatGPT's `/wham/usage` endpoint (the same source as Codex `/usage`). The tooltip and copied summary list it as `Banked resets · N`. Tokens are not refreshed or redeemed.
- The tooltip Limits heading (and Codex banked-reset row) opens the official usage page in the browser. Status-bar hovers cannot follow a bare `https://` URL, so the link goes through `vscode.open`.

## [1.26.4] - 2026-09-05

### Fixed

- Managed Claude/Codex config and hooks files are now replaced with a sibling temp file plus rename, so another window cannot read a half-written `settings.json`, `config.toml`, or `hooks.json`. Automatic optimize and hook sync refuse the write after the lease fence is lost; an explicit Optimize still works from any window. (#47, #49, #52)
- Codex listing walks older `sessions/YYYY/MM` folders and keeps a rollout whose mtime moved this month, so a session that started two or more months ago is still counted. Claude usage lines without `message.id` / `requestId` get a timestamp-and-token fallback key so they are counted once on replay instead of being dropped or double-counted. (#48, #53)
- Codex rate-limit snapshots older than six hours are treated as unknown rather than shown as a live remaining percentage. README now states local-calendar days, that freshness bound, and that opt-in OTLP payloads omit session identifiers. (#50, #54)

### Changed

- Pull requests and pushes to `main` now run lint and `xvfb-run npm test` in addition to the existing security scan. (#51, #55)
- The fenced-cache identity test now uses `emptyCache()` so it tracks `CACHE_VERSION` (v8 after the accounting walk / anon-key bump) instead of a hardcoded v7.

## [1.26.3] - 2026-09-05

### Added

- Added explicit GPT-6 Astra pricing for the Codex / OpenAI model ID `gpt-6-astra`: $10 input / $1 cached input / $50 output per million tokens, with the published 272K long-context multipliers (2x input and cache, 1.5x output). Dated `gpt-6-astra-*` snapshots resolve to the same entry. Official docs list no unsuffixed `gpt-6` alias, so that id stays unknown. (#56)

## [1.26.2] - 2026-09-02

### Fixed

- Added explicit Claude Fable 5.1 pricing for the `claude-fable-5-1` model ID: $10 input / $50 output / $12.50 five-minute cache write / $20 one-hour cache write / $0.25 cache read per million tokens. Previously it matched the older `claude-fable-5` prefix and overestimated cache reads at $1.00 per million tokens. Dated or suffixed IDs resolve to the same entry, and Fable 5.1 appears ahead of Fable 5 in model breakdowns. (#45)
- Excluded local `.claude/` workspace state from VSIX packages, matching the existing `.codex/` exclusion.

## [1.26.1] - 2026-08-23

### Fixed

- The 2026-08-21 GPT-5.6 Sol price cut is now applied: from that day on, Sol and the unsuffixed `gpt-5.6` alias bill at $4.00 input / $0.40 cached input / $20.00 output per million tokens (was $5.00 / $0.50 / $30.00). Days before 2026-08-21 keep the launch prices, so history is not repriced. The long-context multipliers above 272K input tokens are unchanged, which puts a long-context request at $8.00 / $0.80 / $30.00. Terra and Luna keep the prices their 2026-07-30 cut set. (#5)

## [1.26.0] - 2026-08-19

### Changed

- **Both providers now share a 250k context window and compact at 85% of it — 212.5k tokens**, up from 1.23.0's 240k / 90% / 216k. The working window grows by 10k, compaction starts 3.5k earlier, and the summary gets 37.5k instead of 24k. Claude and Codex still move together, so a session behaves the same whichever CLI it runs on. (#44)
- 212.5k remains **above the 200k input tokens at which Anthropic charges the long-context rate**, the same trade 1.23.0 made — the wider working window is taken in exchange. Set `otakUsage.claudeAutoCompactPercent` to 80 (or the window to 230k at 85%) to go back to compacting on standard pricing. The 250k window is still below OpenAI's 272k threshold, so the Codex side is unaffected. (#44)
- The 85% ratio applies to every Codex preset and to the Custom flow's suggested limit: the **272k** preset now pairs with 231.2k instead of 244.8k, and the Optimize picker lists **250k** where it listed 240k. Claude's preset is now **250k / 85%**. (#44)
- **Both providers now migrate on upgrade**, where earlier default moves only ever migrated Codex. Settings holding a pair this extension previously shipped as its default are cleared so the current default applies — Codex's 250k/230k, 272k/250k, 200k/184k, 230k/195.5k and 240k/216k, and Claude's 200k/92%, 230k/85% and 240k/90%. Everything else is treated as a chosen configuration and kept exactly as it is, with a half-configured pair's unset half pinned to the default it used to inherit so its meaning does not change. The migration is recorded per provider and per default move, so it runs once and retries only the side that failed. (#44)
- A pair the current picker offers is a choice, not a default: Codex's **272k / 231.2k** survives the migration untouched. The retired 272k / 250k pair does not — pick the **272k** preset again to get the larger window back. (#44)

## [1.25.0] - 2026-08-15

### Security

- Added epoch/token fencing for multi-window leadership, immutable per-lease snapshots, exact-fence follower reads, and lease-scoped caches. A suspended former leader can no longer overwrite or publish state as its successor after takeover. The protocol was derived from a TLA+/TLC counterexample and checked across two- and three-actor hardened models. (#43)

### Fixed

- Kept the Repository Name and Hook Sounds controls in their own tooltip block so they cannot render beside the preceding action row. (#43)
- Added bounded timeouts and injectable protocol boundaries for Claude usage, OTLP telemetry, and RTK subprocess collection, with deterministic failure and recovery behavior. (#43)

### Testing

- Added requirement-derived example tests, deterministic property-based tests with replay evidence, 100% scoped atomic-condition C2 evidence, mutation testing with survivor classification, and protocol-compatible API integration tests. (#43)
- Added a reproducible TLA+/TLC model suite covering stale writers, rollback, lease boundaries, injected failures, recovery, deadlock, safety, liveness, reachability, and vacuity, plus a requirement-to-evidence traceability audit and explicit residual-risk release decision. (#43)

## [1.24.0] - 2026-08-13

### Security

- Added a repository-wide invisible-Unicode scanner and inline ESLint diagnostics for GlassWorm-style tag/variation-selector payloads and Trojan Source controls. The publish workflow separately scans the final compiled files before upload, while legitimate visible Unicode, a leading BOM, and normal emoji presentation selectors remain allowed. An existing runtime NUL delimiter is now represented by a visible source escape with identical behavior, and development-only scanner files are excluded from the VSIX. (#42)
- Declared Workspace Trust requirements for features that read local CLI state, update optional CLI configuration, or execute the configured RTK command, and documented the extension's local data handling in `PRIVACY.md`. (#41)
- Replaced scanner-sensitive dynamically constructed regular expressions with static matching and direct placeholder replacement, preserving the existing behavior while avoiding security-scanner false positives. (#41)

## [1.23.0] - 2026-08-07

### Changed

- **Both providers now share a 240k context window and compact at 90% of it — 216k tokens**, up from 1.22.0's 230k / 85% / 195.5k. The working window grows by 10k and compaction starts 20.5k later, leaving 24k to produce the summary. Claude and Codex still move together, so a session behaves the same whichever CLI it runs on. (#39)
- 216k is **above the 200k input tokens at which Anthropic charges the long-context rate**, which 1.22.0 deliberately stayed under — the wider working window is taken in exchange. Set `otakUsage.claudeAutoCompactPercent` to 83 (or the window to 230k at 85%) to go back to compacting on standard pricing. The 240k window is still below OpenAI's 272k threshold, so the Codex side is unaffected. (#39)
- The 90% ratio applies to every Codex preset and to the Custom flow's suggested limit: the **272k** preset now pairs with 244.8k instead of 231.2k, and the Optimize picker lists **240k** where it listed 230k. Claude's preset is now **240k / 90%**. (#39)
- No migration runs. An installation that never picked a preset holds no explicit values and moves to 240k / 216k automatically; values you chose yourself — including 1.22.0's 230k / 195.5k picked from the picker — are kept exactly as they are and show as **Custom…**. (#39)

## [1.22.0] - 2026-08-07

### Changed

- **Both providers now share a 230k context window and compact at 85% of it — 195.5k tokens**, replacing Claude's model-native window at 90% and Codex's 200k / 184k. A session now behaves the same whichever CLI it runs on. 195.5k sits just under the 200k input tokens above which Anthropic charges the long-context rate, and 230k stays below OpenAI's 272k equivalent, so neither default parks a session at a billing boundary. The remaining 34.5k is left to produce the summary. (#37)
- Claude Code context optimization **manages `CLAUDE_CODE_AUTO_COMPACT_WINDOW` again**, reversing the 1.21.5 change that let Claude Code pick each model's native window. Pinning the window is what makes the trigger land on a fixed token count rather than 85% of whatever model happens to be active — 850k on a 1M model, which is far past the billing boundary. (#37)
- The 85% ratio applies to every Codex preset and to the Custom flow's suggested limit, so a hand-entered window gets the same headroom as a preset one: the **272k** preset now pairs with 231.2k instead of 250k, and the Optimize picker lists **230k** where it used to list 200k. Claude's preset is now **230k / 85%**, and its Custom flow accepts a window again alongside the percentage. (#37)
- Exact token limits ending in a round hundred are shown with one decimal (`195.5k`) in the tooltip and Optimize picker instead of falling back to the fully grouped number (`195,500`). (#37)
- Ownership of Claude `settings.json` moves to a third format that records both managed values. An installation upgraded from 1.21.5 captures whatever `CLAUDE_CODE_AUTO_COMPACT_WINDOW` it finds **before** writing one, so **Turn Off** still restores the user's own window; the capture is persisted before the file is touched, so an interrupted upgrade cannot record otak-usage's own value as the backup. (#37)
- No new Codex migration runs. Installations that already moved off the original 272k / 250k default hold no explicit values and pick up 230k / 195.5k automatically; anything you chose yourself is still kept exactly as it was. An explicitly configured 200k / 184k pair keeps working and now shows as **Custom…** in the picker. (#37)

## [1.21.6] - 2026-08-07

### Fixed

- `codex-auto-review` turns are now billed flat at GPT-5.4's rates ($2.50 input / $0.25 cached input / $15.00 output per million tokens, long-context rates above 272K) on every date, and show as `gpt-5.4` in the model breakdown. OpenAI's usage dashboard reports these requests under GPT-5.4 whatever day they ran, which the date-based release table added in 1.14.0 contradicted: it billed everything from 2026-04-23 onward as gpt-5.5, roughly double the real rate, and earlier turns at the various `gpt-5.x-codex` rates. (#36)
- The scan cache version was bumped, so history already ingested under the old resolution is re-read once and re-attributed out of its gpt-5.5 and `gpt-5.x-codex` buckets instead of keeping the over-priced totals. (#36)

## [1.21.5] - 2026-08-05

### Changed

- Claude Code context optimization now manages only the auto-compaction trigger percentage, defaulting to 90%, while Claude Code chooses each model's native context window. Upgrades safely remove the extension-managed 200k window and restore any value that existed before otak-usage took ownership. Codex optimization is unchanged. (#35)

## [1.21.4] - 2026-08-04

### Fixed

- The 2026-07-30 GPT-5.6 price cut is now applied: from that day on, Terra bills at $2.00 input / $0.20 cached input / $12.00 output per million tokens (was $2.50 / $0.25 / $15.00) and Luna at $0.20 / $0.02 / $1.20 (was $1.00 / $0.10 / $6.00). Days before the cut keep the launch prices, and Sol, the `gpt-5.6` alias, and the long-context rates above 272K tokens are unchanged. (#5)
- Monthly cost is now accumulated per day at the prices in force on each day, so a price revision taking effect mid-month no longer reprices the earlier days of that month. Revisions that land on the first of a month were already correct. (#5)

## [1.21.3] - 2026-08-01

### Fixed

- Codex Max is now enabled in the VS Code extension's persisted model-picker state instead of the unrelated `config.toml` desktop table. Existing reasoning-effort selections and other Codex settings are preserved, and already-open webviews refresh after a change.

## [1.21.2] - 2026-08-01

### Fixed

- Tooltip hook toggles now acknowledge every click outside the hover with explicit updating, enabled/disabled, unsaved, and sync-failure feedback. Rapid clicks are serialized to the intended final state, and command-initiated configuration events no longer start a duplicate silent hook sync. (#32)
- JSONL session reads now wait for the underlying file handle to close before completing, preventing intermittent Windows cleanup failures. (#33)

## [1.21.1] - 2026-08-01

### Fixed

- Tooltip hook toggles now remain clickable when VS Code temporarily refuses a settings write or the external hook files cannot be updated. The in-memory state is rendered immediately and retried after the window or remote configuration becomes writable.

## [1.21.0] - 2026-08-01

### Added

- Optional repository-name and sound hooks can be enabled from the tooltip or settings. Managed Claude Code and Codex hooks preserve unrelated user configuration and work on Windows, macOS, Linux, WSL, SSH remotes, Dev Containers, and GitHub Codespaces.
- The standalone hook runner decorates Claude transcript titles and Codex thread names with the Git repository name, and uses platform-native audio players with a quiet headless fallback.

## [1.20.0] - 2026-08-01

### Added

- Codex model controls now enable all supported reasoning efforts (`low`, `medium`, `high`, `xhigh`, `ultra`, and `max`) on activation. If `config.toml` has no `[desktop]` table, otak-usage adds it while preserving the rest of the file.

## [1.19.0] - 2026-07-31

### Added

- otak-usage now says when it is reading a different machine than the one you are working on. (#30)
  - `extensionKind` prefers `workspace`, so a Codespace, Dev Container, WSL or SSH remote normally gets the extension on the remote side, next to the CLIs. An installation that exists only locally falls back to the `ui` kind instead — and then the status bar described the local `~/.claude` while the user worked inside the remote, with nothing saying so.
  - Detection uses the pair of signals VS Code documents for exactly this: `env.remoteName` is defined in every extension host once a remote one exists, and `Extension.extensionKind` says which side this instance is on. Neither is sufficient alone — running as a UI extension is the ordinary case in a window with no remote at all.
  - The tooltip leads with the caveat, above the numbers it qualifies, and the copied summary carries it too, since a summary gets pasted where the tooltip cannot follow it. A notification states it once per remote kind, with a button that installs the extension on the remote. It is recorded as said before the popup opens, so one waved away without an answer does not come back.
  - Deliberately not routed through the alert path: `otakUsage.alertMode` and **Not Today** govern usage alerts, and a window reading the wrong host is a setup problem that silencing today's cost alerts should not hide.

### Documentation

- New README section on Codespaces, Dev Containers and other remotes. (#30)
  - How to install it once per repository through `customizations.vscode.extensions` in `devcontainer.json` instead of by hand in every new codespace, and that Codespaces has no per-account equivalent: `dev.containers.defaultExtensions` and `remote.SSH.defaultExtensions` cover only their own remote kinds, and Settings Sync explicitly does not synchronize extensions to or from a remote window.
  - That usage belongs to the host that produced it: a codespace's totals are not merged into a local window, come back on reconnect, and are lost on a container rebuild. Claude Code's rate-limit percentages are the exception, coming from the account-level Anthropic endpoint rather than from logs.
  - How to keep `~/.claude` and `~/.codex` across rebuilds with named volumes, including the `chown` a fresh root-owned volume needs, and how to pin the extension to the local machine with `remote.extensionKind` when local numbers are what you actually want.

## [1.18.0] - 2026-07-30

### Added

- otak-usage now detects fast mode for both providers and warns with the same notification the cost and limit alerts use — **Open Settings** and **Not Today** buttons included, so one click silences it for the rest of the day.
  - **Claude Code** keeps no config flag this extension could read, but fast-mode responses are marked in the transcripts (`usage.speed === "fast"`), so the warning fires on the first fast-billed response of a day. **Codex CLI** declares `fast_mode = true` under `[features]` in `config.toml`, so its warning fires as soon as the flag appears.
  - The warning fires once per off → on transition (for Claude, at most once per day of fast usage), only from the leader window, and respects both `otakUsage.alertMode: "off"` and **Not Today**.
- The first time fast mode is seen while that provider's context optimization is turned off, the optimization is re-enabled once. Fast mode bills at premium per-token rates, so a compact, auto-compacted context saves the most exactly there. The migration runs exactly once per provider: turning the optimization off again afterwards is final, and a settings write VS Code refuses is retried on the next detection instead of leaving the migration half-done.

## [1.17.0] - 2026-07-29

### Changed

- Codex context optimization now defaults to a 200k window with auto-compaction at 184k, matching the Claude Code side instead of the previous 272k / 250k. (#25)
  - 272k was picked because OpenAI charges the long-context rate above that many input tokens, which made it the largest window still billed at the standard rate — but it also left the two providers on different defaults and parked every Codex session right at the billing boundary. Both providers now compact around the same point out of the box.
  - The **272k** preset is still in the Optimize picker (now listed second, below the default), so the larger window is one click away.
  - Existing installations already carry the old numbers in their settings, so a one-time migration runs on the first activation after the update: values that still read as the old default are cleared so the new default applies, and anything you chose yourself is left exactly as it was. A pair where only one of the two keys was set is pinned to its old value rather than silently picking up the new default for the other half. A settings write VS Code refuses is retried on the next activation instead of leaving a half-migrated configuration.

## [1.16.1] - 2026-07-27

### Fixed

- Clicking the status-bar item no longer fails with `Unable to write to User Settings because otakUsage.statusBarMode is not a registered configuration.` (#23)
  - VS Code refuses a settings write whose key is missing from its configuration registry, which is the case whenever an extension host outlives its own manifest — the extension was just disabled, uninstalled or updated, or the window switched settings profiles, and the window has not been reloaded yet. The status-bar item is still on screen and still clickable, so the click surfaced a raw VS Code error and cycled nothing.
  - `period` and `statusBarMode` now go through a store that keeps a refused write in memory: the view cycles as usual for the rest of that window's life, the failure is logged with a single status-bar note instead of an error dialog, and the in-memory value is dropped as soon as the real setting changes. Reloading the window restores the persisted value.
  - The one-time "subscription users get the limits view" default no longer marks itself done when its write was refused, so it still applies once settings are writable again. A view the user picked is still never overwritten by it, saved or not.
  - Turning off Claude Code or Codex context optimization now reports a settings write it could not make, instead of letting the same raw error escape from the command.

## [1.16.0] - 2026-07-26

### Added

- Alerts now offer **Not Today** beside **Open Settings**, and a `Otak Usage: Silence Alerts for Today (Toggle)` command does the same from the palette. (#21)
  - A weekly rate-limit window that sits above the threshold is over it for days, and until now the only way to stop being told about it was to edit `otakUsage.alertMode` or the threshold itself — a permanent change to answer a "yes, I know" moment. **Not Today** silences every cost and rate-limit notification until the next local midnight, after which the alert fires again, once.
  - The deadline is written beside the leader lock in the extension's global storage rather than into the window's own state. Alerts are raised by whichever window holds the leader lock (#19), and that moves — on a window closing, on a refresh stealing the lock, or after a few missed heartbeats — while each window reads its own state once at activation and would never see another window's write. Silencing alerts in any window now silences them in all of them.
  - It is stored as an absolute deadline rather than as a date, so a window on a remote host in another timezone cannot read it as "some other day" and start notifying again.
  - The command toggles: running it while alerts are silenced lifts the silence early.

## [1.15.0] - 2026-07-26

### Changed

- One VS Code window per machine now does the scanning, whatever number of windows are open. (#19)
  - Every window ran the whole pipeline on its own timer: it walked the Claude and Codex session logs, called `api.anthropic.com/api/oauth/usage` for the subscription limits, spawned `rtk` to collect its stats, and exported the OTLP telemetry. With five windows open that was five times the file I/O, five identical rate-limit requests (which is how a shared IP earns a 429), five `rtk` processes, five copies of every metric, and five popups for the same cost alert. Windows also wrote `settings.json` and `config.toml` for the optimization presets concurrently.
  - The windows now elect a leader through a lease file in the extension's global storage directory — `%APPDATA%` on Windows, `~/Library/Application Support` on macOS, `$XDG_CONFIG_HOME`/`~/.config` on Linux, and the remote side of the extension host in Codespaces, WSL and SSH remotes, so a remote window coordinates with the other windows on the same remote rather than with the local ones. The leader scans and publishes a snapshot; every other window renders that snapshot.
  - The snapshot carries raw per-day, per-model token buckets rather than finished costs, so each window still applies its own `pricingOverrides`, its own `showClaude` / `showCodex` / `showRtk` toggles, its own period and its own status-bar mode. Displayed numbers are unchanged.
  - The lease is held by rename, not by an OS advisory lock: a heartbeat every 10 seconds, a 30-second lease, and a read-back after each claim so simultaneous claimants converge on one winner. A window that is killed outright is replaced within the lease; one that closes cleanly hands the lock over at once. The refresh command steals leadership, so the window you act in is the one that rescans.
  - Windows pointed at different `claudeConfigDir` / `codexHome` values elect separate leaders — the lock and snapshot names are keyed by those paths — so a window watching another account is never silenced by one watching yours.
  - If the storage directory cannot be written at all, the window scans on its own exactly as before rather than showing nothing.

## [1.14.0] - 2026-07-25

### Added

- Price `codex-auto-review` usage instead of dropping it. (#18)
  - Codex labels its automatic code-review turns `codex-auto-review`. That slug is not a billable OpenAI model id — it appears in neither OpenAI's pricing pages nor LiteLLM's price table (upstream: openai/codex#20981) — so those turns resolved to no price, showed as `n/a` in the model breakdown, and were left out of the today and month totals entirely. On one real July history that silently excluded 8,199 turns across 112 sessions, worth $868.58.
  - Each turn is now billed as whichever Codex model was current on that turn's own date, using the release table [ccusage](https://github.com/ryoppippi/ccusage) maintains (`codex-auto-review-fallbacks.json`, sourced from a models.dev snapshot): gpt-5.5 from 2026-04-23, gpt-5.4 from 2026-03-05, gpt-5.3-codex from 2026-02-05, gpt-5.2-codex from 2025-12-11, gpt-5.1-codex from 2025-11-13, gpt-5-codex from 2025-09-15, and gpt-5 before that or when the timestamp is unusable.
  - Resolution runs per turn at parse time rather than at pricing time. `summarize()` prices a whole month with today's date, so resolving later would bill a month containing a release boundary — both 2026-03-05 and 2026-04-23 fall mid-month — entirely at the newer rate. Per-turn resolution also lets the long-context check see the real model, which the bare slug cannot supply a 272K threshold for.
  - Third-party calculators that publish a flat price for the slug were not used: getmaxim's row is gpt-5.4's rate card ($2.50 / $0.25 / $15.00, 1,050,000 context, 128,000 max output) republished under the auto-review name, and routin.ai disagrees with it outright. These rows are an estimate — OpenAI has not published what auto-review bills as.

## [1.13.0] - 2026-07-25

### Added

- Claude Opus 5 pricing (`claude-opus-5`, $5 / $25 per million input / output tokens) and its fast-mode rates (`claude-opus-5-fast`, $10 / $50). Opus 5 usage previously resolved to no price, so the model breakdown showed `n/a` and its tokens were left out of the today / month totals. Dated ids and the `[1m]` context variant resolve to the same entry, and the full 1M context window is billed at standard rates. (#16)

### Changed

- Cut the CPU and memory a refresh costs, without changing what it reports. (#17)
  - **Directory listings are cached and invalidated by directory mtime.** A directory's mtime moves when a session file is created, renamed, or deleted, but not when an existing file is appended to — exactly the signal that governs discovery. Appends to known files are still caught by the per-file `stat`. A quiet tick now performs zero filesystem calls instead of re-listing every directory.
  - **Re-checks back off with idle age.** Files and directories are re-examined on an interval proportional to how long they have been unchanged, capped at 10 minutes for files and one minute for directories, and spread by a key-derived jitter so thousands of entries do not fall due on the same tick. Directories keep the tight cap because a directory `stat` is what gates discovering a brand-new session; files carry the bulk of the cost and a stale one only delays an already-idle session being resumed. The session you are working in stays hot on every tick. A full re-listing every 30 minutes backstops the mtime heuristic, so correctness never depends on the granularity or clock skew of the underlying filesystem (network mounts included).
  - **Dedupe state is stored per file instead of globally.** Only records that can still be superseded are retained, and the retained set is pruned when the month rolls over. On a real 1,809-file history the persisted blob dropped from 10,380 KB to 1,262 KB (8.2x) and `JSON.stringify` on save from 14.8 ms to 3.4 ms (4.4x).
  - **Rate-limit reads reuse the scan's file index** instead of re-walking the Codex session tree to find recent rollouts.
  - Measured over an hour of one-minute ticks against the same tree, interleaved with a full-walk baseline to hold the page cache equal: mean 449 filesystem calls and 24.1 ms per tick versus ~2,228 and 130.9 ms — a 5x reduction, with the worst tick (95.4 ms) still below the full walk's best (84.6 ms).

## [1.12.0] - 2026-07-22

### Added

- Claude Code context optimization is now enabled by default alongside Codex. otak-usage writes the official `CLAUDE_CODE_AUTO_COMPACT_WINDOW` and `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` settings under `env` in Claude Code `settings.json`, defaulting to a 200k effective window and a 92% trigger (about 184k tokens). Existing values are captured and restored when the feature is turned off. (#15)
- The tooltip **Optimize** action now starts with a Claude Code / Codex CLI provider picker. Both providers support validated custom values and an explicit **Turn Off** action, and the tooltip shows the active pair for each provider. (#15)

### Changed

- README documentation now highlights near the top that context optimization is on by default for both providers and documents presets, custom values, config files, restoration behavior, precedence, and troubleshooting. (#15)

## [1.11.0] - 2026-07-22

### Added

- The tooltip **Optimize** action now opens a context-size picker with 200k (`200000 / 184000`), 272k (`272000 / 250000`, default), and validated custom presets. The current context / auto-compact pair is visible in both the tooltip and picker, and a selection is applied to Codex `config.toml` immediately. (#14)

### Changed

- Status-bar rate-limit percentages now prefer each provider's longer reported window, so Claude and Codex show comparable long-window usage; weekly-only Codex plans still fall back to their primary slot. (#14)
- The provider tooltip grid now renders limits, model costs, and totals as aligned semantic rows. Unequal provider row counts no longer shift totals or break the centre divider. (#14)

## [1.10.2] - 2026-07-13

### Fixed

- Rate-limit windows are now labeled by their reported length instead of their slot position. Codex plans whose subscription limit is weekly only report that window in the primary slot (`window_minutes: 10080`), which previously showed up as "5h" in the tooltip, clipboard summary, and limit alerts — it now correctly reads "7d". (#13)

## [1.10.1] - 2026-07-12

### Changed

- Codex context optimization defaults now track OpenAI's long-context pricing threshold: `otakUsage.codexContextWindow` default is 272000 (requests above 272k input tokens are billed at the long-context rate — 2x input / 1.5x output on GPT-5.5) and `otakUsage.codexAutoCompactLimit` default is 250000, so auto-compaction keeps sessions inside the standard-rate band while using more of it. Users who kept the old defaults get the new values automatically; explicit overrides are respected as before.

## [1.10.0] - 2026-07-12

### Added

- Codex context optimization (on by default): `otakUsage.optimizeCodexContext` optimizes Codex's maximum context size to save tokens and ease subscription rate limits by writing `model_context_window` and `model_auto_compact_token_limit` into your Codex `config.toml` (values from `otakUsage.codexContextWindow` / `otakUsage.codexAutoCompactLimit`, defaults 250000 / 230000), rewriting them in place if present. Turning it off removes the two keys again. While the toggle stays off, your existing Codex config is left untouched.
- Tooltip **Optimize** link next to **Settings** that jumps straight to the `otakUsage.optimizeCodexContext` toggle.

## [1.9.0] - 2026-07-11

### Added

- Subscription rate-limit alerts: a notification now appears when a shown Claude or Codex rate-limit window (5-hour or weekly) reaches a configurable utilization, set by `otakUsage.limitAlertThresholdPercent` (default 80%). It fires once per window instance and re-arms when the window resets.
- New `otakUsage.alertMode` setting chooses what triggers desktop notifications: `off`, `cost` (the daily USD total), `limit` (the rate-limit percentage), or `both` (default).

### Fixed

- The tooltip **Settings** link now opens all `otakUsage` settings instead of filtering to just the telemetry group.

## [1.8.5] - 2026-07-11

### Added

- Releases are now published to the Open VSX Registry (`odangoo.otak-usage`) alongside the Visual Studio Marketplace.
- README Quick Start now shows the hover tooltip layout (side-by-side Claude Code / Codex CLI columns plus the RTK savings table).

## [1.8.4] - 2026-07-11

### Changed

- Tooltip brand marks now render as theme-coloured inline SVG images sized independently of the status-bar icon font, so the Claude Code / Codex CLI header icons are larger and no longer tied to the status-bar codicon size. They re-tint on theme changes to stay legible in light and dark themes.

## [1.8.3] - 2026-07-11

### Changed

- Enlarged the OpenAI/Claude brand glyphs one more step (700 → 850 em) so they match the optical size of the native Restart (sync) codicon in the status bar.

## [1.8.2] - 2026-07-11

### Changed
- Brand icons back up one step (700/1000 em) — 640 was a touch too small. (#7)
- Claude rate-limit polling relaxed from every minute to every 5 minutes: the usage endpoint returns 429 readily when polled alongside Claude Code's own calls, which showed up as a missing Claude limits row after a window reload. The last snapshot is kept on failure. (#7)

## [1.8.1] - 2026-07-11

### Changed
- Brand icons shrunk another step (640/1000 em, sitting on the baseline) — they were still optically larger than the status-bar text. (#7)

## [1.8.0] - 2026-07-11

### Added
- First-run subscription detection: when a rate-limit snapshot proves a subscription plan (Claude `subscriptionType` or Codex `plan_type`), the status bar defaults to the `limits` view — once. An explicit `statusBarMode` in any settings scope, a disabled `showRateLimits`, or any later change by the user is always respected. (#7)

## [1.7.4] - 2026-07-11

### Changed
- Added a space between each brand icon and its percentage in the status-bar limits view. (#7)

## [1.7.3] - 2026-07-11

### Changed
- Brand icons are drawn at ~76% of the em box (with side bearings) so they match the optical size of the status-bar text instead of towering over it. (#7)
- The combined OpenAI + Claude total is now a single line (`OpenAI + Claude Total: $x / $y`) instead of a two-column table, removing the odd leading gap in the tooltip. (#7)

## [1.7.2] - 2026-07-11

### Changed
- Removed the redundant "Today / This Month" legend line under the provider grid — the `$today / $month` cost format is self-explanatory. (#7)

## [1.7.1] - 2026-07-11

### Changed
- A vertical divider (`│`, sized to the tallest cell of each row) now separates the Claude Code and Codex CLI columns in the tooltip. (#7)

## [1.7.0] - 2026-07-11

### Added
- Claude and OpenAI brand logos, shipped as a bundled icon font (`contributes.icons`), replace the generic `$(sparkle)` / `⬡` glyphs everywhere the providers appear (status bar and tooltip). (#7)

### Changed
- The tooltip now lays Claude Code and Codex CLI out side by side in a two-column grid — limits row, then per-model costs as `today / month` — with RTK savings below. (#7)
- The status-bar limits view shows each provider's **5-hour window** percentage (instead of the most constrained window), so both providers read on the same scale; snapshots without 5-hour data fall back to the weekly window. (#7)

## [1.6.0] - 2026-07-11

### Added
- Clicking the status-bar item now cycles through three views: today's cost → this month's cost → rate limits → back to today's cost (`Otak Usage: Cycle Status Bar View`). Leaving the limits view restores the configured `statusBarMode`, and disabling `otakUsage.showRateLimits` reverts the click to the classic Today/This Month toggle. (#7)
- The tooltip footer hint now reads "Click to switch view" accordingly (all 16 languages).

## [1.5.0] - 2026-07-11

### Added
- Subscription rate-limit display for Claude Code and Codex CLI: the tooltip now shows how much of the 5-hour and weekly windows is used, with reset times and plan type, rendered as one row per window. (#7)
  - Codex limits are read locally from the `rate_limits` snapshots that rollout session logs already contain.
  - Claude Code limits are fetched from the Anthropic usage endpoint (the same source as the CLI's `/usage` command) using the OAuth token Claude Code stores in `.credentials.json`; the token is only read, never refreshed or written. Unavailable when credentials live in the macOS Keychain.
  - `otakUsage.showRateLimits` (default `true`) toggles the feature; disabling it also stops the network request.
  - `otakUsage.statusBarMode` (default `cost`) chooses what the status-bar item shows: `cost`, `limits` (each provider's most constrained percentage instead of cost, e.g. `✦8% ⬡100%`, falling back to cost until a snapshot is available), or `costAndLimits` (e.g. `$18.01  ✦8% ⬡100%`).
  - A window whose reset time has already passed is shown as 0% used instead of a stale percentage.
  - The copied summary includes a per-provider `limits:` block, one line per window.

## [1.3.6] - 2026-07-10

### Changed
- Model breakdowns now use a stable newest-model-first order instead of changing with month-to-date cost; unknown models appear last in name order. (#6)

## [1.3.5] - 2026-07-10

### Added
- GPT-5.6 Sol, Terra, Luna, and `gpt-5.6` alias pricing, including per-turn long-context rates above 272K input tokens. (#5)

### Fixed
- Replayed Codex token-count history that appears before the first model-bearing `turn_context` is no longer ingested as unknown usage. (#5)

## [1.3.4] - 2026-07-02

### Added
- Claude Sonnet 5 pricing support, including the introductory price through 2026-08-31 and the standard price from 2026-09-01. (#4)

## [1.3.2] - 2026-06-24

### Added
- Choose which contents to export as telemetry via individual checkboxes: `otakUsage.telemetry.includeTokenUsage`, `includeCost`, and `includeRtkTokens`. All on by default.
- New `otak_usage.cost.usd` metric (Sum, cumulative, USD) — month-to-date API-equivalent cost per model, labelled `gen_ai.system` / `gen_ai.response.model`. Unknown-priced models are skipped.

## [1.3.1] - 2026-06-24

### Added
- `otakUsage.telemetry.serviceInstanceId` — a free-form source identifier (any string) you set yourself, exported as the OpenTelemetry `service.instance.id` resource attribute so you can tell apart where the telemetry came from. Empty = not sent.

## [1.3.0] - 2026-06-24

### Added
- Optional OpenTelemetry usage telemetry. Enable `otakUsage.telemetry.enabled` to export aggregate metrics to an OTLP/HTTP endpoint (local Collector, Grafana Cloud, Honeycomb, …) as OTLP/JSON — no SDK dependency added. Labels follow the OpenTelemetry GenAI semantic conventions (`gen_ai.client.token.usage` with `gen_ai.system` / `gen_ai.response.model` / `gen_ai.token.type`, plus `otak_usage.rtk.tokens`). Configurable endpoint, custom headers (for auth), and `service.name`. Off by default; only aggregate token counts are sent, never prompt content.
- A **Settings** link in the tooltip that opens the otak-usage telemetry settings.

## [1.2.4] - 2026-06-19

### Added
- The tooltip now shows the combined OpenAI + Claude total for today and this month.
- Runtime tooltip labels are localized across the supported locales, including totals, period labels, table headers, empty/unavailable states, copy-summary text, and RTK table labels.

## [1.2.3] - 2026-06-19

### Added
- Daily combined Claude + Codex cost alert (`otakUsage.dailyAlertThresholdUsd`, default `$10.00`). When today's API-equivalent total reaches the threshold, VS Code shows a notification with an action to open the setting; `0` disables the alert.
- Localization for extension settings, commands, and runtime alert/status messages in G20 major locales: English, Arabic, German, Spanish, French, Hindi, Indonesian, Italian, Japanese, Korean, Brazilian Portuguese, Russian, Turkish, Simplified Chinese, Traditional Chinese, plus Vietnamese.

### Fixed
- The status bar now shows only the selected-period Claude + Codex total. RTK token savings stay in the tooltip and copied summary.

## [1.1.0] - 2026-06-12

### Added
- RTK (Rust Token Killer) integration: when the `rtk` CLI is installed, the tooltip shows a `⚡` Token Savings table (Input / Output / Saved / Rate for Today, This Month, and All Time) and the Copy Summary output gains an `RTK saved:` line. Data comes from `rtk gain --daily --format json`; the section is hidden automatically when rtk is not installed. New settings: `otakUsage.showRtk`, `otakUsage.rtkPath`.

### Removed
- The "Some models have no known pricing" warning in the tooltip. Unknown models still appear with `n/a` costs and can be priced via `otakUsage.pricingOverrides`.

### Fixed
- Claude streaming partials are no longer double-counted: when the final record of a request supersedes an earlier partial snapshot, the earlier contribution is replaced instead of dropped or added twice (scan cache v3, re-ingests the current month).
- Codex turns logged twice are now deduplicated by timestamp + token tuple.

## [1.0.2] - 2026-06-10

### Added
- Claude fast mode (`usage.speed: "fast"`) is now billed at the fast-mode premium and shown as a separate `<model>-fast` row (Opus 4.6/4.7 $30/$150, Opus 4.8 $10/$50; cache multipliers stack on the fast price).
- Pricing for `gpt-5.4-mini` and `gpt-5.4-nano`.

### Fixed
- `gpt-5.4-pro` price corrected to $30/$180 per the official pricing page.
- Codex `cached_input_tokens` is capped at `input_tokens` so a malformed record cannot inflate the cost.
- Scan cache version bumped (v2) to re-ingest the current month, so already-recorded fast-mode usage is repriced automatically.

## [1.0.1] - 2026-06-10

### Added
- "Copy Summary" link in the tooltip and `Otak Usage: Copy Usage Summary` command - copies a plain-text per-model breakdown to the clipboard.
- Pricing for legacy models: Claude 3.x family and pre-GPT-5 Codex CLI models (codex-mini, o3/o4-mini, gpt-4.1, gpt-4o).

## [1.0.0] - 2026-06-10

### Added
- Status bar display of API-equivalent costs for Claude Code and OpenAI Codex CLI (`✦` / `⬡` segments).
- Per-model tooltip breakdown with Today and This Month columns.
- Click-to-toggle between Today and This Month; `otakUsage.period` setting.
- Incremental log scanning with byte-offset cache persisted in `globalState` (one-time full scan only).
- Claude transcript deduplication (`message.id` + `requestId`) and 5m/1h cache-write pricing.
- Codex `last_token_usage` accumulation with `turn_context` model attribution and cached-input pricing.
- Pricing tables for Claude Fable/Opus/Sonnet/Haiku and GPT-5.x/Codex families, with `otakUsage.pricingOverrides` for unknown or future models.
- Remote support (`extensionKind: ["workspace", "ui"]`) for Codespaces, Dev Containers, and Remote-SSH; `CLAUDE_CONFIG_DIR` / `CODEX_HOME` respected.
- Commands: Toggle Period, Refresh Usage.
