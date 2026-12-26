import * as assert from 'assert';
import { effectiveLimits, withCodexBankedResets, LIMITS_FRESHNESS_MS } from '../limits';

suite('independent banked freshness #60', () => {
    const now = 1_900_000_000_000;
    const old = now - LIMITS_FRESHNESS_MS - 1;
    test('rereading the same rollout preserves a more recent API count of zero', () => {
        const log = { asOfMs: old, primary: { usedPercent: 20 }, bankedResets: 7 };
        const fetched = withCodexBankedResets(log, undefined, 0, now);
        const next = withCodexBankedResets(log, fetched, undefined, now + 1000);
        assert.strictEqual(next?.bankedResets, 0);
        assert.strictEqual(next?.bankedResetsAsOfMs, now);
        assert.strictEqual(effectiveLimits(next, now + 1000)?.bankedResets, 0);
    });
    test('a count-only log updates the count without discarding or refreshing windows', () => {
        const previous = { asOfMs: old, primary: { usedPercent: 50 }, bankedResets: 3 };
        const next = withCodexBankedResets({ asOfMs: now, bankedResets: 2 }, previous, undefined, now);
        assert.strictEqual(next?.primary?.usedPercent, 50);
        assert.strictEqual(next?.asOfMs, old);
        assert.strictEqual(effectiveLimits(next, now)?.primary, undefined);
        assert.strictEqual(effectiveLimits(next, now)?.bankedResets, 2);
    });
    test('fresh count survives expired windows, including follower serialization', () => {
        const combined = withCodexBankedResets({ asOfMs: old, primary: { usedPercent: 90 } }, undefined, 4, now);
        const effective = effectiveLimits(JSON.parse(JSON.stringify(combined)), now);
        assert.strictEqual(effective?.bankedResets, 4);
        assert.strictEqual(effective?.primary, undefined);
    });
    test('banked-only updates refresh zero, failures do not extend freshness', () => {
        const previous = withCodexBankedResets(undefined, undefined, 2, old);
        const updated = withCodexBankedResets(undefined, previous, 0, now);
        assert.strictEqual(effectiveLimits(updated, now)?.bankedResets, 0);
        const failed = withCodexBankedResets(undefined, updated, undefined, now + LIMITS_FRESHNESS_MS + 1);
        assert.strictEqual(effectiveLimits(failed, now + LIMITS_FRESHNESS_MS + 1), undefined);
    });
    test('fresh windows do not revive a stale retained count', () => {
        const updated = withCodexBankedResets({ asOfMs: now, primary: { usedPercent: 20 } }, { asOfMs: old, bankedResets: 2 }, undefined, now);
        const effective = effectiveLimits(updated, now);
        assert.strictEqual(effective?.primary?.usedPercent, 20);
        assert.strictEqual(effective?.bankedResets, undefined);
    });
    test('older candidate cannot replace newer retained windows #61', () => {
        const result = withCodexBankedResets({ asOfMs: old, primary: { usedPercent: 90 } }, { asOfMs: now, primary: { usedPercent: 20 } }, 4, now);
        assert.strictEqual(result?.primary?.usedPercent, 20);
        assert.strictEqual(result?.bankedResets, 4);
    });
});
