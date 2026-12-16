/** Small deterministic PRNG utilities. The same inputs always produce the same scene. */

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngFor(parts: Array<string | number>): () => number {
  return mulberry32(hashString(parts.join(':')));
}

export function range(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

export function pick<T>(rng: () => number, values: readonly T[]): T {
  return values[Math.min(values.length - 1, Math.floor(rng() * values.length))];
}

/** Bound a scene cache without a clear-all hitch: evict the
 * oldest slice, keep the entries the current word still uses. */
export function evictOldest<K, V>(cache: Map<K, V>, limit: number): void {
  if (cache.size < limit) return;
  const drop = Math.max(1, Math.floor(limit / 6));
  let removed = 0;
  for (const key of cache.keys()) {
    cache.delete(key);
    removed += 1;
    if (removed >= drop) break;
  }
}
