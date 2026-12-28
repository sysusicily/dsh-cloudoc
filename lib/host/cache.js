import { DEFAULT_CACHE_TTL_MS } from '../shared/protocol.js';
/**
 * In-memory TTL cache with stale-while-error retrieval support.
 */
export class CloudocCache {
    store = new Map();
    now;
    defaultTtlMs;
    constructor(options) {
        this.defaultTtlMs = options?.defaultTtlMs ?? DEFAULT_CACHE_TTL_MS;
        this.now = options?.now ?? (() => Date.now());
    }
    setDefaultTtlMs(ttlMs) {
        if (Number.isFinite(ttlMs) && ttlMs > 0) {
            this.defaultTtlMs = ttlMs;
        }
    }
    getDefaultTtlMs() {
        return this.defaultTtlMs;
    }
    set(key, value, ttlMs) {
        const t = this.now();
        const effectiveTtl = ttlMs !== undefined && Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : this.defaultTtlMs;
        const entry = {
            value,
            cachedAt: t,
            expiresAt: t + effectiveTtl,
        };
        this.store.set(key, entry);
        return entry;
    }
    lookup(key) {
        const entry = this.store.get(key);
        if (!entry)
            return undefined;
        return {
            value: entry.value,
            cachedAt: entry.cachedAt,
            expired: this.now() >= entry.expiresAt,
        };
    }
    getFresh(key) {
        const found = this.lookup(key);
        if (!found || found.expired)
            return undefined;
        return found;
    }
    getStale(key) {
        return this.lookup(key);
    }
    size() {
        return this.store.size;
    }
    clear(prefix) {
        if (!prefix) {
            const count = this.store.size;
            this.store.clear();
            return count;
        }
        let removed = 0;
        for (const key of this.store.keys()) {
            if (key.startsWith(prefix)) {
                this.store.delete(key);
                removed += 1;
            }
        }
        return removed;
    }
}
//# sourceMappingURL=cache.js.map