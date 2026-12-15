// Lock-screen and media-key controls.
//
// The browser's Media Session feature shows the song (title, artist, cover) on a phone's lock screen
// or in the browser's media controls, and routes the keyboard's media keys to Lumen, which forwards
// them to Spotify. Browsers only treat a page as "a media app" while it is playing sound, and Lumen
// itself plays none (Spotify does), so when this is switched on it loops one second of silence.

function silentWavUrl() {
  const rate = 8000;
  const n = rate; // one second of 8-bit mono silence
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, 'data');
  v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128); // 128 is silence in 8-bit audio
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

export function createMediaSession(h) {
  const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
  let audio = null;
  let enabled = false;
  let playing = false;
  let track = null;
  let armed = false;

  const on = (name, fn) => {
    try {
      ms.setActionHandler(name, fn);
    } catch {
      /* this browser doesn't offer that button */
    }
  };
  if (ms) {
    on('play', () => h.play());
    on('pause', () => h.pause());
    on('previoustrack', () => h.prev());
    on('nexttrack', () => h.next());
    on('seekto', (d) => d && typeof d.seekTime === 'number' && h.seek(d.seekTime * 1000));
    on('seekbackward', (d) => h.seekBy(-((d && d.seekOffset) || 10) * 1000));
    on('seekforward', (d) => h.seekBy(((d && d.seekOffset) || 10) * 1000));
  }

  function keepAlive() {
    if (!ms) return;
    if (enabled && track) {
      if (!audio) {
        audio = new Audio(silentWavUrl());
        audio.loop = true;
      }
      if (playing) {
        audio.play().catch(() => {
          // browsers want a tap or key press before any sound: try again on the next one
          if (armed) return;
          armed = true;
          const go = () => {
            armed = false;
            if (enabled && playing && audio) audio.play().catch(() => {});
          };
          addEventListener('pointerdown', go, { once: true });
          addEventListener('keydown', go, { once: true });
        });
      } else audio.pause();
    } else if (audio) audio.pause();
  }

  return {
    supported: !!ms,
    setEnabled(v) {
      enabled = !!v;
      keepAlive();
    },
    setTrack(t) {
      track = t;
      if (!ms) return;
      if (!t) {
        ms.metadata = null;
        ms.playbackState = 'none';
      } else {
        ms.metadata = new MediaMetadata({
          title: t.name || '',
          artist: (t.artists || []).join(', '),
          album: t.album || '',
          artwork: t.art ? [{ src: t.art, sizes: '640x640' }] : [],
        });
      }
      keepAlive();
    },
    setPlaying(p) {
      playing = !!p;
      if (ms && track) ms.playbackState = playing ? 'playing' : 'paused';
      keepAlive();
    },
    setPosition(posMs, durMs) {
      if (!ms || !track || !ms.setPositionState || !durMs) return;
      try {
        ms.setPositionState({ duration: durMs / 1000, playbackRate: 1, position: Math.min(durMs, Math.max(0, posMs)) / 1000 });
      } catch {
        /* ignore a position the browser rejects */
      }
    },
    keepAlivePlaying: () => !!audio && !audio.paused,
  };
}
