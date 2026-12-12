// The animated background. Seven styles, all driven by the same palette and the beat:
//   flow      soft colour blobs that drift and swell (default)
//   aurora    tall curtains of light sweeping sideways
//   spotlight a dark stage with a slow roaming light
//   art       the album cover, blurred and breathing
//   solid     one calm colour that pulses gently
//   particles drifting points of light that swell on the beat
//   vinyl     a record turning slowly, the album cover as its label
// It also owns the "glow" colours (slowly hue-shifting versions of the palette)
// that the lyrics and interface read from.

import { DEFAULT_PALETTE, rgbToHsl, hslToRgb } from './palette.js';

export class Background {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.scale = 0.5; // render at half size, the browser stretches it: free softness, cheaper frames
    this.cur = DEFAULT_PALETTE.colors.map((c) => c.slice());
    this.target = DEFAULT_PALETTE.colors.map((c) => c.slice());
    this.glow = DEFAULT_PALETTE.colors.map((c) => c.slice());
    this.tm = 0;
    this.style = 'flow';
    this.speed = 1; // user's motion-speed setting
    this.wobble = 16; // degrees the glow hue wanders; kept small for custom colours
    this.art = null;
    this._artUrl = null;
    this.lite = false; // cheaper frames when the device struggles
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.parts = null; // particles, made on first use
    this.rec = null; // the cached record bitmap
    this.recD = 0;
    this.blobs = Array.from({ length: 7 }, (_, i) => ({
      p: Math.random() * Math.PI * 2,
      sx: 0.1 + Math.random() * 0.14,
      sy: 0.09 + Math.random() * 0.14,
      rx: 0.2 + Math.random() * 0.22,
      ry: 0.16 + Math.random() * 0.22,
      r: 0.26 + Math.random() * 0.2,
      ci: i % 4,
    }));
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.w = Math.max(2, Math.round(innerWidth * this.scale));
    this.h = Math.max(2, Math.round(innerHeight * this.scale));
    this.canvas.width = this.w;
    this.canvas.height = this.h;
  }

  setStyle(s) {
    this.style = s;
  }

  setPalette(colors) {
    const c = colors.slice(0, 4).map((x) => x.slice());
    while (c.length < 4) c.push(c[c.length % colors.length].slice());
    this.target = c;
  }

  // Album art for the "art" style. Drawing a cross-origin image is fine; we never read its pixels here.
  setArt(url) {
    this.art = null;
    this._artUrl = url;
    if (!url) return;
    const img = new Image();
    img.onload = () => {
      if (this._artUrl === url) this.art = img;
    };
    img.src = url;
  }

  frame(t, dt, beat) {
    // ease toward the new palette over ~1.5s
    const f = 1 - Math.exp(-dt * 1.8);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) this.cur[i][k] += (this.target[i][k] - this.cur[i][k]) * f;

    // the shifting glow: each colour wanders a few degrees around its hue
    for (let i = 0; i < 4; i++) {
      const [h, s, l] = rgbToHsl(this.cur[i][0], this.cur[i][1], this.cur[i][2]);
      this.glow[i] = hslToRgb(h + Math.sin(t * 0.12 + i * 1.7) * this.wobble, s, l);
    }

    const lvl = Math.max(beat.level, 0.12 + 0.06 * Math.sin(t * 0.4));
    const speed = (this.reduced ? 0.25 : 1) * this.speed * (0.55 + lvl * 1.4 + beat.pulse * 0.9);
    this.tm += dt * speed;

    const { ctx } = this;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.fillStyle = '#04050a';
    ctx.fillRect(0, 0, this.w, this.h);

    const alpha = Math.min(0.7, 0.19 + lvl * 0.22 + beat.pulse * 0.2);
    switch (this.style) {
      case 'aurora': return this.aurora(this.tm, alpha, beat);
      case 'spotlight': return this.spotlight(this.tm, alpha, beat);
      case 'art': return this.artBlur(this.tm, alpha, beat);
      case 'solid': return this.solid(alpha, beat);
      case 'particles': return this.particles(this.tm, alpha, beat);
      case 'vinyl': return this.vinyl(this.tm, alpha, beat);
      default: return this.flow(this.tm, alpha, beat);
    }
  }

  light(x, y, r, c, a) {
    const { ctx } = this;
    const rgb = `${c[0]},${c[1]},${c[2]}`;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.45, `rgba(${rgb},${a * 0.38})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  flow(T, alpha, beat) {
    const { ctx, w, h } = this;
    ctx.globalCompositeOperation = 'lighter';
    const m = Math.max(w, h);
    for (const b of this.blobs) {
      const x = (0.5 + Math.sin(T * b.sx + b.p) * b.rx + Math.sin(T * b.sx * 0.43 + b.p * 1.7) * 0.08) * w;
      const y = (0.5 + Math.cos(T * b.sy + b.p * 1.3) * b.ry + Math.cos(T * b.sy * 0.51 + b.p) * 0.08) * h;
      const r = (b.r + beat.pulse * 0.1 + beat.bass * 0.06) * m;
      this.light(x, y, r, this.glow[b.ci], alpha);
    }
  }

  aurora(T, alpha, beat) {
    const { ctx, w, h } = this;
    ctx.globalCompositeOperation = 'lighter';
    const m = Math.max(w, h);
    for (let i = 0; i < 6; i++) {
      const cx = (0.5 + Math.sin(T * 0.11 + i * 1.9) * 0.46) * w;
      const cy = (0.42 + Math.sin(T * 0.07 + i) * 0.1) * h;
      const tilt = Math.sin(T * 0.2 + i * 2.3) * 0.22;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);
      ctx.scale(0.26 + beat.bass * 0.1, 1.7 + beat.pulse * 0.3);
      this.light(0, 0, 0.5 * m, this.glow[i % 4], alpha * 1.1);
      ctx.restore();
    }
  }

  spotlight(T, alpha, beat) {
    const { ctx, w, h } = this;
    ctx.fillStyle = '#020207';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const m = Math.max(w, h);
    const r = (0.4 + beat.pulse * 0.12 + beat.bass * 0.06) * m;
    const x = (0.5 + Math.sin(T * 0.13) * 0.3) * w;
    const y = (0.4 + Math.cos(T * 0.1) * 0.14) * h;
    this.light(x, y, r * 1.5, this.glow[1], alpha * 0.55);
    this.light(x, y, r * 0.8, this.glow[0], alpha * 1.15);
    this.light(w - x, h * 0.95 - y * 0.5, r * 0.55, this.glow[2], alpha * 0.55);
  }

  artBlur(T, alpha, beat) {
    const art = this.art;
    if (!art) return this.flow(T, alpha, beat); // until the cover loads (or if there is none)
    const { ctx, w, h } = this;
    const iw = art.naturalWidth || 640;
    const ih = art.naturalHeight || 640;
    const sc = ((Math.max(w, h) * 1.45) / Math.min(iw, ih)) * (1 + beat.pulse * 0.05 + beat.bass * 0.02);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.sin(T * 0.05) * 0.14);
    ctx.scale(sc, sc);
    if (!this.lite) ctx.filter = 'blur(12px) saturate(1.6) brightness(0.85)'; // the blur is the costly part
    ctx.drawImage(art, -iw / 2, -ih / 2);
    ctx.restore();
    ctx.filter = 'none';
    // a dark veil keeps the lyrics readable; it lifts a little on the beat
    ctx.fillStyle = `rgba(4,5,10,${Math.max(0.25, 0.5 - beat.pulse * 0.14)})`;
    ctx.fillRect(0, 0, w, h);
  }

  // Drifting points of light, each with its own pace and colour. Position depends only on time,
  // so nothing needs updating between frames.
  particles(T, alpha, beat) {
    const { ctx, w, h } = this;
    const n = this.lite ? 26 : 54;
    if (!this.parts || this.parts.length !== n) {
      this.parts = Array.from({ length: n }, (_, i) => ({
        x0: Math.random(), y0: Math.random(), vy: 0.012 + Math.random() * 0.03, ax: 0.02 + Math.random() * 0.06,
        sx: 0.15 + Math.random() * 0.4, ph: Math.random() * 6.28, tw: 0.4 + Math.random() * 1.2,
        r: 0.018 + Math.random() * Math.random() * 0.075, a: 0.35 + Math.random() * 0.65, ci: i % 4,
      }));
    }
    ctx.globalCompositeOperation = 'lighter';
    const m = Math.max(w, h);
    this.light(w * 0.5, h * 0.62, m * 0.75, this.glow[0], alpha * 0.45); // a faint wash behind everything
    for (const p of this.parts) {
      const y = (((p.y0 - T * p.vy) % 1) + 1) % 1;
      const x = p.x0 + Math.sin(T * p.sx + p.ph) * p.ax;
      const fade = Math.sin(y * Math.PI); // fade in at the bottom, out at the top
      const tw = 0.62 + 0.38 * Math.sin(T * p.tw + p.ph);
      const r = (p.r + beat.pulse * 0.02 * (1 + p.r * 12)) * m;
      this.light(x * w, y * h, r, this.glow[p.ci], Math.min(0.95, p.a * tw * fade * (0.55 + alpha * 1.5 + beat.pulse * 0.5)));
    }
  }

  // The record's grooves are drawn once into a bitmap, then simply rotated each frame.
  buildRecord(D) {
    const c = document.createElement('canvas');
    c.width = c.height = D;
    const g = c.getContext('2d');
    const R = D / 2;
    const base = g.createRadialGradient(R, R, R * 0.3, R, R, R);
    base.addColorStop(0, '#16171f');
    base.addColorStop(1, '#0a0b10');
    g.fillStyle = base;
    g.beginPath();
    g.arc(R, R, R, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = Math.max(1, D / 700);
    for (let r = R * 0.37; r < R * 0.97; r += Math.max(1.5, D / 260)) {
      const a = 0.035 + 0.05 * Math.abs(Math.sin(r * 0.9)) + 0.03 * Math.abs(Math.sin(r * 0.11));
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.beginPath();
      g.arc(R, R, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = 'rgba(0,0,0,0.55)'; // the gaps between tracks
    g.lineWidth = Math.max(2, D / 240);
    for (const f of [0.52, 0.66, 0.8, 0.9]) {
      g.beginPath();
      g.arc(R, R, R * f, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.18)'; // the bevelled rim
    g.lineWidth = Math.max(1.5, D / 300);
    g.beginPath();
    g.arc(R, R, R - g.lineWidth, 0, Math.PI * 2);
    g.stroke();
    this.rec = c;
    this.recD = D;
  }

  vinyl(T, alpha, beat) {
    const { ctx, w, h } = this;
    const m = Math.max(w, h);
    ctx.globalCompositeOperation = 'lighter';
    this.light(w * 0.5, h * 0.5, m * 0.75, this.glow[0], alpha * 0.5);
    ctx.globalCompositeOperation = 'source-over';
    const D = Math.round(Math.min(w, h) * 1.3);
    if (!this.rec || Math.abs(this.recD - D) > 8) this.buildRecord(D);
    const R = (D / 2) * (1 + beat.pulse * 0.012);
    const cx = w * 0.5;
    const cy = h * 0.52;
    const spin = T * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(spin);
    ctx.drawImage(this.rec, -R, -R, R * 2, R * 2);
    // the label: the album cover, turning with the record
    const lr = R * 0.34;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, lr, 0, Math.PI * 2);
    ctx.clip();
    if (this.art) {
      const iw = this.art.naturalWidth || 640;
      const ih = this.art.naturalHeight || 640;
      const sc = (lr * 2) / Math.min(iw, ih);
      ctx.drawImage(this.art, (-iw * sc) / 2, (-ih * sc) / 2, iw * sc, ih * sc);
    } else {
      const lg = ctx.createRadialGradient(0, 0, 0, 0, 0, lr);
      lg.addColorStop(0, `rgb(${this.glow[0].join(',')})`);
      lg.addColorStop(1, `rgb(${this.glow[1].join(',')})`);
      ctx.fillStyle = lg;
      ctx.fillRect(-lr, -lr, lr * 2, lr * 2);
    }
    ctx.restore();
    ctx.fillStyle = '#05060b'; // the spindle hole
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.028, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (!this.lite) {
      // light catching the grooves: fixed in place while the record turns beneath it
      if (ctx.createConicGradient) {
        const g = ctx.createConicGradient(0.5, cx, cy);
        for (const [o, a] of [[0, 0], [0.05, 0.17], [0.11, 0], [0.5, 0], [0.55, 0.12], [0.61, 0], [1, 0]]) g.addColorStop(o, `rgba(255,255,255,${a})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.arc(cx, cy, lr, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
      }
      ctx.strokeStyle = `rgba(${this.glow[1].join(',')},${0.22 + beat.pulse * 0.35})`;
      ctx.lineWidth = Math.max(2, w / 300);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(4,5,10,0.4)'; // a veil so the lyrics stay readable
    ctx.fillRect(0, 0, w, h);
  }

  solid(alpha, beat) {
    const { ctx, w, h } = this;
    const c = this.glow[0];
    ctx.fillStyle = `rgb(${Math.round(c[0] * 0.2)},${Math.round(c[1] * 0.2)},${Math.round(c[2] * 0.2)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.05 + beat.pulse * 0.16 + beat.level * 0.05})`;
    ctx.fillRect(0, 0, w, h);
  }
}
