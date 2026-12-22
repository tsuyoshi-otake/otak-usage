import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { summarize } from '../aggregator';
import { emptyCache, isValidCache, ScanCacheData } from '../cache';
import { scanAll } from '../engine';
import { dayKey } from '../period';

const NOW_MS = new Date(2026, 11, 15, 12).getTime();
const DAY = dayKey(NOW_MS);
const MODEL = 'gpt-6.3-astra';
const REQUEST_COST = 6.17;

function timestamp(offset: number): string {
    return new Date(NOW_MS - 120_000 + offset * 1_000).toISOString();
}

function sessionHeader(session: number, offset = 0): string {
    const time = timestamp(offset);
    const id = `fixture-session-${session}`;
    return JSON.stringify({ timestamp: time, type: 'session_meta', payload: { id, timestamp: time } }) + '\n' +
        JSON.stringify({ timestamp: time, type: 'turn_context', payload: { model: MODEL } }) + '\n';
}

function tokenUsage(requests: number) {
    return {
        input_tokens: 200_000 * requests,
        cached_input_tokens: 25_000 * requests,
        output_tokens: 119_000 * requests,
        reasoning_output_tokens: 0,
        total_tokens: 319_000 * requests,
    };
}

function tokenCount(requests: number, offset = requests, usedPercent = requests): string {
    return JSON.stringify({
        timestamp: timestamp(offset),
        type: 'event_msg',
        payload: {
            type: 'token_count',
            info: { last_token_usage: tokenUsage(1), total_token_usage: tokenUsage(requests) },
            rate_limits: { primary: { used_percent: usedPercent, window_minutes: 300 } },
        },
    }) + '\n';
}

function tokenCounts(requests: number): string[] {
    return Array.from({ length: requests }, (_, i) => tokenCount(i + 1));
}

function restore(cache: ScanCacheData): ScanCacheData {
    const restored = JSON.parse(JSON.stringify(cache));
    assert.ok(isValidCache(restored));
    return restored;
}

function assertUsage(cache: ScanCacheData, requests: number): void {
    const usage = cache.days[DAY]?.[`codex/${MODEL}`];
    assert.ok(usage);
    const { input_tokens, cached_input_tokens, output_tokens } = tokenUsage(requests);
    assert.strictEqual(usage.input, input_tokens - cached_input_tokens);
    assert.strictEqual(usage.cachedInput, cached_input_tokens);
    assert.strictEqual(usage.output, output_tokens);
    const { todayCost, monthCost } = summarize(cache.days, DAY).codex;
    assert.strictEqual(todayCost.toFixed(2), (REQUEST_COST * requests).toFixed(2));
    assert.strictEqual(monthCost, todayCost);
}

interface Fixture {
    rollout: string;
    otherRollout: string;
    scan(cache: ScanCacheData): Promise<boolean>;
}

async function withFixture(run: (fixture: Fixture) => Promise<void>): Promise<void> {
    const codexHome = fs.mkdtempSync(path.join(os.tmpdir(), 'otak-usage-codex-replay-'));
    try {
        const dayDir = path.join(codexHome, 'sessions', ...DAY.split('-'));
        fs.mkdirSync(dayDir, { recursive: true });
        await run({
            rollout: path.join(dayDir, 'rollout-original.jsonl'),
            otherRollout: path.join(dayDir, 'rollout-other.jsonl'),
            scan: cache => scanAll(cache, { codexHome }, NOW_MS),
        });
    } finally {
        fs.rmSync(codexHome, { recursive: true, force: true });
    }
}

suite('Codex usage replay', () => {
    test('a pre-fix cache cannot preserve inflated day totals after upgrade', () => {
        assert.strictEqual(isValidCache({ ...emptyCache(), version: 12 }), false);
    });

    test('truncating a non-usage tail preserves all 33 snapshots across cache restore', async () => {
        await withFixture(async ({ rollout, scan }) => {
            const transcript = sessionHeader(1) + tokenCounts(33).join('');
            const tail = JSON.stringify({
                timestamp: timestamp(34), type: 'event_msg', payload: { type: 'task_complete' },
            }) + '\n';
            fs.writeFileSync(rollout, transcript + tail);
            const cache = emptyCache();
            await scan(cache);
            assertUsage(cache, 33);

            fs.truncateSync(rollout, Buffer.byteLength(transcript));
            const resumed = restore(cache);
            await scan(resumed);
            assertUsage(resumed, 33);

            const cold = emptyCache();
            await scan(cold);
            assert.deepStrictEqual(resumed.days, cold.days);
        });
    });

    test('rate-limit updates repeat a snapshot while equal-sized new requests advance it', async () => {
        await withFixture(async ({ rollout, scan }) => {
            fs.writeFileSync(rollout, sessionHeader(1) + tokenCount(1));
            const cache = emptyCache();
            await scan(cache);
            assertUsage(cache, 1);

            fs.appendFileSync(rollout, tokenCount(1, 2, 5));
            const resumed = restore(cache);
            await scan(resumed);
            assertUsage(resumed, 1);

            fs.appendFileSync(rollout, tokenCount(2, 3, 6));
            const advanced = restore(resumed);
            await scan(advanced);
            assertUsage(advanced, 2);

            const cold = emptyCache();
            await scan(cold);
            assert.deepStrictEqual(advanced.days, cold.days);
        });
    });

    test('appending the first 40 snapshots to the same rollout preserves usage', async () => {
        await withFixture(async ({ rollout, scan }) => {
            const counts = tokenCounts(80);
            fs.writeFileSync(rollout, sessionHeader(1) + counts.join(''));
            const cache = emptyCache();
            await scan(cache);
            assertUsage(cache, 80);

            fs.appendFileSync(rollout, counts.slice(0, 40).join(''));
            const resumed = restore(cache);
            await scan(resumed);
            assertUsage(resumed, 80);

            fs.appendFileSync(rollout, tokenCount(81));
            await scan(resumed);
            assertUsage(resumed, 81);

            const cold = emptyCache();
            await scan(cold);
            assert.deepStrictEqual(resumed.days, cold.days);
        });
    });

    for (const [action, relocate] of [['copy', fs.copyFileSync], ['move', fs.renameSync]] as const) {
        test(`a ${action} of the full session preserves usage and accepts a new snapshot`, async () => {
            await withFixture(async ({ rollout, otherRollout, scan }) => {
                fs.writeFileSync(rollout, sessionHeader(1) + tokenCounts(40).join(''));
                const cache = emptyCache();
                await scan(cache);
                assertUsage(cache, 40);

                relocate(rollout, otherRollout);
                const resumed = restore(cache);
                await scan(resumed);
                assertUsage(resumed, 40);

                fs.appendFileSync(otherRollout, tokenCount(41));
                await scan(resumed);
                assertUsage(resumed, 41);

                const cold = emptyCache();
                await scan(cold);
                assert.deepStrictEqual(resumed.days, cold.days);
            });
        });
    }

    test('rewriting either copy retains the union until the last reference disappears', async () => {
        await withFixture(async ({ rollout, otherRollout, scan }) => {
            const file = (n: number) => sessionHeader(1) + tokenCounts(n).join('');
            fs.writeFileSync(rollout, file(10));
            fs.copyFileSync(rollout, otherRollout);
            let cache = emptyCache();
            await scan(cache);
            for (const [path, count, expected] of [
                [rollout, 6, 10], [otherRollout, 3, 6], [rollout, 1, 3],
            ] as const) {
                fs.writeFileSync(path, file(count));
                cache = restore(cache);
                await scan(cache);
                assertUsage(cache, expected);
                const cold = emptyCache();
                await scan(cold);
                assert.deepStrictEqual(cache.days, cold.days);
            }
            fs.truncateSync(rollout);
            fs.truncateSync(otherRollout);
            await scan(cache);
            assert.deepStrictEqual(cache.days, {});
            assert.deepStrictEqual(cache.codexShared, {});
        });
    });

    test('monthly cleanup drops old contributions and copies but preserves rate-limit dedupe', async () => {
        await withFixture(async ({ rollout, otherRollout, scan }) => {
            const nextMonth = new Date(2027, 0, 1, 12).getTime();
            const codexHome = path.resolve(path.dirname(rollout), '../../../..');
            const current = (n: number) => {
                const event = JSON.parse(tokenCount(n));
                event.timestamp = new Date(nextMonth + n).toISOString();
                return JSON.stringify(event) + '\n';
            };
            fs.writeFileSync(rollout, sessionHeader(1) + tokenCount(1));
            fs.copyFileSync(rollout, otherRollout);
            const cache = emptyCache();
            await scan(cache);
            assertUsage(cache, 1);
            for (const file of [rollout, otherRollout]) {
                fs.appendFileSync(file, current(1) + current(2));
                fs.utimesSync(file, new Date(nextMonth), new Date(nextMonth));
            }
            await scanAll(cache, { codexHome }, nextMonth);
            assert.strictEqual(summarize(cache.days, dayKey(nextMonth)).codex.monthCost, REQUEST_COST);
            assert.strictEqual(Object.keys(cache.codexShared ?? {}).length, 1);
            for (const file of Object.values(cache.files)) {
                assert.strictEqual(file.contrib?.[DAY], undefined);
                assert.strictEqual(file.codexKeys?.[DAY], undefined);
            }
            const cold = emptyCache();
            await scanAll(cold, { codexHome }, nextMonth);
            assert.deepStrictEqual(cache.days, cold.days);
        });
    });

    test('a missing cumulative counter falls back to the timestamp', async () => {
        await withFixture(async ({ rollout, scan }) => {
            const legacy = (offset: number) => {
                const record = JSON.parse(tokenCount(1, offset));
                delete record.payload.info.total_token_usage;
                return JSON.stringify(record) + '\n';
            };
            fs.writeFileSync(rollout, sessionHeader(1) + legacy(1) + legacy(1) + legacy(2));
            const cache = emptyCache();
            await scan(cache);
            assertUsage(cache, 2);
        });
    });

    test('different sessions with equal times and cumulative totals contribute independently', async () => {
        await withFixture(async ({ rollout, otherRollout, scan }) => {
            fs.writeFileSync(rollout, sessionHeader(1) + tokenCount(1));
            const cache = emptyCache();
            await scan(cache);
            assertUsage(cache, 1);

            fs.writeFileSync(otherRollout, sessionHeader(2) + tokenCount(1));
            const resumed = restore(cache);
            await scan(resumed);
            assertUsage(resumed, 2);

            const cold = emptyCache();
            await scan(cold);
            assert.deepStrictEqual(resumed.days, cold.days);
        });
    });
});
