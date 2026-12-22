import { FileState, ScanCacheData, hashKey } from '../cache';
import { DedupeWindow, hasSeen, remember } from '../dedupe';
import { dayKey } from '../period';
import { TokenUsage, UsageEvent, bucketKey } from '../types';

// Rebuild once after loading a cache. Normal appends touch only the new keys.
// Counts, rather than a boolean, let either of two copied files be rewritten.
const indexes = new WeakMap<ScanCacheData, Map<number, number>>();

function indexFor(cache: ScanCacheData): Map<number, number> {
    let index = indexes.get(cache);
    if (!index) {
        index = new Map();
        for (const file of Object.values(cache.files)) {
            for (const keys of Object.values(file.codexKeys ?? {})) {
                for (const key of keys) {
                    index.set(key, (index.get(key) ?? 0) + 1);
                }
            }
        }
        indexes.set(cache, index);
    }
    return index;
}

export function pruneCodexHistory(cache: ScanCacheData, firstDay: string): void {
    indexes.delete(cache);
    for (const file of Object.values(cache.files)) {
        for (const day of Object.keys(file.codexKeys ?? {})) {
            if (day < firstDay) { delete file.codexKeys![day]; }
        }
    }
    if (cache.codexShared) {
        for (const [key, event] of Object.entries(cache.codexShared)) {
            if (dayKey(event.timestamp) < firstDay) { delete cache.codexShared[Number(key)]; }
        }
    }
}

interface Corrections {
    add(event: UsageEvent): void;
    subtract(day: string, key: string, usage: TokenUsage): void;
}

/** Staged with one JSONL read. Nothing shared changes until the stream closes successfully. */
export class CodexReplay {
    // Ordinary events only need their key and day. Keep counters while reading
    // a potential overlap, in case another file still owns it at commit.
    private readonly added = new Map<number, string | UsageEvent>();
    private readonly index: Map<number, number>;
    private previous?: Set<number>;

    constructor(private readonly cache: ScanCacheData, private readonly prior: FileState | undefined, private readonly restart: boolean) {
        this.index = indexFor(cache);
    }

    accept(event: UsageEvent & { cumulative?: number }, window: DedupeWindow, session: number | undefined, monthStartMs: number): boolean {
        const { input, cachedInput, output } = event.usage;
        const usage = `${input}:${cachedInput}:${output}`;
        // A rate-limit update can repeat the previous last_token_usage at a
        // new time. Equal-sized genuine requests advance the cumulative count.
        const position = event.cumulative === undefined ? `time:${event.timestamp}` : `total:${event.cumulative}`;
        const snapshot = hashKey(`${session}:${position}:${usage}`);
        if (hasSeen(window, snapshot)) { return false; }
        remember(window, snapshot, undefined);
        // Remember the preceding snapshot even if a pure rate-limit update
        // was the first event of this month.
        if (event.timestamp < monthStartMs) { return false; }

        // An unnamed rollout needs its original timestamp to distinguish it
        // from unrelated sessions with the same cumulative counters.
        const day = dayKey(event.timestamp);
        const origin = session === undefined ? event.timestamp : session;
        const key = hashKey(`${day}:${event.model}:${origin}:${position}:${usage}`);
        if (this.added.has(key)) { return false; }
        if (!this.restart && this.index.has(key) && this.prior?.codexKeys) {
            this.previous ??= new Set(Object.values(this.prior.codexKeys).flat());
            if (this.previous.has(key)) { return false; }
        }
        this.added.set(key, this.index.has(key) ? event : day);
        return true;
    }

    /** File contributions include shared events. Cancel each extra copy in the global total only. */
    commit(next: FileState, totals: Corrections): void {
        if (this.restart) {
            for (const keys of Object.values(this.prior?.codexKeys ?? {})) {
                for (const key of keys) {
                    const count = this.index.get(key)!;
                    if (count === 1) {
                        this.index.delete(key);
                    } else {
                        // The file's full contribution was subtracted. Another
                        // copy still owns this usage, so restore it once.
                        totals.add(this.cache.codexShared![key]);
                        if (count === 2) { delete this.cache.codexShared![key]; }
                        this.index.set(key, count - 1);
                    }
                }
            }
            delete next.codexKeys;
        }
        for (const [key, entry] of this.added) {
            const count = this.index.get(key) ?? 0;
            const day = typeof entry === 'string' ? entry : dayKey(entry.timestamp);
            if (count > 0 && typeof entry !== 'string') {
                (this.cache.codexShared ??= {})[key] = entry;
                totals.subtract(day, bucketKey(entry.provider, entry.model), entry.usage);
            }
            this.index.set(key, count + 1);
            ((next.codexKeys ??= {})[day] ??= []).push(key);
        }
    }
}
