import { defineConfig } from '@vscode/test-cli';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// The extension-host suite activates the real startup migrations. Give it
// disposable CLI homes and settings, even on a signed-in developer machine.
const base = join(homedir(), 'tmp');
mkdirSync(base, { recursive: true });
const root = mkdtempSync(join(base, 'otak-usage-test-host-'));
process.once('exit', () => rmSync(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 }));
const profile = join(root, 'profile');
const claude = join(root, 'claude');
const codex = join(root, 'codex');
mkdirSync(join(profile, 'User'), { recursive: true });
writeFileSync(join(profile, 'User', 'settings.json'), JSON.stringify({
	'otakUsage.claudeConfigDir': claude,
	'otakUsage.codexHome': codex,
	'otakUsage.showRateLimits': false,
	'otakUsage.showRtk': false,
	'telemetry.telemetryLevel': 'off',
	'update.mode': 'none',
}));

export default defineConfig({
	files: 'out/test/**/*.test.js',
	launchArgs: [
		`--user-data-dir=${profile}`,
		`--extensions-dir=${join(root, 'extensions')}`,
		'--disable-extensions',
		// Crashpad can outlive the test host and lock its profile on Windows.
		'--disable-crash-reporter',
		'--disable-breakpad',
	],
	env: {
		CLAUDE_CONFIG_DIR: claude,
		CODEX_HOME: codex,
		DOMAIN_PBT_EVIDENCE_DIR: process.env.DOMAIN_PBT_EVIDENCE_DIR ?? join(root, 'pbt'),
		DOMAIN_C2_EVIDENCE_DIR: process.env.DOMAIN_C2_EVIDENCE_DIR ?? join(root, 'c2'),
		TMPDIR: root,
		TEMP: root,
		TMP: root,
	},
});
