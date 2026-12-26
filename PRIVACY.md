# Privacy Notice

Otak Usage processes Claude Code, OpenAI Codex CLI, and optional RTK usage data on the machine where the VS Code extension host runs. The project does not operate a hosted telemetry or analytics service.

## Data accessed locally

- The usage scanner reads Claude Code and Codex CLI session logs to extract model identifiers, timestamps, token counts, cache usage, and Codex rate-limit snapshots. It excludes prompt and response text from usage reports, caches, and exports.
- When subscription rate-limit display is enabled, the extension reads the Claude Code OAuth access token and expiry metadata from Claude Code's local credentials file or macOS Keychain, and the Codex ChatGPT access token plus account id from Codex CLI's local `auth.json`. Each token is used only as a bearer token for that provider's usage request. Tokens are not modified, refreshed, copied into extension storage, logged, or included in telemetry.
- Optional RTK integration runs the configured local `rtk` executable with `gain --daily --format json` and reads aggregate token-saving statistics from its output.
- By default, the extension updates context settings in Claude Code `settings.json` and Codex `config.toml` and turns off saved fast-mode defaults at startup or when a window becomes leader. Turning off context optimization restores Claude's previous values and removes Codex's managed numeric keys.
- Even with context optimization off, the extension removes the legacy Codex experimental context setting and performs a [one-time migration](README.md#settings) of the saved Codex model and reasoning effort, including explicit profile overrides. On activation, it also reads and updates the Codex VS Code extension's saved model picker options to enable `max`.
- [Optional hooks](README.md#optional-conversation-hooks) are off by default. Enabling them installs a local runner and managed entries in Claude Code `settings.json` and Codex `hooks.json`. The title hook reads Git repository information and saves a prefixed title in the Claude transcript or Codex thread. If the title is missing, the new title can include the Codex thread preview or the last assistant message. The sound hook uses a local audio player.

## Data stored locally

The extension stores aggregate usage totals, scan offsets, rate-limit snapshots, alert state, and multi-window coordination data in VS Code extension storage. It also records the original Claude context settings for restoration and tracks completed migrations. This data does not contain prompt or response content. VS Code and the operating system control the lifetime and protection of that local storage.

## Network requests

- **Anthropic usage API:** When `otakUsage.showRateLimits` is enabled (the default), the extension sends the locally stored Claude Code OAuth token only to `https://api.anthropic.com/api/oauth/usage` to retrieve subscription utilization.
- **ChatGPT usage API:** With the same setting enabled, the extension sends the locally stored Codex ChatGPT token only to `https://chatgpt.com/backend-api/wham/usage` to retrieve the banked rate-limit reset count. API-key-only Codex installs have no such token and make no request.
- Disable `otakUsage.showRateLimits` to prevent both usage requests.
- **OpenTelemetry export:** `otakUsage.telemetry.enabled` is disabled by default. When explicitly enabled, the extension sends the selected aggregate token, cost, and RTK metrics to the OTLP/HTTP endpoint configured by the user. It sends no prompt or response content. Any configured telemetry headers are sent only to that endpoint.
- No other network requests are made by the extension.

## Workspace Trust

Otak Usage is disabled in VS Code Restricted Mode. Trusting a workspace allows the extension to read the configured CLI directories, apply the automatic changes described above, and run the configured RTK executable. Review workspace-scoped `otakUsage` settings before granting trust to an unfamiliar workspace.

## Questions and reports

Privacy or security concerns can be reported through the project's [GitHub issue tracker](https://github.com/tsuyoshi-otake/otak-usage/issues).
