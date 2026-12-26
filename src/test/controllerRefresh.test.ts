import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';
import { createRequire } from 'module';
import { emptyCache } from '../cache';
import { fencedCacheKey, makeFencedCacheRecord } from '../coordination/fencedCache';
import { dayKey } from '../period';

function harness(limits = {}, interval: typeof setInterval = setInterval) {
    const entry = path.join(__dirname, '..', 'extension.js');
    const realRequire = createRequire(entry);
    const exports: any = {};
    const vscode = {
        window: { createStatusBarItem: () => ({ dispose() {} }) }, StatusBarAlignment: { Right: 1 },
        env: { language: 'en' }, extensions: { getExtension() { } }, ExtensionKind: { UI: 1 },
    };
    vm.runInNewContext(fs.readFileSync(entry, 'utf8') + '\nexports.Controller = UsageController;', {
        exports, require: (name: string) => name === 'vscode' ? vscode
            : name === './limits' ? { ...realRequire(name), ...limits } : realRequire(name),
        process, console, setTimeout, clearTimeout, setInterval: interval, clearInterval, fetch,
    }, { filename: entry });
    const state = new Map<string, unknown>();
    const settings = new Map<string, unknown>();
    const controller = new exports.Controller({ globalState: {
        get: (key: string, fallback: unknown) => state.get(key) ?? fallback,
        keys: () => [...state.keys()],
        update: async (key: string, value: unknown) => {
            if (value === undefined) { state.delete(key); } else { state.set(key, value); }
        },
    } });
    controller.config = () => ({
        get: (key: string, fallback: unknown) => settings.get(key) ?? fallback,
        inspect: () => ({}),
    });
    controller.leader = true;
    controller.ensureRole = async () => {};
    controller.resolveTargets = async () => ({ claudeAvailable: false, codexAvailable: false });
    controller.renderAndCheckAlert = controller.checkFastMode = controller.refreshRtkStats = controller.exportTelemetry = async () => {};
    controller.render = () => {};
    return { controller, state, settings };
}

suite('controller refresh #62', () => {
    test('does not replace a busy cache and completes a new scan before resolving', async () => {
        const { controller } = harness();
        let release!: () => void;
        let started!: () => void;
        const gate = new Promise<void>(resolve => { release = resolve; });
        const ready = new Promise<void>(resolve => { started = resolve; });
        let scans = 0;
        controller.leaderTick = async () => {
            const cache = controller.cache;
            scans++;
            if (scans === 1) { started(); await gate; }
            cache.month = 'complete';
            controller.initialScanDone = true;
        };
        const first = controller.tick();
        await ready;
        const original = controller.cache;
        const refreshed = controller.refresh();
        assert.strictEqual(controller.refresh(), refreshed);
        await Promise.resolve();
        assert.strictEqual(controller.cache, original);
        release();
        await Promise.all([first, refreshed]);
        assert.notStrictEqual(controller.cache, original);
        assert.strictEqual(controller.cache.month, 'complete');
        assert.strictEqual(scans, 2);
    });

    test('manual refresh retires only older leases in its own group', async () => {
        const { controller, state } = harness();
        const group = controller.lockGroup = controller.configuredGroup();
        const prior = { epoch: 1, leaseToken: 'first', holder: 'window' };
        const fence = { ...prior, epoch: 2, leaseToken: 'second' };
        controller.lock = { fence, steal: async () => true, isCurrent: async () => true };
        const old = fencedCacheKey(group, prior);
        const foreign = fencedCacheKey('other', prior);
        const successor = fencedCacheKey(group, { ...fence, epoch: 3 });
        for (const key of [old, foreign, successor]) { state.set(key, key); }
        await controller.refresh();
        assert.strictEqual(state.get(foreign), foreign);
        assert.strictEqual(state.get(successor), successor);
        assert.strictEqual(state.has(old), false);
        assert.ok(state.has(fencedCacheKey(group, fence)));
    });

    test('an idle leader forwards the previous checkpoint once and retries a failed save', async () => {
        const { controller, state } = harness();
        const group = controller.lockGroup = controller.configuredGroup();
        const prior = { epoch: 1, leaseToken: 'first', holder: 'previous' };
        const fence = { epoch: 2, leaseToken: 'second', holder: 'next' };
        controller.lock = { fence, predecessorFence: prior, isCurrent: async () => true };
        const checkpoint = { ...emptyCache(), month: dayKey(Date.now()).slice(0, 7) };
        state.set(fencedCacheKey(group, prior), makeFencedCacheRecord(group, prior, checkpoint));
        controller.loadCache();
        const save = controller.saveCache.bind(controller);
        let attempts = 0;
        controller.saveCache = async () => {
            if (++attempts === 1) { throw new Error('injected storage failure'); }
            return save();
        };
        await assert.rejects(controller.leaderTick(Date.now()), /storage failure/);
        assert.ok(state.has(fencedCacheKey(group, prior)));
        await controller.leaderTick(Date.now());
        await controller.leaderTick(Date.now());
        assert.strictEqual(attempts, 2);
        assert.ok(state.has(fencedCacheKey(group, fence)));
    });

    test('storage fallback never loads another directory’s checkpoint or unscoped state', async () => {
        const { controller, state } = harness();
        controller.lockGroup = 'a';
        controller.cache.month = '2026-11';
        await controller.saveCache();
        state.set('otakUsage.scanCache', controller.cache);
        controller.resetGroup();
        controller.lockGroup = 'b';
        controller.loadCache();
        assert.strictEqual(controller.cache.month, undefined);
        controller.lockGroup = 'a';
        controller.loadCache();
        assert.strictEqual(controller.cache.month, '2026-11');
    });

    test('late limit responses cannot populate a different group, a follower, or an opted-out view', async () => {
        for (const change of ['group', 'follower', 'disabled']) {
            let release!: () => void;
            const gate = new Promise<void>(resolve => { release = resolve; });
            const { controller, settings } = harness({
                fetchClaudeLimits: async (...args: any[]) => {
                    await gate;
                    args[5].onCredentialStatus('available');
                    return { asOfMs: Date.now(), primary: { usedPercent: 80 } };
                },
            });
            controller.lastTargets = { claudeAvailable: true, claudeDir: 'a' };
            const task = controller.refreshLimits(Date.now());
            if (change === 'group') { controller.resetGroup(); controller.leader = true; }
            if (change === 'follower') { controller.setLeader(false); }
            if (change === 'disabled') { settings.set('showRateLimits', false); }
            release();
            await task;
            assert.strictEqual(controller.lastClaudeLimits, undefined, change);
            assert.strictEqual(controller.claudeCredentialStatus, undefined, change);
            assert.strictEqual(controller.limitsFetching, false);
        }
    });

    test('a first-run opt-out ends detection without reading credentials', async () => {
        const { controller, state, settings } = harness();
        settings.set('showRateLimits', false);
        controller.claudeCredentialStatus = 'expired';
        await controller.refreshLimits(Date.now());
        assert.strictEqual(controller.claudeCredentialStatus, undefined);
        assert.strictEqual(state.get('otakUsage.statusBarModeInitialized'), true);
    });

    test('idle Codex ticks skip repeat walks but a newly scanned rollout is read immediately', async () => {
        const reads: number[] = [];
        const { controller } = harness({
            readCodexLimits: async (_home: string, _now: number, candidates: unknown[]) => { reads.push(candidates.length); },
            fetchCodexBankedResets: async () => undefined,
        });
        const now = Date.now();
        controller.lastTargets = { codexAvailable: true, codexHome: 'codex' };
        await controller.refreshLimits(now);
        await controller.refreshLimits(now + 10_000);
        const file = path.join('codex', 'sessions', 'rollout.jsonl');
        controller.cache.files[file] = { mtimeMs: now, size: 100, offset: 100 };
        await controller.refreshLimits(now + 20_000);
        delete controller.cache.files[file];
        await controller.refreshLimits(now + 300_000);
        assert.deepStrictEqual(reads, [0, 1, 0]);
    });

    test('renders that overlap one snapshot write coalesce into one later publication', async () => {
        const { controller } = harness();
        let release!: () => void;
        const gate = new Promise<void>(resolve => { release = resolve; });
        const writes: string[] = [];
        controller.writeSnapshot = async () => {
            writes.push(controller.statusBarItem.text);
            await gate;
        };
        controller.statusBarItem.text = 'first';
        const pending = controller.publishSnapshot();
        for (const text of ['second', 'latest']) {
            controller.statusBarItem.text = text;
            void controller.publishSnapshot();
        }
        assert.deepStrictEqual(writes, ['first']);
        release();
        await pending;
        assert.deepStrictEqual(writes, ['first', 'latest']);
    });

    test('an oversized timer cannot become a millisecond loop, including while unfocused', () => {
        let ms: number | undefined;
        const { controller, settings } = harness({}, ((_fn: unknown, delay: number) => { ms = delay; }) as unknown as typeof setInterval);
        controller.focused = false;
        for (const [seconds, expected] of [[1, 20000], [NaN, 120000], [1_500_000, 2_147_483_647]]) {
            settings.set('updateIntervalSeconds', seconds);
            controller.restartTimer();
            assert.strictEqual(ms, expected);
        }
    });

    test('a scan waits for startup and slow heartbeats do not queue up', async () => {
        const { controller } = harness();
        let release!: () => void;
        const ready = new Promise<void>(resolve => { release = resolve; });
        controller.coordinationReady = ready;
        let checks = 0;
        controller.ensureRole = async () => { checks++; };
        controller.leaderTick = async () => {};
        const tick = controller.tick();
        await Promise.resolve();
        assert.strictEqual(checks, 0);
        release();
        await tick;
        assert.strictEqual(checks, 1);
        let finish!: () => void;
        const gate = new Promise<void>(resolve => { finish = resolve; });
        controller.ensureRole = async () => { checks++; await gate; };
        const beats = Array.from({ length: 10 }, () => controller.pollRole());
        finish();
        await Promise.all(beats);
        assert.strictEqual(checks, 2);
        await controller.pollRole();
        assert.strictEqual(checks, 3);
    });

    test('disposing during startup prevents a later heartbeat or scan', async () => {
        let timers = 0;
        const { controller } = harness({}, (() => timers++) as unknown as typeof setInterval);
        let scans = 0;
        controller.ensureContextDefaultsMigrated = async () => {};
        controller.ensureRole = async () => { scans++; };
        controller.coordinationReady = controller.startCoordination();
        const tick = controller.performTick();
        controller.dispose();
        await tick;
        assert.strictEqual(timers, 0);
        assert.strictEqual(scans, 0);
    });
});
