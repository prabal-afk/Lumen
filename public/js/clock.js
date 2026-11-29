// A playback clock that stays smooth even though Spotify's position reports are noisy and late.
//
// Between reports it runs on the browser's own timer. Each report is compared with where the clock
// thought we were; the last few differences are filtered (median, so one bad reading can't drag
// the lyrics around) and the correction is applied as a short glide rather than a jump.
// Only a real jump (a seek, a new song, play/pause) snaps the clock.

const SNAP_MS = 1500; // bigger differences than this are a seek or a new song, not noise
const SLEW_MS = 1100; // how long a small correction takes to glide in
const DEAD_ZONE_MS = 25; // below this, leave the clock alone
const TRUST = 0.6; // how much of the filtered difference to apply per report
const MAX_RTT_MS = 1500; // a report that took longer than this tells us little about "now"

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export class PlaybackClock {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.anchor = 0;
    this.at = now();
    this.playing = false;
    this.slew = 0;
    this.slewAt = 0;
    this.diffs = [];
  }

  // Current position in ms.
  pos() {
    const n = this.now();
    let p = this.anchor + (this.playing ? n - this.at : 0);
    if (this.slew) {
      const k = Math.min(1, (n - this.slewAt) / SLEW_MS);
      p += this.slew * (1 - k * k * (3 - 2 * k)); // smoothstep: eases in and out
      if (k >= 1) this.slew = 0;
    }
    return Math.max(0, p);
  }

  // Jump straight to a position (seek, new song, play/pause pressed here).
  snap(ms, playing = this.playing) {
    this.anchor = Math.max(0, ms);
    this.at = this.now();
    this.playing = playing;
    this.slew = 0;
    this.diffs = [];
  }

  // Feed in one report from Spotify. rttMs is how long the request took.
  observe(progressMs, playing, rttMs = 0) {
    const half = Math.min(rttMs / 2, 400);
    const reported = progressMs + (playing ? half : 0);
    if (playing !== this.playing || !playing) return this.snap(reported, playing);
    const pred = this.pos();
    const diff = reported - pred;
    if (Math.abs(diff) > SNAP_MS) return this.snap(reported, playing);
    if (rttMs > MAX_RTT_MS) return; // too slow to trust

    this.diffs.push(diff);
    if (this.diffs.length > 5) this.diffs.shift();
    const med = median(this.diffs);
    const c = Math.abs(med) < DEAD_ZONE_MS ? 0 : med * TRUST;
    const n = this.now();
    this.anchor = pred + c; // where the clock is heading
    this.at = n;
    this.slew = -c; // start from where it is now, then glide
    this.slewAt = n;
    this.diffs = this.diffs.map((d) => d - c); // already corrected for; don't count twice
  }
}
