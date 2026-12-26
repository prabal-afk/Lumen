// Small stand-ins for the browser features the modules use, so they can run under Node.
export function installStorage() {
  const m = new Map();
  const storage = {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  return m;
}

// routes(url) returns { status?, json } or undefined for a 404. Returns the list of URLs that were requested.
export function mockFetch(routes) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const r = routes(new URL(String(url)));
    if (!r) return { ok: false, status: 404, json: async () => null };
    const status = r.status ?? 200;
    return { ok: status < 400, status, json: async () => r.json };
  };
  return calls;
}

// deterministic "random" numbers, so the simulations give the same answer every run
export function rng(seed = 7) {
  let s = seed;
  const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const gauss = () => (next() + next() + next() + next() - 2) * 1.7;
  return { next, gauss };
}
