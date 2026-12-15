// Lumen: ties Spotify, lyrics, the gradient and the UI together.

import * as sp from './spotify.js';
import { fetchLyrics, buildFromLRC, findLineIndex, nextVersion } from './lyrics.js';
import { extractPalette, DEFAULT_PALETTE } from './palette.js';
import { Background } from './background.js';
import { BeatListener } from './audio.js';
import { DEMO_TRACK, DEMO_LRC, makeDemoArt } from './demo.js';
import { translateLines } from './translate.js';
import { PlaybackClock } from './clock.js';
import { emojiFor } from './emoji.js';
import { initPwa } from './pwa.js';
import { createMediaSession } from './mediasession.js';
import * as lk from './looks.js';
import * as lib from './library.js';

const $ = (s) => document.querySelector(s);
const el = {
  stage: $('#stage'), art: $('#art'), artGlow: $('#artGlow'), title: $('#title'), artist: $('#artist'),
  lyrics: $('#lyrics'), inner: $('#lyricsInner'), note: $('#note'),
  pop: $('#wordPop'), wpPrev: $('#wpPrev'), wpCur: $('#wpCur'), wpWord: $('#wpWord'), wpNext: $('#wpNext'),
  seek: $('#seek'), tCur: $('#tCur'), tDur: $('#tDur'),
  btnPlay: $('#btnPlay'), btnPrev: $('#btnPrev'), btnNext: $('#btnNext'),
  btnSearch: $('#btnSearch'), btnBeat: $('#btnBeat'), btnLayout: $('#btnLayout'), btnFs: $('#btnFs'), btnSettings: $('#btnSettings'),
  btnVol: $('#btnVol'), volume: $('#volume'),
  btnLists: $('#btnLists'), listPanel: $('#listPanel'), listBody: $('#listBody'), listTitle: $('#listTitle'), listBack: $('#listBack'), closeList: $('#closeList'),
  btnStyle: $('#btnStyle'), stylePanel: $('#stylePanel'), styleBody: $('#styleBody'), closeStyle: $('#closeStyle'),
  panel: $('#searchPanel'), searchInput: $('#searchInput'), results: $('#results'), closeSearch: $('#closeSearch'),
  beatMenu: $('#beatMenu'),
  overlay: $('#overlay'), ovSetup: $('#ovSetup'), ovConnect: $('#ovConnect'),
  clientId: $('#clientId'), redirect: $('#redirect'), copyRedirect: $('#copyRedirect'),
  saveClient: $('#saveClient'), cancelOv: $('#cancelOv'), signOut: $('#signOut'),
  connect: $('#connect'), changeClient: $('#changeClient'),
  toast: $('#toast'),
  btnAmbient: $('#btnAmbient'), amb: $('#amb'), ambClock: $('#ambClock'), ambDate: $('#ambDate'), ambLine: $('#ambLine'),
  ambH: $('#ambH'), ambM: $('#ambM'), ambAp: $('#ambAp'), ambBar: $('#ambSec i'),
  btnLib: $('#btnLib'), libPanel: $('#libPanel'), libBody: $('#libBody'), closeLib: $('#closeLib'), btnFav: $('#btnFav'),
  wpTr: $('#wpTr'), wpDots: $('#wpDots'), wpGlow: $('#wpGlow'), wpEmoji: $('#wpEmoji'),
  fisheye: $('#fisheye'), feTr: $('#feTr'), kball: $('#kball'),
  artWrap: $('#artWrap'), btnCover: $('#btnCover'), coverNote: $('#coverNote'),
  syncBar: $('#syncBar'), syncText: $('#syncText'), syncTap: $('#syncTap'), syncUndo: $('#syncUndo'),
  syncReset: $('#syncReset'), syncDone: $('#syncDone'), syncCancel: $('#syncCancel'),
};

const S = {
  demo: false,
  volume: 70,
  prevVol: 50,
  volTouched: -1e9,
  albumColors: DEFAULT_PALETTE.colors,
  track: null,
  lyrics: null,
  lines: [],
  nodes: [],
  idx: -2,
  wIdx: -1,
  flat: [], // every word in the song with its start time, for the one-word view
  pk: null,
  dk: '', // countdown-dots state
  sync: { on: false, i: 0, prevView: null, times: null }, // tap-to-sync editor
  tr: [], // translated line per lyric line
  rom: [], // romanised line per lyric line
  trSeq: 0,
  trAbort: null,
  tlKey: undefined,
  ambient: false,
  clockTimer: null,
  libTab: 'favs',
  lyricState: 'idle', // idle, loading, ready or none (no lyrics to show)
  noLyricsReason: '',
  coverOver: null, // this song's own choice: 'on', 'off' or null to follow the setting
  endTimer: null, // extra poll timed for the end of the song
  mids: [], // vertical centre of each lyric line (credits view)
  hs: [],
  midKey: '',
  kb: null, // measured words of the line being sung (karaoke ball)
  kbKey: '',
  contPrev: null,
  defaultOffset: Number(localStorage.getItem('lumen.offset') || 0), // timing nudge for songs without their own
  lastSecond: -1,
  autoLite: false, // switched on automatically when frames are slow
  slowFrames: 0,
  versionHint: null,
  playing: false,
  offsetMs: Number(localStorage.getItem('lumen.offset') || 0), // nudge lyrics sooner/later (this song)
  layout: localStorage.getItem('lumen.layout') || 'split',
  seeking: false,
  pollTimer: null,
  lastSeekV: -1,
  lastSec: -1,
  lastPulse: -1,
};

const bg = new Background($('#bg'));
const beat = new BeatListener();

// ---------- small helpers ----------

const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

let toastTimer;
function toast(msg, ms = 3600) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
}

const clock = new PlaybackClock();

// Lock screen and media keys: they drive the same controls as the on-screen buttons.
const media = createMediaSession({
  play: () => !S.playing && togglePlay(),
  pause: () => S.playing && togglePlay(),
  next: () => skip(1),
  prev: () => skip(-1),
  seek: (ms) => seekTo(ms),
  seekBy: (d) => seekTo(currentPos() + d),
});
// "Automatic" is on for computers and off for touch screens: on a phone that also plays Spotify, the silent
// sound these controls need could make Android pause Spotify.
const mediaWanted = () => cfg.media === 'on' || (cfg.media === 'auto' && matchMedia('(pointer: fine)').matches && !matchMedia('(pointer: coarse)').matches);

// Keep the screen awake (a bedside clock should not go dark).
let wakeLock = null;
let wakeNoted = false;
async function updateWakeLock() {
  const want = !document.hidden && ((cfg.awake === 'ambient' && S.ambient) || (cfg.awake === 'playing' && S.playing));
  if (!want) {
    const w = wakeLock;
    wakeLock = null;
    if (w) w.release().catch(() => {});
    return;
  }
  if (wakeLock) return;
  if (!('wakeLock' in navigator)) {
    if (!wakeNoted) {
      wakeNoted = true;
      // after the ambient-mode tip, which would otherwise cover it
      setTimeout(() => S.ambient && toast('This browser can’t keep the screen awake.', 4500), 3500);
    }
    return;
  }
  try {
    const w = await navigator.wakeLock.request('screen');
    wakeLock = w;
    w.addEventListener('release', () => {
      if (wakeLock === w) wakeLock = null; // the browser let go (tab hidden, low battery)
    });
  } catch {
    /* refused (battery saver, or the page isn't visible): quietly carry on */
  }
}

function currentPos() {
  const tr = S.track;
  let p = clock.pos();
  if (tr) {
    if (S.demo && p >= tr.durationMs) {
      clock.snap(0, S.playing);
      p = 0;
    }
    p = Math.min(p, tr.durationMs);
  }
  return Math.max(0, p);
}

function syncPlayIcon() {
  el.btnPlay.classList.toggle('playing', S.playing);
  document.body.dataset.playing = String(!!S.playing);
  media.setPlaying(S.playing);
  if (S.track) media.setPosition(currentPos(), S.track.durationMs);
  updateWakeLock();
}

function handleErr(e) {
  if (e?.status === 403 && /PREMIUM/i.test(e.reason || '')) return toast('Playback controls need Spotify Premium.');
  if (e?.status === 404 || /NO_ACTIVE_DEVICE/i.test(e?.reason || '')) {
    return toast('No active Spotify device. Open Spotify on this PC and press play once.');
  }
  if (e?.status === 429) return toast('Spotify is busy. Try again in a moment.');
  if (e?.status === 401 || e?.reason === 'NO_TOKEN') return showOverlay('connect');
  console.warn(e);
  toast(`Spotify said: ${e?.reason || e?.message || 'something went wrong'}`);
}

// ---------- lyrics view ----------

function note(msg, hint = false) {
  el.note.textContent = msg || '';
  el.note.classList.toggle('show', !!msg);
  el.note.classList.toggle('hint', !!msg && hint);
}

function clearLyrics(msg) {
  if (S.sync.on) exitSync(false);
  S.trSeq++;
  S.trAbort?.abort();
  S.tr = [];
  S.rom = [];
  S.dk = '';
  feReset();
  el.wpTr.textContent = '';
  el.wpDots.className = 'wp-dots';
  S.lyrics = null;
  S.lines = [];
  S.nodes = [];
  S.idx = -2;
  S.wIdx = -1;
  S.flat = [];
  S.pk = null;
  el.wpPrev.textContent = el.wpWord.textContent = el.wpNext.textContent = '';
  el.inner.innerHTML = '';
  el.inner.style.transform = '';
  note(msg);
}

function renderLyrics(ly) {
  clearLyrics('');
  S.lyrics = ly;
  S.lines = ly.lines || [];
  if (ly.type === 'instrumental') {
    setLyricState('none', 'Instrumental');
    return note('Instrumental');
  }
  if (!S.lines.length) {
    setLyricState('none', 'No lyrics for this song');
    return note('No lyrics found for this song');
  }
  setLyricState('ready');
  if (ly.type === 'plain') note("These lyrics aren't timed, so the scroll is an estimate.", true);

  const seekable = ly.type === 'synced';
  const frag = document.createDocumentFragment();
  S.lines.forEach((ln, i) => {
    const d = document.createElement('div');
    d.className = 'line' + (ln.gap ? ' gap' : '') + (seekable && !ln.gap ? ' seekable' : '');
    if (ln.gap) {
      d.innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
    } else {
      ln.words.forEach((w) => {
        const s = document.createElement('span');
        s.className = 'w';
        s.textContent = w;
        d.appendChild(s);
        d.appendChild(document.createTextNode(' '));
      });
      const trBox = document.createElement('div');
      trBox.className = 'tr';
      d.appendChild(trBox);
      if (seekable) d.addEventListener('click', () => seekTo(ln.t * 1000 - S.offsetMs));
    }
    frag.appendChild(d);
  });
  S.lines.forEach((ln, li) => {
    if (ln.gap) return;
    ln.words.forEach((w, k) => {
      const s0 = ln.t + ln.ws[k] * ln.dur;
      S.flat.push({ w, s: s0, s0, end: ln.t + ln.dur, li });
    });
  });
  applySavedSync();
  feReset();
  S.midKey = '';
  S.kbKey = '';
  el.inner.appendChild(frag);
  S.nodes = [...el.inner.children];
  S.idx = -2;
  S.wIdx = -1;
  applyLineClasses();
  layoutScroll(true);
  S.tlKey = undefined;
  loadTranslations();
}

function applyLineClasses() {
  const ref = S.idx;
  const nextUp = S.lines.findIndex((l, j) => j > ref && !l.gap);
  S.nodes.forEach((n, j) => {
    const d = Math.abs(j - Math.max(ref, 0));
    n.style.setProperty('--d', String(Math.min(d, 8)));
    n.classList.toggle('active', j === ref);
    n.classList.toggle('past', j < ref);
    n.classList.toggle('future', j > ref);
    n.classList.toggle('far', d > 6);
    n.classList.toggle('kup', j === nextUp);
  });
}

function applyWordClasses() {
  const n = S.nodes[S.idx];
  if (!n) return;
  n.querySelectorAll('.w').forEach((w, k) => {
    w.classList.toggle('lit', k <= S.wIdx);
    w.classList.toggle('cur', k === S.wIdx);
  });
}

function layoutScroll(instant = false) {
  if (CONT.has(cfg.view) && !S.sync.on) return;
  const n = S.nodes[Math.max(S.idx, 0)];
  if (!n) return;
  const H = el.lyrics.clientHeight;
  const y = n.offsetTop + n.offsetHeight / 2;
  const ty = H * 0.44 - y;
  if (instant) el.inner.style.transition = 'none';
  el.inner.style.transform = `translateY(${ty}px)`;
  if (instant) {
    void el.inner.offsetHeight;
    el.inner.style.transition = '';
  }
}

// One word at a time: the current word pops in large and glowing, the word before it
// sits above and the word after it below, both small.
function retrigger(node, cls) {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

function fillWord(w) {
  el.wpGlow.textContent = w;
  el.wpWord.removeAttribute('data-text');
  if (cfg.pstyle === 'wave' || cfg.pstyle === 'type') {
    el.wpWord.textContent = '';
    [...w].forEach((ch, j) => {
      const sp = document.createElement('span');
      sp.className = cfg.pstyle === 'wave' ? 'l' : 't';
      sp.style.setProperty('--i', String(j));
      sp.textContent = ch;
      el.wpWord.appendChild(sp);
    });
  } else {
    el.wpWord.textContent = w;
    if (cfg.pstyle === 'glitch') el.wpWord.setAttribute('data-text', w);
  }
}

// Fit the big word to the space it really has, however large the text is set.
function setFit(w, hasEmoji = false) {
  const cur = el.wpCur;
  cur.style.setProperty('--fit', '1');
  const fs = parseFloat(getComputedStyle(cur).fontSize) || 100;
  const W = el.pop.clientWidth;
  const H = el.pop.clientHeight;
  let fit = 1;
  if (W) fit = Math.min(1, (W * 0.88) / (([...w].length * 0.6 + (hasEmoji ? 0.8 : 0)) * fs));
  if (H) fit = Math.min(fit, (H * 0.4) / fs);
  cur.style.setProperty('--fit', Math.max(0.3, fit).toFixed(3));
  cur.style.setProperty('--n', String(Math.max(1, [...w].length)));
}

function popFrame(t) {
  if ((cfg.view !== 'pop' && !S.sync.on) || !S.flat.length) return;
  if (S.sync.on) return syncFrame();
  const f = S.flat;
  let lo = 0;
  let hi = f.length - 1;
  let k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (f[m].s <= t) {
      k = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  const cur = f[k];
  const idle = !cur || t > cur.end + 0.5; // instrumental break: let the word fade out
  const nextW = f[k + 1];

  dotsFrame(t, idle, nextW);

  const key = `${idle ? 'i' : 'w'}${k}`;
  if (key === S.pk) return;
  S.pk = key;
  el.wpNext.textContent = nextW ? nextW.w : '';
  setTr(idle ? -1 : cur.li);
  if (idle) {
    el.wpPrev.textContent = '';
    el.wpEmoji.textContent = '';
    el.wpCur.classList.add('idle');
    return;
  }
  el.wpCur.classList.remove('idle');
  el.wpPrev.textContent = f[k - 1] ? f[k - 1].w : '';
  const emo = cfg.emoji === 'on' ? emojiFor(cur.w) : '';
  fillWord(cur.w);
  setFit(cur.w, !!emo);
  el.wpEmoji.textContent = emo;
  const stop = nextW && nextW.li === cur.li ? nextW.s : cur.end;
  el.wpCur.style.setProperty('--wd', `${(Math.max(0.12, Math.min(1.2, stop - cur.s)) * 0.85).toFixed(2)}s`);
  retrigger(el.wpCur, 'pop');
  retrigger(el.wpPrev, 'tick');
  retrigger(el.wpNext, 'tick');
}

// Countdown dots: three dots light up one by one in the last 3 seconds of a pause (both word views).
function dotsFrame(t, idle, nextW) {
  let dk = '';
  if (idle && nextW) {
    const left = nextW.s - t;
    if (left <= 3.6 && left > -0.05) dk = left <= 0.25 ? 'go' : String(left <= 1 ? 3 : left <= 2 ? 2 : left <= 3 ? 1 : 0);
  }
  if (dk !== S.dk) {
    S.dk = dk;
    el.wpDots.className = `wp-dots${dk ? ' show' : ''}${dk === 'go' ? ' go' : ''}`;
    const n = dk === 'go' ? 3 : Number(dk || 0);
    [...el.wpDots.children].forEach((d, j) => d.classList.toggle('on', j < n));
  }
}

// ---------- fisheye view ----------
// Five words sit on a lens: the one being sung is magnified in the middle, its neighbours shrink
// away above and below, and the next word waits in a highlight box. Rows glide between slots.

const FE = { rows: new Map(), pk: null };
// Where a word sits on the lens, by how far it is from the word being sung (-2 .. +2).
function feSlot(off) {
  const a = Math.abs(off);
  if (a > (Number(cfg.feDepth) || 2)) return off > 0 ? { y: 2.3, s: 0.12, o: 0 } : { y: -2.5, s: 0.12, o: 0 };
  if (a === 0) return { y: 0, s: 1, o: 0.95 };
  const near = cfg.feLens;
  const far = near * 0.57;
  // spacing follows the sizes so words never overlap, whatever the lens strength
  const y1 = off > 0 ? 0.55 + 0.55 * near + 0.15 : 0.62 + 0.55 * near + 0.24;
  if (a === 1) return { y: off > 0 ? y1 : -y1, s: near, o: 1 };
  const y2 = y1 + 0.55 * near + 0.55 * far + 0.2;
  return { y: off > 0 ? y2 : -y2, s: far, o: 0.42 };
}

function feReset() {
  FE.rows.forEach((r) => clearTimeout(r._rm));
  FE.rows.clear();
  FE.pk = null;
  [...el.fisheye.querySelectorAll('.fe-row')].forEach((n) => n.remove());
  el.feTr.textContent = '';
}

// A steady pseudo-random sideways nudge per word, so the stack feels like a collage and not a column.
const feX = (i) => ((Math.imul(i + 7, 2654435761) >>> 0) % 1000 / 1000 - 0.5) * 0.9;

// Shrink a word just enough to stay inside the lens, however large the text is set.
function feFitRow(row) {
  const w = el.fisheye.clientWidth;
  if (!w) return;
  const fs = parseFloat(getComputedStyle(el.fisheye).fontSize) || 80;
  const room = (w - 2 * Math.abs(row._x) * cfg.feSpread * fs) * 0.94;
  const est = ([...row._w].length * 0.6 + (row._em ? 0.95 : 0)) * fs;
  row.style.setProperty('--fit', String(Math.max(0.4, Math.min(1, room / est)).toFixed(3)));
}

function feApply(row, off) {
  const slot = feSlot(off);
  row._off = off;
  row.style.setProperty('--y', slot.y.toFixed(3));
  row.style.setProperty('--s', slot.s.toFixed(3));
  row.style.setProperty('--o', String(slot.o));
  row.classList.toggle('cur', off === 0);
  row.classList.toggle('prev', off === -1);
  row.classList.toggle('next', off === 1);
}

// The chosen text size is a wish, not a promise: if it would push the outer words off the edge of the
// lens area, scale it back just enough that every word stays in view.
function feSizeVar() {
  const box = el.fisheye;
  box.style.setProperty('--fe-size', '1');
  const base = parseFloat(getComputedStyle(box).fontSize) || 80;
  const h = box.clientHeight;
  let ext = 0;
  for (let off = -(Number(cfg.feDepth) || 2); off <= (Number(cfg.feDepth) || 2); off++) {
    if (!off) continue;
    const sl = feSlot(off);
    ext = Math.max(ext, Math.abs(sl.y) + 0.6 * sl.s);
  }
  const limit = h ? (h * 0.46) / (ext * cfg.feGap * base) : cfg.feSize;
  box.style.setProperty('--fe-size', Math.min(cfg.feSize, Math.max(0.5, limit)).toFixed(3));
}

// Settings changed: move the existing words to their new places without rebuilding them.
function feRelayout() {
  FE.rows.forEach((row) => {
    feApply(row, row._off);
    feFitRow(row);
  });
}

function feMake(i, from) {
  const f = S.flat[i];
  const row = document.createElement('div');
  row.className = 'fe-row';
  const inner = document.createElement('span');
  inner.className = 'fe-in';
  const w = document.createElement('span');
  w.className = 'fe-w';
  w.textContent = f.w;
  inner.append(w);
  const em = cfg.emoji === 'on' ? emojiFor(f.w) : '';
  if (em) {
    const e = document.createElement('span');
    e.className = 'fe-e';
    e.textContent = em;
    e.style.setProperty('--rot', `${i % 2 ? -8 : 8}deg`);
    inner.append(e);
    row.classList.add(i % 2 ? 'el' : 'er'); // stickers alternate sides
  }
  row.append(inner);
  row._w = f.w;
  row._em = !!em;
  row._x = feX(i);
  row.style.setProperty('--x', row._x.toFixed(3));
  el.fisheye.append(row);
  feFitRow(row);
  void row.offsetWidth; // start out of sight, then glide into place
  return row;
}

function fisheyeFrame(t) {
  const f = S.flat;
  if (!f.length) return;
  let lo = 0;
  let hi = f.length - 1;
  let k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (f[m].s <= t) {
      k = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  const cur = f[k];
  const idle = !cur || t > cur.end + 0.5;
  dotsFrame(t, idle, f[k + 1]);
  const key = `${idle ? 'i' : 'w'}${k}`;
  if (key === FE.pk) return;
  FE.pk = key;
  el.fisheye.classList.toggle('idle', idle);
  fillTr(el.feTr, idle ? -1 : cur.li);

  const want = new Set();
  const depth = Number(cfg.feDepth) || 2;
  for (let off = -depth; off <= depth; off++) {
    const i = k + off;
    if (i < 0 || i >= f.length) continue;
    want.add(i);
    let row = FE.rows.get(i);
    if (row) {
      clearTimeout(row._rm);
      row._rm = null;
    } else {
      row = feMake(i, off > 0 ? 3 : -3);
      FE.rows.set(i, row);
    }
    feApply(row, off);
  }
  // words that left the lens glide away, then are removed
  FE.rows.forEach((row, i) => {
    if (want.has(i) || row._rm) return;
    feApply(row, i < k ? -3 : 3);
    row._rm = setTimeout(() => {
      row.remove();
      if (FE.rows.get(i) === row) FE.rows.delete(i);
    }, 750);
  });
}

// ---------- credits, drum and karaoke views ----------
// These three move continuously with the song instead of stepping line by line.

const CONT = new Set(['credits', 'drum', 'karaoke']);
const smooth = (x) => x * x * (3 - 2 * x);

// Where the song is among the lines, as a fraction: 3.4 means 40% of the way from line 3 to line 4.
function linePos(t) {
  const L = S.lines;
  const i = S.idx;
  if (i < 0) return -1 + Math.min(1, Math.max(0, t / Math.max(0.5, L[0].t)));
  const a = L[i];
  const b = L[i + 1];
  const end = b ? b.t : a.t + Math.max(a.dur, 3);
  return i + Math.min(1, Math.max(0, (t - a.t) / Math.max(0.2, end - a.t)));
}

function measureLines() {
  const key = `${el.lyrics.clientWidth}|${el.lyrics.clientHeight}|${cfg.size}|${cfg.font}|${cfg.view}|${S.nodes.length}`;
  if (S.midKey === key) return;
  S.midKey = key;
  S.mids = S.nodes.map((n) => n.offsetTop + n.offsetHeight / 2);
  S.hs = S.nodes.map((n) => n.offsetHeight);
}

function creditsFrame(t) {
  if (!S.nodes.length) return;
  measureLines();
  const pos = linePos(t);
  const i = Math.max(0, Math.floor(pos));
  const f = pos - Math.floor(pos);
  const m0 = S.mids[i] ?? 0;
  const m1 = S.mids[i + 1] ?? m0 + (S.hs[i] || 60);
  const y = pos < 0 ? (S.mids[0] ?? 0) + pos * ((S.hs[0] || 60) + 30) : m0 + (m1 - m0) * f;
  el.inner.style.transform = `translate3d(0, ${(el.lyrics.clientHeight * 0.46 - y).toFixed(1)}px, 0)`;
}

function clearInline() {
  S.nodes.forEach((n) => {
    n.style.transform = '';
    n.style.opacity = '';
    n.style.visibility = '';
  });
}

function drumFrame(t) {
  const n = S.nodes.length;
  if (!n) return;
  const pos = linePos(t);
  const base = Math.floor(pos);
  const f = pos - base;
  const p = base + (f < 0.6 ? 0 : smooth((f - 0.6) / 0.4)); // the drum turns in the last part of each line, then rests
  const step = (24 * Math.PI) / 180;
  const fs = parseFloat(getComputedStyle(S.nodes[0]).fontSize) || 50;
  const radius = (fs * 1.55) / step;
  const lo = Math.max(0, Math.floor(p) - 6);
  const hi = Math.min(n - 1, Math.floor(p) + 7);
  for (let j = Math.max(0, S.drumLo ?? 0); j <= Math.min(n - 1, S.drumHi ?? -1); j++) {
    if (j < lo || j > hi) S.nodes[j].style.visibility = 'hidden';
  }
  for (let j = lo; j <= hi; j++) {
    const th = (j - p) * step;
    const node = S.nodes[j];
    if (Math.abs(th) > 1.4) {
      node.style.visibility = 'hidden';
      continue;
    }
    node.style.visibility = '';
    node.style.transform = `translateY(-50%) rotateX(${((-th * 180) / Math.PI).toFixed(2)}deg) translateZ(${radius.toFixed(1)}px)`;
    node.style.opacity = String(Math.max(0, Math.cos(th)) ** 1.8);
  }
  S.drumLo = lo;
  S.drumHi = hi;
}

function karaokeFrame(t) {
  const ball = el.kball;
  const i = S.idx;
  const ln = S.lines[i];
  if (i < 0 || !ln || ln.gap) {
    ball.style.opacity = '0';
    return;
  }
  const node = S.nodes[i];
  const key = `${i}|${el.lyrics.clientWidth}|${cfg.size}|${cfg.font}|${S.nodes.length}`;
  if (S.kbKey !== key) {
    S.kbKey = key;
    const box = el.lyrics.getBoundingClientRect();
    S.kbEls = [...node.querySelectorAll('.w')];
    S.kb = S.kbEls.map((w) => {
      const r = w.getBoundingClientRect();
      return { l: r.left - box.left, r: r.right - box.left, top: r.top - box.top };
    });
  }
  const words = S.kb;
  if (!words || !words.length) return;
  const k = Math.max(0, S.wIdx);
  const start = (j) => ln.t + ln.ws[j] * ln.dur;
  const nextStart = k + 1 < words.length ? start(k + 1) : ln.t + ln.dur;
  const span = Math.max(0.12, nextStart - start(k));
  const q = S.wIdx < 0 ? 0 : Math.min(1, Math.max(0, (t - start(k)) / span));
  const cur = words[k];
  const nxt = words[k + 1];
  const cx = (cur.l + cur.r) / 2;
  const tx = nxt ? (nxt.l + nxt.r) / 2 : cur.r;
  const ty = nxt ? nxt.top : cur.top;
  const fs = parseFloat(getComputedStyle(node).fontSize) || 50;
  const hop = fs * 0.85 * 4 * q * (1 - q);
  const x = cx + (tx - cx) * smooth(q);
  const y = cur.top + (ty - cur.top) * smooth(q) - fs * 0.25 - hop;
  const sq = Math.max(0, 1 - Math.min(q, 1 - q) / 0.1); // squashes a little as it lands
  ball.style.opacity = '1';
  ball.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${(1 + 0.3 * sq).toFixed(3)}, ${(1 - 0.3 * sq).toFixed(3)})`;
  // the word being sung fills from left to right
  if (S.wIdx >= 0 && S.kbEls[S.wIdx]) {
    const wp = Math.min(1, Math.max(0, (t - start(S.wIdx)) / span));
    S.kbEls[S.wIdx].style.setProperty('--p', wp.toFixed(3));
  }
}

function lyricsFrame() {
  if (!S.lines.length) return;
  const t = (currentPos() + S.offsetMs) / 1000;
  if (cfg.view === 'fisheye' && !S.sync.on) fisheyeFrame(t);
  else popFrame(t);
  const i = findLineIndex(S.lines, t);
  if (i !== S.idx) {
    S.idx = i;
    S.wIdx = -1;
    applyLineClasses();
    applyWordClasses();
    layoutScroll();
    if (S.ambient) el.ambLine.textContent = S.lines[i] && !S.lines[i].gap ? S.lines[i].text : '';
  }
  if (!S.sync.on) {
    if (cfg.view === 'credits') creditsFrame(t);
    else if (cfg.view === 'drum') drumFrame(t);
    else if (cfg.view === 'karaoke') karaokeFrame(t);
  }
  if (i >= 0 && !S.lines[i].gap) {
    const ln = S.lines[i];
    const p = (t - ln.t) / ln.dur;
    let wi = -1;
    for (let k = 0; k < ln.ws.length; k++) {
      if (p >= ln.ws[k]) wi = k;
      else break;
    }
    if (wi !== S.wIdx) {
      S.wIdx = wi;
      applyWordClasses();
    }
  }
}

// ---------- cover view ----------
// The album cover, shown giant. It appears by itself when a song has no lyrics, and any song can opt in.

const coverKey = (id) => `lumen.cover.${id}`;

function coverMode() {
  if (S.ambient || S.sync.on || !S.track) return false;
  if (S.coverOver === 'on') return true;
  if (S.coverOver === 'off') return false;
  if (cfg.cover === 'all') return true;
  if (cfg.cover === 'off') return false;
  return S.lyricState === 'none';
}

function updateCover() {
  const on = coverMode();
  const wasOn = el.stage.dataset.cover === 'on';
  const styleWas = el.stage.dataset.covstyle;
  el.coverNote.textContent = on && S.lyricState === 'none' ? S.noLyricsReason : '';
  el.btnCover.classList.toggle('on', on);
  if (on === wasOn && styleWas === cfg.coverStyle) return;
  const wrap = el.artWrap;
  const now = wrap.parentElement;
  const first = wrap.getBoundingClientRect();
  now.style.transition = 'none'; // the cover is measured at its final size, then glided into place
  el.stage.dataset.cover = on ? 'on' : 'off';
  el.stage.dataset.covstyle = cfg.coverStyle;
  const last = wrap.getBoundingClientRect();
  requestAnimationFrame(() => (now.style.transition = ''));
  if (on === wasOn || cfg.reduce === 'on' || !first.width || !last.width) return;
  const dx = first.left - last.left;
  const dy = first.top - last.top;
  const sc = first.width / last.width;
  wrap.animate(
    [{ transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${sc})` }, { transformOrigin: '0 0', transform: 'none' }],
    { duration: 650, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' }
  );
  el.title.parentElement.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 120, fill: 'backwards' });
}

function setLyricState(state, reason = '') {
  S.lyricState = state;
  S.noLyricsReason = reason;
  updateCover();
}

// A song's own choice: 'on' always shows the cover, 'off' always shows lyrics, null follows the setting.
function setSongCover(v) {
  S.coverOver = v;
  try {
    if (S.track) {
      if (v) localStorage.setItem(coverKey(S.track.id), v);
      else localStorage.removeItem(coverKey(S.track.id));
    }
  } catch {
    /* ignore */
  }
  updateCover();
  refreshCoverSong();
}

function toggleCover() {
  if (!S.track) return;
  const showing = coverMode();
  setSongCover(showing ? 'off' : 'on');
  toast(showing ? 'Showing the lyrics for this song' : 'Showing the album cover for this song');
}

function refreshCoverSong() {
  ui.songCover.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.val === (S.coverOver || 'default'))));
}

// ---------- now playing ----------

function setArt(url) {
  el.art.classList.remove('loaded');
  el.artWrap.style.setProperty('--art-url', url ? `url("${url}")` : '');
  bg.setArt(url || null);
  if (!url) return;
  el.art.onload = () => el.art.classList.add('loaded');
  el.art.src = url;
}

function applyPalette(p) {
  S.albumColors = p.colors;
  bg.setPalette(effectivePalette());
}

function setIdle() {
  el.title.textContent = 'Nothing playing';
  el.artist.textContent = '';
  el.art.classList.remove('loaded');
  clearLyrics('Start a song in Spotify, or search for one.');
  media.setTrack(null);
  S.coverOver = null;
  setLyricState('idle');
  document.title = 'Lumen';
}

async function setTrack(st) {
  S.track = st;
  media.setTrack(st);
  media.setPlaying(S.playing);
  media.setPosition(currentPos(), st.durationMs);
  loadOffsetFor(st.id);
  refreshTiming();
  S.lastSeekV = -1;
  S.lastSec = -1;
  lib.recordPlay(st, []);
  syncFav();
  if (S.libPanelOpen) renderLib();
  el.title.textContent = st.name;
  el.artist.textContent = st.artists.join(', ');
  el.tDur.textContent = fmt(st.durationMs / 1000);
  document.title = `${st.name} · ${st.artists[0] || ''} · Lumen`;
  setArt(st.art);
  S.coverOver = localStorage.getItem(coverKey(st.id)) || null;
  clearLyrics('Finding lyrics…');
  setLyricState('loading');
  const id = st.id;
  extractPalette(st.artSmall || st.art).then((p) => {
    if (S.track?.id === id) {
      applyPalette(p);
      lib.updateColors(id, p.colors.slice(0, 2));
    }
  });
  if (st.type !== 'track' || st.isLocal) {
    note('No lyrics for this one.');
    setLyricState('none', 'No lyrics for this one');
    return;
  }
  try {
    const ly = await fetchLyrics(st);
    if (S.track?.id === id) {
      renderLyrics(ly);
      if (ly.type === 'synced' && ly.meta?.deltaSec > 2.5 && !localStorage.getItem(`lumen.ver.${id}`)) {
        toast('These lyrics may be timed to a different version of the song. Press N to try another.', 7000);
      }
    }
  } catch (e) {
    console.warn(e);
    if (S.track?.id === id) {
      note("Couldn't reach the lyrics service. Check your connection.");
      setLyricState('none', "Couldn't reach the lyrics service");
    }
  }
}

function applyPlayback(st, rtt) {
  if (!st) {
    if (!S.track) setIdle();
    if (S.playing) {
      clock.snap(currentPos(), false);
      S.playing = false;
      syncPlayIcon();
    }
    return;
  }
  if (!S.track || S.track.id !== st.id) {
    clock.snap(st.progressMs + (st.playing ? Math.min(rtt / 2, 400) : 0), st.playing);
    S.playing = st.playing;
    setTrack(st);
  } else {
    clock.observe(st.progressMs, st.playing, rtt);
    S.playing = st.playing;
    S.track.durationMs = st.durationMs;
  }
  scheduleEndPoll();
  if (S.track) media.setPosition(currentPos(), S.track.durationMs);
  if (st.volume != null && performance.now() - S.volTouched > 3500) {
    S.volume = st.volume;
    el.volume.value = st.volume;
    volIcon();
  }
  el.volume.disabled = st.canVolume === false;
  el.volume.title = st.canVolume === false ? "This device doesn't allow volume control from Lumen" : '';
  syncPlayIcon();
}

// Ask Spotify again right when the song should end, so the next song's lyrics start on time.
function scheduleEndPoll() {
  clearTimeout(S.endTimer);
  const tr = S.track;
  if (!tr || !S.playing || S.demo) return;
  const left = tr.durationMs - currentPos();
  if (left > 0 && left < 900000) S.endTimer = setTimeout(poll, left + 450);
}

async function poll() {
  if (S.demo) return;
  clearTimeout(S.pollTimer);
  let wait = S.playing ? 2000 : 3500;
  try {
    const t0 = performance.now();
    const st = await sp.getPlayback();
    applyPlayback(st, performance.now() - t0);
    // The song should have ended but Spotify hasn't moved on yet: look again soon.
    if (S.track && S.playing && currentPos() >= S.track.durationMs - 150) wait = 700;
  } catch (e) {
    if (e.status === 429) wait = (e.data?.retryAfter || 5) * 1000 + 500;
    else if (e.status === 401 || e.reason === 'NO_TOKEN') return showOverlay('connect');
    else console.warn(e);
  }
  S.pollTimer = setTimeout(poll, wait);
}

// ---------- controls ----------

function seekTo(ms) {
  clock.snap(Math.max(0, ms), S.playing);
  if (S.track) media.setPosition(clock.pos(), S.track.durationMs);
  if (S.sync.on) syncAlign((clock.pos() + S.offsetMs) / 1000);
  if (S.demo) return;
  sp.seek(ms).then(() => setTimeout(poll, 600)).catch(handleErr);
}

async function togglePlay() {
  if (!S.track) return;
  const want = !S.playing;
  clock.snap(currentPos(), want);
  S.playing = want;
  syncPlayIcon();
  if (S.demo) return;
  try {
    await (want ? sp.resume() : sp.pause());
    setTimeout(poll, 700);
  } catch (e) {
    clock.snap(currentPos(), !want);
    S.playing = !want;
    syncPlayIcon();
    handleErr(e);
  }
}

async function skip(dir) {
  if (S.demo) {
    clock.snap(0, S.playing);
    return;
  }
  try {
    await (dir > 0 ? sp.next() : sp.previous());
    setTimeout(poll, 500);
  } catch (e) {
    handleErr(e);
  }
}

function updateProgress() {
  if (!S.track || S.seeking) return;
  const pos = currentPos();
  const v = Math.round((pos / S.track.durationMs) * 1000);
  if (v !== S.lastSeekV) {
    el.seek.value = v;
    el.seek.style.setProperty('--p', `${v / 10}%`);
    S.lastSeekV = v;
  }
  const s = Math.floor(pos / 1000);
  if (s !== S.lastSec) {
    el.tCur.textContent = fmt(s);
    S.lastSec = s;
  }
}

// ---------- volume ----------

let volTimer;
function volIcon() {
  el.btnVol.dataset.level = S.volume === 0 ? 'mute' : S.volume < 40 ? 'low' : 'high';
}
function volErr(e) {
  if (e?.status === 403) return toast("This device doesn't allow volume control from Lumen. Use Spotify's own volume.", 5200);
  handleErr(e);
}
function setVolume(v) {
  S.volume = Math.max(0, Math.min(100, Math.round(v)));
  S.volTouched = performance.now();
  el.volume.value = S.volume;
  volIcon();
  if (S.demo) return;
  clearTimeout(volTimer);
  volTimer = setTimeout(() => sp.setVolume(S.volume).catch(volErr), 150);
}
function toggleMute() {
  if (S.volume > 0) {
    S.prevVol = S.volume;
    setVolume(0);
  } else setVolume(S.prevVol || 50);
}

// ---------- search ----------

let searchSeq = 0;
let searchTimer;

function openSearch() {
  closeLib();
  el.panel.classList.add('open');
  closeBeatMenu();
  closeStyle();
  closeLists();
  setTimeout(() => el.searchInput.focus(), 200);
}
function closeSearch() {
  el.panel.classList.remove('open');
  el.searchInput.blur();
}

function showResultsMessage(msg) {
  el.results.innerHTML = '';
  const p = document.createElement('p');
  p.className = 'empty';
  p.textContent = msg;
  el.results.appendChild(p);
}

async function runSearch() {
  const q = el.searchInput.value.trim();
  if (!q) return showResultsMessage('Type a song or artist. Press Enter to pick the first match.');
  if (S.demo) return showResultsMessage('Search works once you connect Spotify.');
  const seq = ++searchSeq;
  try {
    const items = await sp.search(q);
    if (seq !== searchSeq) return;
    if (!items.length) return showResultsMessage(`No songs found for "${q}".`);
    el.results.innerHTML = '';
    items.forEach((t) => {
      const b = document.createElement('button');
      b.className = 'result';
      const img = document.createElement('img');
      img.alt = '';
      if (t.art) img.src = t.art;
      const box = document.createElement('span');
      const name = document.createElement('span');
      name.className = 't';
      name.textContent = t.name;
      const sub = document.createElement('span');
      sub.className = 's';
      sub.textContent = `${t.artists} · ${t.album}`;
      box.append(name, sub);
      b.append(img, box);
      b.addEventListener('click', () => playUri(t.uri));
      el.results.appendChild(b);
    });
  } catch (e) {
    if (seq === searchSeq) handleErr(e);
  }
}

async function playUri(uri) {
  try {
    await sp.play(uri);
    toast('Playing');
    closeSearch();
    closeLib();
    setTimeout(poll, 800);
  } catch (e) {
    handleErr(e);
  }
}

// ---------- beat reaction ----------

function closeBeatMenu() {
  el.beatMenu.hidden = true;
}

function beatError(e) {
  if (e?.name === 'NO_AUDIO') return 'No sound was shared. Choose "Entire screen" and tick "Also share system audio".';
  if (e?.name === 'NotAllowedError') return 'Permission was declined, so the beat reaction stays off.';
  if (e?.name === 'NotFoundError') return 'No microphone found.';
  return "Couldn't start audio capture. Use Chrome or Edge on Windows.";
}

async function setBeat(mode) {
  closeBeatMenu();
  try {
    if (mode === 'off') await beat.stop();
    else {
      await beat.start(mode);
      toast('Listening. The background will now move with the music.');
    }
  } catch (e) {
    toast(beatError(e), 5200);
  }
  el.btnBeat.classList.toggle('on', beat.active || beat.demo);
}
beat.onend = () => {
  el.btnBeat.classList.toggle('on', false);
  toast('Audio capture stopped.');
};

// ---------- setup overlay ----------

function showOverlay(mode, { cancelable = false } = {}) {
  el.overlay.hidden = false;
  el.ovSetup.hidden = mode !== 'setup';
  el.ovConnect.hidden = mode !== 'connect';
  el.redirect.textContent = sp.redirectUri();
  el.clientId.value = sp.getClientId();
  el.cancelOv.hidden = !cancelable;
  el.signOut.hidden = !(cancelable && sp.isSignedIn());
  if (mode === 'setup') setTimeout(() => el.clientId.focus(), 60);
}
const hideOverlay = () => (el.overlay.hidden = true);

function saveClient() {
  const id = el.clientId.value.trim();
  if (!/^[a-f0-9]{32}$/i.test(id)) return toast("That doesn't look like a Client ID. It's 32 letters and numbers.");
  if (id !== sp.getClientId()) {
    sp.setClientId(id);
    sp.signOut();
  }
  if (sp.isSignedIn()) {
    hideOverlay();
    poll();
  } else showOverlay('connect');
}

// ---------- layout, fullscreen, idle ----------

function applyLayout() {
  el.stage.dataset.layout = S.layout;
  localStorage.setItem('lumen.layout', S.layout);
  layoutScroll(true);
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => toast("Your browser wouldn't enter full screen."));
}

let idleTimer;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    const busy = el.panel.classList.contains('open') || el.stylePanel.classList.contains('open') || el.listPanel.classList.contains('open') || el.libPanel.classList.contains('open') || S.sync.on || !el.overlay.hidden || !el.beatMenu.hidden;
    if (S.track && S.playing && !busy) document.body.classList.add('idle');
  }, 3500);
}

const songOffsetKey = (id) => `lumen.offset.${id}`;

// Each song remembers its own timing nudge; songs without one use the default.
function loadOffsetFor(id) {
  const v = id ? localStorage.getItem(songOffsetKey(id)) : null;
  S.offsetMs = v != null && v !== '' ? Number(v) : S.defaultOffset;
}

function saveOffset() {
  try {
    if (S.track) localStorage.setItem(songOffsetKey(S.track.id), String(S.offsetMs));
    else {
      S.defaultOffset = S.offsetMs;
      localStorage.setItem('lumen.offset', String(S.offsetMs));
    }
  } catch {
    /* storage unavailable: the nudge just won't be remembered */
  }
  refreshTiming();
}

function offsetLabel(ms) {
  if (!ms) return 'In step with the song';
  const sec = (Math.abs(ms) / 1000).toFixed(2);
  return ms > 0 ? `Lyrics ${sec}s sooner` : `Lyrics ${sec}s later`;
}

function nudgeOffset(delta) {
  S.offsetMs = Math.max(-5000, Math.min(5000, S.offsetMs + delta));
  saveOffset();
  toast(`${offsetLabel(S.offsetMs)}${S.track ? ' (saved for this song)' : ''}`);
}

let versionBusy = false;
async function nextLyricsVersion() {
  if (S.demo) return toast('Lyric versions work with real songs.');
  if (!S.track || versionBusy) return;
  const id = S.track.id;
  versionBusy = true;
  try {
    const r = await nextVersion(S.track);
    if (S.track?.id !== id) return;
    if (!r) return toast('No other timed versions of this song were found.');
    renderLyrics(r.result);
    const d = r.result.meta?.deltaSec;
    toast(`Lyrics version ${r.index + 1} of ${r.total}${d != null ? ` · ${d.toFixed(1)}s off this recording` : ''}`, 4200);
  } catch (e) {
    console.warn(e);
    toast("Couldn't load another version. Check your connection.");
  } finally {
    versionBusy = false;
  }
}

function refreshTiming() {
  if (!ui.timing) return;
  ui.timing.input.value = String(S.offsetMs);
  ui.timing.out.textContent = offsetLabel(S.offsetMs);
}

// ---------- translation ----------

// The language to fetch: the chosen one, or English if only the romanised line is wanted.
function tlTarget() {
  if (cfg.tlang !== 'off') return cfg.tlang;
  return cfg.roman === 'on' ? 'en' : null;
}

function trParts(i) {
  const out = [];
  if (cfg.roman === 'on' && S.rom[i]) out.push({ cls: 'rom', text: S.rom[i] });
  if (cfg.tlang !== 'off' && S.tr[i]) out.push({ cls: 'tl', text: S.tr[i] });
  return out;
}

function fillTr(box, i) {
  box.textContent = '';
  if (i < 0) return;
  trParts(i).forEach((p) => {
    const d = document.createElement('div');
    d.className = p.cls;
    d.textContent = p.text;
    box.append(d);
  });
}

function setTr(i) {
  fillTr(el.wpTr, i);
}

let layoutTimer;
function paintLine(i) {
  S.midKey = '';
  const box = S.nodes[i]?.querySelector('.tr');
  if (box) fillTr(box, i);
  S.pk = null;
  clearTimeout(layoutTimer);
  layoutTimer = setTimeout(() => layoutScroll(true), 250);
}

function paintTranslations() {
  S.midKey = '';
  S.kbKey = '';
  S.nodes.forEach((n, i) => {
    const box = n.querySelector('.tr');
    if (box) fillTr(box, i);
  });
  S.pk = null;
  layoutScroll(true);
}

async function loadTranslations() {
  const seq = ++S.trSeq;
  S.trAbort?.abort();
  const tl = tlTarget();
  S.tlKey = tl;
  S.tr = [];
  S.rom = [];
  paintTranslations();
  if (!tl || !S.lines.length || S.lyrics?.type === 'instrumental') return;
  const id = S.track?.id;
  const cached = id ? lib.getTr(id, tl) : null;
  if (cached && cached.tr?.length === S.lines.length) {
    S.tr = cached.tr;
    S.rom = cached.rom || [];
    return paintTranslations();
  }
  const ac = new AbortController();
  S.trAbort = ac;
  try {
    const out = await translateLines(
      S.lines.map((l) => (l.gap ? '' : l.text)),
      tl,
      (i, r) => {
        if (seq !== S.trSeq) return;
        S.tr[i] = r.tr;
        S.rom[i] = r.rom;
        paintLine(i);
      },
      ac.signal
    );
    if (seq !== S.trSeq || ac.signal.aborted) return;
    S.tr = out.map((o) => o.tr);
    S.rom = out.map((o) => o.rom);
    if (id) lib.setTr(id, tl, { tr: S.tr, rom: S.rom });
    paintTranslations();
  } catch (e) {
    if (seq === S.trSeq) toast("Translation isn't available right now. Try again in a moment.");
  }
}

// ---------- tap-to-sync ----------

function applySavedSync() {
  const id = S.track?.id;
  if (!id || !S.flat.length) return;
  const saved = lib.getSync(id);
  if (!Array.isArray(saved) || saved.length !== S.flat.length) return;
  saved.forEach((t, i) => (S.flat[i].s = t));
  rebuildWs();
}

// Keep the classic line view in step with the word times.
function rebuildWs() {
  let i = 0;
  S.lines.forEach((ln) => {
    if (ln.gap) return;
    ln.words.forEach((_, k) => {
      const w = S.flat[i++];
      ln.ws[k] = Math.max(0, Math.min(0.98, (w.s - ln.t) / ln.dur));
    });
  });
}

function syncFrame() {
  const i = S.sync.i;
  const key = `s${i}`;
  if (key === S.pk) return;
  S.pk = key;
  const f = S.flat;
  el.wpCur.classList.remove('idle');
  el.wpPrev.textContent = f[i - 1] ? f[i - 1].w : '';
  el.wpNext.textContent = f[i + 1] ? f[i + 1].w : '';
  setTr(-1);
  if (f[i]) {
    fillWord(f[i].w);
    setFit(f[i].w);
  } else {
    el.wpWord.removeAttribute('data-text');
    el.wpWord.textContent = '✓';
    el.wpGlow.textContent = '';
  }
  retrigger(el.wpCur, 'pop');
  el.syncText.textContent = f[i] ? `Word ${i + 1} of ${f.length}. Tap the moment you hear it.` : 'All words timed. Press Done to save.';
}

function syncAlign(t) {
  const i = S.flat.findIndex((w) => w.s >= t - 0.25);
  S.sync.i = i < 0 ? S.flat.length : i;
  S.pk = null;
}

function enterSync() {
  if (S.sync.on) return;
  if (!S.track || S.lyrics?.type !== 'synced' || !S.flat.length) return toast('Tap-to-sync needs a song with timed lyrics.');
  closeSearch();
  closeStyle();
  closeLists();
  closeLib();
  closeBeatMenu();
  S.sync = { on: true, i: 0, prevView: cfg.view, times: S.flat.map((w) => w.s) };
  document.body.classList.add('syncing');
  el.syncBar.hidden = false;
  applyCfg();
  syncAlign((currentPos() + S.offsetMs) / 1000);
  toast('Tap along: press Space as each word is sung. Seek back any time to redo a part.', 5200);
}

function syncTap() {
  const sy = S.sync;
  if (!sy.on || sy.i >= S.flat.length) return;
  let t = (currentPos() + S.offsetMs) / 1000 - 0.1; // people tap a touch late
  const prev = S.flat[sy.i - 1];
  if (prev && t < prev.s + 0.03) t = prev.s + 0.03;
  S.flat[sy.i].s = Math.max(0, t);
  sy.i++;
  S.pk = null;
}

function syncUndo() {
  const sy = S.sync;
  if (!sy.on || sy.i <= 0) return;
  sy.i--;
  S.flat[sy.i].s = sy.times[sy.i];
  S.pk = null;
}

function syncReset() {
  if (!S.sync.on || !S.track) return;
  lib.clearSync(S.track.id);
  S.flat.forEach((w) => (w.s = w.s0));
  S.sync.times = S.flat.map((w) => w.s);
  rebuildWs();
  syncAlign((currentPos() + S.offsetMs) / 1000);
  toast('Timing reset to the automatic estimate.');
}

function exitSync(save) {
  const sy = S.sync;
  if (!sy.on) return;
  S.sync = { on: false, i: 0, prevView: null, times: null };
  const f = S.flat;
  if (save && S.track) {
    for (let i = 1; i < f.length; i++) if (f[i].s < f[i - 1].s + 0.02) f[i].s = f[i - 1].s + 0.02;
    lib.setSync(S.track.id, f.map((w) => Number(w.s.toFixed(3))));
    rebuildWs();
    toast('Word timing saved for this song.');
  } else {
    f.forEach((w, i) => (w.s = sy.times[i]));
  }
  document.body.classList.remove('syncing');
  el.syncBar.hidden = true;
  applyCfg();
}

// ---------- ambient mode ----------

let clockKey = '';
function updateClock() {
  const d = new Date();
  const h24 = cfg.ambFmt === '24';
  const h = d.getHours();
  const hh = h24 ? String(h).padStart(2, '0') : String(h % 12 || 12);
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ap = h24 ? '' : h >= 12 ? 'PM' : 'AM';
  const key = `${hh}:${mm}${ap}${d.getDate()}`;
  if (key !== clockKey) {
    clockKey = key;
    el.ambH.textContent = hh;
    el.ambM.textContent = mm;
    el.ambAp.textContent = ap;
    const day = d.toLocaleDateString([], { weekday: 'long' });
    const rest = d.toLocaleDateString([], { day: 'numeric', month: 'long' });
    el.ambDate.textContent = `${day} · ${rest}`;
  }
  // the fine line fills over the minute, one second at a time
  const sec = d.getSeconds();
  if (sec !== S.lastSecond) {
    const jump = sec === 0 || S.lastSecond === -1;
    S.lastSecond = sec;
    if (jump) {
      el.ambBar.style.transition = 'none';
      el.ambBar.style.transform = `scaleX(${sec / 60})`;
      void el.ambBar.offsetWidth;
      el.ambBar.style.transition = '';
    }
    el.ambBar.style.transform = `scaleX(${(sec + 1) / 60})`;
  }
}

function enterAmbient() {
  if (S.ambient) return;
  S.ambient = true;
  closeSearch();
  closeStyle();
  closeLists();
  closeLib();
  closeBeatMenu();
  el.stage.dataset.ambient = 'on';
  document.body.classList.add('ambient');
  el.btnAmbient.classList.add('on');
  S.lastSecond = -1;
  clockKey = '';
  updateClock();
  clearInterval(S.clockTimer);
  S.clockTimer = setInterval(updateClock, 500);
  const ln = S.lines[S.idx];
  el.ambLine.textContent = ln && !ln.gap ? ln.text : '';
  applyCfg();
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  toast('Ambient mode. Press Esc or click to leave.', 3200);
}

function exitAmbient() {
  if (!S.ambient) return;
  S.ambient = false;
  clearInterval(S.clockTimer);
  delete el.stage.dataset.ambient;
  document.body.classList.remove('ambient');
  el.btnAmbient.classList.remove('on');
  applyCfg();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

function toggleAmbient() {
  if (S.ambient) exitAmbient();
  else enterAmbient();
}

// ---------- favourites and recent ----------

function syncFav() {
  const on = !!S.track && lib.isFav(S.track.id);
  el.btnFav.setAttribute('aria-pressed', String(on));
  el.btnFav.title = on ? 'Remove from favourites (V)' : 'Add to favourites (V)';
  el.btnFav.setAttribute('aria-label', on ? 'Remove from favourites' : 'Add to favourites');
}

function toggleFav() {
  if (!S.track) return;
  const on = lib.toggleFav(S.track, S.albumColors.slice(0, 2));
  syncFav();
  toast(on ? 'Added to favourites' : 'Removed from favourites');
  if (S.libPanelOpen) renderLib();
}

function timeAgo(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

function renderLib() {
  el.libPanel.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === S.libTab)));
  const items = S.libTab === 'favs' ? lib.getFavs() : lib.getHistory();
  el.libBody.innerHTML = '';
  if (!items.length) {
    const m = document.createElement('p');
    m.className = 'empty';
    m.textContent = S.libTab === 'favs' ? 'No favourites yet. Tap the heart next to a song title, or press V.' : 'Songs you play will show up here.';
    el.libBody.append(m);
    return;
  }
  items.forEach((t) => {
    const row = document.createElement('div');
    row.className = 'lib-item';
    const [a, b] = t.colors && t.colors.length ? [t.colors[0], t.colors[1] || t.colors[0]] : [[255, 255, 255], [255, 255, 255]];
    row.style.setProperty('--a', a.join(' '));
    row.style.setProperty('--b', b.join(' '));
    const sub = (t.artists || []).join(', ') + (S.libTab === 'recent' && t.at ? ` · ${timeAgo(t.at)}` : '');
    row.append(plRow(t.art, t.name, sub, () => {
      if (!t.uri) return toast("This one can't be played from here.");
      playUri(t.uri);
    }));
    const heart = document.createElement('button');
    heart.className = 'icon heart-sm';
    heart.setAttribute('aria-pressed', String(lib.isFav(t.id)));
    heart.setAttribute('aria-label', lib.isFav(t.id) ? 'Remove from favourites' : 'Add to favourites');
    heart.innerHTML = '<svg class="ico" viewBox="0 0 24 24"><path d="M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.4-7 10-7 10z"/></svg>';
    heart.addEventListener('click', () => {
      if (lib.isFav(t.id)) lib.removeFav(t.id);
      else lib.toggleFav(t, t.colors);
      syncFav();
      renderLib();
    });
    row.append(heart);
    el.libBody.append(row);
  });
}

function openLib() {
  S.libPanelOpen = true;
  el.libPanel.classList.add('open');
  closeSearch();
  closeStyle();
  closeLists();
  closeBeatMenu();
  renderLib();
}
function closeLib() {
  S.libPanelOpen = false;
  el.libPanel.classList.remove('open');
}
function toggleLib() {
  if (el.libPanel.classList.contains('open')) closeLib();
  else openLib();
}

// ---------- customise ----------

const DEFAULTS = {
  bg: 'flow',
  colorMode: 'album',
  custom: ['#ff5e78', '#7850ff', '#3cc8ff', '#ffb05c'],
  beat: 1,
  speed: 1,
  glow: 1,
  size: 1,
  font: 'bricolage',
  align: 'auto',
  view: 'pop', // pop = one word at a time, fisheye = lens of words, lines = classic, credits, drum, karaoke
  emoji: 'on', // emoji stickers beside matching words
  awake: 'ambient', // keep the screen on: ambient, playing or off
  media: 'auto', // lock-screen and media-key controls: auto, on or off
  cover: 'auto', // album cover view: auto = songs without lyrics, all, or off
  coverStyle: 'sleeve', // sleeve (record behind the cover), poster or plain
  area: 1.25, // size of the area the lyrics are shown in
  ambFont: 'elegant', // ambient clock face: elegant, thin, wide, mono, bold
  ambFmt: '12', // 12 or 24 hour clock
  ambDate: 'on',
  ambSec: 'on', // fine line that fills over each minute
  ambArt: 'on', // album art in ambient mode
  ambSize: 1, // ambient clock size
  feSize: 1, // fisheye: size of the word being sung
  feLens: 0.44, // fisheye: how big the neighbouring words are (smaller = stronger lens)
  feGap: 1, // fisheye: spacing between words
  feSpread: 1, // fisheye: sideways scatter
  feEmoji: 1, // size of emoji stickers
  feBox: 'on', // fisheye: highlight box on the next word
  feDepth: '2', // fisheye: words shown each side of the one being sung
  pstyle: 'pop', // word pop animation: pop, bounce, wave, glitch, fade, type
  tlang: 'off', // translated line: off or a language code
  roman: 'off', // romanised line for songs in other scripts
  perf: 'auto', // 'auto' drops heavy effects if frames get slow; 'smooth' always; 'full' never
  contrast: 'normal',
  reduce: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'on' : 'off',
};
const COVER_STYLES = [['sleeve', 'Sleeve + record'], ['poster', 'Poster'], ['plain', 'Plain']];
const PSTYLES = [['pop', 'Pop'], ['bounce', 'Bounce'], ['wave', 'Wave'], ['glitch', 'Glitch'], ['fade', 'Soft fade'], ['type', 'Typewriter']];
const LANGS = [['off', 'Off'], ['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['pt', 'Portuguese']];

const BACKGROUNDS = [['flow', 'Flowing'], ['aurora', 'Aurora'], ['spotlight', 'Spotlight'], ['art', 'Album blur'], ['particles', 'Particles'], ['vinyl', 'Vinyl'], ['solid', 'Solid']];
const FONTS = {
  bricolage: { label: 'Bricolage', css: "'Bricolage Grotesque'", w: 800, track: '-0.025em', s: 1 },
  dm: { label: 'DM Sans', css: "'DM Sans'", w: 700, track: '-0.03em', s: 1 },
  fraunces: { label: 'Fraunces', css: "'Fraunces'", w: 800, track: '-0.02em', s: 1 },
  space: { label: 'Space Grotesk', css: "'Space Grotesk'", w: 700, track: '-0.03em', s: 0.96 },
  caveat: { label: 'Handwritten', css: "'Caveat'", w: 700, track: '0', s: 1.3 },
  poppins: { label: 'Poppins', css: "'Poppins'", w: 700, track: '-0.02em', s: 0.96 },
  montserrat: { label: 'Montserrat', css: "'Montserrat'", w: 800, track: '-0.03em', s: 0.94 },
  outfit: { label: 'Outfit', css: "'Outfit'", w: 700, track: '-0.02em', s: 1.02 },
  syne: { label: 'Syne', css: "'Syne'", w: 800, track: '-0.03em', s: 0.95 },
  archivo: { label: 'Archivo Black', css: "'Archivo Black'", w: 400, track: '-0.02em', s: 0.92 },
  bebas: { label: 'Bebas Neue', css: "'Bebas Neue'", w: 400, track: '0.01em', s: 1.3 },
  playfair: { label: 'Playfair', css: "'Playfair Display'", w: 800, track: '-0.02em', s: 0.98 },
  pacifico: { label: 'Pacifico', css: "'Pacifico'", w: 400, track: '0', s: 0.82 },
  righteous: { label: 'Righteous', css: "'Righteous'", w: 400, track: '0', s: 0.95 },
  atkinson: { label: 'Easy read', css: "'Atkinson Hyperlegible'", w: 700, track: '0.01em', s: 1 },
  lexend: { label: 'Lexend', css: "'Lexend'", w: 600, track: '0em', s: 0.95 },
  mono: { label: 'Space Mono', css: "'Space Mono'", w: 700, track: '-0.04em', s: 0.78 },
};
const PRESETS = [
  ['Sunset', ['#ff5e78', '#ff9a3c', '#ffd166', '#c04cfd']],
  ['Ocean', ['#3cc8ff', '#4f7cff', '#2ee6c5', '#7a5cff']],
  ['Neon', ['#ff2d95', '#00e5ff', '#b6ff3c', '#8a2be2']],
  ['Ember', ['#ff4d4d', '#ff8a3c', '#ffc14d', '#b3122e']],
  ['Mono', ['#e6e9ff', '#9aa4e8', '#6f7fd0', '#cdbfff']],
];

function loadCfg() {
  try {
    const raw = JSON.parse(localStorage.getItem('lumen.settings') || '{}');
    const c = { ...DEFAULTS, ...raw };
    if (!Array.isArray(c.custom) || c.custom.length !== 4) c.custom = DEFAULTS.custom.slice();
    return c;
  } catch {
    return { ...DEFAULTS, custom: DEFAULTS.custom.slice() };
  }
}
const cfg = loadCfg();
function saveCfg() {
  try {
    localStorage.setItem('lumen.settings', JSON.stringify(cfg));
  } catch {
    /* storage unavailable: settings last for this visit only */
  }
}

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const effectivePalette = () => (cfg.colorMode === 'custom' ? cfg.custom.map(hexToRgb) : S.albumColors);

const ui = { chips: {}, sliders: {}, swatches: [], customBox: null, sections: [], subs: [], songCover: [], looksRow: null, lookDelete: null };

function applyLite() {
  const on = cfg.perf === 'smooth' || (cfg.perf === 'auto' && S.autoLite);
  document.body.classList.toggle('lite', on);
  bg.lite = on;
  const sc = on ? 0.3 : 0.5;
  if (bg.scale !== sc) {
    bg.scale = sc;
    bg.resize();
  }
}

function applyCfg() {
  bg.setStyle(cfg.bg);
  bg.speed = (cfg.reduce === 'on' ? 0.2 : cfg.speed) * (S.ambient ? 0.55 : 1);
  bg.wobble = cfg.colorMode === 'custom' ? 4 : 16;
  bg.setPalette(effectivePalette());
  const f = FONTS[cfg.font] || FONTS.bricolage;
  const r = document.documentElement.style;
  r.setProperty('--glow', String(cfg.glow));
  r.setProperty('--ls', String(cfg.size * f.s));
  r.setProperty('--lyric-font', `${f.css}, 'Segoe UI', system-ui, sans-serif`);
  r.setProperty('--lyric-weight', String(f.w));
  r.setProperty('--lyric-track', f.track);
  el.stage.dataset.align = cfg.align;
  el.stage.dataset.view = S.sync.on ? 'pop' : cfg.view;
  el.stage.dataset.pstyle = cfg.pstyle;
  el.stage.dataset.tr = cfg.tlang !== 'off' || cfg.roman === 'on' ? 'on' : 'off';
  applyLite();
  if (S.contPrev === 'drum' && cfg.view !== 'drum') clearInline();
  if (S.contPrev !== cfg.view) {
    S.midKey = '';
    S.kbKey = '';
    S.drumLo = undefined;
    S.drumHi = undefined;
    el.kball.style.opacity = '0';
  }
  S.contPrev = cfg.view;
  document.body.dataset.contrast = cfg.contrast;
  document.body.dataset.reduce = cfg.reduce;
  S.pk = null;
  const fs = el.fisheye.style;
  fs.setProperty('--fe-gap', String(cfg.feGap));
  fs.setProperty('--fe-spread', String(cfg.feSpread));
  r.setProperty('--emoji', String(cfg.feEmoji));
  el.fisheye.dataset.box = cfg.feBox;
  el.stage.dataset.ambfont = cfg.ambFont;
  el.stage.dataset.ambdate = cfg.ambDate;
  el.stage.dataset.ambsec = cfg.ambSec;
  el.stage.dataset.ambart = cfg.ambArt;
  r.setProperty('--amb-size', String(cfg.ambSize));
  if (S.ambient) {
    clockKey = '';
    updateClock();
  }
  const a = cfg.area;
  r.setProperty('--area-w', String(Math.min(0.84, 0.66 + (a - 1) * 0.3)));
  r.setProperty('--area-k', String(a));
  r.setProperty('--ext-top', `${Math.round((a - 1) * 120)}px`);
  r.setProperty('--ext-bottom', `${Math.round((a - 1) * 180)}px`);
  feSizeVar();
  if (S.feEmojiOn !== cfg.emoji) {
    S.feEmojiOn = cfg.emoji; // stickers are built into each word, so a change rebuilds them
    feReset();
  } else {
    feRelayout();
    FE.pk = null; // lets a change of depth add or remove words
  }
  if (S.lines.length) layoutScroll(true);
  if (S.lines.length) {
    if (tlTarget() !== S.tlKey) loadTranslations();
    else paintTranslations();
  }
  layoutScroll(true);
  updateCover();
  media.setEnabled(mediaWanted());
  updateWakeLock();
  refreshStyleUI();
}

function refreshStyleUI() {
  for (const [key, buttons] of Object.entries(ui.chips)) {
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.val === String(cfg[key]))));
  }
  for (const [key, s] of Object.entries(ui.sliders)) {
    s.input.value = cfg[key];
    s.out.textContent = s.fmt(cfg[key]);
  }
  ui.swatches.forEach((inp, i) => (inp.value = cfg.custom[i]));
  ui.customBox?.classList.toggle('hide', cfg.colorMode !== 'custom');
  ui.subs.forEach(({ d, showIf }) => d.classList.toggle('hide', !showIf()));
  ui.sections.forEach((x) => (x.sumEl.textContent = x.summary()));
  refreshCoverSong();
  renderLooks();
}

const VIEWS = [['pop', 'Word pop'], ['fisheye', 'Fisheye'], ['lines', 'Full lines'], ['credits', 'Credits'], ['drum', 'Drum'], ['karaoke', 'Karaoke']];
const PANEL_KEY = 'lumen.panel.open';

// ---------- looks ----------

const BUILTIN_LOOKS = [
  { id: 'b-classic', name: 'Classic', values: { view: 'lines', pstyle: 'pop', font: 'bricolage', bg: 'flow' } },
  { id: 'b-cinema', name: 'Cinema', values: { view: 'pop', pstyle: 'fade', font: 'playfair', size: 1.15, bg: 'spotlight', glow: 0.8, speed: 0.6, emoji: 'off' } },
  { id: 'b-bedside', name: 'Bedside', values: { view: 'lines', font: 'dm', size: 0.95, bg: 'solid', speed: 0.4, glow: 0.7, beat: 0.4, ambFont: 'elegant', ambSec: 'on', ambArt: 'off' } },
  { id: 'b-karaoke', name: 'Karaoke', values: { view: 'karaoke', font: 'righteous', bg: 'particles', glow: 1.2, beat: 1.2 } },
  { id: 'b-neon', name: 'Neon', values: { view: 'pop', pstyle: 'glitch', font: 'syne', bg: 'aurora', glow: 1.4, beat: 1.2, emoji: 'on' } },
  { id: 'b-collage', name: 'Collage', values: { view: 'fisheye', feBox: 'on', emoji: 'on', font: 'bricolage', bg: 'flow' } },
  { id: 'b-vinyl', name: 'Vinyl', values: { view: 'drum', font: 'playfair', size: 0.95, bg: 'vinyl', cover: 'auto', coverStyle: 'sleeve' } },
];

// What a look is allowed to contain. Anything else in a shared code is thrown away.
const lookNum = (min, max) => (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
};
const lookEnum = (list) => (v) => (typeof v === 'string' && list.includes(v) ? v : undefined);
const ON_OFF = ['on', 'off'];
const LOOK_SCHEMA = {
  view: lookEnum(VIEWS.map((x) => x[0])),
  pstyle: lookEnum(PSTYLES.map((x) => x[0])),
  emoji: lookEnum(ON_OFF),
  font: lookEnum(Object.keys(FONTS)),
  size: lookNum(0.7, 2),
  area: lookNum(0.8, 1.5),
  align: lookEnum(['auto', 'left', 'center']),
  feSize: lookNum(0.6, 1.6),
  feLens: lookNum(0.25, 0.8),
  feGap: lookNum(0.6, 1.5),
  feSpread: lookNum(0, 1.6),
  feEmoji: lookNum(0.5, 1.5),
  feBox: lookEnum(ON_OFF),
  feDepth: lookEnum(['1', '2']),
  cover: lookEnum(['auto', 'all', 'off']),
  coverStyle: lookEnum(COVER_STYLES.map((x) => x[0])),
  bg: lookEnum(BACKGROUNDS.map((x) => x[0])),
  colorMode: lookEnum(['album', 'custom']),
  custom: (v) => (Array.isArray(v) && v.length === 4 && v.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) ? v.map((c) => c.toLowerCase()) : undefined),
  beat: lookNum(0, 2),
  speed: lookNum(0.3, 2),
  glow: lookNum(0, 2),
  ambFont: lookEnum(['elegant', 'thin', 'wide', 'mono', 'bold']),
  ambSize: lookNum(0.6, 1.5),
  ambDate: lookEnum(ON_OFF),
  ambSec: lookEnum(ON_OFF),
  ambArt: lookEnum(ON_OFF),
};

const defaultsPick = () => lk.pick(DEFAULTS);
const allLooks = () => [...BUILTIN_LOOKS, ...lk.loadLooks().map((l) => ({ ...l, mine: true }))];
const lookValues = (look) => ({ ...defaultsPick(), ...lk.sanitize(look.values, LOOK_SCHEMA) });
const lookMatches = (look) => {
  const v = lookValues(look);
  return lk.LOOK_KEYS.every((k) => JSON.stringify(cfg[k]) === JSON.stringify(v[k]));
};
const currentLook = () => allLooks().find(lookMatches) || null;

function applyLook(look, quiet = false) {
  const v = lookValues(look);
  for (const k of lk.LOOK_KEYS) cfg[k] = Array.isArray(v[k]) ? v[k].slice() : v[k];
  saveCfg();
  applyCfg();
  if (!quiet) toast(`Look: ${look.name}`);
}

// A small, reusable dialog. Resolves with the typed text, a button's value, or null if dismissed.
function dialog({ title, text, error, input, buttons }) {
  return new Promise((resolve) => {
    const ov = document.getElementById('dlgOv');
    const card = document.getElementById('dlgCard');
    card.textContent = '';
    const h = document.createElement('h2');
    h.textContent = title;
    card.append(h);
    if (text) {
      const p = document.createElement('p');
      p.className = 'lead';
      p.textContent = text;
      card.append(p);
    }
    let field = null;
    if (input) {
      field = document.createElement(input.multiline ? 'textarea' : 'input');
      field.className = 'dlg-field';
      if (!input.multiline) field.type = 'text';
      else field.rows = 4;
      field.value = input.value || '';
      field.placeholder = input.placeholder || '';
      field.readOnly = !!input.readonly;
      field.maxLength = input.maxLength || 6000;
      field.spellcheck = false;
      field.autocomplete = 'off';
      card.append(field);
    }
    if (error) {
      const er = document.createElement('p');
      er.className = 'dlg-err';
      er.textContent = error;
      card.append(er);
    }
    const row = document.createElement('div');
    row.className = 'row dlg-row';
    const result = (b) => (b.value === 'input' ? (field ? field.value : '') : b.value);
    const finish = (v) => {
      ov.hidden = true;
      document.removeEventListener('keydown', onKey, true);
      resolve(v);
    };
    buttons.forEach((b) => {
      const btn = document.createElement('button');
      btn.className = b.primary ? 'primary' : 'ghost';
      btn.textContent = b.label;
      btn.addEventListener('click', async () => {
        if (b.keep) return b.keep(field);
        finish(result(b));
      });
      row.append(btn);
    });
    card.append(row);
    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
      } else if (e.key === 'Enter' && field && !input.multiline) {
        const main = buttons.find((b) => b.primary && !b.keep);
        if (main) {
          e.preventDefault();
          e.stopPropagation();
          finish(result(main));
        }
      }
    }
    document.addEventListener('keydown', onKey, true);
    ov.hidden = false;
    (field || row.querySelector('button')).focus();
    if (field && input.select) field.select();
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = document.createElement('textarea');
    t.value = text;
    document.body.append(t);
    t.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      /* ignore */
    }
    t.remove();
    return ok;
  }
}

function renderLooks() {
  if (!ui.looksRow) return;
  const cur = currentLook();
  ui.looksRow.textContent = '';
  allLooks().forEach((l) => {
    const b = document.createElement('button');
    b.className = `chip${l.mine ? ' mine' : ''}`;
    b.textContent = l.name;
    b.setAttribute('aria-pressed', String(cur?.id === l.id));
    b.addEventListener('click', () => applyLook(l));
    ui.looksRow.append(b);
  });
  if (ui.lookDelete) ui.lookDelete.disabled = !(cur && cur.mine);
}

async function saveLookFlow() {
  const cur = currentLook();
  const name = await dialog({
    title: 'Save this look',
    text: 'It keeps your lyrics view, font, colours, background and cover settings, so you can come back to them in one tap.',
    input: { value: cur?.mine ? cur.name : '', placeholder: 'e.g. Late night', maxLength: 40, select: true },
    buttons: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'input', primary: true }],
  });
  const clean = lk.cleanName(name);
  if (!clean) return;
  const list = lk.loadLooks();
  const values = lk.pick(cfg);
  const at = list.findIndex((l) => l.name.toLowerCase() === clean.toLowerCase());
  if (at >= 0) list[at] = { ...list[at], name: clean, values };
  else list.push({ id: `u${Date.now().toString(36)}`, name: clean, values });
  lk.saveLooks(list);
  renderLooks();
  refreshStyleUI();
  toast(`Saved “${clean}”.`);
}

async function shareLookFlow() {
  const name = currentLook()?.name || 'My look';
  const code = await lk.encodeLook(name, lk.diff(lk.pick(cfg), defaultsPick()));
  const link = `${location.origin}/?look=${code}`;
  await dialog({
    title: 'Share this look',
    text: 'Send this code. They paste it into Customise → Looks → Import, or open the link. It holds only style settings: no music, no account.',
    input: { value: code, readonly: true, multiline: true, select: true },
    buttons: [
      { label: 'Copy code', keep: async () => toast((await copyText(code)) ? 'Code copied.' : 'Select the code and copy it.') },
      { label: 'Copy link', keep: async () => toast((await copyText(link)) ? 'Link copied.' : 'Select the link and copy it.') },
      { label: 'Done', value: true, primary: true },
    ],
  });
}

// Add a look someone shared, make it ours and switch to it. Throws if there is nothing usable inside.
function installLook({ name, values }) {
  const clean = lk.sanitize(values, LOOK_SCHEMA);
  if (!Object.keys(clean).length) throw new Error('That look has no settings Lumen understands.');
  const list = lk.loadLooks();
  const base = lk.cleanName(name) || 'Shared look';
  let n = base;
  for (let i = 2; list.some((l) => l.name.toLowerCase() === n.toLowerCase()); i++) n = `${base} (${i})`;
  const look = { id: `u${Date.now().toString(36)}`, name: n, values: { ...defaultsPick(), ...clean } };
  list.push(look);
  lk.saveLooks(list);
  applyLook(look, true);
  renderLooks();
  toast(`Look “${n}” added and applied.`);
}

async function importLookFlow() {
  let error = '';
  for (;;) {
    const text = await dialog({
      title: 'Import a look',
      text: 'Paste a look code or link.',
      error,
      input: { value: '', multiline: true, placeholder: 'L2.…', maxLength: 4000 },
      buttons: [{ label: 'Cancel', value: null }, { label: 'Import', value: 'input', primary: true }],
    });
    if (text === null) return;
    try {
      installLook(await lk.decodeLook(text));
      return;
    } catch (e) {
      error = e.message;
    }
  }
}

async function deleteLookFlow() {
  const cur = currentLook();
  if (!cur || !cur.mine) return;
  const ok = await dialog({
    title: `Delete “${cur.name}”?`,
    text: 'Your current settings stay as they are.',
    buttons: [{ label: 'Keep it', value: false }, { label: 'Delete', value: true, primary: true }],
  });
  if (!ok) return;
  lk.saveLooks(lk.loadLooks().filter((l) => l.id !== cur.id));
  renderLooks();
  refreshStyleUI();
  toast('Look deleted.');
}

// Someone sent a link like /?look=L2.… : ask before changing anything.
async function handleLookLink() {
  const u = new URL(location.href);
  const raw = u.searchParams.get('look');
  if (!raw) return;
  u.searchParams.delete('look');
  history.replaceState(null, '', u);
  try {
    const found = await lk.decodeLook(`?look=${raw}`);
    const ok = await dialog({
      title: `Try the look “${found.name}”?`,
      text: 'Someone shared this style with you. It only changes how Lumen looks, and you can switch back from Customise.',
      buttons: [{ label: 'No thanks', value: false }, { label: 'Add and apply', value: true, primary: true }],
    });
    if (ok) installLook(found);
  } catch (e) {
    toast('That look link couldn’t be read.');
  }
}

function cycleLook() {
  const list = allLooks();
  const cur = currentLook();
  const i = cur ? list.findIndex((l) => l.id === cur.id) : -1;
  applyLook(list[(i + 1) % list.length]);
}

function buildStylePanel() {
  const body = el.styleBody;
  body.innerHTML = '';
  ui.chips = {};
  ui.sliders = {};
  ui.sections = [];
  ui.subs = [];
  ui.songCover = [];
  const label = (list, v) => (list.find(([k]) => k === v) || [, v])[1];

  const chipRow = (parent, key, options) => {
    const row = document.createElement('div');
    row.className = 'chips';
    ui.chips[key] = options.map(([val, text]) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = text;
      b.dataset.val = val;
      if (key === 'font') b.style.fontFamily = `${FONTS[val].css}, sans-serif`;
      b.addEventListener('click', () => {
        cfg[key] = val;
        saveCfg();
        applyCfg();
      });
      row.append(b);
      return b;
    });
    parent.append(row);
    return row;
  };
  const slider = (parent, key, text, min, max, step, fmt) => {
    const wrap = document.createElement('label');
    wrap.className = 'sl';
    const top = document.createElement('span');
    const name = document.createElement('i');
    name.style.fontStyle = 'normal';
    name.textContent = text;
    const out = document.createElement('b');
    top.append(name, out);
    const input = document.createElement('input');
    input.type = 'range';
    Object.assign(input, { min, max, step });
    input.addEventListener('input', () => {
      cfg[key] = Number(input.value);
      out.textContent = fmt(cfg[key]);
      saveCfg();
      applyCfg();
    });
    wrap.append(top, input);
    parent.append(wrap);
    ui.sliders[key] = { input, out, fmt };
  };
  const pct = (v) => `${Math.round(v * 100)}%`;
  const hint = (parent, text) => {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = text;
    parent.append(p);
  };
  // a titled block inside a section; showIf hides it when it doesn't apply to what's selected
  const sub = (parent, title, showIf) => {
    const d = document.createElement('div');
    d.className = 'sub';
    if (title) {
      const h = document.createElement('h4');
      h.textContent = title;
      d.append(h);
    }
    parent.append(d);
    if (showIf) ui.subs.push({ d, showIf });
    return d;
  };
  const section = (id, title, keys, summary) => {
    const root = document.createElement('section');
    root.className = 'acc';
    const head = document.createElement('button');
    head.className = 'acc-h';
    head.setAttribute('aria-expanded', 'false');
    head.innerHTML = '<span class="acc-t"></span><span class="acc-s"></span><svg class="ico chev" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg>';
    head.querySelector('.acc-t').textContent = title;
    const wrap = document.createElement('div');
    wrap.className = 'acc-b';
    const inner = document.createElement('div');
    inner.className = 'acc-in';
    wrap.append(inner);
    head.addEventListener('click', () => openSection(id));
    root.append(head, wrap);
    body.append(root);
    ui.sections.push({ id, root, head, sumEl: head.querySelector('.acc-s'), summary, keys, inner });
    return inner;
  };
  const openSection = (id, force = false) => {
    const cur = ui.sections.find((x) => x.root.classList.contains('open'))?.id;
    const next = !force && cur === id ? null : id;
    ui.sections.forEach((x) => {
      x.root.classList.toggle('open', x.id === next);
      x.head.setAttribute('aria-expanded', String(x.id === next));
    });
    try {
      localStorage.setItem(PANEL_KEY, next || '');
    } catch {
      /* ignore */
    }
  };

  // ---- 0. Looks ----
  const gLk = section('looks', 'Looks', [], () => currentLook()?.name || 'Custom');
  let d = sub(gLk, 'Pick a look');
  ui.looksRow = document.createElement('div');
  ui.looksRow.className = 'chips looks-row';
  d.append(ui.looksRow);
  d = sub(gLk, 'Make it yours');
  {
    const row = document.createElement('div');
    row.className = 'looks-actions';
    const mk = (text, fn) => {
      const b = document.createElement('button');
      b.className = 'ghost';
      b.textContent = text;
      b.addEventListener('click', fn);
      row.append(b);
      return b;
    };
    mk('Save current look…', saveLookFlow);
    mk('Share…', shareLookFlow);
    mk('Import…', importLookFlow);
    ui.lookDelete = mk('Delete', deleteLookFlow);
    d.append(row);
    hint(d, 'A look is your lyrics view, font, colours, background and cover settings in one tap. Press K to flip through them.');
  }

  // ---- 1. Lyrics ----
  const gLy = section(
    'lyrics',
    'Lyrics',
    ['view', 'pstyle', 'emoji', 'feSize', 'feLens', 'feGap', 'feSpread', 'feEmoji', 'feBox', 'feDepth', 'size', 'area', 'font', 'align'],
    () => `${label(VIEWS, cfg.view)} · ${FONTS[cfg.font]?.label || ''}`
  );
  d = sub(gLy, 'View');
  chipRow(d, 'view', VIEWS);
  d = sub(gLy, 'Size');
  slider(d, 'size', 'Text size', 0.7, 2, 0.05, pct);
  slider(d, 'area', 'Lyrics area size', 0.8, 1.5, 0.05, pct);
  d = sub(gLy, 'Font');
  chipRow(d, 'font', Object.entries(FONTS).map(([id, f]) => [id, f.label]));
  d = sub(gLy, 'Alignment');
  chipRow(d, 'align', [['auto', 'Auto'], ['left', 'Left'], ['center', 'Centre']]);
  d = sub(gLy, 'Word animation', () => cfg.view === 'pop');
  chipRow(d, 'pstyle', PSTYLES);
  d = sub(gLy, 'Fisheye lens', () => cfg.view === 'fisheye');
  slider(d, 'feSize', 'Lens text size', 0.6, 1.6, 0.05, pct);
  slider(d, 'feLens', 'Neighbour word size', 0.25, 0.8, 0.01, pct);
  slider(d, 'feGap', 'Spacing', 0.6, 1.5, 0.05, pct);
  slider(d, 'feSpread', 'Sideways scatter', 0, 1.6, 0.05, pct);
  chipRow(d, 'feBox', [['on', 'Highlight box'], ['off', 'No box']]);
  chipRow(d, 'feDepth', [['1', '1 word each side'], ['2', '2 words each side']]);
  d = sub(gLy, 'Emoji stickers', () => cfg.view === 'pop' || cfg.view === 'fisheye');
  chipRow(d, 'emoji', [['on', 'Emoji on'], ['off', 'No emoji']]);
  slider(d, 'feEmoji', 'Sticker size', 0.5, 1.5, 0.05, pct);

  // ---- 2. Cover view ----
  const gCo = section(
    'cover',
    'Album cover',
    ['cover', 'coverStyle'],
    () => `${{ auto: 'When there are no lyrics', all: 'Every song', off: 'Only when I choose' }[cfg.cover]} · ${label(COVER_STYLES, cfg.coverStyle)}`
  );
  d = sub(gCo, 'Show the giant cover');
  chipRow(d, 'cover', [['auto', 'When a song has no lyrics'], ['all', 'For every song'], ['off', 'Only when I choose']]);
  d = sub(gCo, 'Style');
  chipRow(d, 'coverStyle', COVER_STYLES);
  d = sub(gCo, 'This song');
  {
    const row = document.createElement('div');
    row.className = 'chips';
    [['default', 'Follow my setting'], ['on', 'Always the cover'], ['off', 'Always the lyrics']].forEach(([val, text]) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = text;
      b.dataset.val = val;
      b.addEventListener('click', () => {
        if (!S.track) return toast('Play a song first.');
        setSongCover(val === 'default' ? null : val);
      });
      row.append(b);
      ui.songCover.push(b);
    });
    d.append(row);
    hint(d, 'Press O (or use the picture button at the top) to switch the current song any time.');
  }

  // ---- 3. Background and colour ----
  const gBg = section(
    'look',
    'Background & colour',
    ['bg', 'colorMode', 'custom', 'beat', 'speed', 'glow'],
    () => `${label(BACKGROUNDS, cfg.bg)} · ${cfg.colorMode === 'custom' ? 'My colours' : 'Album colours'}`
  );
  d = sub(gBg, 'Background');
  chipRow(d, 'bg', BACKGROUNDS);
  d = sub(gBg, 'Colours');
  chipRow(d, 'colorMode', [['album', 'From the album'], ['custom', 'My colours']]);
  {
    const box = document.createElement('div');
    ui.customBox = box;
    const presets = document.createElement('div');
    presets.className = 'chips presets';
    PRESETS.forEach(([text, cols]) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = text;
      b.addEventListener('click', () => {
        cfg.custom = cols.slice();
        saveCfg();
        applyCfg();
      });
      presets.append(b);
    });
    const sw = document.createElement('div');
    sw.className = 'swatches';
    ui.swatches = [0, 1, 2, 3].map((i) => {
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.setAttribute('aria-label', `Colour ${i + 1}`);
      inp.addEventListener('input', () => {
        cfg.custom[i] = inp.value;
        saveCfg();
        applyCfg();
      });
      sw.append(inp);
      return inp;
    });
    box.append(presets, sw);
    d.append(box);
  }
  d = sub(gBg, 'Motion & glow');
  slider(d, 'beat', 'Beat strength', 0, 2, 0.05, pct);
  slider(d, 'speed', 'Motion speed', 0.3, 2, 0.05, pct);
  slider(d, 'glow', 'Glow', 0, 2, 0.05, pct);

  // ---- 4. Ambient mode ----
  const gAm = section('ambient', 'Ambient mode', ['ambFont', 'ambSize', 'ambFmt', 'ambDate', 'ambSec', 'ambArt'], () => `${label([['elegant', 'Elegant'], ['thin', 'Thin'], ['wide', 'Wide'], ['mono', 'Mono'], ['bold', 'Bold']], cfg.ambFont)} clock · ${cfg.ambFmt}-hour`);
  d = sub(gAm, 'Clock');
  chipRow(d, 'ambFont', [['elegant', 'Elegant'], ['thin', 'Thin'], ['wide', 'Wide'], ['mono', 'Mono'], ['bold', 'Bold']]);
  slider(d, 'ambSize', 'Clock size', 0.6, 1.5, 0.05, pct);
  chipRow(d, 'ambFmt', [['12', '12-hour'], ['24', '24-hour']]);
  d = sub(gAm, 'Details');
  chipRow(d, 'ambDate', [['on', 'Date'], ['off', 'No date']]);
  chipRow(d, 'ambSec', [['on', 'Seconds line'], ['off', 'No line']]);
  chipRow(d, 'ambArt', [['on', 'Album art'], ['off', 'Clock only']]);

  // ---- 5. Language and timing ----
  const gLg = section('language', 'Language & timing', ['tlang', 'roman'], () => `${label(LANGS, cfg.tlang)} translation`);
  d = sub(gLg, 'Translation');
  chipRow(d, 'tlang', LANGS);
  chipRow(d, 'roman', [['off', 'No romanised line'], ['on', 'Show romanised line']]);
  d = sub(gLg, 'Timing for this song');
  {
    const wrap = document.createElement('label');
    wrap.className = 'sl';
    const top = document.createElement('span');
    const name = document.createElement('i');
    name.style.fontStyle = 'normal';
    name.textContent = 'Lyrics earlier or later';
    const out = document.createElement('b');
    top.append(name, out);
    const input = document.createElement('input');
    input.type = 'range';
    Object.assign(input, { min: -3000, max: 3000, step: 50 });
    input.addEventListener('input', () => {
      S.offsetMs = Number(input.value);
      saveOffset();
    });
    wrap.append(top, input);
    d.append(wrap);
    ui.timing = { input, out };
    const row = document.createElement('div');
    row.className = 'chips';
    const mk = (text, fn) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = text;
      b.addEventListener('click', fn);
      row.append(b);
    };
    mk('Use for all songs', () => {
      S.defaultOffset = S.offsetMs;
      try {
        localStorage.setItem('lumen.offset', String(S.offsetMs));
      } catch {
        /* ignore */
      }
      toast('Saved as the starting point for every song.');
    });
    mk('Reset this song', () => {
      try {
        if (S.track) localStorage.removeItem(songOffsetKey(S.track.id));
      } catch {
        /* ignore */
      }
      S.offsetMs = S.defaultOffset;
      refreshTiming();
    });
    mk('Try another lyrics version', nextLyricsVersion);
    d.append(row);
    refreshTiming();
  }

  // ---- 6. Screen and lock screen ----
  const gDv = section('device', 'Screen & lock screen', ['awake', 'media'], () => `Screen on: ${{ ambient: 'ambient mode', playing: 'while playing', off: 'never' }[cfg.awake]} · Media keys: ${{ auto: 'automatic', on: 'on', off: 'off' }[cfg.media]}`);
  d = sub(gDv, 'Keep the screen on');
  chipRow(d, 'awake', [['ambient', 'In ambient mode'], ['playing', 'While music plays'], ['off', 'Never']]);
  hint(d, 'Stops the screen dimming and sleeping, so a bedside clock stays lit. Uses a little more battery.');
  d = sub(gDv, 'Lock screen & media keys');
  chipRow(d, 'media', [['auto', 'Automatic'], ['on', 'On'], ['off', 'Off']]);
  hint(d, 'Shows the song on your lock screen or in your browser’s media controls, and lets your keyboard’s media keys control Spotify. To do that it plays a silent sound. Automatic turns it on for computers and off for touch screens, because on a phone that also plays Spotify the silent sound can make Android pause Spotify.');

  // ---- 7. Comfort and speed ----
  const gCm = section('comfort', 'Comfort & speed', ['contrast', 'reduce', 'perf'], () => `${cfg.contrast === 'high' ? 'High contrast' : 'Normal contrast'} · ${cfg.reduce === 'on' ? 'Reduced motion' : 'Full motion'}`);
  d = sub(gCm, 'Accessibility');
  chipRow(d, 'contrast', [['normal', 'Normal contrast'], ['high', 'High contrast']]);
  chipRow(d, 'reduce', [['off', 'Motion on'], ['on', 'Reduce motion']]);
  d = sub(gCm, 'Performance');
  chipRow(d, 'perf', [['auto', 'Auto'], ['smooth', 'Always smooth'], ['full', 'Full effects']]);

  // each section can be put back to its defaults on its own
  ui.sections.forEach((x) => {
    if (!x.keys.length) return;
    const b = document.createElement('button');
    b.className = 'ghost acc-reset';
    b.textContent = 'Reset this section';
    b.addEventListener('click', () => {
      x.keys.forEach((k) => (cfg[k] = Array.isArray(DEFAULTS[k]) ? DEFAULTS[k].slice() : DEFAULTS[k]));
      saveCfg();
      applyCfg();
      toast(`${x.head.querySelector('.acc-t').textContent} settings reset.`);
    });
    x.inner.append(b);
  });

  const reset = document.createElement('button');
  reset.className = 'ghost reset';
  reset.textContent = 'Reset everything';
  reset.addEventListener('click', () => {
    Object.assign(cfg, DEFAULTS, { custom: DEFAULTS.custom.slice() });
    saveCfg();
    applyCfg();
    toast('Customise settings reset.');
  });
  body.append(reset);

  let saved = null;
  try {
    saved = localStorage.getItem(PANEL_KEY);
  } catch {
    /* ignore */
  }
  openSection(saved === null ? 'looks' : saved || null, true);
  renderLooks();
  ui.sections.forEach((x) => (x.sumEl.textContent = x.summary()));
}

function openStyle() {
  closeLib();
  el.stylePanel.classList.add('open');
  closeSearch();
  closeLists();
  closeBeatMenu();
}
function closeStyle() {
  el.stylePanel.classList.remove('open');
}
function toggleStyle() {
  if (el.stylePanel.classList.contains('open')) closeStyle();
  else openStyle();
}

// ---------- playlists ----------

const PL = { items: [], hasMore: false, loaded: false, cur: null, tracks: [], tHasMore: false, blocked: false, queue: [], filter: '', rowsEl: null };
const LIKED = { id: 'liked', uri: '', name: 'Liked Songs', art: '', liked: true, owner: 'You', count: null };

function plMessage(msg, actionLabel, action) {
  el.listBody.innerHTML = '';
  const p = document.createElement('p');
  p.className = 'empty';
  p.textContent = msg;
  el.listBody.append(p);
  if (actionLabel) {
    const b = document.createElement('button');
    b.className = 'primary';
    b.textContent = actionLabel;
    b.addEventListener('click', action);
    el.listBody.append(b);
  }
}

function plRow(img, title, sub, onClick) {
  const b = document.createElement('button');
  b.className = 'result';
  const im = document.createElement('img');
  im.alt = '';
  if (img) im.src = img;
  const box = document.createElement('span');
  const t = document.createElement('span');
  t.className = 't';
  t.textContent = title;
  const s = document.createElement('span');
  s.className = 's';
  s.textContent = sub;
  box.append(t, s);
  b.append(im, box);
  b.addEventListener('click', onClick);
  return b;
}

const reconnect = () => sp.login().catch((er) => toast(er.message));

function plError(e, retry) {
  if (e?.status === 429) return plMessage('Spotify is busy. Try again in a moment.', 'Try again', retry);
  if (e?.status === 401 || e?.reason === 'NO_TOKEN') return showOverlay('connect');
  if (e?.status === 403) return plMessage('Lumen needs your permission to read your playlists.', 'Reconnect Spotify', reconnect);
  console.warn(e);
  plMessage("Couldn't load playlists. Check your connection.", 'Try again', retry);
}

function renderPlaylists() {
  PL.cur = null;
  el.listTitle.textContent = 'Playlists';
  el.listBack.classList.add('hide');
  el.listBody.innerHTML = '';
  const rows = document.createElement('div');
  rows.className = 'rows';
  const likedOk = sp.hasScope('user-library-read');
  rows.append(
    plRow('', 'Liked Songs', likedOk ? 'Your saved songs' : 'Tap to allow access', () =>
      likedOk ? openPlaylist(LIKED) : plMessage('To show your Liked Songs, Lumen needs one more permission. You only do this once.', 'Reconnect Spotify', reconnect)
    )
  );
  PL.items.forEach((p) => {
    const n = p.count != null ? `${p.count} songs · ` : '';
    rows.append(plRow(p.art, p.name, `${n}${p.owner}`, () => openPlaylist(p)));
  });
  el.listBody.append(rows);
  if (!PL.items.length) {
    const m = document.createElement('p');
    m.className = 'empty';
    m.textContent = 'No playlists found in your Spotify library.';
    el.listBody.append(m);
  }
  if (PL.hasMore) {
    const more = document.createElement('button');
    more.className = 'ghost more';
    more.textContent = 'Show more';
    more.addEventListener('click', () => loadPlaylists(false));
    el.listBody.append(more);
  }
}

async function loadPlaylists(reset) {
  if (reset) {
    PL.items = [];
    PL.hasMore = false;
    plMessage('Loading playlists…');
  }
  try {
    const d = await sp.getPlaylists(PL.items.length);
    PL.items.push(...d.items);
    PL.hasMore = d.hasMore;
    PL.loaded = true;
    renderPlaylists();
  } catch (e) {
    plError(e, () => loadPlaylists(reset));
  }
}

async function playPlaylist(p, uri) {
  try {
    await sp.playIn(p.uri, uri);
    toast(uri ? 'Playing' : `Playing ${p.name}`);
    closeLists();
    setTimeout(poll, 800);
  } catch (e) {
    handleErr(e);
  }
}

// Liked Songs has no playlist link, so play the loaded songs as a list starting from the chosen one.
async function playLiked(uri) {
  try {
    await sp.playUris(PL.tracks.map((t) => t.uri), uri);
    toast(uri ? 'Playing' : 'Playing your Liked Songs');
    closeLists();
    setTimeout(poll, 800);
  } catch (e) {
    handleErr(e);
  }
}

// For playlists Spotify won't let the app list: start it, then show what's lined up next.
async function playAndBrowse(p) {
  try {
    await sp.playIn(p.uri);
    toast(`Playing ${p.name}`);
    setTimeout(poll, 800);
    PL.queue = [];
    renderTracks();
    setTimeout(loadQueue, 1400);
  } catch (e) {
    handleErr(e);
  }
}

async function loadQueue() {
  const p = PL.cur;
  if (!p || !PL.blocked) return;
  try {
    const d = await sp.getQueue();
    if (PL.cur !== p) return;
    PL.queue = d.queue;
    renderTracks();
  } catch (e) {
    if (e?.status === 429) toast('Spotify is busy. Try again in a moment.');
    else console.warn(e);
  }
}

function trackRow(p, t) {
  return plRow(t.art, t.name, t.artists, () => (p.liked ? playLiked(t.uri) : playPlaylist(p, t.uri)));
}

function fillTrackRows() {
  const box = PL.rowsEl;
  if (!box) return;
  const q = PL.filter.trim().toLowerCase();
  const list = q ? PL.tracks.filter((t) => `${t.name} ${t.artists}`.toLowerCase().includes(q)) : PL.tracks;
  box.innerHTML = '';
  if (!list.length) {
    const m = document.createElement('p');
    m.className = 'empty';
    m.textContent = q ? (PL.tHasMore ? 'No match yet. Loading the rest…' : 'No songs match.') : 'No songs to show.';
    box.append(m);
    return;
  }
  list.forEach((t) => box.append(trackRow(PL.cur, t)));
}

function renderTracks() {
  const p = PL.cur;
  el.listBody.innerHTML = '';
  const actions = document.createElement('div');
  actions.className = 'pl-actions';
  const play = document.createElement('button');
  play.className = 'primary';
  play.textContent = PL.blocked ? 'Play it and browse what is next' : p.liked ? 'Play Liked Songs' : 'Play playlist';
  play.addEventListener('click', () => (PL.blocked ? playAndBrowse(p) : p.liked ? playLiked() : playPlaylist(p)));
  actions.append(play);
  el.listBody.append(actions);

  if (PL.blocked) {
    const m = document.createElement('p');
    m.className = 'empty';
    m.textContent = PL.queue.length
      ? 'Spotify only lets Lumen list the songs of playlists you own or share. Here is what is coming up next in this one. Tap a song to jump to it.'
      : "Spotify only lets Lumen list the songs of playlists you own or share. You can still play it, and Lumen will show what's coming up next.";
    el.listBody.append(m);
    if (PL.queue.length) {
      const rows = document.createElement('div');
      rows.className = 'rows';
      PL.queue.forEach((t) => rows.append(plRow(t.art, t.name, t.artists, () => playPlaylist(p, t.uri))));
      el.listBody.append(rows);
      const refresh = document.createElement('button');
      refresh.className = 'ghost more';
      refresh.textContent = 'Refresh';
      refresh.addEventListener('click', loadQueue);
      el.listBody.append(refresh);
    }
    return;
  }

  if (!PL.tracks.length) {
    const m = document.createElement('p');
    m.className = 'empty';
    m.textContent = p.liked ? 'No liked songs yet.' : 'No songs to show. You can still play the playlist.';
    el.listBody.append(m);
    return;
  }
  if (PL.tracks.length > 6 || PL.tHasMore) {
    const f = document.createElement('input');
    f.type = 'search';
    f.className = 'plfilter';
    f.placeholder = 'Filter songs';
    f.autocomplete = 'off';
    f.spellcheck = false;
    f.value = PL.filter;
    f.addEventListener('input', () => {
      PL.filter = f.value;
      fillTrackRows();
      if (PL.filter.trim() && PL.tHasMore) loadAllTracks();
    });
    el.listBody.append(f);
  }
  PL.rowsEl = document.createElement('div');
  PL.rowsEl.className = 'rows';
  el.listBody.append(PL.rowsEl);
  fillTrackRows();
  if (PL.tHasMore) {
    const more = document.createElement('button');
    more.className = 'ghost more';
    more.textContent = 'Show more';
    more.addEventListener('click', () => loadTracks(false));
    el.listBody.append(more);
  }
}

function fetchTracks(p, offset) {
  return p.liked ? sp.getLiked(offset) : sp.getPlaylistTracks(p.id, offset);
}

// Filtering needs the whole playlist, so fetch the remaining pages (up to a sensible cap).
let loadingAll = false;
async function loadAllTracks() {
  const p = PL.cur;
  if (!p || loadingAll) return;
  loadingAll = true;
  try {
    while (PL.cur === p && PL.tHasMore && PL.tracks.length < 600) {
      const d = await fetchTracks(p, PL.tracks.length);
      if (PL.cur !== p) return;
      PL.tracks.push(...d.tracks);
      PL.tHasMore = d.hasMore;
      fillTrackRows();
    }
  } catch (e) {
    console.warn(e);
  } finally {
    loadingAll = false;
  }
  if (PL.cur === p) renderTracks();
}

async function loadTracks(reset) {
  const p = PL.cur;
  if (reset) {
    PL.tracks = [];
    PL.tHasMore = false;
    PL.blocked = false;
    PL.queue = [];
    PL.filter = '';
    plMessage('Loading songs…');
  }
  try {
    const d = await fetchTracks(p, PL.tracks.length);
    if (PL.cur !== p) return;
    PL.tracks.push(...d.tracks);
    PL.tHasMore = d.hasMore;
    renderTracks();
  } catch (e) {
    if (PL.cur !== p) return;
    if (!p.liked && (e?.status === 403 || e?.status === 404)) {
      // Not a playlist the app may list: offer to play it and browse the queue instead.
      PL.tracks = [];
      PL.tHasMore = false;
      PL.blocked = true;
      return renderTracks();
    }
    plError(e, () => loadTracks(reset));
  }
}

function openPlaylist(p) {
  PL.cur = p;
  el.listTitle.textContent = p.name;
  el.listBack.classList.remove('hide');
  loadTracks(true);
}

function openLists() {
  closeLib();
  el.listPanel.classList.add('open');
  closeSearch();
  closeStyle();
  closeBeatMenu();
  if (S.demo) return plMessage('Playlists work once you connect Spotify.');
  if (!sp.hasScope('playlist-read-private')) {
    return plMessage('Lumen needs your permission to read your playlists. You only do this once.', 'Reconnect Spotify', () =>
      sp.login().catch((e) => toast(e.message))
    );
  }
  if (PL.loaded) renderPlaylists();
  else loadPlaylists(true);
}
function closeLists() {
  el.listPanel.classList.remove('open');
}
function toggleLists() {
  if (el.listPanel.classList.contains('open')) closeLists();
  else openLists();
}

// ---------- wiring ----------

let pwa = null; // the install-as-an-app helper

function bindUI() {
  el.btnPlay.addEventListener('click', togglePlay);
  el.btnPrev.addEventListener('click', () => skip(-1));
  el.btnNext.addEventListener('click', () => skip(1));
  el.btnSearch.addEventListener('click', openSearch);
  el.btnStyle.addEventListener('click', toggleStyle);
  el.btnLists.addEventListener('click', toggleLists);
  el.volume.addEventListener('input', () => setVolume(Number(el.volume.value)));
  el.btnVol.addEventListener('click', toggleMute);
  el.closeList.addEventListener('click', closeLists);
  el.listBack.addEventListener('click', renderPlaylists);
  el.closeStyle.addEventListener('click', closeStyle);
  el.closeSearch.addEventListener('click', closeSearch);
  el.btnFs.addEventListener('click', toggleFullscreen);
  document.fonts?.ready.then(() => {
    S.midKey = '';
    S.kbKey = '';
  });
  document.addEventListener('visibilitychange', () => {
    updateWakeLock(); // a screen lock is released when the tab is hidden, so take it again on return
    if (!document.hidden && !S.demo && sp.isSignedIn()) poll();
  });
  addEventListener('online', () => !S.demo && sp.isSignedIn() && poll());
  addEventListener('resize', () => {
    if (cfg.view !== 'fisheye') return;
    feSizeVar();
    feRelayout();
  });
  el.btnCover.addEventListener('click', toggleCover);
  if (matchMedia('(pointer: fine)').matches) {
    // the giant cover leans a little towards the pointer
    let raf = 0;
    el.stage.addEventListener('pointermove', (e) => {
      if (el.stage.dataset.cover !== 'on' || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = el.stage.getBoundingClientRect();
        el.art.style.setProperty('--tx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        el.art.style.setProperty('--ty', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
      });
    });
    el.stage.addEventListener('pointerleave', () => {
      el.art.style.setProperty('--tx', '0');
      el.art.style.setProperty('--ty', '0');
    });
  }
  el.btnAmbient.addEventListener('click', toggleAmbient);
  el.btnLib.addEventListener('click', toggleLib);
  el.closeLib.addEventListener('click', closeLib);
  el.btnFav.addEventListener('click', toggleFav);
  el.libPanel.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      S.libTab = b.dataset.tab;
      renderLib();
    })
  );
  el.stage.addEventListener('click', () => {
    if (S.ambient) exitAmbient();
  });
  el.syncTap.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    syncTap();
  });
  el.syncTap.addEventListener('keydown', (e) => e.key === ' ' && e.preventDefault());
  el.syncUndo.addEventListener('click', syncUndo);
  el.syncReset.addEventListener('click', syncReset);
  el.syncDone.addEventListener('click', () => exitSync(true));
  el.syncCancel.addEventListener('click', () => exitSync(false));
  el.btnLayout.addEventListener('click', () => {
    S.layout = S.layout === 'split' ? 'center' : 'split';
    applyLayout();
  });
  el.btnBeat.addEventListener('click', (e) => {
    e.stopPropagation();
    el.beatMenu.hidden = !el.beatMenu.hidden;
  });
  el.beatMenu.querySelectorAll('[data-beat]').forEach((b) => b.addEventListener('click', () => setBeat(b.dataset.beat)));
  document.addEventListener('click', (e) => {
    if (!el.beatMenu.hidden && !el.beatMenu.contains(e.target) && e.target !== el.btnBeat) closeBeatMenu();
  });

  el.btnSettings.addEventListener('click', () => (S.demo ? showOverlay('setup') : showOverlay('setup', { cancelable: true })));
  el.cancelOv.addEventListener('click', hideOverlay);
  el.saveClient.addEventListener('click', saveClient);
  el.clientId.addEventListener('keydown', (e) => e.key === 'Enter' && saveClient());
  el.copyRedirect.addEventListener('click', () => {
    navigator.clipboard?.writeText(sp.redirectUri()).then(() => toast('Redirect URI copied.'));
  });
  el.connect.addEventListener('click', () => sp.login().catch((e) => toast(e.message)));
  el.changeClient.addEventListener('click', () => showOverlay('setup', { cancelable: false }));
  el.signOut.addEventListener('click', () => {
    sp.signOut();
    clearTimeout(S.pollTimer);
    S.track = null;
    S.playing = false;
    syncPlayIcon();
    setIdle();
    showOverlay('connect');
  });

  el.seek.addEventListener('input', () => {
    if (!S.track) return;
    S.seeking = true;
    el.tCur.textContent = fmt(((el.seek.value / 1000) * S.track.durationMs) / 1000);
    el.seek.style.setProperty('--p', `${el.seek.value / 10}%`);
  });
  el.seek.addEventListener('change', () => {
    if (!S.track) return;
    S.seeking = false;
    seekTo((el.seek.value / 1000) * S.track.durationMs);
  });

  el.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 350);
  });
  el.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') el.results.querySelector('.result')?.click();
  });

  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    el.btnFs.classList.toggle('on', on);
    if (!on && S.ambient) exitAmbient();
    setTimeout(() => layoutScroll(true), 100);
  });
  addEventListener('resize', () => layoutScroll(true));
  ['mousemove', 'keydown', 'pointerdown', 'touchstart'].forEach((ev) => addEventListener(ev, wake, { passive: true }));

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches('input, textarea')) {
      if (e.key === 'Escape') {
        closeSearch();
        closeStyle();
        e.target.blur();
      }
      return;
    }
    if (S.sync.on) {
      if (e.key === ' ') { e.preventDefault(); if (!e.repeat) syncTap(); }
      else if (e.key === 'Backspace') { e.preventDefault(); syncUndo(); }
      else if (e.key === 'Enter') { e.preventDefault(); exitSync(true); }
      else if (e.key === 'Escape') exitSync(false);
      else if (e.key === 'k' || e.key === 'K') togglePlay();
      return;
    }
    switch (e.key) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 'a': case 'A': toggleAmbient(); break;
      case 'o': case 'O': toggleCover(); break;
      case 'k': case 'K': cycleLook(); break;
      case 'i': case 'I': pwa?.install(); break;
      case 'n': case 'N': nextLyricsVersion(); break;
      case 'h': case 'H': toggleLib(); break;
      case 'v': case 'V': toggleFav(); break;
      case 't': case 'T': enterSync(); break;
      case 'f': case 'F': toggleFullscreen(); break;
      case 's': case 'S': case '/': e.preventDefault(); openSearch(); break;
      case 'b': case 'B': el.beatMenu.hidden = !el.beatMenu.hidden; break;
      case 'l': case 'L': el.btnLayout.click(); break;
      case 'w': case 'W': { const order = ['pop', 'fisheye', 'lines', 'credits', 'drum', 'karaoke']; cfg.view = order[(order.indexOf(cfg.view) + 1) % order.length]; saveCfg(); applyCfg(); toast({ pop: 'Word pop view', fisheye: 'Fisheye view', lines: 'Full lines view', credits: 'Credits view', drum: 'Drum view', karaoke: 'Karaoke view' }[cfg.view]); break; }
      case '[': nudgeOffset(-250); break;
      case ']': nudgeOffset(250); break;
      case 'ArrowRight': skip(1); break;
      case 'ArrowLeft': skip(-1); break;
      case 'c': case 'C': toggleStyle(); break;
      case 'p': case 'P': toggleLists(); break;
      case 'm': case 'M': toggleMute(); break;
      case 'ArrowUp': e.preventDefault(); setVolume(S.volume + 5); break;
      case 'ArrowDown': e.preventDefault(); setVolume(S.volume - 5); break;
      case 'Escape': closeSearch(); closeBeatMenu(); closeStyle(); closeLists(); closeLib(); exitAmbient(); pwa?.close(); break;
      default:
    }
  });
}

// ---------- main loop ----------

const eff = { level: 0, bass: 0, pulse: 0 }; // the beat after the strength setting is applied
let last = performance.now();
let lastVars = 0;
function frame(now) {
  const raw = now - last;
  const dt = Math.min(0.1, raw / 1000);
  last = now;
  // If the screen keeps dropping below ~30 fps, quietly switch to a lighter look.
  if (cfg.perf === 'auto' && !S.autoLite && !document.hidden && raw < 1000) {
    S.slowFrames = raw > 34 ? S.slowFrames + 1 : Math.max(0, S.slowFrames - 0.5);
    if (S.slowFrames > 45) {
      S.autoLite = true;
      applyLite();
      toast('Switched to smooth mode to keep the lyrics steady. Change it in Customise → Performance.', 6500);
    }
  }
  beat.update(dt);
  const k = cfg.reduce === 'on' ? 0 : cfg.beat;
  eff.level = Math.min(1, beat.level * k);
  eff.bass = Math.min(1, beat.bass * k);
  eff.pulse = Math.min(1.6, beat.pulse * k);
  bg.frame(now / 1000, dt, eff);

  if (now - lastVars > 80) {
    lastVars = now;
    const st = document.body.style;
    bg.glow.forEach((c, i) => st.setProperty(`--c${i + 1}`, c.join(' ')));
  }

  lyricsFrame();
  updateProgress();

  let pv = Math.round(eff.pulse * 20) / 20; // fewer, coarser steps: each one repaints the glow
  if (pv < 0.05) pv = 0;
  if (pv !== S.lastPulse) {
    S.lastPulse = pv;
    S.nodes[S.idx]?.style.setProperty('--pulse', String(pv));
    el.artGlow.style.setProperty('--pulse', String(pv));
    el.pop.style.setProperty('--pulse', String(pv));
    el.fisheye.style.setProperty('--pulse', String(pv));
  }
  requestAnimationFrame(frame);
}

// ---------- start ----------

function startDemo() {
  S.demo = true;
  beat.demo = true;
  el.btnBeat.classList.add('on');
  const art = makeDemoArt();
  S.track = { ...DEMO_TRACK, art, artSmall: art };
  clock.snap(0, true);
  S.playing = true;
  syncPlayIcon();
  el.title.textContent = DEMO_TRACK.name;
  el.artist.textContent = DEMO_TRACK.artists.join(', ');
  el.tDur.textContent = fmt(DEMO_TRACK.durationMs / 1000);
  setArt(art);
  extractPalette(art).then(applyPalette);
  renderLyrics(buildFromLRC(DEMO_LRC, DEMO_TRACK.durationMs / 1000));
  syncFav();
  toast('Preview mode. Open Spotify settings (top right) to connect real songs.', 6000);
}

async function boot() {
  if (location.hostname === 'localhost') {
    location.replace(location.href.replace('//localhost', '//127.0.0.1'));
    return;
  }
  applyPalette(DEFAULT_PALETTE);
  bindUI();
  pwa = initPwa({ toast });
  handleLookLink();
  applyLayout();
  buildStylePanel();
  applyCfg();
  volIcon();
  syncPlayIcon();
  requestAnimationFrame(frame);
  wake();

  if (new URLSearchParams(location.search).has('demo')) return startDemo();

  if (!sp.getClientId()) return showOverlay('setup');
  try {
    await sp.handleRedirect();
  } catch (e) {
    toast(e.message || 'Login failed.', 6000);
  }
  if (!sp.isSignedIn()) return showOverlay('connect');
  hideOverlay();
  setIdle();
  poll();
}

boot();
