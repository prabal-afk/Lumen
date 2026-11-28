// Optional translated and romanised line under the lyrics.
// Each lyric line is sent to Google's public translate endpoint (the same one the browser
// extensions use), a few at a time. Results are cached per song in this browser.

const ENDPOINT = 'https://translate.googleapis.com/translate_a/single';

async function one(text, tl, signal) {
  const url = `${ENDPOINT}?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&dt=rm&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`translate ${res.status}`);
  const d = await res.json();
  const segs = Array.isArray(d[0]) ? d[0] : [];
  let tr = '';
  let rom = '';
  for (const s of segs) {
    if (!Array.isArray(s)) continue;
    if (typeof s[0] === 'string') tr += s[0];
    // the romanisation of the original text arrives as its own entry: [null, null, target, source]
    if (s[0] == null && typeof s[3] === 'string') rom += (rom ? ' ' : '') + s[3];
  }
  return { tr: tr.trim(), rom: rom.trim() };
}

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// texts: one string per lyric line ('' for instrumental gaps). Calls onLine(i, {tr, rom}) as each arrives.
export async function translateLines(texts, tl, onLine, signal) {
  const out = texts.map(() => ({ tr: '', rom: '' }));
  let next = 0;
  let failures = 0;
  async function worker() {
    while (next < texts.length && failures < 4) {
      const i = next++;
      const text = texts[i];
      if (!text) continue;
      try {
        const r = await one(text, tl, signal);
        out[i] = {
          tr: norm(r.tr) === norm(text) ? '' : r.tr, // already in the target language
          rom: r.rom && norm(r.rom) !== norm(text) ? r.rom : '',
        };
        onLine?.(i, out[i]);
      } catch (e) {
        if (signal?.aborted) return;
        failures++;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  if (signal?.aborted) return out;
  if (failures >= 4) throw new Error('Translation service unavailable');
  return out;
}
