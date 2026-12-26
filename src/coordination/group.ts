import * as path from 'path';
import { hashKey } from '../cache';

/**
 * Two windows may only share a leader when they would scan the same logs.
 * The group key folds the resolved provider directories into the lock and
 * snapshot file names, so a workspace that points `claudeConfigDir` or
 * `codexHome` somewhere else elects its own leader instead of rendering
 * another group's numbers.
 */
export function groupKey(claudeDir: string, codexHome: string): string {
    return hashKey(`${normalizePath(claudeDir)}\0${normalizePath(codexHome)}`).toString(36);
}

/** Rollback ownership follows the individual file, even if the other
 * provider's directory (and therefore the scan group) changes. */
export function managedFileKey(prefix: string, file: string): string {
    return `${prefix}.${hashKey(normalizePath(file)).toString(36)}`;
}

/**
 * Windows paths are case-insensitive and both `~/.claude` spellings reach the
 * same directory, so normalize before hashing — otherwise two windows holding
 * the same directory under different spellings would split into two groups and
 * scan it twice, which is exactly what the leader exists to prevent.
 */
function normalizePath(p: string): string {
    const resolved = path.resolve(p);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function lockPathFor(storageDir: string, key: string): string {
    return path.join(storageDir, `scan-leader-${key}.lock`);
}

export function snapshotPathFor(storageDir: string, key: string): string {
    return path.join(storageDir, `scan-snapshot-${key}.json`);
}
