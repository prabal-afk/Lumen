// Looks: named bundles of style settings, saved on this device and shareable as a short code.
// A code can come from anyone, so everything read from one is checked against a strict schema.

// The settings a look is made of. Personal and device settings (contrast, reduced motion, performance,
// translation, 12/24-hour, screen-on, media keys) are never part of a look.
export const LOOK_KEYS = [
  'view', 'pstyle', 'emoji', 'font', 'size', 'area', 'align',
  'feSize', 'feLens', 'feGap', 'feSpread', 'feEmoji', 'feBox', 'feDepth',
  'cover', 'coverStyle', 'bg', 'colorMode', 'custom', 'beat', 'speed', 'glow',
  'ambFont', 'ambSize', 'ambDate', 'ambSec', 'ambArt',
];

const STORE = 'lumen.looks';
const MAX_LOOKS = 30;
const MAX_CODE = 4000;

export function loadLooks() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE));
    return Array.isArray(list)
      ? list.filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string' && l.values && typeof l.values === 'object')
      : [];
  } catch {
    return [];
  }
}

export function saveLooks(list) {
  try {
    localStorage.setItem(STORE, JSON.stringify(list.slice(0, MAX_LOOKS)));
  } catch {
    /* storage full or unavailable */
  }
}

export function pick(cfg) {
  const out = {};
  for (const k of LOOK_KEYS) out[k] = Array.isArray(cfg[k]) ? cfg[k].slice() : cfg[k];
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Only what differs from the defaults: keeps codes short.
export function diff(values, defaults) {
  const out = {};
  for (const k of LOOK_KEYS) if (k in values && !same(values[k], defaults[k])) out[k] = values[k];
  return out;
}

// Keep only known settings with valid values. schema maps a setting to a checker that returns the
// cleaned value, or undefined to drop it.
export function sanitize(values, schema) {
  const out = {};
  if (!values || typeof values !== 'object' || Array.isArray(values)) return out;
  for (const k of LOOK_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(values, k)) continue;
    const ok = schema[k] ? schema[k](values[k]) : undefined;
    if (ok !== undefined) out[k] = ok;
  }
  return out;
}

export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 40);

// ---- share codes: "L2." + base64url(deflate(json)), or "L1." + base64url(json) where deflate isn't available ----

const b64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  const w = stream.writable.getWriter();
  // A corrupt code makes the writing side fail as well as the reading side; the reading side's error is the
  // one we report, so the writing side's must not be left unhandled.
  w.write(bytes).catch(() => {});
  w.close().catch(() => {});
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

export async function encodeLook(name, values) {
  const raw = new TextEncoder().encode(JSON.stringify({ n: cleanName(name), v: values }));
  if (typeof CompressionStream === 'function') {
    try {
      return `L2.${b64(await pipe(raw, new CompressionStream('deflate-raw')))}`;
    } catch {
      /* fall back to plain */
    }
  }
  return `L1.${b64(raw)}`;
}

// Accepts a bare code or a full link that contains one. Returns { name, values } with the values still
// unchecked (run them through sanitize). Throws if it isn't a look code.
export async function decodeLook(input) {
  let code = String(input ?? '').trim();
  const m = code.match(/[?&]look=([A-Za-z0-9._-]+)/);
  if (m) code = m[1];
  if (!code || code.length > MAX_CODE) throw new Error('That doesn’t look like a Lumen look code.');
  const tag = code.slice(0, 3);
  let json;
  try {
    const body = unb64(code.slice(3));
    if (tag === 'L1.') json = new TextDecoder().decode(body);
    else if (tag === 'L2.' && typeof DecompressionStream === 'function') {
      const out = await pipe(body, new DecompressionStream('deflate-raw'));
      if (out.length > 20000) throw new Error('too large');
      json = new TextDecoder().decode(out);
    } else throw new Error('unsupported');
  } catch {
    throw new Error('That doesn’t look like a Lumen look code.');
  }
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('That doesn’t look like a Lumen look code.');
  }
  if (!data || typeof data !== 'object' || !data.v || typeof data.v !== 'object') throw new Error('That doesn’t look like a Lumen look code.');
  return { name: cleanName(data.n) || 'Shared look', values: data.v };
}
