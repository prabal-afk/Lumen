// Everything Lumen remembers in this browser: favourites, recently played, tap-synced word
// timings and cached translations. Nothing leaves the device.

const read = (k, d) => {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v ?? d;
  } catch {
    return d;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or unavailable: it just won't be remembered */
  }
};

const HISTORY = 'lumen.history';
const FAVS = 'lumen.favs';
const MAX_HISTORY = 40;
const MAX_FAVS = 300;

// Saved lists must be arrays: anything else (a damaged or hand-edited value) reads as empty.
const readList = (key) => {
  const v = read(key, []);
  return Array.isArray(v) ? v : [];
};

export const getHistory = () => readList(HISTORY);
export const getFavs = () => readList(FAVS);

function entry(t, colors) {
  const art = t.artSmall || t.art || '';
  return {
    id: t.id,
    uri: t.uri || '',
    name: t.name,
    artists: t.artists || [],
    art: art.startsWith('data:') ? '' : art,
    colors: colors || [],
    at: Date.now(),
  };
}

export function recordPlay(t, colors) {
  if (!t || !t.id || t.id === 'demo') return;
  const list = getHistory().filter((x) => x.id !== t.id);
  list.unshift(entry(t, colors));
  write(HISTORY, list.slice(0, MAX_HISTORY));
}

export function updateColors(id, colors) {
  for (const key of [HISTORY, FAVS]) {
    const list = readList(key);
    const hit = list.find((x) => x.id === id);
    if (hit) {
      hit.colors = colors;
      write(key, list);
    }
  }
}

export const isFav = (id) => getFavs().some((x) => x.id === id);

export function toggleFav(t, colors) {
  const list = getFavs();
  const at = list.findIndex((x) => x.id === t.id);
  if (at >= 0) {
    list.splice(at, 1);
    write(FAVS, list);
    return false;
  }
  list.unshift(entry(t, colors));
  write(FAVS, list.slice(0, MAX_FAVS));
  return true;
}

export function removeFav(id) {
  write(FAVS, getFavs().filter((x) => x.id !== id));
}

// ---- tap-synced word timings (an array of start times, one per word) ----
export const getSync = (id) => read(`lumen.sync.${id}`, null);
export const setSync = (id, times) => write(`lumen.sync.${id}`, times);
export const clearSync = (id) => {
  try {
    localStorage.removeItem(`lumen.sync.${id}`);
  } catch {
    /* ignore */
  }
};
export const hasSync = (id) => Array.isArray(getSync(id));

// ---- cached translations ----
export const getTr = (id, tl) => read(`lumen.tr.${id}.${tl}`, null);
export const setTr = (id, tl, data) => write(`lumen.tr.${id}.${tl}`, data);
