import * as path from 'path';
import { hashKey } from '../cache';
import { isLongContextRequest } from '../pricing';
import { isTokenCount, TokenUsage, UsageEvent } from '../types';
import { resolveCodexModel } from './codexAutoReview';
import { ScanIndex, ScannedFile } from './scanIndex';

/**
 * List Codex rollout files under sessions/YYYY/MM. The current calendar month
 * is listed in full; older month folders keep only files with
 * mtime >= minMtimeMs (month start for accounting, or a tighter window for
 * rate-limit tails). A session that began two or more months ago and is still
 * being appended stays visible as long as its file mtime moved this month.
 */
export async function listCodexFiles(codexHome: string, nowMs: number, minMtimeMs: number): Promise<ScannedFile[]> {
    const out: ScannedFile[] = [];
    for await (const file of iterCodexFiles(codexHome, nowMs, minMtimeMs)) {
        out.push(file);
    }
    return out;
}

/**
 * A caller that keeps its ScanIndex across passes gets incremental listing and
 * age-based stat backoff. The default is a throwaway index, i.e. a full walk.
 */
export async function* iterCodexFiles(
    codexHome: string,
    nowMs: number,
    minMtimeMs: number,
    index: ScanIndex = new ScanIndex(),
): AsyncGenerator<ScannedFile> {
    const now = new Date(nowMs);
    const currentYear = String(now.getFullYear());
    const currentMonth = String(now.getMonth() + 1).padStart(2, '0');
    const sessionsRoot = path.join(codexHome, 'sessions');
    const years = await index.listDir(sessionsRoot, nowMs);
    if (!years) {
        return;
    }
    for (const year of years.dirs) {
        if (!/^\d{4}$/.test(year)) {
            continue;
        }
        const yearDir = path.join(sessionsRoot, year);
        const months = await index.listDir(yearDir, nowMs);
        if (!months) {
            continue;
        }
        for (const month of months.dirs) {
            if (!/^\d{2}$/.test(month)) {
                continue;
            }
            const floor = year === currentYear && month === currentMonth ? 0 : minMtimeMs;
            yield* walkMonth(path.join(yearDir, month), floor, index, nowMs);
        }
    }
}

async function* walkMonth(dir: string, minMtimeMs: number, index: ScanIndex, nowMs: number): AsyncGenerator<ScannedFile> {
    const month = await index.listDir(dir, nowMs);
    if (!month) {
        return;
    }
    for (const day of month.dirs) {
        const dayDir = path.join(dir, day);
        const listing = await index.listDir(dayDir, nowMs);
        if (!listing) {
            continue;
        }
        for (const name of listing.files) {
            const file = await index.statFile(path.join(dayDir, name), nowMs);
            if (file && file.mtimeMs >= minMtimeMs) {
                yield file;
            }
        }
    }
}

/**
 * Per-file parse state. The model is announced by a separate turn_context
 * event, so it must survive across incremental reads of the same file —
 * callers persist lastModel in the scan cache.
 */
export interface CodexParseState {
    lastModel?: string;
    codexSession?: number;
}

/**
 * Parse one rollout line. token_count events carry both total_token_usage
 * (session snapshot, used only to identify repeats) and last_token_usage
 * (the incremental amount to accumulate). In rollout data, cached_input_tokens
 * is a subset of input_tokens and reasoning tokens are included in
 * output_tokens (total_tokens == input_tokens + output_tokens), so cost is
 * (input - cached) * in + cached * cachedIn + output * out.
 */
export function parseCodexLine(line: string, state: CodexParseState): (UsageEvent & { cumulative?: number }) | undefined {
    let rec: any;
    try {
        rec = JSON.parse(line);
    } catch {
        return undefined;
    }
    const payload = rec?.payload;
    if (rec?.type === 'session_meta' && typeof payload?.id === 'string' && payload.id) {
        state.codexSession = hashKey(payload.id);
        return undefined;
    }
    if (rec?.type === 'turn_context' && typeof payload?.model === 'string') {
        state.lastModel = /^\S/.test(payload.model) ? payload.model : undefined;
        return undefined;
    }
    if (rec?.type !== 'event_msg' || payload?.type !== 'token_count') {
        return undefined;
    }
    const last = payload.info?.last_token_usage;
    if (!last || typeof last !== 'object' || Array.isArray(last) || typeof rec.timestamp !== 'string') {
        return undefined;
    }
    // Forked/resumed rollout files can replay historical token_count records
    // before their first turn_context. They have no reliable model attribution
    // and were already counted in the source session, so do not ingest them.
    if (!state.lastModel) {
        return undefined;
    }
    const timestamp = Date.parse(rec.timestamp);
    if (Number.isNaN(timestamp)) {
        return undefined;
    }
    // Auto-review turns name a slug that no price table lists, so it is resolved
    // to the model those requests bill as. `lastModel` deliberately keeps the raw
    // slug so the resolution stays a rendering of it rather than state.
    const model = resolveCodexModel(state.lastModel);
    const rawInput = last.input_tokens ?? 0;
    const rawCached = last.cached_input_tokens ?? 0;
    const output = last.output_tokens ?? 0;
    if (!isTokenCount(rawInput) || !isTokenCount(rawCached) || !isTokenCount(output)) {
        return undefined;
    }
    // Cap defensively: a malformed record must not bill more cached tokens
    // than were actually sent.
    const cachedInput = Math.min(rawCached, rawInput);
    const usage: TokenUsage = {
        input: rawInput - cachedInput,
        cachedInput,
        cacheRead: 0,
        cacheWrite5m: 0,
        cacheWrite1h: 0,
        output,
    };
    if (isLongContextRequest(model, rawInput)) {
        usage.longContextInput = usage.input;
        usage.longContextCachedInput = usage.cachedInput;
        usage.longContextOutput = usage.output;
    }
    const total = payload.info.total_token_usage;
    const cumulative = total?.total_tokens ?? (isTokenCount(total?.input_tokens) && isTokenCount(total?.output_tokens)
        ? total.input_tokens + total.output_tokens : undefined);
    const event: UsageEvent = { provider: 'codex', model, timestamp, usage };
    // Older or incomplete rollouts may have no usable cumulative counter.
    // Keep timestamp-based deduplication for those records.
    return isTokenCount(cumulative) && cumulative > 0 ? { ...event, cumulative } : event;
}
