import { DayBuckets, isTokenCount, TokenUsage, UsageEvent } from './types';

/**
 * v2: fast-mode Claude usage moved to "<model>-fast" buckets.
 * v3: dedupe records carry the counted usage so a later (final) Claude
 * snapshot can supersede an earlier partial one instead of being dropped.
 * v4: force a one-time re-ingest after 1.2.0 installs that may have retained
 * stale file offsets while cost rendering was blocked by RTK stats refresh.
 * v5: capture per-turn long-context pricing and skip replayed Codex usage that
 * appears before the first model-bearing turn_context in forked sessions.
 * v6: the month-wide dedupe map (50k records, ~10 MB of persisted state) is
 * replaced by the per-file `seen`/`pend` windows below.
 * v7: `codex-auto-review` bills flat as gpt-5.4, so history ingested under the
 * previous date-based resolution has to be re-attributed out of its gpt-5.5 and
 * gpt-5.x-codex buckets.
 * v8: Claude lines without message.id+requestId get a fallback identity, and
 * Codex listing walks every sessions/YYYY/MM folder (mtime-filtered) so a
 * long-lived rollout is not dropped after two calendar months.
 * v9: Claude requests above a model's prompt threshold (Haiku 5.5: 100K) carry
 * long-context counters, including cache reads and writes.
 * v10: reclassify GPT-6.1 Terra requests above 272K with long-context counters.
 * v11: reclassify GPT-6.2 Astra/Sol requests above 272K with long-context
 * counters; they were ingested as unknown models without a threshold.
 * v12: reclassify GPT-6.3 Astra requests above 272K with long-context counters
 * (#85); they were scanned while the model had no pricing entry.
 * v13: track each transcript's identity and contribution so a rewrite can
 * replace its previous totals. Index Codex usage across copied rollouts and
 * rebuild any totals inflated by replays or rate-limit notifications (#77).
 * Older caches must be re-ingested.
 */
export const CACHE_VERSION = 13;

/**
 * A record that may still be superseded. Claude logs a streaming partial
 * snapshot and then a final one under the same message.id:requestId, so the
 * partial's contribution has to be subtracted before the final one is added —
 * which needs the day and bucket it landed in plus the usage it contributed.
 */
export interface PendRecord {
    /** hashKey() of the dedupe key. */
    h: number;
    /** Day bucket (YYYY-MM-DD) the usage was added to. */
    d: string;
    /** provider/model bucket key the usage was added to. */
    b: string;
    /** The usage already accumulated for this key. */
    u: TokenUsage;
}

export interface FileState {
    size: number;
    mtimeMs: number;
    /** Byte offset just past the last complete line already ingested. */
    offset: number;
    /**
     * Filesystem identity of the file at `offset`. An atomic rename-replace
     * keeps a plausible size/mtime while changing this, which is how the swap
     * is detected.
     */
    ino?: number;
    /** Codex only: model announced by the last turn_context seen in this file. */
    lastModel?: string;
    /** Hash of the rollout's session_meta.id. Independent sessions may use identical token counts. */
    codexSession?: number;
    /** Exact Codex event identities, grouped for monthly eviction. No log text. */
    codexKeys?: Record<string, number[]>;
    /**
     * hashKey() of the dedupe keys most recently ingested from this file,
     * oldest first. For Codex this also catches a new timestamp on a
     * rate-limit notification carrying the same cumulative usage.
     */
    seen?: number[];
    /** The tail of `seen` that still carries supersede state (Claude only). */
    pend?: PendRecord[];
    /**
     * This file's own contribution to `days` (same day -> bucket -> usage
     * shape). A rewrite replays the file in full and swaps this for what the
     * file still contains, so retained records are never billed twice.
     */
    contrib?: DayBuckets;
}

export interface ScanCacheData {
    version: number;
    files: Record<string, FileState>;
    days: DayBuckets;
    /** Only events shared by multiple rollouts need a reversible correction. */
    codexShared?: Record<number, UsageEvent>;
    /**
     * Month (YYYY-MM) the retained day buckets belong to. Days and file states
     * can only fall out of retention when this rolls over, so the O(files)
     * prune runs on that tick alone instead of on every tick.
     */
    month?: string;
}

/**
 * Window depth for Claude transcripts. The deepest measured gap between two
 * occurrences of one message.id:requestId is 467 records — resumed sessions
 * replay their history verbatim — so 512 covers the observed worst case.
 */
export const SEEN_CAP_CLAUDE = 512;

/**
 * Recent Codex snapshots in one rollout. Longer exact replays are handled
 * separately by the retained event index.
 */
export const SEEN_CAP_CODEX = 32;

/**
 * How many trailing records keep their supersede state. Every measured Claude
 * partial/final pair sits within 24 records of itself; deeper repeats are
 * history replays that never grow (0 of 1,281 observed), so presence alone is
 * the right answer for them.
 */
export const PEND_CAP = 32;

/**
 * Drop supersede state for files idle longer than this. A partial and its
 * final are written within one streamed response (13.2 min at the measured
 * worst case), and the partial itself refreshes mtime, so a file cannot go
 * this quiet while a pair is still open.
 */
export const PEND_RETENTION_MS = 30 * 60_000;

/**
 * 53-bit digest of a dedupe key. Keys run 40-90 characters, so retaining them
 * verbatim would cost more than the map this replaces, while a 53-bit value
 * still fits a plain JSON number.
 */
export function hashKey(key: string): number {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < key.length; i++) {
        const c = key.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193);
        h2 = Math.imul(h2 + c, 0x85ebca6b) ^ (h1 >>> 13);
    }
    // 21 high bits from h2 + 32 bits from h1 = 53 bits, the exact integer range.
    return (h2 >>> 11) * 0x1_0000_0000 + (h1 >>> 0);
}

export function emptyCache(): ScanCacheData {
    return { version: CACHE_VERSION, files: {}, days: {} };
}

export function isValidCache(raw: unknown): raw is ScanCacheData {
    if (!isRecord(raw) || raw.version !== CACHE_VERSION || !isRecord(raw.files) || !isDayBuckets(raw.days)) {
        return false;
    }
    // A rewritten file subtracts its stored contribution from the published
    // totals. Validate those buckets too, without walking individual replay keys.
    return Object.values(raw.files).every(file =>
        isRecord(file) && (file.contrib === undefined || isDayBuckets(file.contrib)));
}

const BASE_COUNTERS: (keyof TokenUsage)[] = ['input', 'cachedInput', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h', 'output'];

/** Both persisted scan results and follower snapshots feed the same cost arithmetic. */
export function isDayBuckets(raw: unknown): raw is DayBuckets {
    if (!isRecord(raw)) {
        return false;
    }
    for (const [day, buckets] of Object.entries(raw)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isRecord(buckets)) {
            return false;
        }
        const date = new Date(day);
        if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
            return false;
        }
        for (const [key, usage] of Object.entries(buckets)) {
            if (!/^(?:claude|codex)\/\S/.test(key) || !isRecord(usage)
                || !BASE_COUNTERS.every(field => Object.hasOwn(usage, field))
                || !Object.values(usage).every(isTokenCount)) {
                return false;
            }
        }
    }
    return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
