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
import { DayBuckets, Provider, TokenUsage, UsageEvent, addUsage, bucketKey, emptyUsage, subtractUsage, totalTokens } from './types';
import { visitNewLines } from './scanner/jsonlReader';
import { iterClaudeFiles, parseClaudeLine } from './scanner/claudeScanner';
import { iterCodexFiles, parseCodexLine } from './scanner/codexScanner';
import { CodexReplay, pruneCodexHistory } from './scanner/codexReplay';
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
    // so history cleanup can run on that tick alone. Dropping the index
    // here both clears bookkeeping for paths that just fell out of scope and
    // forces one full walk a month as a backstop against a missed listing.
    if (cache.month !== month) {
        pruneDaysBefore(cache.days, monthStartDay);
        pruneStaleFileStates(cache, monthStartMs, monthStartDay);
        pruneCodexHistory(cache, monthStartDay);
        index.reset();
        cache.month = month;
        changed = true;
    }

    const [claudeChanged, codexChanged] = await Promise.all([
        targets.claudeDir
            ? scanFiles(cache, 'claude', iterClaudeFiles(targets.claudeDir, monthStartMs, index, nowMs), monthStartMs, nowMs)
            : Promise.resolve(false),
        targets.codexHome
            ? scanFiles(cache, 'codex', iterCodexFiles(targets.codexHome, nowMs, monthStartMs, index), monthStartMs, nowMs)
            : Promise.resolve(false),
    ]);

    return claudeChanged || codexChanged || changed;
}

async function scanFiles(
    cache: ScanCacheData, provider: Provider, files: AsyncIterable<ScannedFile>, monthStartMs: number, nowMs: number,
): Promise<boolean> {
    let changed = false;
    for await (const file of files) {
        changed = (await ingestFile(cache, file, nowMs, provider, monthStartMs)) || changed;
    }
    return changed;
}

function ingestClaudeLine(line: string, window: DedupeWindow, transaction: UsageTransaction, monthStartMs: number): void {
    const parsed = parseClaudeLine(line);
    if (!parsed || parsed.event.timestamp < monthStartMs) {
        return;
    }
    const ev = parsed.event;
    // No dedupe key -> count as-is via the normal add path.
    if (!parsed.dedupeKey) {
        transaction.add(ev);
        return;
    }
    const h = hashKey(parsed.dedupeKey);
    const day = dayKey(ev.timestamp);
    const bucket = bucketKey(ev.provider, ev.model);
    if (!hasSeen(window, h)) {
        transaction.add(ev);
        remember(window, h, { h, d: day, b: bucket, u: { ...ev.usage } });
        return; // already added directly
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
}

async function ingestFile(
    cache: ScanCacheData,
    file: ScannedFile,
    nowMs: number,
    provider: Provider,
    monthStartMs: number,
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
    const next: FileState = state && !restart ? { ...state } : { size: 0, mtimeMs: 0, offset: 0 };
    next.ino = file.ino;
    const window = openWindow(next, provider === 'claude' ? SEEN_CAP_CLAUDE : SEEN_CAP_CODEX);
    const codex = provider === 'codex' ? new CodexReplay(cache, state, restart) : undefined;
    const transaction = new UsageTransaction(cache.days);
    const replayed: DayBuckets = {};
    const target = restart ? new UsageTransaction(replayed) : transaction;
    let result;
    try {
        result = await visitNewLines(file.path, next.offset, line => {
            if (!codex) {
                ingestClaudeLine(line, window, target, monthStartMs);
                return;
            }
            const event = parseCodexLine(line, next);
            if (event && codex.accept(event, window, next.codexSession, monthStartMs)) {
                target.add(event);
            }
        });
    } catch {
        return false; // unreadable right now; retry next tick with the previous checkpoint
    }
    if (restart) {
        // Replacing the file's contribution as a unit keeps a long replay
        // independent of the size of the recent snapshot window.
        target.commit();
        for (const [day, buckets] of Object.entries(state.contrib ?? {})) {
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
        transaction.applyDeltaTo(next.contrib ??= {});
    }
    codex?.commit(next, transaction);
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
        closeWindow(window, next, provider === 'claude' && nowMs - file.mtimeMs <= PEND_RETENTION_MS);
    }
    if (next.contrib && Object.keys(next.contrib).length === 0) {
        delete next.contrib;
    }
    transaction.commit();
    cache.files[file.path] = next;
    return changed;
}

/** Drop file states whose mtime fell out of the current month (no longer listed). */
function pruneStaleFileStates(cache: ScanCacheData, monthStartMs: number, firstDay: string): void {
    for (const [p, state] of Object.entries(cache.files)) {
        if (state.mtimeMs < monthStartMs) {
            delete cache.files[p];
        } else if (state.contrib) {
            pruneDaysBefore(state.contrib, firstDay);
        }
    }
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
            const committed = this.committed[day] ??= {};
            let removed = false;
            for (const [key, usage] of Object.entries(bucket)) {
                if (totalTokens(usage) === 0) {
                    delete committed[key];
                    removed = true;
                } else {
                    committed[key] = usage;
                }
            }
            if (removed && Object.keys(committed).length === 0) { delete this.committed[day]; }
        }
    }
}
