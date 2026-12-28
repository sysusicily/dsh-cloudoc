export interface CacheEntry<T> {
    value: T;
    cachedAt: number;
    expiresAt: number;
}
export interface CacheLookup<T> {
    value: T;
    cachedAt: number;
    expired: boolean;
}
/**
 * In-memory TTL cache with stale-while-error retrieval support.
 */
export declare class CloudocCache {
    private readonly store;
    private readonly now;
    private defaultTtlMs;
    constructor(options?: {
        defaultTtlMs?: number;
        now?: () => number;
    });
    setDefaultTtlMs(ttlMs: number): void;
    getDefaultTtlMs(): number;
    set<T>(key: string, value: T, ttlMs?: number): CacheEntry<T>;
    lookup<T>(key: string): CacheLookup<T> | undefined;
    getFresh<T>(key: string): CacheLookup<T> | undefined;
    getStale<T>(key: string): CacheLookup<T> | undefined;
    size(): number;
    clear(prefix?: string): number;
}
//# sourceMappingURL=cache.d.ts.map