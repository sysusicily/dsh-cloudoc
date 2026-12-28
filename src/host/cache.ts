import { DEFAULT_CACHE_TTL_MS } from '../shared/protocol.js'

export interface CacheEntry<T> {
  value: T
  cachedAt: number
  expiresAt: number
}

export interface CacheLookup<T> {
  value: T
  cachedAt: number
  expired: boolean
}

/**
 * In-memory TTL cache with stale-while-error retrieval support.
 */
export class CloudocCache {
  private readonly store = new Map<string, CacheEntry<unknown>>()
  private readonly now: () => number
  private defaultTtlMs: number

  constructor(options?: { defaultTtlMs?: number; now?: () => number }) {
    this.defaultTtlMs = options?.defaultTtlMs ?? DEFAULT_CACHE_TTL_MS
    this.now = options?.now ?? (() => Date.now())
  }

  setDefaultTtlMs(ttlMs: number): void {
    if (Number.isFinite(ttlMs) && ttlMs > 0) {
      this.defaultTtlMs = ttlMs
    }
  }

  getDefaultTtlMs(): number {
    return this.defaultTtlMs
  }

  set<T>(key: string, value: T, ttlMs?: number): CacheEntry<T> {
    const t = this.now()
    const effectiveTtl = ttlMs !== undefined && Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : this.defaultTtlMs
    const entry: CacheEntry<T> = {
      value,
      cachedAt: t,
      expiresAt: t + effectiveTtl,
    }
    this.store.set(key, entry)
    return entry
  }

  lookup<T>(key: string): CacheLookup<T> | undefined {
    const entry = this.store.get(key) as CacheEntry<T> | undefined
    if (!entry) return undefined
    return {
      value: entry.value,
      cachedAt: entry.cachedAt,
      expired: this.now() >= entry.expiresAt,
    }
  }

  getFresh<T>(key: string): CacheLookup<T> | undefined {
    const found = this.lookup<T>(key)
    if (!found || found.expired) return undefined
    return found
  }

  getStale<T>(key: string): CacheLookup<T> | undefined {
    return this.lookup<T>(key)
  }

  size(): number {
    return this.store.size
  }

  clear(prefix?: string): number {
    if (!prefix) {
      const count = this.store.size
      this.store.clear()
      return count
    }
    let removed = 0
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key)
        removed += 1
      }
    }
    return removed
  }
}
