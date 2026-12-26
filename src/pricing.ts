import { TokenUsage } from './types';

/** Appended to a Claude model id when the transcript marks the response as fast mode. */
export const FAST_SUFFIX = '-fast';

/**
 * Prices in USD per million tokens.
 * Claude models use input/output/cacheRead/cacheWrite5m/cacheWrite1h.
 * OpenAI models use input/cachedInput/output.
 * Omitted cache prices fall back to the standard multipliers of the input price:
 * cacheWrite5m = 1.25x, cacheWrite1h = 2x, cacheRead = 0.1x, cachedInput = 0.1x.
 */
export interface ModelPricing {
    input: number;
    output: number;
    cacheRead?: number;
    cacheWrite?: number;
    cacheWrite1h?: number;
    cachedInput?: number;
    longContextThreshold?: number;
    longContextInputMultiplier?: number;
    longContextOutputMultiplier?: number;
}

const GPT_LONG_CONTEXT_PRICING = {
    longContextThreshold: 272_000,
    longContextInputMultiplier: 2,
    longContextOutputMultiplier: 1.5,
} as const;

/**
 * Verified against the official pricing pages:
 * - Claude prices on 2026-12-22: https://platform.claude.com/docs/en/about-claude/pricing
 * - OpenAI prices on 2026-12-14: https://developers.openai.com/api/docs/pricing
 * Models no longer on the official pages use their last published prices.
 * Lookup is exact match first, then longest prefix match, so dated ids like
 * "claude-opus-4-8-20250915" or variants like "gpt-5.3-codex-spark" resolve
 * to their base entry. Claude fast-mode lines are mapped by the scanner to
 * "<model>-fast" ids and priced by the explicit -fast entries.
 */
export const DEFAULT_PRICING: Record<string, ModelPricing> = {
    // Anthropic (Claude Code)
    // Fable 5.2 and Mythos 5.2 cut every rate by 20% from 5.1 and keep its
    // 0.025x cache-hit rate ($0.20). Without their own entries they would
    // prefix-match the $10/$50 Fable 5 / Mythos 5.1 rows (#80).
    'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
    'claude-mythos-5-2': { input: 8, output: 40, cacheRead: 0.2 },
    // Fable 5.1 keeps Fable 5's input/output and cache-write rates, but cuts
    // cache reads from $1.00 to $0.25 per million tokens.
    'claude-fable-5-1': { input: 10, output: 50, cacheRead: 0.25 },
    // Mythos 5.1 shares Fable 5.1's 0.025x cache-hit rate; without its own entry
    // it would prefix-match claude-mythos-5 and bill cache reads at $1.00 (#78).
    'claude-mythos-5-1': { input: 10, output: 50, cacheRead: 0.25 },
    'claude-fable-5': { input: 10, output: 50 },
    'claude-mythos-5': { input: 10, output: 50 },
    // Claude 4.6 and later bill their full 1M context window at standard rates,
    // so no long-context premium applies.
    // Opus 5.6 keeps Opus 5.5's rates, including the 0.05x cache-hit price.
    // Without its own entry it would prefix-match the $5/$25 Opus 5 row (#87).
    'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.2 },
    'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
    'claude-opus-5': { input: 5, output: 25 },
    'claude-opus-4-8': { input: 5, output: 25 },
    'claude-opus-4-7': { input: 5, output: 25 },
    'claude-opus-4-6': { input: 5, output: 25 },
    'claude-opus-4-5': { input: 5, output: 25 },
    'claude-opus-4-1': { input: 15, output: 75 },
    'claude-opus-4': { input: 15, output: 75 },
    // Fast mode (usage.speed === "fast"): premium prices that apply across the
    // full context window; the cache-write/read multipliers stack on top of the
    // fast input price.
    'claude-fable-5-2-fast': { input: 16, output: 80, cacheRead: 0.4 },
    'claude-mythos-5-2-fast': { input: 16, output: 80, cacheRead: 0.4 },
    'claude-opus-5-6-fast': { input: 8, output: 40, cacheRead: 0.4 },
    'claude-opus-5-5-fast': { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10, cacheWrite1h: 16 },
    'claude-opus-5-fast': { input: 10, output: 50 },
    'claude-opus-4-8-fast': { input: 10, output: 50 },
    'claude-opus-4-7-fast': { input: 30, output: 150 },
    'claude-opus-4-6-fast': { input: 30, output: 150 },
    // Sonnet 5.6 and 5.5 use standard rates throughout their 1M context window,
    // except cache hits: like Opus 5.6 and 5.5 they cost 0.05x the input price
    // ($0.10), not the generic 0.1x default that Sonnet 5 still uses (#78).
    // No Sonnet has a published fast-mode price.
    'claude-sonnet-5-6': { input: 2, output: 10, cacheRead: 0.1 },
    'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
    'claude-sonnet-5': { input: 2, output: 10 },
    'claude-sonnet-4-6': { input: 3, output: 15 },
    'claude-sonnet-4-5': { input: 3, output: 15 },
    'claude-sonnet-4': { input: 3, output: 15 },
    // Haiku 5.5 is the exception to standard-rate 1M context: a request whose
    // prompt (input + cache reads + cache writes) exceeds 100K tokens bills
    // every dimension, cache reads and writes included, at 5x.
    'claude-haiku-5-5': {
        input: 0.1, output: 0.5,
        longContextThreshold: 100_000, longContextInputMultiplier: 5, longContextOutputMultiplier: 5,
    },
    'claude-haiku-4-5': { input: 1, output: 5 },
    'claude-3-7-sonnet': { input: 3, output: 15 },
    'claude-3-5-sonnet': { input: 3, output: 15 },
    'claude-3-5-haiku': { input: 0.8, output: 4 },
    'claude-3-opus': { input: 15, output: 75 },
    'claude-3-sonnet': { input: 3, output: 15 },
    'claude-3-haiku': { input: 0.25, output: 1.25 },
    // OpenAI (Codex CLI)
    // GPT-6.3 Astra: official id gpt-6.3-astra, no snapshot ids listed
    // (https://developers.openai.com/api/docs/models/gpt-6.3-astra, read
    // 2026-12-14). Its id does not prefix-match gpt-6-astra, so without this
    // row every turn was unpriced (#85). Above 272K input tokens the whole
    // request bills $16 / $0.80 / $60, i.e. the shared 2x / 1.5x multipliers.
    'gpt-6.3-astra': { input: 8, cachedInput: 0.4, output: 40, ...GPT_LONG_CONTEXT_PRICING },
    // GPT-6.2 Astra/Sol and GPT-6.1 Terra/Sol have a 5% cached-input rate; all
    // GPT-6 models below use the published 272K long-context multipliers.
    // GPT-6.2 ids need their own rows: "gpt-6.2-" prefix-matches no older entry,
    // so without them every 6.2 turn would be counted as $0 (#83).
    'gpt-6.2-astra': { input: 8, cachedInput: 0.4, output: 40, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-6.2-sol': { input: 2, cachedInput: 0.1, output: 10, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-6.1-terra': { input: 1, cachedInput: 0.05, output: 5, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-6.1-sol': { input: 2, cachedInput: 0.1, output: 10, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-6-luna': { input: 0.1, cachedInput: 0.01, output: 0.5, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-6-sol': { input: 2, cachedInput: 0.2, output: 10, ...GPT_LONG_CONTEXT_PRICING },
    // GPT-6 Astra: official model id / snapshot is gpt-6-astra only
    // (https://developers.openai.com/api/docs/models/gpt-6-astra).
    // Standard short-context rates and the 272K long-context multipliers are
    // published on the OpenAI pricing page (verified 2026-09-05).
    'gpt-6-astra': { input: 10, cachedInput: 1, output: 50, ...GPT_LONG_CONTEXT_PRICING },
    // The GPT-5.6 family is listed at its launch prices; the 2026-07-30 cut
    // (Terra, Luna) and the 2026-08-21 cut (Sol and its alias) live in
    // DEFAULT_PRICING_REVISIONS so earlier days keep costing what they did.
    'gpt-5.6-sol': { input: 5, cachedInput: 0.5, output: 30, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-5.6-terra': { input: 2.5, cachedInput: 0.25, output: 15, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-5.6-luna': { input: 1, cachedInput: 0.1, output: 6, ...GPT_LONG_CONTEXT_PRICING },
    // The unsuffixed alias routes to GPT-5.6 Sol, so it tracks Sol's revisions.
    'gpt-5.6': { input: 5, cachedInput: 0.5, output: 30, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-5.5-pro': { input: 30, output: 180, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-5.5': { input: 5, cachedInput: 0.5, output: 30, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-5.4-pro': { input: 30, output: 180, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-5.4-mini': { input: 0.75, cachedInput: 0.075, output: 4.5 },
    'gpt-5.4-nano': { input: 0.2, cachedInput: 0.02, output: 1.25 },
    'gpt-5.4': { input: 2.5, cachedInput: 0.25, output: 15, ...GPT_LONG_CONTEXT_PRICING },
    'gpt-5.3-codex': { input: 1.75, cachedInput: 0.175, output: 14 },
    'gpt-5.2-codex': { input: 1.75, cachedInput: 0.175, output: 14 },
    'gpt-5.2': { input: 1.75, cachedInput: 0.175, output: 14 },
    'gpt-5.1-codex-mini': { input: 0.25, cachedInput: 0.025, output: 2 },
    'gpt-5.1-codex': { input: 1.25, cachedInput: 0.125, output: 10 },
    'gpt-5.1': { input: 1.25, cachedInput: 0.125, output: 10 },
    'gpt-5-codex': { input: 1.25, cachedInput: 0.125, output: 10 },
    'gpt-5-mini': { input: 0.25, cachedInput: 0.025, output: 2 },
    'gpt-5-nano': { input: 0.05, cachedInput: 0.005, output: 0.4 },
    'gpt-5': { input: 1.25, cachedInput: 0.125, output: 10 },
    // Older models the Codex CLI shipped with before GPT-5
    'codex-mini-latest': { input: 1.5, cachedInput: 0.375, output: 6 },
    'o3-pro': { input: 20, output: 80 },
    'o3-mini': { input: 1.1, cachedInput: 0.55, output: 4.4 },
    'o3': { input: 2, cachedInput: 0.5, output: 8 },
    'o4-mini': { input: 1.1, cachedInput: 0.275, output: 4.4 },
    'gpt-4.1-mini': { input: 0.4, cachedInput: 0.1, output: 1.6 },
    'gpt-4.1-nano': { input: 0.1, cachedInput: 0.025, output: 0.4 },
    'gpt-4.1': { input: 2, cachedInput: 0.5, output: 8 },
    'gpt-4o-mini': { input: 0.15, cachedInput: 0.075, output: 0.6 },
    'gpt-4o': { input: 2.5, cachedInput: 1.25, output: 10 },
};

// Entries are maintained newest-first within each provider and also define the
// stable display order used by model breakdowns.
const DEFAULT_PRICING_KEYS = Object.keys(DEFAULT_PRICING);
const DEFAULT_PRICING_ORDER = new Map(DEFAULT_PRICING_KEYS.map((key, index) => [key, index]));

/**
 * Price changes that took effect on a known day. The DEFAULT_PRICING entry is
 * the model's original price, and each revision replaces the listed fields from
 * its `from` day onward, so a day is always costed at the price that was in
 * force on that day. Keep revisions oldest-first per model.
 */
const DEFAULT_PRICING_REVISIONS: Record<string, Array<{ from: string; pricing: Partial<ModelPricing> }>> = {
    // No claude-sonnet-5 entry: the $3/$15 increase announced for 2026-09-01
    // was withdrawn on 2026-08-10, so $2/$10 stays its permanent price (#72).
    // 2026-07-30 price cut: Luna -80%, Terra -20%. Sol was left out of that one.
    'gpt-5.6-terra': [
        { from: '2026-07-30', pricing: { input: 2, cachedInput: 0.2, output: 12 } },
    ],
    'gpt-5.6-luna': [
        { from: '2026-07-30', pricing: { input: 0.2, cachedInput: 0.02, output: 1.2 } },
    ],
    // 2026-08-21 Sol price cut: input -20%, output -33%, announced as
    // promotional pricing held at least through 2026-11-21. The long-context
    // multipliers are unchanged, so above 272K tokens Sol bills $8 input /
    // $0.80 cached input / $30 output per million.
    'gpt-5.6-sol': [
        { from: '2026-08-21', pricing: { input: 4, cachedInput: 0.4, output: 20 } },
    ],
    'gpt-5.6': [
        { from: '2026-08-21', pricing: { input: 4, cachedInput: 0.4, output: 20 } },
    ],
};

export type PricingOverrides = Record<string, Partial<ModelPricing>>;

/** Newest-first position in the built-in pricing table, including dated IDs. */
export function defaultPricingOrder(model: string): number | undefined {
    const exact = DEFAULT_PRICING_ORDER.get(model);
    if (exact !== undefined) {
        return exact;
    }
    let bestOrder: number | undefined;
    let bestLen = -1;
    for (let index = 0; index < DEFAULT_PRICING_KEYS.length; index++) {
        const key = DEFAULT_PRICING_KEYS[index];
        if (matches(model, key) && key.length > bestLen) {
            bestOrder = index;
            bestLen = key.length;
        }
    }
    return bestOrder;
}

/**
 * Exact match first, then longest prefix match, per table. Override entries are
 * merged on top of the default entry, so a partial override (e.g. only `input`)
 * still inherits the remaining prices. `effectiveDay`, when provided, is a
 * YYYY-MM-DD day used for scheduled pricing revisions. Returns undefined for
 * unknown models.
 */
export function resolvePricing(model: string, overrides?: PricingOverrides, effectiveDay?: string): ModelPricing | undefined {
    const base = lookup(model, DEFAULT_PRICING, effectiveDay, DEFAULT_PRICING_REVISIONS);
    const over = overrides ? lookup(model, overrides, effectiveDay) : undefined;
    if (!base && !over) {
        return undefined;
    }
    return withDefaults({ ...base, ...over });
}

function lookup(
    model: string,
    table: Record<string, Partial<ModelPricing>>,
    effectiveDay?: string,
    revisions: Record<string, Array<{ from: string; pricing: Partial<ModelPricing> }>> = {},
): Partial<ModelPricing> | undefined {
    if (Object.hasOwn(table, model) && table[model]) {
        return applyRevisions(model, table[model], effectiveDay, revisions);
    }
    let best: Partial<ModelPricing> | undefined;
    let bestKey: string | undefined;
    let bestLen = -1;
    for (const key of Object.keys(table)) {
        if (matches(model, key) && key.length > bestLen) {
            best = table[key];
            bestKey = key;
            bestLen = key.length;
        }
    }
    return bestKey && best ? applyRevisions(bestKey, best, effectiveDay, revisions) : undefined;
}

function applyRevisions(
    key: string,
    pricing: Partial<ModelPricing>,
    effectiveDay: string | undefined,
    revisions: Record<string, Array<{ from: string; pricing: Partial<ModelPricing> }>>,
): Partial<ModelPricing> {
    if (!effectiveDay || !Object.hasOwn(revisions, key)) {
        return pricing;
    }
    let resolved = pricing;
    for (const revision of revisions[key] ?? []) {
        if (effectiveDay >= revision.from) {
            resolved = { ...resolved, ...revision.pricing };
        }
    }
    return resolved;
}

/**
 * Plain prefix match, plus: "-fast" keys also match "-fast" models whose extra
 * id parts sit before the marker, so "claude-opus-4-7-20260120-fast" resolves
 * to "claude-opus-4-7-fast" (longest match) rather than the cheaper
 * "claude-opus-4-7".
 */
function matches(model: string, key: string): boolean {
    if (model.startsWith(key)) {
        return true;
    }
    return key.endsWith(FAST_SUFFIX) && model.endsWith(FAST_SUFFIX) &&
        model.slice(0, -FAST_SUFFIX.length).startsWith(key.slice(0, -FAST_SUFFIX.length));
}

function withDefaults(p: Partial<ModelPricing>): ModelPricing | undefined {
    if (p.input === undefined || p.output === undefined) {
        return undefined;
    }
    return {
        input: p.input,
        output: p.output,
        cacheRead: p.cacheRead ?? p.input * 0.1,
        cacheWrite: p.cacheWrite ?? p.input * 1.25,
        cacheWrite1h: p.cacheWrite1h ?? p.input * 2,
        cachedInput: p.cachedInput ?? p.input * 0.1,
        longContextThreshold: p.longContextThreshold,
        longContextInputMultiplier: p.longContextInputMultiplier,
        longContextOutputMultiplier: p.longContextOutputMultiplier,
    };
}

// Scanners ask once per log line, so the per-model prefix lookup is memoized.
// Thresholds come only from the built-in table, which never changes at runtime.
const longContextThresholds = new Map<string, number | undefined>();

/** Whether one request crosses the model's long-context pricing threshold. */
export function isLongContextRequest(model: string, inputTokens: number): boolean {
    let threshold: number | undefined;
    if (longContextThresholds.has(model)) {
        threshold = longContextThresholds.get(model);
    } else {
        threshold = resolvePricing(model)?.longContextThreshold;
        longContextThresholds.set(model, threshold);
    }
    return threshold !== undefined && inputTokens > threshold;
}

const M = 1_000_000;

/** Cost in USD. Returns undefined for unknown models. */
export function calcCost(model: string, usage: TokenUsage, overrides?: PricingOverrides, effectiveDay?: string): number | undefined {
    const p = resolvePricing(model, overrides, effectiveDay);
    if (!p) {
        return undefined;
    }
    const longInputPremium = (p.longContextInputMultiplier ?? 1) - 1;
    const longOutputPremium = (p.longContextOutputMultiplier ?? 1) - 1;
    return (
        (usage.input * p.input +
            usage.cachedInput * (p.cachedInput ?? 0) +
            usage.cacheRead * (p.cacheRead ?? 0) +
            usage.cacheWrite5m * (p.cacheWrite ?? 0) +
            usage.cacheWrite1h * (p.cacheWrite1h ?? 0) +
            usage.output * p.output +
            (usage.longContextInput ?? 0) * p.input * longInputPremium +
            (usage.longContextCachedInput ?? 0) * (p.cachedInput ?? 0) * longInputPremium +
            (usage.longContextCacheRead ?? 0) * (p.cacheRead ?? 0) * longInputPremium +
            (usage.longContextCacheWrite5m ?? 0) * (p.cacheWrite ?? 0) * longInputPremium +
            (usage.longContextCacheWrite1h ?? 0) * (p.cacheWrite1h ?? 0) * longInputPremium +
            (usage.longContextOutput ?? 0) * p.output * longOutputPremium) / M
    );
}
