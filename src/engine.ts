import { addEvent, pruneDaysBefore } from './aggregator';
import {
    FileState,
    PEND_RETENTION_MS,
    SEEN_CAP_CLAUDE,
    SEEN_CAP_CODEX,
    ScanCacheData,
    hashKey,
} from './cache';
import { DedupeWindow, closeWindow, hasSeen, openWindow, pendingFor, remember } from './dedupe';
import { dayKey, startOfMonth } from './period';
import { DayBuckets, TokenUsage, UsageEvent, addUsage, bucketKey, emptyUsage, subtractUsage, totalTokens } from './types';
import { visitNewLines } from './scanner/jsonlReader';
import { iterClaudeFiles, parseClaudeLine } from './scanner/claudeScanner';
import { CodexParseState, iterCodexFiles, parseCodexLine } from './scanner/codexScanner';
import { ScanIndex, ScannedFile } from './scanner/scanIndex';

export interface ScanTargets {
    /** undefined = provider directory not found / disabled */
    claudeDir?: string;
    codexHome?: string;
}

/**
 * Incrementally ingest new log lines into cache.days. Only files modified
 * this month are listed; within each file only bytes past the cached offset
 * are read. Returns true if anything in the cache changed (caller persists).
 *
 * `index` carries the directory listings and stat backoff between ticks; pass
 * the same instance every tick to get them. Omitting it walks the tree in full,
 * which is what a one-shot caller wants.
 */
export async function scanAll(
    cache: ScanCacheData,
    targets: ScanTargets,
    nowMs: number,
    index: ScanIndex = new ScanIndex(),
): Promise<boolean> {
    const monthStartMs = startOfMonth(nowMs);
    const monthStartDay = dayKey(monthStartMs);
    const month = monthStartDay.slice(0, 7);
    let changed = false;

    // Nothing can age out of the retained window until the month rolls over,
    // so the two O(files) prunes run on that tick alone. Dropping the index
    // here both clears bookkeeping for paths that just fell out of scope and
    // forces one full walk a month as a backstop against a missed listing.
    if (cache.month !== month) {
        pruneDaysBefore(cache.days, monthStartDay);
        pruneStaleFileStates(cache, monthStartMs);
        index.reset();
        cache.month = month;
        changed = true;
    }

    const [claudeChanged, codexChanged] = await Promise.all([
        targets.claudeDir
            ? scanClaudeFiles(cache, iterClaudeFiles(targets.claudeDir, monthStartMs, index, nowMs), monthStartMs, nowMs)
            : Promise.resolve(false),
        targets.codexHome
            ? scanCodexFiles(cache, iterCodexFiles(targets.codexHome, nowMs, monthStartMs, index), monthStartMs, nowMs)
            : Promise.resolve(false),
    ]);

    return claudeChanged || codexChanged || changed;
}

async function scanClaudeFiles(cache: ScanCacheData, files: AsyncIterable<ScannedFile>, monthStartMs: number, nowMs: number): Promise<boolean> {
    let changed = false;
    for await (const file of files) {
        changed = (await ingestFile(cache, file, nowMs, SEEN_CAP_CLAUDE, true, (line, _state, window, transaction) => {
            const parsed = parseClaudeLine(line);
            if (!parsed || parsed.event.timestamp < monthStartMs) {
                return undefined;
            }
            const ev = parsed.event;
            // No dedupe key -> count as-is via the normal add path.
            if (!parsed.dedupeKey) {
                return ev;
            }
            const h = hashKey(parsed.dedupeKey);
            const day = dayKey(ev.timestamp);
            const bucket = bucketKey(ev.provider, ev.model);
            if (!hasSeen(window, h)) {
                transaction.add(ev);
                remember(window, h, { h, d: day, b: bucket, u: { ...ev.usage } });
                return undefined; // already added directly
            }
            // Same request logged again: Claude streams a partial snapshot
            // (small output_tokens) then a final record that shares input/cache
            // but has the complete output. Keep the larger (final) one by
            // subtracting the earlier contribution and re-adding the final.
            // A repeat with no supersede state left is a replayed history
            // record, which never grows — presence alone settles it.
            const prev = pendingFor(window, h);
            if (prev && totalTokens(ev.usage) > totalTokens(prev.u)) {
                transaction.subtract(prev.d, prev.b, prev.u);
                transaction.add(ev);
                remember(window, h, { h, d: day, b: bucket, u: { ...ev.usage } });
            }
            return undefined; // handled directly; never double-add
        })) || changed;
    }
    return changed;
}

async function scanCodexFiles(cache: ScanCacheData, files: AsyncIterable<ScannedFile>, monthStartMs: number, nowMs: number): Promise<boolean> {
    let changed = false;
    for await (const file of files) {
        changed = (await ingestFile(cache, file, nowMs, SEEN_CAP_CODEX, false, (line, state, window) => {
            const parseState: CodexParseState = { lastModel: state.lastModel };
            const event = parseCodexLine(line, parseState);
            state.lastModel = parseState.lastModel;
            if (!event || event.timestamp < monthStartMs) {
                return undefined;
            }
            // Codex has no native turn id, but a token_count duplicated across
            // distinct lines (e.g. a turn logged twice) would otherwise be
            // double-billed. A distinct timestamp+token tuple identifies a turn:
            // two real turns never share a millisecond and an identical count.
            const u = event.usage;
            const h = hashKey(`codex:${event.timestamp}:${u.input}:${u.cachedInput}:${u.output}`);
            if (hasSeen(window, h)) {
                return undefined;
            }
            remember(window, h, undefined);
            return event;
        })) || changed;
    }
    return changed;
}

type LineHandler = (line: string, state: FileState, window: DedupeWindow, transaction: UsageTransaction) => UsageEvent | undefined;

async function ingestFile(
    cache: ScanCacheData,
    file: ScannedFile,
    nowMs: number,
    seenCap: number,
    wantPend: boolean,
    handle: LineHandler,
): Promise<boolean> {
    const state: FileState | undefined = cache.files[file.path];
    // Truncated past the read head, or swapped out by an atomic rename-replace
    // (which keeps a plausible size/mtime but changes filesystem identity).
    const restart = !!state && (
        state.offset > file.size ||
        (state.ino !== undefined && !!file.ino && state.ino !== file.ino));
    if (state && !restart && state.offset === file.size) {
        // Nothing new; refresh metadata only if it drifted.
        let touched = false;
        if (state.size !== file.size || state.mtimeMs !== file.mtimeMs) {
            state.size = file.size;
            state.mtimeMs = file.mtimeMs;
            touched = true;
        }
        // Supersede state is dead weight once the file has gone quiet, and
        // this path would otherwise keep it alive for the whole month.
        if (state.pend && nowMs - file.mtimeMs > PEND_RETENTION_MS) {
            delete state.pend;
            touched = true;
        }
        return touched;
    }
    const next: FileState = state ? { ...state } : { size: 0, mtimeMs: 0, offset: 0 };
    next.ino = file.ino;
    const transaction = new UsageTransaction(cache.days);
    let result;
    let window: DedupeWindow;
    if (restart) {
        // A rewrite makes the old offset meaningless: replay the file with a
        // fresh window and swap its recorded contribution for what it still
        // contains. Reusing the bounded window here is what used to re-bill
        // every retained record — each replayed key evicted a still-valid one
        // before the replay reached it.
        window = openWindow(undefined, seenCap);
        delete next.lastModel;
        const replayed: DayBuckets = {};
        const replayTx = new UsageTransaction(replayed);
        try {
            result = await visitNewLines(file.path, 0, (line) => {
                const event = handle(line, next, window, replayTx);
                if (event) {
                    replayTx.add(event);
                }
            });
        } catch {
            return false; // unreadable right now; retry next tick
        }
        replayTx.commit();
        for (const [day, buckets] of Object.entries(next.contrib ?? {})) {
            for (const [key, usage] of Object.entries(buckets)) {
                transaction.subtract(day, key, usage);
            }
        }
        for (const [day, buckets] of Object.entries(replayed)) {
            for (const [key, usage] of Object.entries(buckets)) {
                transaction.addUsage(day, key, usage);
            }
        }
        next.contrib = replayed;
    } else {
        // The dedupe window bridges adjacent appends; it never survives a
        // whole-file replay, which is why restarts take the other branch.
        window = openWindow(state, seenCap);
        try {
            result = await visitNewLines(file.path, next.offset, (line) => {
                const event = handle(line, next, window, transaction);
                if (event) {
                    transaction.add(event);
                }
            });
        } catch {
            return false; // unreadable right now; retry next tick
        }
        transaction.applyDeltaTo(next.contrib ??= {});
    }
    // An actively written log usually ends in a partial line, so `offset` stays
    // short of `size` and this path runs every tick. Reporting a change only
    // when one actually happened keeps those ticks from re-persisting the cache.
    const changed = restart ||
        result.newOffset !== next.offset ||
        next.size !== file.size ||
        next.mtimeMs !== file.mtimeMs;
    next.size = file.size;
    next.mtimeMs = file.mtimeMs;
    next.offset = result.newOffset;
    if (changed) {
        closeWindow(window, next, wantPend && nowMs - file.mtimeMs <= PEND_RETENTION_MS);
    }
    if (next.contrib && Object.keys(next.contrib).length === 0) {
        delete next.contrib;
    }
    transaction.commit();
    cache.files[file.path] = next;
    return changed;
}

/** Drop file states whose mtime fell out of the current month (no longer listed). */
function pruneStaleFileStates(cache: ScanCacheData, monthStartMs: number): boolean {
    let changed = false;
    for (const [p, state] of Object.entries(cache.files)) {
        if (state.mtimeMs < monthStartMs) {
            delete cache.files[p];
            changed = true;
        }
    }
    return changed;
}

/** Copy only touched buckets; a failed file never changes committed accounting. */
class UsageTransaction {
    private readonly staged: DayBuckets = {};
    constructor(private readonly committed: DayBuckets) { }

    private touch(day: string, key: string): void {
        const bucket = this.staged[day] ??= {};
        if (!bucket[key] && this.committed[day]?.[key]) {
            bucket[key] = { ...this.committed[day][key] };
        }
    }
    add(event: UsageEvent): void {
        this.touch(dayKey(event.timestamp), bucketKey(event.provider, event.model));
        addEvent(this.staged, event);
    }
    /** Add raw usage to a day/bucket already known by its keys. */
    addUsage(day: string, key: string, usage: TokenUsage): void {
        this.touch(day, key);
        addUsage((this.staged[day][key] ??= emptyUsage()), usage);
    }
    subtract(day: string, key: string, usage: TokenUsage): void {
        this.touch(day, key);
        const prior = this.staged[day][key];
        if (prior) { subtractUsage(prior, usage); }
    }
    /**
     * Merge this transaction's net effect into another DayBuckets, e.g. a
     * file's contribution record. Staged buckets are replacement values
     * (committed + delta), so the delta is staged minus the still-committed
     * value — call before commit().
     */
    applyDeltaTo(target: DayBuckets): void {
        for (const [day, buckets] of Object.entries(this.staged)) {
            for (const [key, usage] of Object.entries(buckets)) {
                const t = ((target[day] ??= {})[key] ??= emptyUsage());
                const prior = this.committed[day]?.[key];
                if (prior) {
                    subtractUsage(t, prior);
                }
                addUsage(t, usage);
            }
        }
    }
    commit(): void {
        for (const [day, bucket] of Object.entries(this.staged)) {
            Object.assign(this.committed[day] ??= {}, bucket);
        }
    }
}
