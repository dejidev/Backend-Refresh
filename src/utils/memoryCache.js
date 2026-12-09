// A tiny in-memory cache: remembers results for a while so we don't call TMDB again.
//
//   const cache = createCache({ ttlMs: 60_000, maxEntries: 500 });
//   const data = await cache.wrap('some-key', () => expensiveCall());
//
// Good enough for one server. It resets on restart, and isn't shared between servers
// (if we ever run several, swap this for Redis).

const createCache = ({ ttlMs, maxEntries = 500 }) => {
  const entries = new Map(); // key -> { value, expiresAt }; Map keeps insertion order

  const get = (key) => {
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      entries.delete(key);
      return undefined;
    }
    return entry.value;
  };

  const set = (key, value) => {
    entries.delete(key); // re-insert so it counts as newest
    entries.set(key, { value, expiresAt: Date.now() + ttlMs });

    // Too many entries (e.g. lots of different searches)? Drop the oldest
    while (entries.size > maxEntries) {
      entries.delete(entries.keys().next().value);
    }
  };

  // Returns the cached value, or runs fn(), caches its result and returns it.
  // Errors are not cached, so the next request tries again.
  const wrap = async (key, fn) => {
    const cached = get(key);
    if (cached !== undefined) return cached;
    const value = await fn();
    set(key, value);
    return value;
  };

  return { get, set, wrap, clear: () => entries.clear() };
};

export { createCache };
