/*
 * Seva pentru browser: compozitorul din aplicația de Android, rescris ca să deseneze același tablou din același cod.
 *
 * Regula de aur: fiecare decizie trebuie să iasă exact ca în aplicație. De aceea:
 *  - numerele la întâmplare vin din același generator (XorWow, cel din kotlin.random.Random);
 *  - aritmetica e ținută pe 32 de biți, ca în Kotlin (Float): fiecare operație trece prin Math.fround;
 *  - culorile trec prin aceleași conversii HSV ca în Android (Skia).
 * Sursa de adevăr rămâne aplicația: Composer.kt și Palettes.kt. Orice schimbare acolo se face și aici,
 * iar tablourile de referință din Actions (ReferenceTest) arată dacă cele două mai spun același lucru.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Seva = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const f = Math.fround;
  const F = (x) => Math.fround(x);          // o constantă Float din Kotlin: 0.3f se scrie F(0.3)
  const trunc = Math.trunc;

  // ------------------------------------------------------------------ generatorul de numere (kotlin.random.XorWowRandom)

  class Random {
    /** seed: BigInt sau număr întreg; ca Random(seed: Long) din Kotlin. */
    constructor(seed) {
      const s = BigInt.asIntN(64, BigInt(seed));
      const seed1 = Number(BigInt.asIntN(32, s));
      const seed2 = Number(BigInt.asIntN(32, s >> 32n));
      this.x = seed1 | 0; this.y = seed2 | 0; this.z = 0; this.w = 0;
      this.v = ~seed1 | 0;
      this.addend = ((seed1 << 10) ^ (seed2 >>> 4)) | 0;
      for (let i = 0; i < 64; i++) this.nextInt();
    }
    nextInt() {
      let t = this.x;
      t = t ^ (t >>> 2);
      this.x = this.y; this.y = this.z; this.z = this.w;
      const v0 = this.v;
      this.w = v0;
      t = (t ^ (t << 1)) ^ v0 ^ (v0 << 4);
      this.v = t | 0;
      this.addend = (this.addend + 362437) | 0;
      return (t + this.addend) | 0;
    }
    nextBits(bitCount) { return bitCount === 0 ? 0 : this.nextInt() >>> (32 - bitCount); }
    /** nextInt(until), until > 0 */
    nextIntUntil(n) {
      if ((n & -n) === n) return this.nextBits(31 - Math.clz32(n));
      let v, bits;
      do { bits = this.nextInt() >>> 1; v = bits % n; } while (((bits - v + (n - 1)) | 0) < 0);
      return v;
    }
    nextFloat() { return f(this.nextBits(24) / 16777216); }
    nextBoolean() { return this.nextBits(1) !== 0; }
    nextLong() { const hi = BigInt(this.nextInt()); const lo = BigInt(this.nextInt()); return BigInt.asIntN(64, (hi << 32n) + lo); }
  }

  // ------------------------------------------------------------------ culori (ca android.graphics.Color, cu Skia dedesubt)

  const red = (c) => (c >>> 16) & 0xFF, green = (c) => (c >>> 8) & 0xFF, blue = (c) => c & 0xFF, alphaOf = (c) => (c >>> 24) & 0xFF;
  const rgb = (r, g, b) => ((0xFF << 24) | (r << 16) | (g << 8) | b) | 0;
  const WHITE = rgb(255, 255, 255), BLACK = rgb(0, 0, 0);
  const round2int = (x) => Math.floor(f(x + 0.5));     // SkScalarRoundToInt

  function colorToHSV(c) {
    const r = red(c), g = green(c), b = blue(c);
    const min = Math.min(r, g, b), max = Math.max(r, g, b), delta = max - min;
    const v = f(max / 255);
    if (delta === 0) return [0, 0, v];
    const s = f(delta / max);
    let h;
    if (r === max) h = f((g - b) / delta);
    else if (g === max) h = f(2 + f((b - r) / delta));
    else h = f(4 + f((r - g) / delta));
    h = f(h * 60);
    if (h < 0) h = f(h + 360);
    return [h, s, v];
  }

  function HSVToColor(h, s0, v0) {
    const s = Math.min(Math.max(s0, 0), 1), v = Math.min(Math.max(v0, 0), 1);
    const vb = round2int(f(v * 255));
    if (Math.abs(s) <= f(1 / 4096)) return rgb(vb, vb, vb);
    const hx = (h < 0 || h >= 360) ? 0 : f(h / 60);
    const w = Math.floor(hx);
    const fr = f(hx - w);
    const p = round2int(f(f(f(1 - s) * v) * 255));
    const q = round2int(f(f(f(1 - f(s * fr)) * v) * 255));
    const t = round2int(f(f(f(1 - f(s * f(1 - fr))) * v) * 255));
    switch (w) {
      case 0: return rgb(vb, t, p);
      case 1: return rgb(q, vb, p);
      case 2: return rgb(p, vb, t);
      case 3: return rgb(p, q, vb);
      case 4: return rgb(t, p, vb);
      default: return rgb(vb, p, q);
    }
  }

  const coerce = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  /** Composer.alpha */
  const withAlpha = (color, a) => ((color & 0x00FFFFFF) | (coerce(a, 0, 255) << 24)) | 0;
  /** Composer.blend: fără alfa, fiecare canal trunchiat */
  function blend(a, b, t0) {
    const t = f(t0);
    const ch = (x, y) => coerce(trunc(f(x + f((y - x) * t))), 0, 255);
    return rgb(ch(red(a), red(b)), ch(green(a), green(b)), ch(blue(a), blue(b)));
  }
  const hex = (c) => ((c >>> 0).toString(16)).padStart(8, "0");

  // ------------------------------------------------------------------ palete (Palettes.kt)

  const ARMONIE = 0, NEON = 1, PASTEL = 2, TUS = 3, BRUT = 4, REGISTERS = 5;

  class Palette {
    constructor(name, background, stem, ramp, tip, dark, register = 0, fixedAccents = null) {
      this.name = name; this.background = background; this.stem = stem; this.ramp = ramp; this.tip = tip; this.dark = dark;
      this.register = register; this._fixed = fixedAccents; this._accents = null;
    }
    get accents() {
      if (this._fixed) return this._fixed;
      if (!this._accents) {
        const rot = (color, deg, satK, valAdd) => {
          const hsv = colorToHSV(color);
          const h = f(f(f(hsv[0] + deg) + 360) % 360);
          const s = coerce(f(hsv[1] * satK), F(0.15), 1);
          const v = coerce(f(hsv[2] + valAdd), F(0.2), 1);
          return HSVToColor(h, s, v);
        };
        const r = this.ramp;
        this._accents = [this.stem, r[0], r[r.length - 1], this.tip,
          rot(this.stem, 35, F(0.9), F(0.05)), rot(this.stem, -40, F(0.85), F(0.1)), rot(this.tip, 150, F(1.3), F(-0.1))];
      }
      return this._accents;
    }
  }

  const c = (s) => (parseInt(s.slice(1), 16) | 0xFF000000) | 0;
  const HAND = [
    ["crema si teracota", "#F4E9D8", "#8C3B1E", ["#B95A32", "#D98B5A", "#E8B88A"], "#F1D6B6", false],
    ["noapte si aur", "#121A2E", "#D9A441", ["#E5B85C", "#EFCC84", "#F6E1B2"], "#FFF2CC", true],
    ["padure si roz pal", "#1F3A2E", "#F2C6CF", ["#E8A9B8", "#F1C4CE", "#F8DDE3"], "#FFF0F3", true],
    ["bordo si piersica", "#4A1C2A", "#F3B48A", ["#E89C70", "#F2B993", "#F8D3B8"], "#FDEBDC", true],
    ["albastru prafuit si rugina", "#C9D5DD", "#7A3E2A", ["#9A5238", "#B86F4F", "#D4987A"], "#E8C3AE", false],
    ["carbune si menta", "#23262B", "#9FE0C8", ["#86D2B7", "#A9E5D1", "#CDF1E5"], "#EAFBF5", true],
    ["nisip si verde marin", "#E9DCC4", "#145C5A", ["#1E7A76", "#3F9C96", "#7FC0BA"], "#BFE1DD", false],
    ["pruna si caisa", "#3B2140", "#F0B07A", ["#E99C64", "#F2B98E", "#F7D4B5"], "#FCEBDA", true],
    ["cerneala si fildes", "#1C2541", "#F3EFE2", ["#E9E2CF", "#F0EADA", "#F8F4EA"], "#FFFFFF", true],
    ["salvie si coral", "#D6DDCF", "#C9553D", ["#D8705A", "#E6907D", "#F0B4A6"], "#F9D7CF", false],
    ["mustar si indigo", "#D9A832", "#2B2E6B", ["#3C4188", "#5A5FA6", "#8A8EC6"], "#C3C5E6", false],
    ["roz pal si vin", "#F1D9D6", "#6B1E3A", ["#8A2E4F", "#AD4F6E", "#CB7F97"], "#E5B6C5", false],
    ["ardezie si lamaie", "#3E4A59", "#F2E36B", ["#EDE089", "#F3E9A7", "#F8F1C6"], "#FCF8E2", true],
    ["miez de noapte si cyan", "#0E1B2B", "#5FD3E8", ["#7ADCEC", "#9EE6F1", "#C4F0F7"], "#E6FAFD", true],
    ["masline si lavanda", "#5B6B3A", "#D9C8F0", ["#CDB8EA", "#DCCDF0", "#EAE1F6"], "#F6F1FB", true],
    ["fildes si cobalt", "#F7F2E8", "#1F3C9E", ["#2E52B8", "#5A7ACB", "#95ABDD"], "#C8D5EE", false],
    ["ocru si verde inchis", "#C98E3C", "#1E3F2B", ["#2D5A3D", "#4E7B5B", "#7FA489"], "#B6CFBD", false],
    ["gri cald si caramiziu", "#E3DED6", "#A3472E", ["#B85E42", "#CE7E63", "#E0A48F"], "#EFC9BB", false],
    ["verde sticla si auriu", "#1D4E4A", "#E3C56B", ["#E9D084", "#F0DDA5", "#F6EAC7"], "#FBF4DE", true],
    ["lavanda si teracota", "#CFC6E6", "#9C4A2F", ["#B5603F", "#CB7E5F", "#DEA48B"], "#EEC8B7", false],
  ].map((p) => new Palette(p[0], c(p[1]), c(p[2]), p[3].map(c), c(p[4]), p[5]));

  /** hsv() din Palettes: nuanța adusă în cerc, restul strâns în 0..1 */
  const hsv = (h, s, v) => HSVToColor(f(f(f(h % 360) + 360) % 360), coerce(s, 0, 1), coerce(v, 0, 1));

  function luminance(col) {
    const ch = (x) => { const v = f(x / 255); return v <= F(0.03928) ? f(v / F(12.92)) : f(Math.pow(f(f(v + F(0.055)) / F(1.055)), 2.4)); };
    return f(f(f(F(0.2126) * ch(red(col))) + f(F(0.7152) * ch(green(col)))) + f(F(0.0722) * ch(blue(col))));
  }
  function contrast(a, b) {
    const la = luminance(a), lb = luminance(b);
    return f(f(Math.max(la, lb) + F(0.05)) / f(Math.min(la, lb) + F(0.05)));
  }
  /** Palettes.mix (cu alfa plin) */
  function mix(a, b, t) {
    const k = coerce(t, 0, 1);
    const ch = (x, y) => trunc(f(x + f((y - x) * k)));
    return rgb(ch(red(a), red(b)), ch(green(a), green(b)), ch(blue(a), blue(b)));
  }
  const pm = (r) => f(f(r.nextFloat() * 2) - 1);
  const sign = (r) => (r.nextBoolean() ? 1 : -1);

  function wobble(p, r) {
    const hueShift = f(pm(r) * 8);
    const valShift = f(pm(r) * F(0.05));
    const shift = (color) => {
      const h = colorToHSV(color);
      return HSVToColor(f(f(f(h[0] + hueShift) + 360) % 360), coerce(f(h[1] * 1), 0, 1), coerce(f(h[2] + valShift), F(0.04), 1));
    };
    return new Palette(p.name, shift(p.background), shift(p.stem), p.ramp.map(shift), shift(p.tip), p.dark);
  }

  function generate(r, dark) {
    let base = f(r.nextFloat() * 360);
    if (base > 70 && base < 160 && r.nextFloat() < F(0.5)) base = f(r.nextFloat() * 360);
    const bs = dark ? f(F(0.30) + f(r.nextFloat() * F(0.32))) : f(F(0.08) + f(r.nextFloat() * F(0.16)));
    const bv = dark ? f(F(0.11) + f(r.nextFloat() * F(0.17))) : f(F(0.84) + f(r.nextFloat() * F(0.11)));
    const bg = hsv(base, bs, bv);
    let off;
    switch (r.nextIntUntil(4)) {
      case 0: off = f(180 + f(pm(r) * 15)); break;
      case 1: { const a = r.nextBoolean() ? 120 : 240; off = f(a + f(pm(r) * 12)); break; }
      case 2: { const a = r.nextBoolean() ? 1 : -1; off = f(a * f(30 + f(r.nextFloat() * 20))); break; }
      default: { const a = r.nextBoolean() ? 150 : 210; off = f(a + f(pm(r) * 12)); }
    }
    const sh = f(f(f(f(base + off) % 360) + 360) % 360);
    let ss = f(F(0.45) + f(r.nextFloat() * F(0.35)));
    let sv = dark ? f(F(0.62) + f(r.nextFloat() * F(0.3))) : f(F(0.28) + f(r.nextFloat() * F(0.3)));
    if (ss > F(0.65) && sv > F(0.8)) ss = f(F(0.55) + f(r.nextFloat() * F(0.1)));
    if ((sh > 80 && sh < 160) || (sh > 280 && sh < 320)) ss = Math.min(ss, F(0.62));
    if (dark && sh > 70 && sh < 160) { sv = Math.min(sv, F(0.74)); ss = Math.min(ss, F(0.55)); }
    let stem = hsv(sh, ss, sv);
    let tries = 0;
    while (contrast(bg, stem) < F(3.2) && tries < 40) {
      sv = dark ? Math.min(1, f(sv + F(0.03))) : Math.max(F(0.05), f(sv - F(0.03)));
      if (!dark && sv < F(0.2)) ss = Math.min(1, f(ss + F(0.03)));
      stem = hsv(sh, ss, sv);
      tries++;
    }
    const tipS = dark ? f(F(0.08) + f(r.nextFloat() * F(0.1))) : Math.max(F(0.18), f(ss * F(0.45)));
    const tipV = dark ? F(0.96) : Math.min(F(0.92), f(sv + F(0.5)));
    const tip = hsv(dark ? f(sh + f(pm(r) * 10)) : sh, tipS, tipV);
    const ramp = [0, 1, 2].map((i) => {
      const t = f((i + 1) / 4);
      const h = f(sh + f(pm(r) * 6));
      return hsv(h, f(f(ss * f(1 - t)) + f(tipS * t)), f(f(sv * f(1 - t)) + f(tipV * t)));
    });
    return new Palette("generata", bg, stem, ramp, tip, dark);
  }

  function pickGen1(r, light) {
    const dark = (light >= 0 && r.nextFloat() < F(0.5)) ? r.nextFloat() > light : r.nextBoolean();
    if (r.nextFloat() < F(0.25)) {
      const pool = HAND.filter((p) => p.dark === dark);
      return wobble(pool[r.nextIntUntil(pool.length)], r);
    }
    return generate(r, dark);
  }

  function neon(r) {
    const base = f(r.nextFloat() * 360);
    const bgS = f(F(0.30) + f(r.nextFloat() * F(0.35)));
    const bgV = f(F(0.04) + f(r.nextFloat() * F(0.06)));
    const bg = hsv(base, bgS, bgV);
    const offs = [150, 180, 210, 120, 240];
    const o = offs[r.nextIntUntil(offs.length)];
    const sh = f(f(base + o) + f(pm(r) * 15));
    const stem = hsv(sh, f(F(0.85) + f(r.nextFloat() * F(0.15))), 1);
    const sg = sign(r);
    const step = f(sg * f(25 + f(r.nextFloat() * 30)));
    const ramp = [0, 1, 2].map((i) => hsv(f(sh + f(step * (i + 1))), f(F(0.75) + f(r.nextFloat() * F(0.25))), 1));
    const tip = hsv(f(sh + f(step * 4)), f(F(0.12) + f(r.nextFloat() * F(0.12))), 1);
    return new Palette("neon", bg, stem, ramp, tip, true, NEON);
  }

  function pastel(r) {
    const base = f(r.nextFloat() * 360);
    const bgS = f(F(0.04) + f(r.nextFloat() * F(0.09)));
    const bgV = f(F(0.94) + f(r.nextFloat() * F(0.04)));
    const bg = hsv(base, bgS, bgV);
    const offs = [180, 120, 240, 35, -35, 150, 210];
    const o = offs[r.nextIntUntil(offs.length)];
    const sh = f(f(base + o) + f(pm(r) * 12));
    let ss = f(F(0.30) + f(r.nextFloat() * F(0.18)));
    let sv = f(F(0.72) + f(r.nextFloat() * F(0.14)));
    let stem = hsv(sh, ss, sv);
    let tries = 0;
    while (contrast(bg, stem) < F(2.1) && tries < 40) { sv = f(sv - F(0.02)); ss = Math.min(F(0.6), f(ss + F(0.01))); stem = hsv(sh, ss, sv); tries++; }
    const sg = sign(r);
    const step = f(sg * f(18 + f(r.nextFloat() * 22)));
    const ramp = [0, 1, 2].map((i) => hsv(f(sh + f(step * (i + 1))), f(ss * f(F(0.95) - f(F(0.12) * i))), Math.min(F(0.95), f(sv + f(F(0.06) * (i + 1))))));
    const tip = hsv(f(sh + f(step * 3)), f(ss * F(0.5)), F(0.97));
    return new Palette("pastel", bg, stem, ramp, tip, false, PASTEL);
  }

  function tus(r) {
    const darkPaper = r.nextFloat() < F(0.12);
    const ph = f(30 + f(r.nextFloat() * 25));
    let bg;
    if (darkPaper) bg = hsv(ph, F(0.25), f(F(0.10) + f(r.nextFloat() * F(0.05))));
    else { const s = f(F(0.07) + f(r.nextFloat() * F(0.09))); const v = f(F(0.90) + f(r.nextFloat() * F(0.06))); bg = hsv(ph, s, v); }
    const inks = [[25, 0.35, 0.14], [232, 0.70, 0.34], [10, 0.78, 0.56], [160, 0.50, 0.26], [275, 0.45, 0.30], [205, 0.65, 0.40]];
    const ink = inks[r.nextIntUntil(inks.length)];
    const ih = f(ink[0] + f(pm(r) * 8));
    const stem = darkPaper ? hsv(ih, f(F(ink[1]) * F(0.5)), F(0.88)) : hsv(ih, F(ink[1]), F(ink[2]));
    const ramp = [0, 1, 2].map((i) => mix(stem, bg, f(F(0.22) * (i + 1))));
    const tip = mix(stem, bg, F(0.55));
    const accents = [stem, ramp[0], ramp[2], tip, mix(stem, bg, F(0.35)), mix(stem, darkPaper ? WHITE : BLACK, F(0.25)), mix(stem, bg, F(0.7))];
    return new Palette("tus", bg, stem, ramp, tip, darkPaper, TUS, accents);
  }

  function brut(r) {
    const grounds = [[62, 0.55, 0.55], [300, 0.40, 0.42], [22, 0.60, 0.48], [170, 0.38, 0.50], [95, 0.50, 0.45], [340, 0.45, 0.55]];
    const g = grounds[r.nextIntUntil(grounds.length)];
    const bh = f(g[0] + f(pm(r) * 10));
    const bgS = f(F(g[1]) + f(pm(r) * F(0.08)));
    const bgV = f(F(g[2]) + f(pm(r) * F(0.08)));
    const bg = hsv(bh, bgS, bgV);
    const sg = sign(r);
    const sh = f(bh + f(sg * f(95 + f(r.nextFloat() * 50))));
    let ss = f(F(0.75) + f(r.nextFloat() * F(0.25)));
    let sv = r.nextFloat() < F(0.5) ? 1 : f(F(0.22) + f(r.nextFloat() * F(0.12)));
    let stem = hsv(sh, ss, sv);
    let tries = 0;
    while (contrast(bg, stem) < F(2.2) && tries < 40) {
      sv = luminance(stem) > luminance(bg) ? Math.min(1, f(sv + F(0.04))) : Math.max(F(0.05), f(sv - F(0.04)));
      if (sv >= 1) ss = Math.max(F(0.2), f(ss - F(0.05)));
      stem = hsv(sh, ss, sv); tries++;
    }
    const ramp = [0, 1, 2].map((i) => {
      const s2 = sign(r);
      const h = f(sh + f(f(s2 * f(60 + f(r.nextFloat() * 70))) * (i + 1)));
      const s = f(F(0.7) + f(r.nextFloat() * F(0.3)));
      const v = f(F(0.55) + f(r.nextFloat() * F(0.45)));
      return hsv(h, s, v);
    });
    const acid = [68, 318, 180];
    const ah = acid[r.nextIntUntil(acid.length)];
    const tip = hsv(ah, f(F(0.75) + f(r.nextFloat() * F(0.2))), 1);
    return new Palette("brut", bg, stem, ramp, tip, luminance(bg) < F(0.18), BRUT);
  }

  function pickGen3(r, light) {
    const roll = r.nextFloat();
    if (roll < F(0.52)) return pickGen1(r, light);
    if (roll < F(0.67)) return neon(r);
    if (roll < F(0.82)) return pastel(r);
    if (roll < F(0.94)) return tus(r);
    return brut(r);
  }

  function pickPalette(r, light, gen) {
    if (gen >= 3) return pickGen3(r, light);
    if (gen >= 1) return pickGen1(r, light);
    let p;
    if (light < 0 || r.nextFloat() < F(0.3)) p = HAND[r.nextIntUntil(HAND.length)];
    else {
      const wantDark = r.nextFloat() > light;
      const pool = HAND.filter((q) => q.dark === wantDark);
      p = pool[r.nextIntUntil(pool.length)];
    }
    return wobble(p, r);
  }

  // ------------------------------------------------------------------ planul și așezarea (Composer.plan, Composer.layout)

  const TEXTURES = ["NONE", "GRAIN", "HALOS", "VIGNETTE"];

  /** params: { strokes: [[{x,y}...]...], nervous, slow, light, battery, seed (BigInt), gen, signature } */
  function plan(w, h, p) {
    const r = new Random(p.seed);
    const pal = pickPalette(r, p.light, p.gen);
    const solo = p.gen >= 3 ? ["BRANCHES", "BUBBLES", "RIBBONS", "CONSTELLATION", "MOSAIC", "CUBES"] : ["BRANCHES", "BUBBLES", "RIBBONS", "CONSTELLATION", "MOSAIC"];
    let family = solo[r.nextIntUntil(solo.length)];
    if (p.battery >= 0 && p.battery <= F(0.2) && r.nextFloat() < F(0.5)) family = r.nextBoolean() ? "BUBBLES" : "CONSTELLATION";
    const pairs = [["WAVES", "BUBBLES"], ["WAVES", "BRANCHES"], ["WAVES", "CONSTELLATION"], ["MOSAIC", "BRANCHES"], ["MOSAIC", "BUBBLES"],
      ["CONSTELLATION", "BUBBLES"], ["RIBBONS", "BUBBLES"]].concat(p.gen >= 3 ? [["WAVES", "CUBES"], ["CONSTELLATION", "CUBES"]] : []);
    let backdrop = null;
    if (r.nextFloat() < F(0.4)) {
      const pr = pairs[r.nextIntUntil(pairs.length)];
      backdrop = pr[0]; family = pr[1];
    }
    const texture = TEXTURES[r.nextIntUntil(TEXTURES.length)];
    // de la generația 4 rama e puțin mai lată, ca ramele tablourilor rare să aibă loc de lemn și de sculptură
    const gen4 = p.gen >= 4;
    const frameW = f(Math.min(w, h) * f(F(gen4 ? 0.030 : 0.022) + f(r.nextFloat() * F(gen4 ? 0.014 : 0.016))));
    const doubleLine = r.nextFloat() < F(0.5);
    const frameColor = blend(blend(pal.background, pal.stem, F(0.25)), BLACK, f(F(0.28) + f(r.nextFloat() * F(0.15))));
    const pl = { r, pal, family, backdrop, texture, frameW, doubleLine, frameColor, volume: false, drawSeed: 0n, pearl: false, relief: false,
      tier: gen4 && p.reveal !== false ? tierOf(p.seed) : 0 };
    if (p.gen >= 3) {
      pl.volume = true;
      pl.drawSeed = r.nextLong();
      pl.pearl = r.nextFloat() < F(0.45);
      const rel = r.nextFloat() < F(0.35);
      pl.relief = rel && !pal.dark;
    }
    return pl;
  }

  /**
   * Raritatea unui tablou: 0 obișnuit, 1 Piesă rară (17%), 2 Piesă de colecție (4,5%), 3 Seva de aur (1%).
   * Ține doar de sămânță, deci călătorește cu tabloul și nu poate fi schimbată; se arată abia la Păstrează.
   */
  function tierOf(seed) {
    const x = new Random(BigInt.asIntN(64, BigInt(seed) ^ 0x52415245n)).nextFloat();
    return x < F(0.01) ? 3 : x < F(0.055) ? 2 : x < F(0.225) ? 1 : 0;
  }

  const matW = (w, h) => f(Math.min(w, h) * F(0.012));
  function innerRect(w, h, pl) {
    const m = f(pl.frameW + matW(w, h));
    return { left: m, top: m, right: f(w - m), bottom: f(h - m) };
  }
  const rw = (a) => f(a.right - a.left), rh = (a) => f(a.bottom - a.top);
  const rcx = (a) => f(f(a.left + a.right) * F(0.5)), rcy = (a) => f(f(a.top + a.bottom) * F(0.5));
  const hypot = (a, b) => f(Math.sqrt(a * a + b * b));   // intrările sunt Float, deci pătratele sunt exacte în double
  const familyK = (family) => (family === "BRANCHES" || family === "CALLIGRAPHY") ? 1 : (family === "CONSTELLATION" || family === "MOSAIC" || family === "WAVES") ? F(0.72) : F(0.9);

  /** Composer.fit: până la generația 1, gestul adus mereu la aceeași mărime, în centru */
  function fit(src, area, family) {
    if (src.length === 0) return [];
    const w = rw(area), h = rh(area);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of src) for (const q of s) { minX = Math.min(minX, q.x); minY = Math.min(minY, q.y); maxX = Math.max(maxX, q.x); maxY = Math.max(maxY, q.y); }
    const bw = Math.max(f(maxX - minX), F(0.02)), bh = Math.max(f(maxY - minY), F(0.02));
    const realW = f(bw * w), realH = f(bh * h);
    const k = familyK(family);
    const targetW = f(f(w * F(0.58)) * k), targetH = f(f(h * F(0.68)) * k);
    const s = Math.min(f(targetW / realW), f(targetH / realH));
    const cx = f(f(f(minX + maxX) / 2) * w), cy = f(f(f(minY + maxY) / 2) * h);
    const acx = rcx(area), acy = rcy(area);
    return src.map((st) => st.map((q) => ({ x: f(acx + f(f(f(q.x * w) - cx) * s)), y: f(acy + f(f(f(q.y * h) - cy) * s)) })));
  }

  /** Composer.layout: de la generația 2, gestul dă mărimea, locul și bogăția */
  function layout(src, area, family, gen) {
    if (gen < 2 || src.length === 0) return { strokes: fit(src, area, family), cx: rcx(area), cy: rcy(area), scale: 1, amount: 1 };
    const w = rw(area), h = rh(area);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let len = 0;
    for (const st of src) {
      for (let i = 0; i < st.length; i++) {
        const q = st[i];
        minX = Math.min(minX, q.x); minY = Math.min(minY, q.y); maxX = Math.max(maxX, q.x); maxY = Math.max(maxY, q.y);
        if (i > 0) len = f(len + hypot(f(f(q.x - st[i - 1].x) * w), f(f(q.y - st[i - 1].y) * h)));
      }
    }
    const bw = Math.max(f(maxX - minX), F(0.02)), bh = Math.max(f(maxY - minY), F(0.02));
    const realW = f(bw * w), realH = f(bh * h);
    const k = familyK(family);
    const full = Math.min(f(f(f(w * F(0.58)) * k) / realW), f(f(f(h * F(0.68)) * k) / realH));
    const sc = Math.min(full, Math.max(F(1.15), f(F(0.35) * full)));
    const part = f(sc / full);
    const acx = rcx(area), acy = rcy(area);
    const gx = f(area.left + f(f(f(minX + maxX) / 2) * w)), gy = f(area.top + f(f(f(minY + maxY) / 2) * h));
    let cx = f(acx + f(f(gx - acx) * F(0.7)));
    let cy = f(acy + f(f(gy - acy) * F(0.7)));
    const halfW = f(f(realW * sc) / 2), halfH = f(f(realH * sc) / 2);
    const mx = f(w * F(0.14)), my = f(h * F(0.11));
    const loX = f(f(area.left + mx) + halfW), hiX = f(f(area.right - mx) - halfW);
    const loY = f(f(area.top + my) + halfH), hiY = f(f(area.bottom - my) - halfH);
    cx = loX > hiX ? acx : coerce(cx, loX, hiX);
    cy = loY > hiY ? acy : coerce(cy, loY, hiY);
    const ox = f(f(f(minX + maxX) / 2) * w), oy = f(f(f(minY + maxY) / 2) * h);
    const strokes = src.map((st) => st.map((q) => ({ x: f(cx + f(f(f(q.x * w) - ox) * sc)), y: f(cy + f(f(f(q.y * h) - oy) * sc)) })));
    const much = coerce(f(len / f(F(1.5) * w)), F(0.12), F(0.999));
    return { strokes, cx, cy, scale: f(Math.sqrt(part)), amount: much };
  }

  /** Din cazul de test sau din codul unui dar: parametrii pe care îi cere compozitorul */
  function paramsFromCase(o) {
    return {
      strokes: o.strokes.map((s) => s.map((q) => ({ x: f(q[0] / 65535), y: f(q[1] / 65535) }))),
      nervous: f(o.nervous / 255), slow: f(o.slow / 255),
      light: o.light === 255 ? -1 : f(o.light / 254), battery: o.battery === 255 ? -1 : f(o.battery / 254),
      seed: BigInt(o.seed), gen: o.gen, signature: o.signature || null,
      tierLabel: o.tierLabel || null, reveal: o.reveal !== false,
      forceStyle: o.forceStyle === undefined ? null : o.forceStyle,      // doar pentru atelierul de probă: felul ales de mână
    };
  }

  /**
   * Trăsăturile unui tablou, înainte de a fi desenat: pentru preferințe (Composer.features, cu indecșii din Taste.kt).
   * 0..4 familiile dintâi, 5 fundal întunecat, 6 cald, 7 cu a doua familie, 8 cu textură, 9 cuburile, 10..14 registrele de culoare.
   */
  const TASTE_FAMILIES = ["BRANCHES", "BUBBLES", "RIBBONS", "CONSTELLATION", "MOSAIC"];
  function features(p) {
    const pl = plan(1000, 1600, p);
    const out = new Array(10 + REGISTERS + 3).fill(0);
    // de la generația 5: un tablou care păstrează desenul nu arată nicio familie; în locul ei se ține minte felul lui (15 desen păstrat, 16 acuarelă, 17 ulei)
    const style = styleOf(p);
    const fi = pl.family === "CUBES" ? 9 : TASTE_FAMILIES.indexOf(pl.family);
    if (style !== TODAY) out[10 + REGISTERS + style - 1] = 1;
    else if (fi >= 0) out[fi] = 1;
    out[10 + Math.max(0, Math.min(REGISTERS - 1, pl.pal.register))] = 1;
    out[5] = style === OIL ? 1 : style === WATERCOLOR ? 0 : pl.pal.dark ? 1 : 0;
    const hue = colorToHSV(pl.pal.background)[0];
    out[6] = f(f(f(Math.cos(f(f(f(hue - 30) * f(Math.PI)) / 180))) + 1) / 2);
    out[7] = style === TODAY && pl.backdrop != null ? 1 : 0;
    out[8] = (style === TODAY || style === FAITHFUL) && pl.texture !== "NONE" ? 1 : 0;
    return out;
  }

  /** Același text ca Composer.planInfo din aplicație, pentru comparația cu tablourile de referință */
  function planInfo(w, h, p) {
    const pl = plan(w, h, p);
    const lay = layout(todayStrokes(p), innerRect(w, h, pl), pl.family, p.gen);
    return { style: STYLE_NAMES[styleOf(p)], family: pl.family, backdrop: pl.backdrop, texture: pl.texture, palette: pl.pal.name, register: pl.pal.register, dark: pl.pal.dark,
      bg: hex(pl.pal.background), stem: hex(pl.pal.stem), ramp: pl.pal.ramp.map(hex).join(","), tip: hex(pl.pal.tip), accents: pl.pal.accents.map(hex).join(","),
      frameW: pl.frameW, double: pl.doubleLine, frame: hex(pl.frameColor), volume: pl.volume, drawSeed: pl.drawSeed.toString(), pearl: pl.pearl, relief: pl.relief,
      cx: lay.cx, cy: lay.cy, scale: lay.scale, amount: lay.amount, tier: pl.tier };
  }


  // ------------------------------------------------------------------ aritmetica pe Float, ca în Kotlin
  // Fiecare operație rotunjește la 32 de biți; add și mul merg de la stânga la dreapta, ca a + b + c și a * b * c.

  const add = (a, b, c) => (c === undefined ? f(f(a) + f(b)) : f(f(f(a) + f(b)) + f(c)));
  const sub = (a, b) => f(f(a) - f(b));
  const div = (a, b) => f(f(a) / f(b));
  const mul = (a, b, c, d) => {
    let x = f(f(a) * f(b));
    if (c !== undefined) { x = f(x * f(c)); if (d !== undefined) x = f(x * f(d)); }
    return x;
  };
  const sin = (x) => f(Math.sin(x)), cos = (x) => f(Math.cos(x)), atan2 = (y, x) => f(Math.atan2(y, x));
  const sqrt = (x) => f(Math.sqrt(x)), ln = (x) => f(Math.log(x));
  const PI = F(3.1416), TAU = F(6.2832), QUARTER = F(1.5708), TWO_PI = F(2 * Math.PI);
  const pt = (x, y) => ({ x, y });

  // ------------------------------------------------------------------ drumul (android.graphics.Path)

  class Path {
    constructor() { this.rewind(); }
    rewind() { this.cmds = []; this.l = Infinity; this.t = Infinity; this.r = -Infinity; this.b = -Infinity; }
    _p(x, y) { if (x < this.l) this.l = x; if (x > this.r) this.r = x; if (y < this.t) this.t = y; if (y > this.b) this.b = y; }
    moveTo(x, y) { this.cmds.push(["M", x, y]); this._p(x, y); }
    lineTo(x, y) { this.cmds.push(["L", x, y]); this._p(x, y); }
    quadTo(cx, cy, x, y) { this.cmds.push(["Q", cx, cy, x, y]); this._p(cx, cy); this._p(x, y); }
    close() { this.cmds.push(["Z"]); }
    /** dreptunghi în sensul acelor de ceas */
    addRect(l, t, r, b) { this.cmds.push(["R", l, t, r, b]); this._p(l, t); this._p(r, b); }
    /** oval în sens invers: împreună cu un dreptunghi, decupează */
    addOvalCCW(l, t, r, b) { this.cmds.push(["O", l, t, r, b]); this._p(l, t); this._p(r, b); }
    addPath(o) { for (const c of o.cmds) this.cmds.push(c); if (o.cmds.length) { this._p(o.l, o.t); this._p(o.r, o.b); } }
    bounds() { return this.cmds.length ? [this.l, this.t, this.r, this.b] : [0, 0, 0, 0]; }
  }

  // ------------------------------------------------------------------ pânzele
  // Compozitorul desenează pe o pânză cu chemările din Android. Trei feluri: una care nu desenează (pentru verificări),
  // una care ține jurnalul chemărilor (ca ReferenceTest din aplicație) și cea adevărată, peste canvas-ul din browser.

  class NullCanvas {
    drawColor() {} drawRect() {} drawCircle() {} drawPath() {} drawOval() {} drawLine() {} drawRoundRect() {} drawText() {}
    save() {} restore() {} translate() {} scale() {} rotate() {} clipRect() {} saveLayerAlpha() {} saveLayerShadow() {}
    offscreen() { return new NullCanvas(); } drawBitmap() {} drawBitmapAt() {} drawNoteLine() {}
    measureText(str, p) { return f(str.length * p.size * (0.5 + (p.letterSpacing || 0))); }
  }

  const n2 = (v) => f(v).toFixed(2);
  class Recorder {
    constructor(inner) { this.inner = inner || new NullCanvas(); this.lines = []; }
    _d(p) { return hex(p.color) + " " + (p.style === "S" ? "S" + n2(p.width) : "F") + (p.shader ? " G" : ""); }
    drawColor(c) { this.lines.push("color " + hex(c)); this.inner.drawColor(c); }
    drawRect(l, t, r, b, p) { this.lines.push(`rect ${n2(l)} ${n2(t)} ${n2(r)} ${n2(b)} ${this._d(p)}`); this.inner.drawRect(l, t, r, b, p); }
    drawCircle(x, y, rad, p) { this.lines.push(`circle ${n2(x)} ${n2(y)} ${n2(rad)} ${this._d(p)}`); this.inner.drawCircle(x, y, rad, p); }
    drawPath(path, p) { const b = path.bounds(); this.lines.push(`path ${n2(b[0])} ${n2(b[1])} ${n2(b[2])} ${n2(b[3])} ${this._d(p)}`); this.inner.drawPath(path, p); }
    drawOval(l, t, r, b, p) { this.lines.push(`oval ${n2(l)} ${n2(t)} ${n2(r)} ${n2(b)} ${this._d(p)}`); this.inner.drawOval(l, t, r, b, p); }
    drawLine(x1, y1, x2, y2, p) { this.lines.push(`line ${n2(x1)} ${n2(y1)} ${n2(x2)} ${n2(y2)} ${this._d(p)}`); this.inner.drawLine(x1, y1, x2, y2, p); }
    drawRoundRect(l, t, r, b, rx, p) { this.lines.push(`rrect ${n2(l)} ${n2(t)} ${n2(r)} ${n2(b)} ${n2(rx)} ${this._d(p)}`); this.inner.drawRoundRect(l, t, r, b, rx, p); }
    drawText(s, x, y, p) { this.lines.push(`text ${n2(x)} ${n2(y)} ${n2(p.size)} ${hex(p.color)}`); this.inner.drawText(s, x, y, p); }
    save() { this.lines.push("save"); this.inner.save(); }
    restore() { this.lines.push("restore"); this.inner.restore(); }
    translate(x, y) { this.lines.push(`translate ${n2(x)} ${n2(y)}`); this.inner.translate(x, y); }
    scale(x, y) { this.lines.push(`scale ${n2(x)} ${n2(y)}`); this.inner.scale(x, y); }
    rotate(d) { this.lines.push(`rotate ${n2(d)}`); this.inner.rotate(d); }
    clipRect(l, t, r, b) { this.lines.push(`clip ${n2(l)} ${n2(t)} ${n2(r)} ${n2(b)}`); this.inner.clipRect(l, t, r, b); }
    saveLayerAlpha(l, t, r, b, a) { this.lines.push("layer " + a); this.inner.saveLayerAlpha(l, t, r, b, a); }
    saveLayerShadow(l, t, r, b, k) { this.lines.push("layer filter"); this.inner.saveLayerShadow(l, t, r, b, k); }
    offscreen(w, h) { return this.inner.offscreen(w, h); }
    measureText(str, p) { return this.inner.measureText(str, p); }
    drawBitmapAt(bmp, x, y) { this.inner.drawBitmapAt(bmp, x, y); }
    drawNoteLine(str, x, y, p) { this.inner.drawNoteLine(str, x, y, p); }
    drawBitmap(bmp, l, t, r, b, a) { this.lines.push(`bitmap ${bmp.w} ${bmp.h} ${a}`); this.inner.drawBitmap(bmp, l, t, r, b, a); }
  }

  const css = (c) => `rgba(${red(c)},${green(c)},${blue(c)},${alphaOf(c) / 255})`;

  /** Pânza adevărată: un context 2D de w x h pixeli. makeCanvas(w, h) dă o pânză nouă (pentru straturi și pentru strălucire). */
  class Canvas2D {
    constructor(ctx, w, h, makeCanvas) {
      this.ctx = ctx; this.w = w; this.h = h; this.make = makeCanvas; this.canvas = ctx.canvas;
      this.stack = []; this.m = [1, 0, 0, 1, 0, 0];
      ctx.lineCap = "round"; ctx.lineJoin = "round";
    }
    _fill(p) {
      const c = this.ctx;
      if (p.shader) {
        const s = p.shader, g = c.createRadialGradient(s.cx, s.cy, 0, s.cx, s.cy, s.r);
        s.colors.forEach((col, i) => g.addColorStop(s.stops[i], css(col)));
        c.fillStyle = g;
      } else c.fillStyle = css(p.color);
    }
    _paint(p) {
      const c = this.ctx;
      if (p.style === "S") { c.strokeStyle = css(p.color); c.lineWidth = p.width; c.stroke(); } else { this._fill(p); c.fill(); }
    }
    drawColor(col) { const c = this.ctx; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = css(col); c.fillRect(0, 0, this.w, this.h); c.restore(); }
    drawRect(l, t, r, b, p) { const c = this.ctx; c.beginPath(); c.rect(l, t, r - l, b - t); this._paint(p); }
    drawCircle(x, y, rad, p) { if (!(rad > 0)) return; const c = this.ctx; c.beginPath(); c.arc(x, y, rad, 0, 2 * Math.PI); this._paint(p); }
    drawOval(l, t, r, b, p) { const c = this.ctx; c.beginPath(); c.ellipse((l + r) / 2, (t + b) / 2, Math.abs(r - l) / 2, Math.abs(b - t) / 2, 0, 0, 2 * Math.PI); this._paint(p); }
    drawLine(x1, y1, x2, y2, p) { const c = this.ctx; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = css(p.color); c.lineWidth = p.width; c.stroke(); }
    drawRoundRect(l, t, r, b, rad, p) {
      const c = this.ctx, k = Math.min(rad, (r - l) / 2, (b - t) / 2);
      c.beginPath(); c.moveTo(l + k, t); c.arcTo(r, t, r, b, k); c.arcTo(r, b, l, b, k); c.arcTo(l, b, l, t, k); c.arcTo(l, t, r, t, k); c.closePath(); this._paint(p);
    }
    drawPath(path, p) {
      const c = this.ctx; c.beginPath();
      for (const q of path.cmds) {
        switch (q[0]) {
          case "M": c.moveTo(q[1], q[2]); break;
          case "L": c.lineTo(q[1], q[2]); break;
          case "Q": c.quadraticCurveTo(q[1], q[2], q[3], q[4]); break;
          case "Z": c.closePath(); break;
          case "R": c.moveTo(q[1], q[2]); c.lineTo(q[3], q[2]); c.lineTo(q[3], q[4]); c.lineTo(q[1], q[4]); c.closePath(); break;
          case "O": { const cx = (q[1] + q[3]) / 2, cy = (q[2] + q[4]) / 2, rx = Math.abs(q[3] - q[1]) / 2, ry = Math.abs(q[4] - q[2]) / 2;
            c.moveTo(cx + rx, cy); c.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI, true); c.closePath(); break; }
        }
      }
      this._paint(p);
    }
    // `lining` = cifre drepte, toate la fel de înalte: Georgia, pe iPhone, le desenează „de text” (2 și 0 mici, 7 coborât),
    // ceea ce nu se potrivește unui an scris singur pe un sigiliu
    _font(p) { this.ctx.font = `${p.italic ? "italic " : ""}${p.bold ? "bold " : ""}${p.size}px ${p.lining ? "" : "Georgia, "}"Times New Roman", Times, serif`; }
    /** Lățimea unui text, cu tot cu spațiul dintre litere (ca Paint.measureText). */
    measureText(str, p) { this._font(p); return f(this.ctx.measureText(str).width + (p.letterSpacing || 0) * p.size * str.length); }
    drawText(s, x, y, p) {
      const c = this.ctx;
      this._font(p);
      c.textBaseline = "alphabetic"; c.fillStyle = css(p.color);
      const ls = (p.letterSpacing || 0) * p.size;
      if (!ls) { c.textAlign = p.align || "left"; c.fillText(s, x, y); return; }
      // litere rare: fiecare literă la locul ei, ca să iasă la fel în orice browser
      const total = this.measureText(s, p);
      let at = p.align === "center" ? x - total / 2 : p.align === "right" ? x - total : x;
      c.textAlign = "left";
      at += ls / 2;
      for (const ch of s) { c.fillText(ch, at, y); at += c.measureText(ch).width + ls; }
    }
    save() { this.ctx.save(); this.stack.push({ m: this.m.slice() }); }
    restore() {
      const top = this.stack.pop();
      if (!top) return;
      if (!top.layer) { this.ctx.restore(); this.m = top.m; return; }
      // stratul se așază peste pânza de dedesubt, cu transparența lui
      const layer = this.ctx;
      if (top.shadow !== undefined) {
        layer.setTransform(1, 0, 0, 1, 0, 0); layer.globalCompositeOperation = "source-in"; layer.fillStyle = "#000"; layer.fillRect(0, 0, this.w, this.h);
      }
      this.ctx = top.ctx; this.m = top.m;
      const c = this.ctx;
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = top.shadow !== undefined ? top.shadow : top.alpha / 255;
      c.drawImage(layer.canvas, 0, 0); c.restore();
    }
    _set() { const m = this.m; this.ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); }
    _mul(a, b, c, d, e, g) {
      const m = this.m;
      this.m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * g + m[4], m[1] * e + m[3] * g + m[5]];
      this._set();
    }
    translate(x, y) { this._mul(1, 0, 0, 1, x, y); }
    scale(x, y) { this._mul(x, 0, 0, y, 0, 0); }
    rotate(deg) { const a = (deg * Math.PI) / 180; this._mul(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0); }
    clipRect(l, t, r, b) { const c = this.ctx; c.beginPath(); c.rect(l, t, r - l, b - t); c.clip(); }
    _layer(extra) {
      const cnv = this.make(this.w, this.h), c = cnv.getContext("2d");
      c.lineCap = "round"; c.lineJoin = "round";
      this.stack.push(Object.assign({ layer: true, ctx: this.ctx, m: this.m.slice() }, extra));
      this.ctx = c; this._set();
    }
    /** Stratul e mereu cât tabloul dinăuntrul ramei, adică exact cât tăietura deja pusă pe pânza de dedesubt. */
    saveLayerAlpha(l, t, r, b, a) { this._layer({ alpha: a }); }
    /** Strat care devine umbră: tot ce se desenează în el ajunge negru, cu transparența înmulțită cu k. */
    saveLayerShadow(l, t, r, b, k) { this._layer({ shadow: k }); }
    offscreen(w, h) { const cnv = this.make(w, h); return new Canvas2D(cnv.getContext("2d"), w, h, this.make); }
    drawBitmapAt(bmp, x, y) { this.ctx.drawImage(bmp.canvas, x, y); }
    drawNoteLine(str, x, y, p) { this.drawText(str, x, y, p); }
    drawBitmap(bmp, l, t, r, b, a) {
      const c = this.ctx; c.save(); c.globalAlpha = a / 255; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
      c.drawImage(bmp.canvas, 0, 0, bmp.w, bmp.h, l, t, r - l, b - t); c.restore();
    }
  }

  // Canvas.rotate și Canvas.scale în jurul unui punct, exact ca în Android: trei mișcări, sau niciuna dacă nu schimbă nimic
  function rotateAt(cv, deg, px, py) { if (deg === 0) return; cv.translate(px, py); cv.rotate(deg); cv.translate(-px, -py); }
  function scaleAt(cv, sx, sy, px, py) { if (sx === 1 && sy === 1) return; cv.translate(px, py); cv.scale(sx, sy); cv.translate(-px, -py); }

  // ------------------------------------------------------------------ compozitorul (Composer.kt)

  const stroke = { style: "S", color: BLACK, width: 0, shader: null };
  const fill = { style: "F", color: BLACK, shader: null };
  const text = { style: "F", color: BLACK, size: 12, italic: true, align: "right" };
  let amount = 1, pearl = false;

  const thin = (n, floor) => (amount >= 1 ? n : trunc(mul(n, add(floor, mul(sub(1, floor), amount)))));
  const sparse = (x, k) => (amount >= 1 ? x : mul(x, add(1, mul(sub(1, amount), k))));

  function length(pts) {
    let l = 0;
    for (let i = 1; i < pts.length; i++) l = add(l, hypot(sub(pts[i].x, pts[i - 1].x), sub(pts[i].y, pts[i - 1].y)));
    return Math.max(l, 1);
  }

  function chaikin(pts) {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      out.push(pt(add(mul(a.x, 0.75), mul(b.x, 0.25)), add(mul(a.y, 0.75), mul(b.y, 0.25))));
      out.push(pt(add(mul(a.x, 0.25), mul(b.x, 0.75)), add(mul(a.y, 0.25), mul(b.y, 0.75))));
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function resample(pts, n) {
    if (pts.length < 2) return pts;
    const total = length(pts);
    const step = div(total, n - 1);
    const out = [pts[0]];
    let acc = 0, i = 1, prev = pts[0];
    while (out.length < n - 1 && i < pts.length) {
      const cur = pts[i];
      const d = hypot(sub(cur.x, prev.x), sub(cur.y, prev.y));
      if (d <= 0) { i++; continue; }
      if (add(acc, d) >= step) {
        const t = div(sub(step, acc), d);
        const np = pt(add(prev.x, mul(sub(cur.x, prev.x), t)), add(prev.y, mul(sub(cur.y, prev.y), t)));
        out.push(np); prev = np; acc = 0;
      } else { acc = add(acc, d); prev = cur; i++; }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function undulate(src0, sinuous, r, dp, nervous) {
    let src = src0;
    // gest agitat: coloana se netezește mai mult, ca zigzagul să nu ajungă în tulpină
    const extra = trunc(mul(nervous, 4));
    for (let k = 0; k < extra; k++) src = chaikin(src);
    if (extra > 0) src = resample(src, 60);

    const amp = mul(sinuous, add(20, mul(r.nextFloat(), 50)), dp);
    const freq = add(0.8, mul(r.nextFloat(), 1.7));
    const phase = mul(r.nextFloat(), TAU);
    const amp2 = mul(amp, add(0.15, mul(r.nextFloat(), 0.3)));
    const freq2 = mul(freq, add(2.3, mul(r.nextFloat(), 1.5)));
    const total = length(src);
    let walked = 0;
    const out = [];
    for (let i = 0; i < src.length; i++) {
      const prev = src[Math.max(0, i - 1)], next = src[Math.min(src.length - 1, i + 1)];
      const tangent = atan2(sub(next.y, prev.y), sub(next.x, prev.x));
      if (i > 0) walked = add(walked, hypot(sub(src[i].x, src[i - 1].x), sub(src[i].y, src[i - 1].y)));
      const t = div(walked, total);
      const env = sin(mul(t, PI));
      const off = mul(add(mul(sin(add(mul(t, freq, TAU), phase)), amp), mul(sin(mul(t, freq2, TAU)), amp2)), env);
      out.push(pt(add(src[i].x, mul(cos(add(tangent, QUARTER)), off)), add(src[i].y, mul(sin(add(tangent, QUARTER)), off))));
    }
    let pts = chaikin(chaikin(out));
    pts = resample(pts, 140);
    return { pts, total: length(pts) };
  }

  /** Composer.ink: cerneala care se citește pe hârtia paletei */
  function ink(pal) {
    const b = pal.background;
    const lum = div(add(mul(0.299, red(b)), mul(0.587, green(b)), mul(0.114, blue(b))), 255);
    return lum > F(0.5) ? blend(pal.stem, BLACK, 0.35) : blend(pal.tip, WHITE, 0.5);
  }

  function frameUnder(cv, w, h, dp, pl, seed) {
    if (pl.tier > 0) { richFrame(cv, w, h, dp, pl, seed); return; }
    const fw = pl.frameW, pal = pl.pal;
    cv.drawColor(pl.frameColor);
    const edge = mul(fw, 0.3);
    fill.color = blend(pl.frameColor, WHITE, 0.16);
    cv.drawRect(0, 0, w, edge, fill);
    cv.drawRect(0, 0, edge, h, fill);
    fill.color = blend(pl.frameColor, BLACK, 0.24);
    cv.drawRect(0, sub(h, edge), w, h, fill);
    cv.drawRect(sub(w, edge), 0, w, h, fill);
    // colțurile tăiate la 45 de grade, ca la o ramă adevărată
    const path = new Path();
    path.moveTo(0, h); path.lineTo(edge, sub(h, edge)); path.lineTo(edge, h); path.close();
    path.moveTo(w, 0); path.lineTo(sub(w, edge), edge); path.lineTo(w, edge); path.close();
    fill.color = blend(pl.frameColor, WHITE, 0.16);
    cv.drawPath(path, fill);
    // muchia dinspre tablou coboară în umbră
    fill.color = blend(pl.frameColor, BLACK, 0.3);
    const lip = mul(fw, 0.12);
    cv.drawRect(sub(fw, lip), sub(fw, lip), add(sub(w, fw), lip), fw, fill);
    cv.drawRect(sub(fw, lip), sub(h, fw), add(sub(w, fw), lip), add(sub(h, fw), lip), fill);
    cv.drawRect(sub(fw, lip), fw, fw, sub(h, fw), fill);
    cv.drawRect(sub(w, fw), fw, add(sub(w, fw), lip), sub(h, fw), fill);
    // filetul
    stroke.color = withAlpha(pal.tip, 0xB0);
    stroke.width = mul(1.2, dp);
    const o = mul(2.5, dp);
    cv.drawRect(sub(sub(fw, lip), o), sub(sub(fw, lip), o), add(add(sub(w, fw), lip), o), add(add(sub(h, fw), lip), o), stroke);
    // passe-partout-ul
    fill.color = pal.dark ? blend(pal.background, WHITE, 0.28) : blend(pal.background, WHITE, 0.55);
    cv.drawRect(fw, fw, sub(w, fw), sub(h, fw), fill);
  }


  // ------------------------------------------------------------------ ramele tablourilor rare

  /**
   * Rama unui tablou rar: aceeași lățime ca rama obișnuită (tabloul dinăuntru nu se mișcă), dar din lemn.
   * 1 Piesă rară: lemn în culorile tabloului, cu fibră. 2 Piesă de colecție: nuc închis, sculptat cu un șir de perle.
   * 3 Seva de aur: lemn aurit, cu perle și rozete în colțuri. Lumina vine din stânga-sus, ca la rama obișnuită.
   * Fibra lemnului are generatorul ei, ca desenul dinăuntru să nu depindă de ramă.
   */
  function richFrame(cv, w, h, dp, pl, seed) {
    const fw = pl.frameW, pal = pl.pal, tier = pl.tier;
    const fr = new Random(BigInt.asIntN(64, BigInt(seed) * 41n + 11n));
    let base;
    if (tier === 3) base = rgb(0xC8, 0xA0, 0x48);
    else if (tier === 2) base = blend(rgb(0x58, 0x36, 0x20), pal.stem, 0.14);
    else base = blend(blend(pal.stem, rgb(0x8E, 0x66, 0x3C), 0.6), BLACK, 0.10);
    const light = tier === 3 ? rgb(0xF6, 0xE4, 0xA4) : blend(base, WHITE, 0.30);
    const dark = tier === 3 ? rgb(0x94, 0x6C, 0x24) : blend(base, BLACK, 0.34);
    const deep = tier === 3 ? rgb(0x58, 0x3E, 0x10) : blend(base, BLACK, 0.62);

    const quad = (col, x1, y1, x2, y2, x3, y3, x4, y4) => {
      const q = new Path();
      q.moveTo(x1, y1); q.lineTo(x2, y2); q.lineTo(x3, y3); q.lineTo(x4, y4); q.close();
      fill.color = col;
      cv.drawPath(q, fill);
    };
    // un inel al ramei, între două adâncimi, cu cele patru laturi tăiate la 45 de grade
    const ring = (a, b, top, left, bottom, right) => {
      quad(top, a, a, sub(w, a), a, sub(w, b), b, b, b);
      quad(left, a, a, b, b, b, sub(h, b), a, sub(h, a));
      quad(bottom, a, sub(h, a), b, sub(h, b), sub(w, b), sub(h, b), sub(w, a), sub(h, a));
      quad(right, sub(w, a), a, sub(w, a), sub(h, a), sub(w, b), sub(h, b), sub(w, b), b);
    };
    const d1 = mul(fw, 0.14), d2 = mul(fw, 0.70), d3 = mul(fw, 0.88);
    cv.drawColor(base);
    // muchia din afară: prinde lumina sus și în stânga
    ring(0, d1, light, blend(base, light, 0.6), dark, blend(base, dark, 0.8));
    // fața ramei
    ring(d1, d2, blend(base, WHITE, 0.10), blend(base, WHITE, 0.04), blend(base, BLACK, 0.12), blend(base, BLACK, 0.16));

    // fibra lemnului: linii fine de-a lungul fiecărei laturi, unele mai închise, altele mai deschise
    const grain = (len, lineAt) => {
      const n = trunc(div(mul(len, tier === 3 ? 4 : 7), fw));
      for (let i = 0; i < n; i++) {
        const t = add(d1, mul(fr.nextFloat(), sub(d2, d1)));
        const u0 = fr.nextFloat();
        const u1 = Math.min(1, add(u0, add(0.12, mul(fr.nextFloat(), 0.5))));
        const darkLine = fr.nextFloat() < F(0.6);
        const a = (tier === 3 ? 0x10 : 0x1C) + fr.nextIntUntil(tier === 3 ? 0x1C : 0x30);
        stroke.color = withAlpha(darkLine ? deep : light, a);
        stroke.width = Math.max(F(0.6), mul(dp, add(0.4, mul(fr.nextFloat(), 0.8))));
        lineAt(t, u0, u1);
      }
    };
    // pe latura de sus și de jos linia merge pe x, între tăieturile colțurilor de la adâncimea ei
    const along = (t, len, u) => add(t, mul(sub(len, mul(2, t)), u));
    grain(w, (t, u0, u1) => cv.drawLine(along(t, w, u0), t, along(t, w, u1), t, stroke));
    grain(w, (t, u0, u1) => cv.drawLine(along(t, w, u0), sub(h, t), along(t, w, u1), sub(h, t), stroke));
    grain(h, (t, u0, u1) => cv.drawLine(t, along(t, h, u0), t, along(t, h, u1), stroke));
    grain(h, (t, u0, u1) => cv.drawLine(sub(w, t), along(t, h, u0), sub(w, t), along(t, h, u1), stroke));

    // șanțul sculptat spre tablou: coboară, deci sus și în stânga e în umbră, jos și în dreapta prinde lumina
    ring(d2, d3, dark, blend(base, dark, 0.8), blend(base, light, 0.55), blend(base, light, 0.35));
    // buza dinspre tablou
    ring(d3, fw, deep, blend(dark, deep, 0.6), blend(base, BLACK, 0.2), blend(base, BLACK, 0.3));

    // tăieturile din colțuri
    stroke.color = withAlpha(deep, 0x78);
    stroke.width = Math.max(1, mul(dp, 0.8));
    cv.drawLine(0, 0, fw, fw, stroke);
    cv.drawLine(w, 0, sub(w, fw), fw, stroke);
    cv.drawLine(0, h, fw, sub(h, fw), stroke);
    cv.drawLine(w, h, sub(w, fw), sub(h, fw), stroke);

    // filetul dintre muchie și față
    stroke.color = tier === 3 ? withAlpha(light, 0xD0) : withAlpha(pal.tip, 0x90);
    stroke.width = Math.max(1, mul(dp, 0.9));
    cv.drawRect(d1, d1, sub(w, d1), sub(h, d1), stroke);

    if (tier >= 2) {
      // șirul de perle sculptate, în șanț
      const depth = div(add(d2, d3), 2);
      const rb = mul(fw, 0.068);
      const pearlCol = tier === 3 ? light : blend(base, WHITE, 0.42);
      const bead = (x, y) => {
        fill.color = withAlpha(deep, 0x80);
        cv.drawCircle(add(x, mul(rb, 0.3)), add(y, mul(rb, 0.35)), rb, fill);
        fill.color = pearlCol;
        cv.drawCircle(x, y, rb, fill);
        fill.color = withAlpha(WHITE, 0xA0);
        cv.drawCircle(sub(x, mul(rb, 0.3)), sub(y, mul(rb, 0.3)), mul(rb, 0.36), fill);
      };
      const row = (len, at) => {
        const span = sub(len, mul(2, depth));
        const n = Math.max(1, trunc(div(span, mul(rb, 3.1))));
        for (let i = 1; i < n; i++) at(add(depth, mul(span, div(i, n))));
      };
      row(w, (x) => bead(x, depth));
      row(w, (x) => bead(x, sub(h, depth)));
      row(h, (y) => bead(depth, y));
      row(h, (y) => bead(sub(w, depth), y));
    }
    if (tier === 3) {
      // rozetele din colțuri
      const c0 = mul(fw, 0.44), rr = mul(fw, 0.30);
      const rosette = (x, y) => {
        fill.color = withAlpha(deep, 0x90);
        cv.drawCircle(add(x, mul(rr, 0.14)), add(y, mul(rr, 0.16)), rr, fill);
        fill.color = light;
        cv.drawCircle(x, y, rr, fill);
        stroke.color = dark; stroke.width = Math.max(1, mul(rr, 0.16));
        cv.drawCircle(x, y, mul(rr, 0.62), stroke);
        fill.color = deep;
        cv.drawCircle(x, y, mul(rr, 0.2), fill);
        fill.color = withAlpha(WHITE, 0xB0);
        cv.drawCircle(sub(x, mul(rr, 0.4)), sub(y, mul(rr, 0.42)), mul(rr, 0.16), fill);
      };
      rosette(c0, c0); rosette(sub(w, c0), c0); rosette(c0, sub(h, c0)); rosette(sub(w, c0), sub(h, c0));
    }
    // passe-partout-ul, ca la rama obișnuită
    fill.color = pal.dark ? blend(pal.background, WHITE, 0.28) : blend(pal.background, WHITE, 0.55);
    cv.drawRect(fw, fw, sub(w, fw), sub(h, fw), fill);
  }

  /** Semnul rarității, în colțul din stânga jos, oglinda semnăturii: frunză, floare sau picătură de aur, cu numele treptei. */
  function rarityMark(cv, inner, m, pal, tier, label) {
    const inkColor = ink(pal);
    const s = mul(m, 0.036);
    const x = add(inner.left, mul(m, 0.05)), base = sub(inner.bottom, mul(m, 0.05));
    const cx = add(x, mul(s, 0.5)), cy = sub(base, mul(s, 0.3));
    const q = new Path();
    if (tier === 1) {
      // frunza
      q.moveTo(sub(cx, mul(s, 0.5)), add(cy, mul(s, 0.4)));
      q.quadTo(sub(cx, mul(s, 0.35)), sub(cy, mul(s, 0.6)), add(cx, mul(s, 0.5)), sub(cy, mul(s, 0.45)));
      q.quadTo(add(cx, mul(s, 0.4)), add(cy, mul(s, 0.5)), sub(cx, mul(s, 0.5)), add(cy, mul(s, 0.4)));
      q.close();
      fill.color = withAlpha(inkColor, 0xD8);
      cv.drawPath(q, fill);
      stroke.color = pal.background; stroke.width = Math.max(F(0.8), mul(s, 0.06));
      cv.drawLine(sub(cx, mul(s, 0.42)), add(cy, mul(s, 0.33)), add(cx, mul(s, 0.3)), sub(cy, mul(s, 0.28)), stroke);
    } else if (tier === 2) {
      // floarea: cinci petale în jurul unui miez
      fill.color = withAlpha(inkColor, 0xD8);
      for (let k = 0; k < 5; k++) {
        const a = sub(mul(k, 1.2566), QUARTER);
        cv.drawCircle(add(cx, mul(cos(a), s, 0.3)), add(cy, mul(sin(a), s, 0.3)), mul(s, 0.23), fill);
      }
      fill.color = pal.background;
      cv.drawCircle(cx, cy, mul(s, 0.15), fill);
    } else {
      // picătura de aur
      q.moveTo(cx, sub(cy, mul(s, 0.68)));
      q.quadTo(add(cx, mul(s, 0.1)), sub(cy, mul(s, 0.2)), add(cx, mul(s, 0.34)), add(cy, mul(s, 0.14)));
      q.lineTo(sub(cx, mul(s, 0.34)), add(cy, mul(s, 0.14)));
      q.quadTo(sub(cx, mul(s, 0.1)), sub(cy, mul(s, 0.2)), cx, sub(cy, mul(s, 0.68)));
      q.close();
      const gold = rgb(0xD4, 0xA9, 0x3C);
      fill.color = gold;
      cv.drawPath(q, fill);
      cv.drawCircle(cx, add(cy, mul(s, 0.16)), mul(s, 0.345), fill);
      stroke.color = withAlpha(rgb(0x6A, 0x4A, 0x10), 0xB0); stroke.width = Math.max(F(0.7), mul(s, 0.05));
      cv.drawCircle(cx, add(cy, mul(s, 0.16)), mul(s, 0.345), stroke);
      fill.color = gold;
      cv.drawCircle(cx, add(cy, mul(s, 0.14)), mul(s, 0.31), fill);
      fill.color = withAlpha(rgb(0xFF, 0xF4, 0xC8), 0xE0);
      cv.drawCircle(sub(cx, mul(s, 0.12)), add(cy, mul(s, 0.04)), mul(s, 0.09), fill);
    }
    if (label) {
      const t = { style: "F", italic: true, align: "left", size: mul(m, 0.026), color: withAlpha(inkColor, 0xD0) };
      cv.drawText(label, add(x, mul(s, 1.35)), base, t);
    }
  }

  function frameOver(cv, inner, dp, pal, doubleLine) {
    stroke.color = ((pal.dark ? 0x50 : 0x30) << 24) | 0;
    stroke.width = mul(1, dp);
    cv.drawRect(inner.left, inner.top, inner.right, inner.bottom, stroke);
    if (doubleLine) {
      stroke.color = withAlpha(pal.tip, 0x60);
      stroke.width = mul(0.7, dp);
      const d = mul(dp, 4);
      cv.drawRect(add(inner.left, d), add(inner.top, d), sub(inner.right, d), sub(inner.bottom, d), stroke);
    }
  }

  function background(cv, area, dp, r, pal, texture) {
    fill.color = pal.background;
    cv.drawRect(area.left, area.top, area.right, area.bottom, fill);
    const fw = rw(area), fh = rh(area), ox = area.left, oy = area.top;
    const tint = (a) => withAlpha(pal.dark ? WHITE : BLACK, a);
    if (texture === "GRAIN") {
      fill.color = tint(pal.dark ? 12 : 14);
      const n = trunc(div(mul(fw, fh), 700));
      for (let i = 0; i < n; i++) {
        const x = add(ox, mul(r.nextFloat(), fw)), y = add(oy, mul(r.nextFloat(), fh));
        cv.drawCircle(x, y, add(mul(0.5, dp), mul(r.nextFloat(), 0.9, dp)), fill);
      }
    } else if (texture === "HALOS") {
      const n = 3 + r.nextIntUntil(4);
      for (let i = 0; i < n; i++) {
        if (r.nextFloat() < F(0.4)) { const col = pal.accents[r.nextIntUntil(pal.accents.length)]; fill.color = withAlpha(col, 10 + r.nextIntUntil(10)); }
        else fill.color = tint(7 + r.nextIntUntil(9));
        const x = add(ox, mul(r.nextFloat(), fw)), y = add(oy, mul(r.nextFloat(), fh));
        cv.drawCircle(x, y, mul(add(70, mul(r.nextFloat(), 170)), dp), fill);
      }
    } else if (texture === "VIGNETTE") {
      for (let i = 0; i < 6; i++) {
        fill.color = tint(4);
        const inset = mul(i, 26, dp);
        const path = new Path();
        path.addRect(area.left, area.top, area.right, area.bottom);
        path.addOvalCCW(add(sub(ox, mul(fw, 0.3)), inset), add(sub(oy, mul(fh, 0.3)), inset), sub(add(ox, mul(fw, 1.3)), inset), sub(add(oy, mul(fh, 1.3)), inset));
        cv.drawPath(path, fill);
      }
    }
  }

  /** O curbă netedă prin puncte: segmente pătratice cu control în punct și capăt la mijlocul dintre puncte. */
  function smoothPath(pts) {
    const path = new Path();
    if (pts.length === 0) return path;
    path.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      path.quadTo(pts[i].x, pts[i].y, div(add(pts[i].x, pts[i + 1].x), 2), div(add(pts[i].y, pts[i + 1].y), 2));
    }
    if (pts.length > 1) path.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    return path;
  }

  /** Tulpina caligrafică: o formă plină de-a lungul coloanei, care se subțiază spre capăt. */
  function stem(cv, spine, w0, taperEnd, color, r) {
    const pts = spine.pts;
    if (pts.length < 3) return;
    const left = [], right = [];
    let walked = 0;
    const belly = add(0.1, mul(r.nextFloat(), 0.3));
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
      const tangent = atan2(sub(next.y, prev.y), sub(next.x, prev.x));
      const nx = cos(add(tangent, QUARTER)), ny = sin(add(tangent, QUARTER));
      if (i > 0) walked = add(walked, hypot(sub(pts[i].x, pts[i - 1].x), sub(pts[i].y, pts[i - 1].y)));
      const t = div(walked, spine.total);
      const half = Math.max(F(0.6), div(mul(w0, sub(1, mul(sub(1, taperEnd), t)), add(1, mul(belly, sin(mul(t, PI))))), 2));
      left.push(pt(add(pts[i].x, mul(nx, half)), add(pts[i].y, mul(ny, half))));
      right.push(pt(sub(pts[i].x, mul(nx, half)), sub(pts[i].y, mul(ny, half))));
    }
    const path = new Path();
    path.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < left.length; i++) path.lineTo(left[i].x, left[i].y);
    for (let i = right.length - 1; i >= 0; i--) path.lineTo(right[i].x, right[i].y);
    path.close();
    fill.color = color;
    cv.drawPath(path, fill);
    cv.drawCircle(pts[0].x, pts[0].y, Math.max(F(0.6), div(w0, 2)), fill);
    cv.drawCircle(pts[pts.length - 1].x, pts[pts.length - 1].y, Math.max(F(0.6), div(mul(w0, taperEnd), 2)), fill);
  }

  /** Curbura locală a coloanei la indexul i: pozitivă la stânga, negativă la dreapta. */
  function curvature(pts, i) {
    const a = pts[Math.max(0, i - 4)], b = pts[i], c2 = pts[Math.min(pts.length - 1, i + 4)];
    const a1 = atan2(sub(b.y, a.y), sub(b.x, a.x)), a2 = atan2(sub(c2.y, b.y), sub(c2.x, b.x));
    let d = sub(a2, a1);
    while (d > Math.PI) d = sub(d, TWO_PI);
    while (d < -Math.PI) d = add(d, TWO_PI);
    return d;
  }

  // ---------------------------------------------------------------- familia: ramuri

  const TIPS = ["CIRCLE", "RING", "DIAMOND", "CLUSTER", "LEAF", "NONE"];

  function branches(cv, dp, r, pal, spines, g) {
    const many = div(1, sqrt(spines.length));
    const stemW = mul(add(4, mul(r.nextFloat(), 9)), dp, add(0.7, mul(0.3, many)), sub(1, mul(0.55, g.nervous)));
    const taperEnd = add(0.08, mul(r.nextFloat(), 0.4));
    const branchEvery = sparse(mul(add(14, mul(r.nextFloat(), 26)), dp), 0.8);
    const branchLen = mul(add(30, mul(r.nextFloat(), 75)), dp, many);
    const branchW = mul(add(1, mul(r.nextFloat(), 2.6)), dp);
    const d0 = 3 + r.nextIntUntil(3);
    const depth = amount < F(0.2) ? Math.max(2, d0 - 2) : amount < F(0.45) ? Math.max(2, d0 - 1) : d0;
    const spread = add(0.25, mul(r.nextFloat(), 0.45));
    const bend = mul(sub(mul(r.nextFloat(), 2), 1), 0.5);
    const fern = r.nextFloat() < 0.5;
    const tip = TIPS[r.nextIntUntil(TIPS.length)];
    const tipSize = mul(add(1.4, mul(r.nextFloat(), 2.6)), dp);
    const glowRoll = r.nextFloat() < 0.5;
    const glow = glowRoll && depth <= 4;
    const multicolor = r.nextFloat() < 0.5;
    const jitter = add(0.08, mul(g.nervous, 0.5));
    const lenK = add(0.7, mul(g.slow, 0.6));
    const o = { cv, jitter, spread, bend, pal, tip, tipSize, glow, r };

    for (const spine of spines) {
      const pts = spine.pts;
      let acc = 0, side = r.nextBoolean() ? 1 : -1, walked = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const d = hypot(sub(b.x, a.x), sub(b.y, a.y));
        acc = add(acc, d); walked = add(walked, d);
        if (acc >= branchEvery) {
          acc = 0;
          const t = div(walked, spine.total);
          const tangent = atan2(sub(b.y, a.y), sub(b.x, a.x));
          const k = fern ? sub(1.1, mul(0.8, t)) : add(0.75, mul(r.nextFloat(), 0.5));
          const len = mul(branchLen, lenK, k);
          const colorBase = multicolor ? r.nextIntUntil(pal.accents.length) : -1;
          // unde coloana se curbează, ramurile cresc spre exteriorul curbei, nu înăuntrul ei
          const curve = curvature(pts, i);
          if (Math.abs(curve) > F(0.08)) side = curve > 0 ? -1 : 1;
          const ang = add(tangent, mul(side, add(0.9, mul(r.nextFloat(), 0.6))));
          branch(o, b.x, b.y, ang, len, branchW, depth, 0, colorBase);
          if (r.nextFloat() < (amount >= 1 ? F(0.35) : mul(0.35, amount))) {
            const ang2 = sub(tangent, mul(side, add(0.9, mul(r.nextFloat(), 0.6))));
            branch(o, b.x, b.y, ang2, mul(len, 0.7), mul(branchW, 0.8), depth - 1, 1, colorBase);
          }
          side = -side;
        }
      }
    }
    for (const spine of spines) stem(cv, spine, stemW, taperEnd, pal.stem, r);
  }

  function branch(o, x, y, angle, len, width, depth, ci, colorBase) {
    if (depth <= 0 || len < 3) return;
    const r = o.r, pal = o.pal, cv = o.cv;
    const a0 = add(angle, mul(sub(mul(r.nextFloat(), 2), 1), o.jitter));
    const a1 = add(a0, mul(o.bend, 0.6));
    const mx = add(x, mul(cos(a0), len, 0.5)), my = add(y, mul(sin(a0), len, 0.5));
    const x2 = add(mx, mul(cos(a1), len, 0.5)), y2 = add(my, mul(sin(a1), len, 0.5));
    const path = new Path();
    path.moveTo(x, y);
    path.quadTo(mx, my, x2, y2);
    stroke.color = colorBase >= 0 ? pal.accents[(colorBase + ci) % pal.accents.length] : pal.ramp[Math.min(ci, pal.ramp.length - 1)];
    stroke.width = Math.max(1, width);
    cv.drawPath(path, stroke);
    if (depth === 1) {
      const tipColor = colorBase >= 0 ? pal.accents[(colorBase + 3) % pal.accents.length] : pal.tip;
      drawTip(cv, x2, y2, a1, o.tip, o.tipSize, o.glow, tipColor, r);
      return;
    }
    const n = r.nextFloat() < F(0.7) ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const s = mul(add(mul(o.spread, 0.6), mul(r.nextFloat(), o.spread)), i % 2 === 0 ? -1 : 1);
      const nextLen = mul(len, add(0.6, mul(r.nextFloat(), 0.18)));
      branch(o, x2, y2, add(a1, s), nextLen, mul(width, 0.7), depth - 1, ci + 1, colorBase);
    }
  }

  function drawTip(cv, x, y, a, tip, size, glow, color, r) {
    const rad = mul(size, add(0.7, mul(r.nextFloat(), 0.6)));
    if (glow && tip !== "NONE") {
      fill.color = withAlpha(color, 0x30);
      cv.drawCircle(x, y, mul(rad, 2.8), fill);
    }
    switch (tip) {
      case "CIRCLE": fill.color = color; cv.drawCircle(x, y, rad, fill); break;
      case "RING": stroke.color = color; stroke.width = Math.max(1, mul(rad, 0.35)); cv.drawCircle(x, y, mul(rad, 1.2), stroke); break;
      case "DIAMOND": {
        fill.color = color;
        const p = new Path();
        p.moveTo(add(x, mul(cos(a), rad, 1.7)), add(y, mul(sin(a), rad, 1.7)));
        p.lineTo(add(x, mul(cos(add(a, QUARTER)), rad)), add(y, mul(sin(add(a, QUARTER)), rad)));
        p.lineTo(sub(x, mul(cos(a), rad, 1.7)), sub(y, mul(sin(a), rad, 1.7)));
        p.lineTo(sub(x, mul(cos(add(a, QUARTER)), rad)), sub(y, mul(sin(add(a, QUARTER)), rad)));
        p.close();
        cv.drawPath(p, fill);
        break;
      }
      case "CLUSTER": {
        fill.color = color;
        const n = 3 + r.nextIntUntil(3);
        for (let i = 0; i < n; i++) {
          const ang = mul(r.nextFloat(), TAU);
          const dist = mul(r.nextFloat(), rad, 1.8);
          cv.drawCircle(add(x, mul(cos(ang), dist)), add(y, mul(sin(ang), dist)), mul(rad, 0.45), fill);
        }
        break;
      }
      case "LEAF":
        fill.color = color;
        cv.save();
        rotateAt(cv, f(a * 57.29577951308232), x, y);
        cv.drawOval(sub(x, mul(rad, 0.4)), sub(y, mul(rad, 0.9)), add(x, mul(rad, 2.6)), add(y, mul(rad, 0.9)), fill);
        cv.restore();
        break;
      default:
    }
  }

  // ---------------------------------------------------------------- familia: bule

  function bubbles(cv, dp, r, pal, spines, g, echo) {
    const many = div(1, sqrt(spines.length));
    const every = sparse(mul(add(6, mul(r.nextFloat(), 10)), dp), 1.5);   // gest puțin: bule mai rare
    const maxR = mul(add(22, mul(r.nextFloat(), 50)), dp, add(0.8, mul(g.slow, 0.5)), add(0.6, mul(0.4, many)));
    const spreadK = add(0.4, mul(r.nextFloat(), 1.2), g.nervous);
    const alphaBase = 0x50 + r.nextIntUntil(0x60);
    const outline = r.nextFloat() < F(0.4);
    const satellites = r.nextFloat() < F(0.7);
    const fruit = r.nextFloat() < F(0.35);  // câteva bule pline, opace, ca niște fructe
    const threadRoll = r.nextFloat() < F(0.6);
    const thread = threadRoll && !echo;
    const nAcc = pal.accents.length;
    for (const spine of spines) {
      if (thread) stem(cv, spine, mul(2, dp), 0.5, withAlpha(pal.stem, 0x90), r);
      const pts = spine.pts;
      let acc = 0, walked = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const d = hypot(sub(b.x, a.x), sub(b.y, a.y));
        acc = add(acc, d); walked = add(walked, d);
        if (acc < every) continue;
        acc = 0;
        const t = div(walked, spine.total);
        const envelope = Math.max(sin(mul(t, PI)), F(0.15));
        const tangent = atan2(sub(b.y, a.y), sub(b.x, a.x));
        const normal = add(tangent, QUARTER);
        const off = mul(sub(mul(r.nextFloat(), 2), 1), maxR, spreadK);
        const cx = add(b.x, mul(cos(normal), off)), cy = add(b.y, mul(sin(normal), off));
        const rad = mul(maxR, envelope, add(0.3, mul(r.nextFloat(), 0.8)));
        const color = pal.accents[r.nextIntUntil(nAcc)];
        const solid = fruit && r.nextFloat() < 0.25;
        if (pearl && !echo) {
          // perla: lumină din stânga-sus, umbră spre dreapta-jos, un punct de strălucire
          const al = solid ? 0xFF : Math.max(alphaBase, 0xB8);
          fill.shader = { cx: sub(cx, mul(rad, 0.35)), cy: sub(cy, mul(rad, 0.38)), r: mul(rad, 1.35),
            colors: [withAlpha(blend(color, WHITE, 0.6), al), withAlpha(color, al), withAlpha(blend(color, BLACK, 0.42), al)], stops: [0, 0.55, 1] };
          fill.color = WHITE;
          cv.drawCircle(cx, cy, rad, fill);
          fill.shader = null;
          fill.color = withAlpha(WHITE, 0xB0);
          cv.drawCircle(sub(cx, mul(rad, 0.36)), sub(cy, mul(rad, 0.4)), mul(rad, 0.13), fill);
        } else {
          fill.color = withAlpha(color, solid ? 0xF0 : alphaBase);
          cv.drawCircle(cx, cy, rad, fill);
          if (outline) {
            stroke.color = withAlpha(color, 0xC0); stroke.width = mul(1.2, dp);
            cv.drawCircle(cx, cy, rad, stroke);
          }
          fill.color = withAlpha(pal.dark ? WHITE : pal.tip, 0x70);
          cv.drawCircle(sub(cx, mul(rad, 0.3)), sub(cy, mul(rad, 0.3)), mul(rad, 0.18), fill);
        }
        if (satellites) {
          const n = 2 + r.nextIntUntil(4);
          for (let s = 0; s < n; s++) {
            const ang = mul(r.nextFloat(), TAU);
            const dist = mul(rad, add(1.1, mul(r.nextFloat(), 1.2)));
            fill.color = withAlpha(pal.accents[r.nextIntUntil(nAcc)], alphaBase);
            cv.drawCircle(add(cx, mul(cos(ang), dist)), add(cy, mul(sin(ang), dist)), mul(rad, add(0.08, mul(r.nextFloat(), 0.2))), fill);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- familia: cuburi

  function cubes(cv, dp, r, pal, spines, g, echo) {
    const many = div(1, sqrt(spines.length));
    const every = sparse(mul(add(9, mul(r.nextFloat(), 10)), dp), 1.2);
    const maxS = mul(add(10, mul(r.nextFloat(), 16)), dp, add(0.8, mul(g.slow, 0.4)), add(0.6, mul(0.4, many)));
    const spreadK = add(0.5, mul(r.nextFloat(), 1.1), mul(g.nervous, 0.8));
    const stackP = add(0.25, mul(r.nextFloat(), 0.4));
    const tumble = r.nextFloat() < F(0.3);
    const outline = r.nextFloat() < F(0.35);
    const threadRoll = r.nextFloat() < F(0.6);
    const thread = threadRoll && !echo;
    const crumbs = r.nextFloat() < F(0.6);
    const nAcc = pal.accents.length;
    // fiecare cub: x, y de sortare, y de desen, latură, indexul culorii, înclinare
    const list = [];
    for (const spine of spines) {
      if (thread) stem(cv, spine, mul(2, dp), 0.5, withAlpha(pal.stem, 0x90), r);
      const pts = spine.pts;
      let acc = 0, walked = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const d = hypot(sub(b.x, a.x), sub(b.y, a.y));
        acc = add(acc, d); walked = add(walked, d);
        if (acc < every) continue;
        acc = 0;
        const t = div(walked, spine.total);
        const envelope = Math.max(sin(mul(t, PI)), F(0.25));
        const normal = add(atan2(sub(b.y, a.y), sub(b.x, a.x)), QUARTER);
        const side = mul(maxS, envelope, add(0.45, mul(r.nextFloat(), 0.75)));
        const off = mul(sub(mul(r.nextFloat(), 2), 1), side, spreadK);
        const cx = add(b.x, mul(cos(normal), off)), cy = add(b.y, mul(sin(normal), off));
        const color = r.nextIntUntil(nAcc);
        const l1 = r.nextFloat() < stackP ? 1 : 0;
        const l2 = r.nextFloat() < mul(stackP, 0.4) ? 1 : 0;
        const levels = 1 + l1 + l2;
        const tilt = tumble ? mul(sub(mul(r.nextFloat(), 2), 1), 26) : 0;
        for (let level = 0; level < levels; level++) list.push([cx, cy, sub(cy, mul(level, side)), side, color, tilt]);
        if (crumbs && r.nextFloat() < F(0.22)) {
          // o fărâmă: un cub mic, desprins
          const ang = mul(r.nextFloat(), TAU), dist = mul(side, add(1.6, mul(r.nextFloat(), 1.6)));
          const sx = add(cx, mul(cos(ang), dist)), sy = add(cy, mul(sin(ang), dist));
          const small = mul(side, add(0.22, mul(r.nextFloat(), 0.2)));
          list.push([sx, sy, sy, small, r.nextIntUntil(nAcc), tilt]);
        }
      }
    }
    // cele de jos acoperă pe cele de sus; la egalitate rămâne ordinea în care au apărut
    const order = list.map((c2, i) => i).sort((i, j) => (list[i][1] - list[j][1]) || (i - j));
    for (const i of order) { const c2 = list[i]; cube(cv, c2[0], c2[2], c2[3], pal.accents[c2[4]], c2[5], outline, dp, pal.dark); }
  }

  function cube(cv, cx, cy, s, color, tilt, outline, dp, dark) {
    const k = mul(0.866, s), hs = div(s, 2);
    if (tilt !== 0) { cv.save(); rotateAt(cv, tilt, cx, cy); }
    const face = (col, x1, y1, x2, y2, x3, y3, x4, y4) => {
      const p = new Path();
      p.moveTo(x1, y1); p.lineTo(x2, y2); p.lineTo(x3, y3); p.lineTo(x4, y4); p.close();
      fill.color = col;
      cv.drawPath(p, fill);
      if (outline) { stroke.color = withAlpha(blend(color, BLACK, 0.55), 0xA0); stroke.width = mul(0.7, dp); cv.drawPath(p, stroke); }
    };
    const solid = (color | (0xFF << 24)) | 0;
    face(blend(solid, WHITE, dark ? 0.25 : 0.32), cx, sub(cy, s), add(cx, k), sub(cy, hs), cx, cy, sub(cx, k), sub(cy, hs));
    face(solid, sub(cx, k), sub(cy, hs), cx, cy, cx, add(cy, s), sub(cx, k), add(cy, hs));
    face(blend(solid, BLACK, 0.34), cx, cy, add(cx, k), sub(cy, hs), add(cx, k), add(cy, hs), cx, add(cy, s));
    if (tilt !== 0) cv.restore();
  }

  // ---------------------------------------------------------------- familia: panglici

  function ribbons(cv, dp, r, pal, spines, g) {
    const many = div(1, sqrt(spines.length));
    const n = Math.max(2, thin(4 + r.nextIntUntil(5), 0.4));
    const widthMax = mul(add(50, mul(r.nextFloat(), 90)), dp, add(0.6, mul(0.4, many)));
    const weave = mul(add(0.4, mul(r.nextFloat(), 0.9)), sub(1.2, mul(g.nervous, 0.8)));
    const alphaBase = 0x40 + r.nextIntUntil(0x30);
    for (const spine of spines) {
      const pts = spine.pts;
      for (let k = 0; k < n; k++) {
        const phase = mul(r.nextFloat(), TAU);
        const freq = mul(add(0.6, mul(r.nextFloat(), 1.6)), weave);
        // amplitudini foarte diferite între fire, ca să se despartă și să se încalece
        const amp = mul(widthMax, add(0.15, mul(div(k, n), 0.85)), add(0.7, mul(r.nextFloat(), 0.6)));
        const band = mul(add(4, mul(r.nextFloat(), 12)), dp);
        const color = pal.accents[k % pal.accents.length];
        const left = [], right = [];
        let walked = 0;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          walked = add(walked, hypot(sub(b.x, a.x), sub(b.y, a.y)));
          const t = div(walked, spine.total);
          const tangent = atan2(sub(b.y, a.y), sub(b.x, a.x));
          const nx = cos(add(tangent, QUARTER)), ny = sin(add(tangent, QUARTER));
          const env = sin(mul(t, PI));
          const wavePos = add(mul(t, freq, TAU), phase);
          const off = mul(sin(wavePos), amp, env);
          // fâșia se lățește și se îngustează pe parcurs, ca o panglică răsucită
          const half = div(mul(band, add(0.25, mul(0.75, Math.abs(cos(wavePos))))), 2);
          const cx = add(b.x, mul(nx, off)), cy = add(b.y, mul(ny, off));
          left.push(pt(add(cx, mul(nx, half)), add(cy, mul(ny, half))));
          right.push(pt(sub(cx, mul(nx, half)), sub(cy, mul(ny, half))));
        }
        if (left.length < 2) continue;
        const path = smoothPath(left);
        const back = smoothPath(right.slice().reverse());
        path.lineTo(right[right.length - 1].x, right[right.length - 1].y);
        path.addPath(back);
        path.close();
        fill.color = withAlpha(color, alphaBase);
        cv.drawPath(path, fill);
      }
      stem(cv, spine, mul(1.2, dp), 1, withAlpha(pal.tip, 0x90), r);
    }
  }

  // ---------------------------------------------------------------- familia: constelație

  /** Un punct împrăștiat în jurul gestului, cu distanța trasă dintr-un clopot. */
  function scatter(r, all, spreadPx) {
    const base = all[r.nextIntUntil(all.length)];
    const u1 = Math.max(r.nextFloat(), F(1e-4)), u2 = r.nextFloat();
    const gauss = mul(sqrt(mul(-2, ln(u1))), cos(mul(TAU, u2)));
    const ang = mul(r.nextFloat(), TAU);
    const dist = mul(Math.abs(gauss), spreadPx);
    return pt(add(base.x, mul(cos(ang), dist)), add(base.y, mul(sin(ang), dist)));
  }

  function constellation(cv, dp, r, pal, spines, g) {
    const many = div(1, sqrt(spines.length));
    const count = Math.max(8, thin((40 + r.nextIntUntil(80)) * Math.min(spines.length, 3), 0.2));
    const spreadPx = mul(add(24, mul(r.nextFloat(), 50)), dp, add(0.7, g.nervous), add(0.6, mul(0.4, many)));
    const linkDist = mul(add(40, mul(r.nextFloat(), 60)), dp);
    const all = [];
    for (const s of spines) for (const q of s.pts) all.push(q);
    const nodes = [], colors = [], sizes = [];
    for (let k = 0; k < count; k++) {
      nodes.push(scatter(r, all, spreadPx));
      colors.push(pal.accents[r.nextIntUntil(pal.accents.length)]);
      sizes.push(mul(add(1.2, mul(r.nextFloat(), 3.5)), dp));
    }
    stroke.width = mul(0.8, dp);
    const linkColor = pal.ramp[pal.ramp.length - 1];
    for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
      const d = hypot(sub(nodes[i].x, nodes[j].x), sub(nodes[i].y, nodes[j].y));
      if (d < linkDist) {
        const a = coerce(trunc(mul(0x90, sub(1, div(d, linkDist)))), 0x18, 0x90);
        stroke.color = withAlpha(linkColor, a);
        cv.drawLine(nodes[i].x, nodes[i].y, nodes[j].x, nodes[j].y, stroke);
      }
    }
    for (const spine of spines) stem(cv, spine, mul(2.5, dp), 0.6, withAlpha(pal.stem, 0xA0), r);
    const rings = r.nextFloat() < F(0.4);
    const big = mul(3.6, dp);
    for (let i = 0; i < count; i++) {
      const q = nodes[i], s = sizes[i];
      fill.color = withAlpha(colors[i], 0x40);
      cv.drawCircle(q.x, q.y, mul(s, 2.6), fill);
      fill.color = colors[i];
      cv.drawCircle(q.x, q.y, s, fill);
      if (rings && s > big) {
        stroke.color = withAlpha(colors[i], 0x90); stroke.width = mul(0.8, dp);
        cv.save(); rotateAt(cv, sub(mul(r.nextFloat(), 60), 30), q.x, q.y);
        cv.drawOval(sub(q.x, mul(s, 2.2)), sub(q.y, mul(s, 0.7)), add(q.x, mul(s, 2.2)), add(q.y, mul(s, 0.7)), stroke);
        cv.restore();
      }
    }
  }

  // ---------------------------------------------------------------- familia: unde

  /** Linii paralele cu gestul, care se depărtează de el și se deformează, ca straturi de teren sau valuri. */
  function waves(cv, dp, r, pal, spines, g) {
    const l0 = 7 + r.nextIntUntil(9);
    const l1 = Math.max(trunc(mul(l0, sub(1, mul(g.nervous, 0.5)))), 4);
    const lines = amount >= 1 ? l1 : Math.max(3, thin(l1, 0.4));
    const gap = mul(add(10, mul(r.nextFloat(), 12)), dp);
    // undele nu se întind la nesfârșit: dincolo de o distanță de gest se sting
    const reach = mul(add(90, mul(r.nextFloat(), 90)), dp);
    const thick = mul(add(1.4, mul(r.nextFloat(), 2.2)), dp);
    // la gesturi care se întorc peste ele, undele cresc doar dintr-o parte
    const bothSides = g.nervous < F(0.35) && r.nextFloat() < 0.75;
    for (const spine of spines) {
      const sides = bothSides ? [-1, 1] : [r.nextBoolean() ? 1 : -1];
      for (const side of sides) {
        // fiecare linie pornește din cea dinaintea ei, deplasată și netezită: cele departe sunt tot mai line
        let prev = spine.pts;
        for (let k = 1; k <= lines; k++) {
          const fade = sub(1, div(k, lines + 1));
          const phase = mul(r.nextFloat(), TAU);
          const shifted = [];
          const base = mul(gap, side);
          for (let i = 0; i < prev.length; i++) {
            const a = prev[Math.max(0, i - 2)], b = prev[Math.min(prev.length - 1, i + 2)];
            const tangent = atan2(sub(b.y, a.y), sub(b.x, a.x));
            const nx = cos(add(tangent, QUARTER)), ny = sin(add(tangent, QUARTER));
            const t = div(i, prev.length);
            const wv = mul(sin(add(mul(t, 5), phase)), gap, 0.25);
            const q = add(base, wv);
            shifted.push(pt(add(prev[i].x, mul(nx, q)), add(prev[i].y, mul(ny, q))));
          }
          let line = chaikin(chaikin(shifted));
          line = resample(line, 120);
          prev = line;
          const reachK = coerce(sub(1, div(mul(k, gap), reach)), 0, 1);
          if (reachK <= 0) break;
          drawFading(cv, line, pal.accents[k % pal.accents.length], trunc(mul(add(0x38, mul(0xA8, fade)), reachK)), mul(thick, add(0.6, mul(0.6, fade))));
        }
      }
      stem(cv, spine, mul(3, dp), 0.7, pal.stem, r);
    }
  }

  /** O linie ale cărei capete se pierd treptat, în loc să fie tăiate. */
  function drawFading(cv, pts, color, a, width) {
    if (pts.length < 4) return;
    const n = pts.length, seg = 8;
    stroke.width = width;
    let i = 0;
    while (i < n - 1) {
      const j = Math.min(n - 1, i + seg);
      const t = div(div(i + j, 2), n);
      const env = Math.min(1, mul(Math.min(t, sub(1, t)), 5));
      stroke.color = withAlpha(color, trunc(mul(a, env)));
      const path = new Path();
      path.moveTo(pts[i].x, pts[i].y);
      for (let k = i + 1; k <= j; k++) path.lineTo(pts[k].x, pts[k].y);
      cv.drawPath(path, stroke);
      i = j;
    }
  }

  // ---------------------------------------------------------------- familia: mozaic

  /** Plăci mici poligonale (Voronoi) în nuanțele paletei, dese lângă gest și rare spre margini. */
  function mosaic(cv, dp, r, pal, spines, g, echo) {
    const all = [];
    for (const s of spines) for (const q of s.pts) all.push(q);
    const count = Math.max(12, thin(echo ? 60 : 160 + r.nextIntUntil(120), 0.2));
    const spreadPx = mul(add(30, mul(r.nextFloat(), 40)), dp, add(0.7, mul(g.nervous, 0.6)));
    const seeds = [], colors = [];
    for (let k = 0; k < count; k++) {
      seeds.push(scatter(r, all, spreadPx));
      colors.push(pal.accents[r.nextIntUntil(pal.accents.length)]);
    }
    // fiecare placă: celula Voronoi aproximată prin tăierea unui pătrat cu bisectoarele vecinilor apropiați
    const cell = mul(spreadPx, 1.2);
    const gapPx = mul(1.5, dp);
    const far = mul(4, cell, cell);
    // conturul compoziției: o elipsă ușor neregulată în jurul gestului; plăcile de dincolo de ea se pierd
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const q of all) { minX = Math.min(minX, q.x); minY = Math.min(minY, q.y); maxX = Math.max(maxX, q.x); maxY = Math.max(maxY, q.y); }
    const ccx = div(add(minX, maxX), 2), ccy = div(add(minY, maxY), 2);
    const rx = add(div(sub(maxX, minX), 2), mul(spreadPx, 2.2)), ry = add(div(sub(maxY, minY), 2), mul(spreadPx, 2.2));
    const wob = mul(r.nextFloat(), TAU);
    for (let i = 0; i < count; i++) {
      const si = seeds[i];
      let poly = [pt(sub(si.x, cell), sub(si.y, cell)), pt(add(si.x, cell), sub(si.y, cell)), pt(add(si.x, cell), add(si.y, cell)), pt(sub(si.x, cell), add(si.y, cell))];
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const dx = sub(seeds[j].x, si.x), dy = sub(seeds[j].y, si.y);
        if (add(mul(dx, dx), mul(dy, dy)) > far) continue;
        poly = clip(poly, div(add(si.x, seeds[j].x), 2), div(add(si.y, seeds[j].y), 2), dx, dy);
        if (poly.length < 3) break;
      }
      if (poly.length < 3) continue;
      // micșorăm placa spre centrul ei, ca să rămână rosturi
      let sx0 = 0, sy0 = 0;
      for (const q of poly) { sx0 += q.x; sy0 += q.y; }
      const cxp = f(sx0 / poly.length), cyp = f(sy0 / poly.length);
      const path = new Path();
      for (let k = 0; k < poly.length; k++) {
        const q = poly[k];
        const vx = sub(q.x, cxp), vy = sub(q.y, cyp);
        const len = Math.max(hypot(vx, vy), 1);
        const px = sub(q.x, mul(div(vx, len), gapPx)), py = sub(q.y, mul(div(vy, len), gapPx));
        if (k === 0) path.moveTo(px, py); else path.lineTo(px, py);
      }
      path.close();
      const dist = nearest(all, si);
      const ang = atan2(sub(si.y, ccy), sub(si.x, ccx));
      const edge = add(1, mul(0.12, sin(add(mul(ang, 3), wob))));
      const e = hypot(div(sub(si.x, ccx), mul(rx, edge)), div(sub(si.y, ccy), mul(ry, edge)));
      if (e > 1) continue;
      const rim = coerce(mul(sub(1, e), 4), 0, 1);
      const a = trunc(mul(sub(0xE0, mul(coerce(div(dist, mul(spreadPx, 2.5)), 0, 1), 0xA0)), rim));
      if (a < 8) continue;
      fill.color = withAlpha(colors[i], a);
      cv.drawPath(path, fill);
    }
  }

  function clip(poly, mx, my, nx, ny) {
    // păstrează partea de aceeași parte cu semința: (p - m) · n <= 0
    const out = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length];
      const da = add(mul(sub(a.x, mx), nx), mul(sub(a.y, my), ny));
      const db = add(mul(sub(b.x, mx), nx), mul(sub(b.y, my), ny));
      if (da <= 0) out.push(a);
      if ((da <= 0) !== (db <= 0)) {
        const t = div(da, sub(da, db));
        out.push(pt(add(a.x, mul(sub(b.x, a.x), t)), add(a.y, mul(sub(b.y, a.y), t))));
      }
    }
    return out;
  }

  function nearest(pts, p) {
    let best = Infinity;
    for (const q of pts) { const d = hypot(sub(q.x, p.x), sub(q.y, p.y)); if (d < best) best = d; }
    return best;
  }

  function draw(cv, dp, r, pal, spines, g, family, echo) {
    switch (family) {
      case "BRANCHES": branches(cv, dp, r, pal, spines, g); break;
      case "BUBBLES": bubbles(cv, dp, r, pal, spines, g, echo); break;
      case "RIBBONS": ribbons(cv, dp, r, pal, spines, g); break;
      case "CONSTELLATION": constellation(cv, dp, r, pal, spines, g); break;
      case "WAVES": waves(cv, dp, r, pal, spines, g); break;
      case "MOSAIC": mosaic(cv, dp, r, pal, spines, g, echo); break;
      case "CUBES": cubes(cv, dp, r, pal, spines, g, echo); break;
      default:
    }
  }

  const long = (x) => BigInt.asIntN(64, x);

  /** Composer.render: tabloul întreg, cu ramă și semnătură, pe o pânză de w x h. */
  // ------------------------------------------------------------------ generația 5: desenul păstrat, acuarela, uleiul (Styles.kt)
  //
  // De la generația 5 gestul e ținut minte cu colțuri cu tot (cel mult 60 de puncte pe linie, puse mai des unde linia cotește;
  // o atingere e un singur punct), iar tabloul poate păstra desenul: linia rămâne cum a fost trasă, formele închise primesc
  // culoare și compoziția crește pe lângă. Felul îl alege Seva, din gest și din sămânță, niciodată omul.
  // Socotelile de aici sunt pe 64 de biți, la fel în Styles.kt (Double) și aici (numerele obișnuite ale limbajului), scrise
  // operație cu operație în aceeași ordine; doar ce ajunge pe pânză trece la 32 de biți. Culorile trec prin blend, ca peste tot.

  const VW = 1080, VH = 1800;                 // coala pe care se citește gestul, mereu aceeași
  const SHARP5 = 0.87;                        // cam 50 de grade: de aici în sus, punctul e colț
  const TODAY = 0, FAITHFUL = 1, WATERCOLOR = 2, OIL = 3;
  const STYLE_NAMES = ["TODAY", "FAITHFUL", "WATERCOLOR", "OIL"];

  const dist5 = (a, b) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
  function len5(p) { let l = 0; for (let i = 1; i < p.length; i++) l += dist5(p[i], p[i - 1]); return l; }
  function turn5(a, b, c) {
    let d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }
  function box5(p) {
    let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
    for (let i = 0; i < p.length; i++) { const q = p[i]; if (q.x < l) l = q.x; if (q.x > r) r = q.x; if (q.y < t) t = q.y; if (q.y > b) b = q.y; }
    const w = r - l, h = b - t;
    return { l, t, r, b, w, h, d: Math.sqrt(w * w + h * h) };
  }
  function centroid5(p) {
    let x = 0, y = 0;
    for (let i = 0; i < p.length; i++) { x += p[i].x; y += p[i].y; }
    return { x: x / p.length, y: y / p.length };
  }
  function within5(p, x, y) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      if (((p[i].y > y) !== (p[j].y > y)) && (x < (p[j].x - p[i].x) * (y - p[i].y) / (p[j].y - p[i].y) + p[i].x)) c = !c;
    }
    return c;
  }
  function unit5(a, b) {
    let d = dist5(a, b);
    if (!(d > 0)) d = 1;
    return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
  }

  /** Din punctele ținute minte, linia de desenat: lină printre puncte, frântă la colțuri. */
  function curve5(p) {
    const n = p.length;
    if (n < 2) return p.slice();
    const sharp = [];
    for (let i = 0; i < n; i++) sharp.push(i === 0 || i === n - 1 ? true : Math.abs(turn5(p[i - 1], p[i], p[i + 1])) > SHARP5);
    const out = [p[0]];
    for (let i = 0; i < n - 1; i++) {
      const a = p[i], b = p[i + 1], L = dist5(a, b);
      const steps = Math.max(1, Math.floor(L / 9 + 0.5));
      const ta = sharp[i] ? unit5(a, b) : unit5(p[i - 1], b), tb = sharp[i + 1] ? unit5(a, b) : unit5(a, p[i + 2]);
      for (let s = 1; s <= steps; s++) {
        const t = s / steps, t2 = t * t, t3 = t2 * t;
        const h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = 3 * t2 - 2 * t3, h4 = t3 - t2;
        out.push({ x: h1 * a.x + h2 * ta.x * L + h3 * b.x + h4 * tb.x * L, y: h1 * a.y + h2 * ta.y * L + h3 * b.y + h4 * tb.y * L });
      }
    }
    return out;
  }

  /** n puncte la pas egal de-a lungul liniei (primul și ultimul rămân). */
  function even5(p, n) {
    const total = len5(p);
    if (!(total > 0) || p.length < 2) return [p[0], p[p.length - 1]];
    const step = total / (n - 1), out = [p[0]];
    let acc = 0, i = 1, prev = p[0];
    while (out.length < n - 1 && i < p.length) {
      const cur = p[i], d = dist5(prev, cur);
      if (!(d > 0)) { i++; continue; }
      if (acc + d >= step) {
        const t = (step - acc) / d;
        prev = { x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t };
        out.push(prev); acc = 0;
      } else { acc += d; prev = cur; i++; }
    }
    out.push(p[p.length - 1]);
    return out;
  }

  /** O linie care se întoarce de unde a plecat (sau trece peste începutul ei) închide o formă. */
  function loops5(p) {
    const b = box5(p), len = len5(p), near = Math.max(26, b.d * 0.16), n = p.length;
    if (len < b.d * 1.7 || b.d < 30) return false;
    if (dist5(p[0], p[n - 1]) < near) return true;
    for (let i = Math.floor(n * 0.7); i < n; i++) if (dist5(p[0], p[i]) < near * 0.6) return true;
    for (let i = 0; i < Math.ceil(n * 0.3); i++) if (dist5(p[n - 1], p[i]) < near * 0.6) return true;
    return false;
  }

  /**
   * Gestul, citit: fiecare linie cu colțurile ei, formele închise recunoscute (dintr-o linie, sau din mai multe care se
   * întâlnesc cap la cap), atingerile ca puncte. Totul pe coala de 1080 pe 1800, înainte de așezare.
   * strokes: liniile din cod, cu puncte 0..1. Întoarce formele și numărătoarea lor (din ea se alege felul tabloului).
   */
  function read5(strokes) {
    const lines = [], all = [];
    let corners = 0, dots = 0;
    for (let s = 0; s < strokes.length; s++) {
      const src = strokes[s];
      if (src.length === 0) continue;
      const k = [];
      for (let i = 0; i < src.length; i++) k.push({ x: src[i].x * VW, y: src[i].y * VH });
      if (k.length === 1) { lines.push({ dot: true, pts: k }); all.push(k[0]); continue; }
      for (let i = 1; i < k.length - 1; i++) if (Math.abs(turn5(k[i - 1], k[i], k[i + 1])) > SHARP5) corners++;
      const c = curve5(k);
      lines.push({ dot: false, pts: c });
      for (let i = 0; i < c.length; i++) all.push(c[i]);
    }
    const shapes = [];
    if (all.length === 0) return { shapes, closed: 0, open: 0, dots: 0, corners: 0, strokes: 0 };
    const whole = box5(all), join = Math.max(34, Math.min(90, whole.d * 0.09));
    const open = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.dot) {
        const c = [];
        for (let j = 0; j <= 12; j++) c.push({ x: l.pts[0].x + Math.cos(j / 12 * 6.2832) * 9, y: l.pts[0].y + Math.sin(j / 12 * 6.2832) * 9 });
        shapes.push({ pts: c, closed: true, dot: true }); dots++;
      } else if (loops5(l.pts)) shapes.push({ pts: l.pts, closed: true, dot: false });
      else open.push(l.pts);
    }
    // linii deschise care se întâlnesc cap la cap și se întorc la început: împreună închid o formă
    const used = open.map(() => false);
    for (let i = 0; i < open.length; i++) {
      if (used[i]) continue;
      const first = open[i], chain = [i], flip = [false];
      let end = first[first.length - 1], done = false;
      while (chain.length < 6 && !done) {
        let best = -1, bd = join, rev = false;
        for (let j = 0; j < open.length; j++) {
          if (used[j] || chain.indexOf(j) >= 0) continue;
          const o = open[j], d1 = dist5(end, o[0]), d2 = dist5(end, o[o.length - 1]);
          if (d1 < bd) { bd = d1; best = j; rev = false; }
          if (d2 < bd) { bd = d2; best = j; rev = true; }
        }
        if (best < 0) break;
        chain.push(best); flip.push(rev);
        end = rev ? open[best][0] : open[best][open[best].length - 1];
        if (dist5(end, first[0]) < join) done = true;
      }
      if (!done || chain.length < 2) continue;
      const pts = [];
      for (let c = 0; c < chain.length; c++) {
        const o = open[chain[c]];
        used[chain[c]] = true;
        if (flip[c]) { for (let q = o.length - 1; q >= 0; q--) pts.push(o[q]); } else { for (let q = 0; q < o.length; q++) pts.push(o[q]); }
      }
      shapes.push({ pts, closed: true, dot: false });
    }
    let closed = 0, opened = 0;
    for (let i = 0; i < open.length; i++) if (!used[i]) shapes.push({ pts: open[i], closed: false, dot: false });
    // o formă așezată înăuntrul alteia (o ușă în casă, un ochi pe o față) știe asta, ca să primească altă culoare decât cea de sub ea
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i], c = centroid5(s.pts);
      s.span = box5(s.pts).d;
      if (s.closed && !s.dot) closed++; else if (!s.closed) opened++;
      let depth = 0;
      for (let j = 0; j < shapes.length; j++) {
        const o = shapes[j];
        if (j !== i && o.closed && !o.dot && box5(o.pts).d > s.span * 1.15 && within5(o.pts, c.x, c.y)) depth++;
      }
      s.depth = depth;
    }
    // formele mari întâi, ca cele mici să rămână deasupra (sortare stabilă: la egalitate rămâne ordinea în care au fost desenate)
    const order = shapes.map((s, i) => ({ s, i, key: s.closed ? s.span : 0 }));
    order.sort((a, b) => (b.key - a.key) || (a.i - b.i));
    return { shapes: order.map((o) => o.s), closed, open: opened, dots, corners, strokes: lines.length };
  }

  /** Cât de mult seamănă gestul cu un desen, 0..1: forme închise, multe linii, puncte puse lângă altceva, colțuri. */
  function drawing5(rd) {
    let d = 0;
    if (rd.closed >= 1) d += 0.6 + Math.min(0.3, (rd.closed - 1) * 0.15);
    if (rd.strokes >= 5) d += 0.35; else if (rd.strokes >= 3) d += 0.2;
    if (rd.dots >= 1 && rd.strokes > rd.dots) d += 0.15;
    if (rd.corners >= 2) d += 0.15;
    return Math.min(1, d);
  }

  /**
   * Felul tabloului: 0 ca până acum, 1 desen păstrat, 2 acuarelă, 3 ulei. Gestul dă șansele (un desen limpede e păstrat
   * de nouă ori din zece, o linie liberă de două ori din zece), sămânța hotărăște. Se poate socoti oricând din cod.
   */
  function styleOf5(p, rd) {
    if (p.gen < 5) return TODAY;
    if (p.forceStyle !== undefined && p.forceStyle !== null) return p.forceStyle;
    if (rd.shapes.length === 0) return TODAY;
    const r = new Random(long(p.seed * 53n + 19n));
    const u1 = r.nextFloat(), u2 = r.nextFloat();
    if (u1 < 0.8 - 0.7 * drawing5(rd)) return TODAY;
    return u2 < 0.44 ? FAITHFUL : u2 < 0.72 ? WATERCOLOR : OIL;
  }
  function styleOf(p) { return p.gen < 5 ? TODAY : styleOf5(p, read5(p.strokes)); }

  /** Liniile unui tablou din generația 5, pentru familiile de până acum: linia cu colțuri, la pas egal; atingerea, un mugur scurt. */
  function todayStrokes(p) {
    if (p.gen < 5) return p.strokes;
    const out = [];
    for (let s = 0; s < p.strokes.length; s++) {
      const src = p.strokes[s];
      if (src.length === 0) continue;
      if (src.length === 1) { out.push([pt(src[0].x, add(src[0].y, 0.015)), pt(src[0].x, sub(src[0].y, 0.015))]); continue; }
      const k = [];
      for (let i = 0; i < src.length; i++) k.push({ x: src[i].x * VW, y: src[i].y * VH });
      const e = even5(curve5(k), 60), line = [];
      for (let i = 0; i < e.length; i++) line.push(pt(f(e[i].x / VW), f(e[i].y / VH)));
      out.push(line);
    }
    return out;
  }

  /** Așezarea în tablou: desenul rămâne unde a fost făcut, se mărește dacă e mic și se strânge dacă atinge rama. */
  function place5(rd, area) {
    const aw = area.right - area.left, ah = area.bottom - area.top, acx = (area.left + area.right) / 2, acy = (area.top + area.bottom) / 2;
    const s0 = Math.min(aw / VW, ah / VH);
    const all = [];
    for (let i = 0; i < rd.shapes.length; i++) for (let j = 0; j < rd.shapes[i].pts.length; j++) all.push(rd.shapes[i].pts[j]);
    const b = box5(all);
    const bw = b.w * s0, bh = b.h * s0, bcx = acx + ((b.l + b.r) / 2 - VW / 2) * s0, bcy = acy + ((b.t + b.b) / 2 - VH / 2) * s0;
    const mx = aw * 0.07, my = ah * 0.06, iw = aw - 2 * mx, ih = ah - 2 * my;
    const fillK = Math.max(bw / iw, bh / ih);
    let k = 1;
    if (fillK > 1) k = 1 / fillK; else if (fillK > 0 && fillK < 0.62) k = Math.min(2.6, 0.62 / fillK);
    const nw = bw * k, nh = bh * k;
    const tx = Math.max(area.left + mx + nw / 2, Math.min(area.right - mx - nw / 2, bcx));
    const ty = Math.max(area.top + my + nh / 2, Math.min(area.bottom - my - nh / 2, bcy));
    const sc = s0 * k, ox = (b.l + b.r) / 2, oy = (b.t + b.b) / 2;
    const out = [];
    for (let i = 0; i < rd.shapes.length; i++) {
      const s = rd.shapes[i], pts = [];
      for (let j = 0; j < s.pts.length; j++) pts.push({ x: tx + (s.pts[j].x - ox) * sc, y: ty + (s.pts[j].y - oy) * sc });
      const span = box5(pts).d;
      out.push({ pts, closed: s.closed, dot: s.dot, depth: s.depth, len: len5(pts), size: Math.max(0.25, Math.min(1.5, span / 620)) });
    }
    return { shapes: out, cx: tx, cy: ty };
  }

  // ---- uneltele de desen ale celor trei feluri

  const acc5 = (pal, i) => pal.accents[i % pal.accents.length];
  const in5 = (r, lo, hi) => lo + (hi - lo) * r.nextFloat();
  const a5 = (color, a) => withAlpha(color, trunc(a * 255));
  function poly5(pts, dx, dy) {
    const path = new Path();
    path.moveTo(pts[0].x + dx, pts[0].y + dy);
    for (let i = 1; i < pts.length; i++) path.lineTo(pts[i].x + dx, pts[i].y + dy);
    return path;
  }
  function strokePts5(cv, pts, dx, dy, color, width) { stroke.color = color; stroke.width = width; cv.drawPath(poly5(pts, dx, dy), stroke); }
  function fillPts5(cv, pts, dx, dy, color) { fill.color = color; cv.drawPath(poly5(pts, dx, dy), fill); }
  function middle5(shapes) {
    let x = 0, y = 0, n = 0;
    for (let i = 0; i < shapes.length; i++) for (let j = 0; j < shapes[i].pts.length; j++) { x += shapes[i].pts[j].x; y += shapes[i].pts[j].y; n++; }
    return { x: x / n, y: y / n };
  }

  // ---- desenul păstrat din generațiile 5 și 6 (rămâne doar pentru tablourile făcute cu ele): linia rămâne exact cum a fost trasă; formele închise primesc culoare, iar tabloul crește doar pe lângă desen

  function twig5(cv, r, x, y, a, len, depth, leaf, tip, u) {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    const path = new Path();
    path.moveTo(x, y);
    path.quadTo(x + Math.cos(a + 0.3) * len * 0.5, y + Math.sin(a + 0.3) * len * 0.5, x2, y2);
    stroke.color = a5(leaf, 0.9); stroke.width = (1.2 + depth * 1.1) * u;
    cv.drawPath(path, stroke);
    if (depth <= 1) {
      const rad = in5(r, 4, 8) * u;
      fill.color = a5(r.nextFloat() < 0.6 ? tip : leaf, 0.9);
      cv.drawCircle(x2, y2, rad, fill);
      return;
    }
    const a1 = a + in5(r, 0.35, 0.8), l1 = len * in5(r, 0.5, 0.7);
    twig5(cv, r, x2, y2, a1, l1, depth - 1, leaf, tip, u);
    const a2 = a - in5(r, 0.35, 0.8), l2 = len * in5(r, 0.5, 0.7);
    twig5(cv, r, x2, y2, a2, l2, depth - 1, leaf, tip, u);
  }

  function paintFaithful(cv, area, u, r, pal, shapes) {
    const dark = pal.dark, paper = pal.background;
    const shade = dark ? BLACK : blend(paper, rgb(0x3A, 0x2A, 0x18), 0.85), light = blend(paper, WHITE, dark ? 0.35 : 0.8);
    const line = pal.stem, deep = blend(line, BLACK, 0.45), leaf = acc5(pal, 4), tip = pal.tip;
    const fills = pal.ramp.map((c) => blend(c, paper, dark ? 0.15 : 0.3));
    const mid = middle5(shapes), k = dark ? 2.2 : 1;
    // umbra desenului pe hârtie: copii întunecate, tot mai departe și mai șterse
    const offs = [[7, 11, 0.10], [12, 18, 0.07], [18, 26, 0.045]];
    for (let o = 0; o < 3; o++) {
      const col = a5(shade, offs[o][2] * k), dx = offs[o][0] * u, dy = offs[o][1] * u;
      for (let i = 0; i < shapes.length; i++) {
        const s = shapes[i];
        if (s.closed) fillPts5(cv, s.pts, dx, dy, col);
        strokePts5(cv, s.pts, dx, dy, col, 22 * u);
      }
    }
    // formele închise primesc culoare, cu o lumină înăuntru
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (!s.closed) continue;
      let c = fills[i % fills.length];
      if (s.depth % 2 === 1) c = blend(c, line, 0.38);
      fillPts5(cv, s.pts, 0, 0, a5(c, s.depth > 0 ? 0.92 : 0.8));
      if (s.dot) continue;
      const cen = centroid5(s.pts);
      for (let j = 1; j <= 5; j++) {
        const sc = 1 - j * 0.13, ox = cen.x - 14 * j * s.size * u, oy = cen.y - 18 * j * s.size * u, pts = [];
        for (let q = 0; q < s.pts.length; q++) pts.push({ x: ox + (s.pts[q].x - cen.x) * sc, y: oy + (s.pts[q].y - cen.y) * sc });
        fillPts5(cv, pts, 0, 0, a5(light, 0.085));
      }
    }
    // ce crește pe lângă: rămurele scurte, doar în afară, și puncte de polen
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (s.len < 140 * u) continue;
      const cen = s.closed ? centroid5(s.pts) : mid;
      let acc = 0, next = in5(r, 30, 80) * u;
      for (let q = 1; q < s.pts.length - 1; q++) {
        acc += dist5(s.pts[q], s.pts[q - 1]);
        if (acc < next) continue;
        acc = 0; next = in5(r, 60, 120) * u;
        const p = s.pts[q], a = Math.atan2(p.y - cen.y, p.x - cen.x) + in5(r, -0.5, 0.5), len = in5(r, 34, 88) * u;
        const ex = p.x + Math.cos(a) * len * 1.3, ey = p.y + Math.sin(a) * len * 1.3;
        if (ex < area.left + 24 * u || ex > area.right - 24 * u || ey < area.top + 24 * u || ey > area.bottom - 24 * u) continue;
        let inside = false;
        for (let j = 0; j < shapes.length; j++) if (shapes[j].closed && within5(shapes[j].pts, ex, ey)) inside = true;
        if (inside) continue;
        twig5(cv, r, p.x, p.y, a, len, 3, leaf, tip, u);
      }
    }
    for (let i = 0; i < 90; i++) {
      const a = r.nextFloat() * 6.2832, d = in5(r, 260, 620) * u, x = mid.x + Math.cos(a) * d * 0.8, y = mid.y + Math.sin(a) * d;
      const rad = in5(r, 2, 6) * u, col = a5(r.nextFloat() < 0.5 ? tip : leaf, in5(r, 0.25, 0.6));
      if (x < area.left + 20 * u || x > area.right - 20 * u || y < area.top + 20 * u || y > area.bottom - 20 * u) continue;
      fill.color = col;
      cv.drawCircle(x, y, rad, fill);
    }
    // linia omului: o parte întunecată dedesubt, linia, o dungă de lumină deasupra
    const shine = a5(blend(line, WHITE, 0.75), 0.5);
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      strokePts5(cv, s.pts, 2.5 * u, 3.5 * u, deep, 17 * u);
      strokePts5(cv, s.pts, 0, 0, line, 17 * u);
      strokePts5(cv, s.pts, -3 * u, -3.5 * u, shine, 4 * u);
    }
  }

  // ---- acuarela: multe straturi aproape transparente, fiecare cu marginea deformată puțin altfel; deasupra, linia omului în tuș subțire

  /** Conturul unei forme, în n puncte la pas egal: așa marginea unei pete se mișcă la fel de mult peste tot, oricât de drept e desenul. */
  function ring5(poly, n) {
    const m = poly.length;
    let per = 0;
    for (let i = 0; i < m; i++) per += dist5(poly[(i + 1) % m], poly[i]);
    if (!(per > 0)) return poly;
    const out = [], step = per / n;
    let acc = 0, want = 0;
    for (let i = 0; i < m && out.length < n; i++) {
      const a = poly[i], b = poly[(i + 1) % m], d = dist5(a, b);
      while (want <= acc + d && out.length < n) {
        const t = d > 0 ? (want - acc) / d : 0;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        want += step;
      }
      acc += d;
    }
    return out;
  }
  /** Fiecare latură primește la mijloc un punct împins la întâmplare: marginea se încrețește ca o pată de apă. */
  function deform5(poly, depth, variance, r) {
    let pts = poly;
    for (let d = 0; d < depth; d++) {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const len = dist5(a, b), ang = r.nextFloat() * 6.2832, m = (r.nextFloat() + r.nextFloat()) * 0.8 * len * variance;
        out.push(a);
        out.push({ x: (a.x + b.x) / 2 + Math.cos(ang) * m, y: (a.y + b.y) / 2 + Math.sin(ang) * m });
      }
      pts = out;
    }
    return pts;
  }
  function wash5(cv, r, poly, color, layers, alpha, variance) {
    const base = deform5(ring5(poly, 40), 2, variance, r), col = a5(color, alpha);
    for (let l = 0; l < layers; l++) {
      const p = deform5(base, 1, variance * 1.5, r), path = poly5(p, 0, 0);
      path.close();
      fill.color = col;
      cv.drawPath(path, fill);
    }
  }
  function blob5(r, cx, cy, rad) {
    const a = [];
    for (let i = 0; i < 24; i++) { const t = i / 24 * 6.2832, k = rad * in5(r, 0.7, 1.15); a.push({ x: cx + Math.cos(t) * k, y: cy + Math.sin(t) * k * 1.15 }); }
    return a;
  }
  function ribbon5(pts, half) {
    const L = [], R = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], t = Math.atan2(b.y - a.y, b.x - a.x) + 1.5708;
      const k = half * (0.55 + 0.45 * Math.sin(i / (n - 1) * 3.1416));
      L.push({ x: pts[i].x + Math.cos(t) * k, y: pts[i].y + Math.sin(t) * k });
      R.push({ x: pts[i].x - Math.cos(t) * k, y: pts[i].y - Math.sin(t) * k });
    }
    for (let i = n - 1; i >= 0; i--) L.push(R[i]);
    return L;
  }
  const lum5 = (c) => (red(c) * 0.299 + green(c) * 0.587 + blue(c) * 0.114) / 255;
  /** Hârtia acuarelei: aproape albă, abia atinsă de culoarea tabloului. */
  function waterPaper(pal) { return blend(rgb(0xF7, 0xF2, 0xE8), pal.dark ? pal.stem : pal.background, 0.12); }

  function paintWatercolor(cv, area, full, u, r, pal, shapes) {
    const paper = waterPaper(pal), ink = blend(pal.dark ? pal.background : pal.stem, rgb(0x2A, 0x22, 0x28), 0.6);
    const strong = (c) => (lum5(c) > 0.72 ? blend(c, pal.stem, 0.45) : c);
    const fills = pal.ramp.map(strong), second = [strong(acc5(pal, 5)), strong(acc5(pal, 4)), strong(pal.tip)];
    const sky = [blend(acc5(pal, 4), WHITE, 0.45), blend(pal.tip, WHITE, 0.5), blend(acc5(pal, 5), WHITE, 0.45)];
    fill.color = paper;
    cv.drawRect(full.left, full.top, full.right, full.bottom, fill);
    const grain = a5(rgb(0x8A, 0x7F, 0x6A), 0.06), fw = full.right - full.left, fh = full.bottom - full.top;
    for (let i = 0; i < 700; i++) {
      const x = full.left + r.nextFloat() * fw, y = full.top + r.nextFloat() * fh, rad = in5(r, 0.8, 2.2) * u;
      fill.color = grain;
      cv.drawCircle(x, y, rad, fill);
    }
    const mid = middle5(shapes);
    for (let i = 0; i < 3; i++) {
      const bx = mid.x + in5(r, -220, 220) * u, by = mid.y + in5(r, -330, 330) * u, rad = in5(r, 300, 420) * u;
      wash5(cv, r, blob5(r, bx, by, rad), sky[i], 16, 0.036, 0.55);
    }
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i], odd = s.depth % 2 === 1;
      if (s.closed) {
        wash5(cv, r, s.pts, odd ? second[i % second.length] : fills[i % fills.length], 26, 0.06, 0.3);
        if (s.dot) continue;
        const cen = centroid5(s.pts), inner = [];
        for (let q = 0; q < s.pts.length; q++) inner.push({ x: cen.x + 22 * s.size * u + (s.pts[q].x - cen.x) * 0.6, y: cen.y + 30 * s.size * u + (s.pts[q].y - cen.y) * 0.6 });
        wash5(cv, r, inner, odd ? fills[i % fills.length] : second[i % second.length], 18, 0.03, 0.8);
        const edge = a5(second[i % second.length], 0.06);
        for (let j = 0; j < 5; j++) {
          const dx = in5(r, -3, 3) * u, dy = in5(r, -3, 3) * u, wd = in5(r, 4, 9) * u;
          strokePts5(cv, s.pts, dx, dy, edge, wd);
        }
      } else if (s.len > 120 * u) wash5(cv, r, ribbon5(s.pts, 15 * u), fills[(i + 1) % fills.length], 9, 0.046, 0.28);
    }
    for (let i = 0; i < 70; i++) {
      const a = r.nextFloat() * 6.2832, d = in5(r, 120, 560) * u, q = r.nextFloat(), rad = (q * q * q * 12 + 1.5) * u;
      const col = a5(fills[i % fills.length], in5(r, 0.12, 0.4));
      fill.color = col;
      cv.drawCircle(mid.x + Math.cos(a) * d * 0.85, mid.y + Math.sin(a) * d, rad, fill);
    }
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      for (let j = 0; j < 2; j++) {
        const dx = in5(r, -1.5, 1.5) * u, dy = in5(r, -1.5, 1.5) * u;
        strokePts5(cv, s.pts, dx, dy, a5(ink, j === 1 ? 0.5 : 0.82), (j === 1 ? 3 : 5.5) * u);
      }
    }
  }

  // ---- uleiul din generația 5 (rămâne doar pentru tablourile făcute cu ea): tușe groase, cu umbră, urme de peri și o creastă luminată; fundal întunecat cu o lumină în spatele desenului; pânză

  function dab5(cv, r, x, y, a, len, wid, color, dark, relief, u) {
    const dx = Math.cos(a) * len / 2, dy = Math.sin(a) * len / 2, bend = in5(r, -0.25, 0.25) * len;
    const bx = x + Math.cos(a + 1.5708) * bend, by = y + Math.sin(a + 1.5708) * bend;
    const nx = Math.cos(a + 1.5708), ny = Math.sin(a + 1.5708);
    const go = (ox, oy, col, w) => {
      const path = new Path();
      path.moveTo(x - dx + ox, y - dy + oy);
      path.quadTo(bx + ox, by + oy, x + dx + ox, y + dy + oy);
      stroke.color = col; stroke.width = w;
      cv.drawPath(path, stroke);
    };
    go(3 * u, 4 * u, a5(dark, 0.45 * relief), wid);
    go(0, 0, color, wid);
    for (let k = 0; k < 2; k++) {
      const o = (k === 0 ? -0.22 : 0.2) * wid, col = a5(r.nextFloat() < 0.5 ? WHITE : BLACK, 0.07 * relief);
      go(nx * o, ny * o, col, 1.6 * u);
    }
    go(-2.5 * u, -3 * u, a5(rgb(0xFF, 0xF2, 0xD6), 0.22 * relief), Math.max(2 * u, wid * 0.16));
  }
  /** Fondul uleiului: culoarea tabloului, coborâtă în umbră. */
  function oilGround(pal) { return blend(pal.dark ? pal.background : blend(pal.stem, BLACK, 0.55), rgb(0x1C, 0x16, 0x11), 0.55); }

  function paintOil(cv, area, full, u, r, pal, shapes) {
    const ground = oilGround(pal), darkest = blend(ground, BLACK, 0.6);
    const back = [blend(ground, pal.stem, 0.22), blend(ground, acc5(pal, 4), 0.2), blend(ground, acc5(pal, 5), 0.2), blend(ground, rgb(0x4A, 0x3A, 0x28), 0.5), blend(ground, pal.tip, 0.12)];
    const glow = blend(blend(pal.tip, rgb(0x9A, 0x74, 0x38), 0.6), ground, 0.25);
    const bright = (c) => (lum5(c) < 0.3 ? blend(c, rgb(0xD9, 0xA4, 0x41), 0.55) : c);
    const fills = pal.ramp.map(bright), high = blend(fills[0], rgb(0xFF, 0xF0, 0xD0), 0.65), deep = blend(fills[0], BLACK, 0.6);
    const line = blend(bright(pal.stem), rgb(0xF6, 0xE6, 0xC0), 0.45);
    fill.color = ground;
    cv.drawRect(full.left, full.top, full.right, full.bottom, fill);
    const mid = middle5(shapes), far = 760 * u, fw = full.right - full.left, fh = full.bottom - full.top;
    const passes = [[250, 250, 440, 130, 210, 0.12, 0.6], [400, 120, 220, 58, 96, 0.26, 0.35]];
    for (let ps = 0; ps < 2; ps++) {
      const P = passes[ps];
      for (let i = 0; i < P[0]; i++) {
        const x = full.left + r.nextFloat() * fw, y = full.top + r.nextFloat() * fh;
        const dx = x - mid.x, dy = (y - mid.y) * 0.8, d = Math.sqrt(dx * dx + dy * dy);
        const a = (r.nextFloat() < 0.3 ? Math.atan2(y - mid.y, x - mid.x) + 1.5708 : -0.5) + in5(r, -0.45, 0.45);
        let c = blend(back[r.nextIntUntil(back.length)], back[0], P[6]);
        const near = Math.max(0, 1 - d / far);
        c = blend(c, glow, near * Math.sqrt(near) * in5(r, 0.6, 1));
        c = blend(c, ground, in5(r, 0, 0.2));
        const len = in5(r, P[1], P[2]) * u, wid = in5(r, P[3], P[4]) * u;
        dab5(cv, r, x, y, a, len, wid, a5(c, 0.92), darkest, P[5], u);
      }
    }
    // formele închise, umplute cu tușe care se rotesc în jurul mijlocului; lumina vine din stânga sus
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (!s.closed || s.dot) continue;
      const cen = centroid5(s.pts);
      let rad = 0;
      for (let q = 0; q < s.pts.length; q++) rad = Math.max(rad, dist5(s.pts[q], cen));
      const base = s.depth % 2 === 1 ? blend(fills[i % fills.length], deep, 0.6) : fills[i % fills.length], other = fills[(i + 1) % fills.length];
      const wid = Math.max(14 * u, Math.min(44 * u, rad * 0.22)), want = Math.floor(rad * rad / (wid * 6.5 * u) + 0.5);
      let made = 0;
      for (let t = 0; t < 4000 && made < want; t++) {
        const x = cen.x + in5(r, -rad, rad), y = cen.y + in5(r, -rad, rad);
        if (!within5(s.pts, x, y)) continue;
        made++;
        const lit = ((x - cen.x) * -0.6 + (y - cen.y) * -0.8) / rad;
        let c = lit > 0 ? blend(base, high, lit * 0.75) : blend(base, deep, -lit * 0.8);
        c = blend(c, other, in5(r, 0, 0.3));
        const a = Math.atan2(y - cen.y, x - cen.x) + 1.5708 + in5(r, -0.4, 0.4), len = wid * in5(r, 1.3, 2), w2 = wid * in5(r, 0.75, 1.05);
        dab5(cv, r, x, y, a, len, w2, c, darkest, 0.75, u);
      }
    }
    // linia omului, din tușe puse cap la cap; ce e desenat peste o formă plină se face închis la culoare, ca să se vadă
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i], over = s.depth % 2 === 1, tone = over ? blend(deep, darkest, 0.4) : line, k = over ? 0.72 : 1;
      if (s.dot) { const cen = centroid5(s.pts), a = in5(r, -0.6, 0.6); dab5(cv, r, cen.x, cen.y, a, 12 * u, 22 * u, tone, darkest, 1, u); continue; }
      let acc = 10 * u;
      for (let q = 1; q < s.pts.length; q++) {
        let a = s.pts[q - 1];
        const b = s.pts[q], dir = Math.atan2(b.y - a.y, b.x - a.x);
        let d = dist5(a, b);
        while (d > 0 && acc + d >= 20 * u) {
          const t = (20 * u - acc) / d;
          a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
          d = dist5(a, b); acc = 0;
          const x = a.x + in5(r, -3, 3) * u, y = a.y + in5(r, -3, 3) * u, ang = dir + in5(r, -0.18, 0.18);
          const len = in5(r, 36, 50) * k * u, wid = in5(r, 18, 24) * k * u;
          const c = blend(tone, r.nextFloat() < 0.5 ? high : deep, in5(r, 0, over ? 0.12 : 0.3));
          dab5(cv, r, x, y, ang, len, wid, c, darkest, 1, u);
        }
        acc += d;
      }
    }
    // țesătura pânzei și umbra de la margini
    fill.color = a5(BLACK, 0.05);
    for (let y = full.top; y < full.bottom; y += 8 * u) cv.drawRect(full.left, y, full.right, y + 1.5 * u, fill);
    fill.color = a5(rgb(0xFF, 0xF0, 0xD2), 0.035);
    for (let x = full.left; x < full.right; x += 8 * u) cv.drawRect(x, full.top, x + 1.5 * u, full.bottom, fill);
    for (let i = 0; i < 12; i++) {
      const inset = (i * 11 - 30) * u;
      stroke.color = a5(rgb(10, 6, 2), 0.045 - i * 0.003); stroke.width = 70 * u;
      cv.drawRect(full.left + inset, full.top + inset, full.right - inset, full.bottom - inset, stroke);
    }
    // o baghetă aurită la marginea pânzei (în aplicație lipsește pe fundalul telefonului, unde tabloul nu are ramă)
    stroke.color = rgb(0x8C, 0x6A, 0x2C); stroke.width = 7 * u;
    cv.drawRect(area.left + 3.5 * u, area.top + 3.5 * u, area.right - 3.5 * u, area.bottom - 3.5 * u, stroke);
    stroke.color = a5(rgb(0xE8, 0xCF, 0x8E), 0.85); stroke.width = 1.6 * u;
    cv.drawRect(area.left + 2.2 * u, area.top + 2.2 * u, area.right - 2.2 * u, area.bottom - 2.2 * u, stroke);
    stroke.color = a5(rgb(0x4A, 0x36, 0x12), 0.9); stroke.width = 1.4 * u;
    cv.drawRect(area.left + 7.6 * u, area.top + 7.6 * u, area.right - 7.6 * u, area.bottom - 7.6 * u, stroke);
  }

  // ---- uleiul din generația 6: totul e făcut din tușe mici de pensulă. Fondul curge în jurul desenului și se luminează în spatele lui;
  //      formele sunt modelate din tușe scurte, cu lumină din stânga sus; linia omului rămâne subțire, închisă, pictată peste.

  /** Aduce o culoare la luminozitatea cerută. */
  function tone6(c, t) { const l = lum5(c); return l > t ? blend(c, BLACK, 1 - t / l) : blend(c, WHITE, (t - l) / (1 - l)); }
  /** Culoare de ulei: plină, dar nu țipătoare, oricum ar fi fost în paletă. (Socotită pe 32 de biți, ca pe Android.) */
  function vivid6(c) { const h = colorToHSV(c); return HSVToColor(h[0], coerce(h[1], F(0.4), F(0.74)), coerce(h[2], F(0.74), F(0.93))); }
  /** Aceeași culoare, cu nuanța rotită și cu saturația și lumina înmulțite. */
  function turn6(c, deg, sat, val) {
    const h = colorToHSV(c);
    return HSVToColor(f(f(f(h[0] + deg) + 360) % 360), coerce(f(h[1] * F(sat)), 0, 1), coerce(f(h[2] * F(val)), 0, 1));
  }
  /**
   * Fondul uleiului nou. Paleta Sevei își alege fundalul ca să se potrivească cu desenul: uleiul îi păstrează nuanța,
   * doar o face mai plină și o coboară la un ton mijlociu (închis, pentru paletele întunecate). Un fundal aproape gri sau aproape negru
   * nu are o nuanță a lui: atunci fondul o ia pe a accentului pus de paletă în contrast cu desenul.
   */
  function oilGround6(pal) {
    let h = colorToHSV(pal.background);
    if (h[1] < F(0.14) || (pal.dark && h[2] < F(0.22))) h = colorToHSV(acc5(pal, 6));
    return tone6(HSVToColor(h[0], coerce(f(h[1] * F(1.5)), F(0.3), F(0.62)), coerce(h[2], F(0.5), F(0.8))), pal.dark ? 0.23 : 0.36);
  }
  function area6(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
    return Math.abs(a) / 2;
  }
  /** O tușă: o linie scurtă, ușor arcuită, mutată cu (ox, oy). */
  function touch6(cv, x, y, a, len, bend, ox, oy, color, wid) {
    const dx = Math.cos(a) * len / 2, dy = Math.sin(a) * len / 2, nx = Math.cos(a + 1.5708), ny = Math.sin(a + 1.5708);
    const path = new Path();
    path.moveTo(x - dx + ox, y - dy + oy);
    path.quadTo(x + nx * bend + ox, y + ny * bend + oy, x + dx + ox, y + dy + oy);
    stroke.color = color; stroke.width = wid;
    cv.drawPath(path, stroke);
  }
  /** O tușă de pastă: culoarea, apoi, uneori, o muchie luminată și una umbrită, ca vopseaua groasă. */
  function paste6(cv, r, x, y, a, len, wid, color, light, dark, relief, u) {
    const bend = in5(r, -0.16, 0.16) * len, q = r.nextFloat();
    touch6(cv, x, y, a, len, bend, 0, 0, color, wid);
    if (q < 0.4) touch6(cv, x, y, a, len * 0.82, bend, -0.26 * wid, -0.3 * wid, a5(light, 0.2 * relief), Math.max(1.3 * u, wid * 0.13));
    else if (q < 0.7) touch6(cv, x, y, a, len * 0.82, bend, 0.28 * wid, 0.32 * wid, a5(dark, 0.22 * relief), Math.max(1.3 * u, wid * 0.13));
  }

  function paintOil6(cv, area, full, u, r, pal, shapes) {
    const ground = oilGround6(pal), shade = blend(ground, rgb(0x12, 0x0C, 0x0A), 0.78), warm = rgb(0xFF, 0xEC, 0xC8);
    const fills = [vivid6(pal.ramp[1 % pal.ramp.length]), vivid6(acc5(pal, 4)), vivid6(pal.ramp[2 % pal.ramp.length]), vivid6(acc5(pal, 5))], second = [vivid6(pal.tip), vivid6(acc5(pal, 6))];
    const line = blend(tone6(blend(ground, pal.stem, 0.35), 0.1), rgb(0x18, 0x10, 0x16), 0.45);
    const fw = full.right - full.left, fh = full.bottom - full.top, mid = middle5(shapes);
    fill.color = ground;
    cv.drawRect(full.left, full.top, full.right, full.bottom, fill);

    // fondul: tușe scurte care se rotesc în jurul desenului și, mai departe, curg într-o singură direcție; în spatele desenului, mai multă lumină
    const glow = blend(tone6(ground, 0.62), warm, 0.3), tints = [turn6(ground, 24, 1.15, 1.12), turn6(ground, -26, 1.1, 0.9), blend(ground, acc5(pal, 6), 0.3), blend(ground, pal.stem, 0.25)];
    const far = 640 * u, ph1 = in5(r, 0, 6.2832), ph2 = in5(r, 0, 6.2832), base = in5(r, -0.75, -0.25), spin = r.nextFloat() < 0.5 ? 1 : -1;
    const count = Math.floor(fw * fh / (1070 * u * u) * 1.55 + 0.5);
    for (let i = 0; i < count; i++) {
      const x = full.left + r.nextFloat() * fw, y = full.top + r.nextFloat() * fh;
      const dx = x - mid.x, dy = (y - mid.y) * 0.82, d = Math.sqrt(dx * dx + dy * dy), near = Math.max(0, 1 - d / far);
      const ga = base + 0.45 * Math.sin(x / (190 * u) + ph1) + 0.35 * Math.sin(y / (240 * u) + ph2), ta = Math.atan2(dy, dx) + 1.5708 * spin, w = near * 0.9;
      const a = Math.atan2(Math.sin(ga) * (1 - w) + Math.sin(ta) * w, Math.cos(ga) * (1 - w) + Math.cos(ta) * w) + in5(r, -0.2, 0.2);
      let c = blend(ground, glow, near * Math.sqrt(near) * in5(r, 0.5, 0.95));
      c = blend(c, tints[r.nextIntUntil(tints.length)], in5(r, 0.04, 0.34));
      c = blend(c, r.nextFloat() < 0.5 ? shade : warm, in5(r, 0, 0.14));
      paste6(cv, r, x, y, a, in5(r, 46, 86) * u, in5(r, 13, 20) * u, c, warm, shade, 0.8, u);
    }

    // umbra desenului pe pânză
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (s.closed && s.depth === 0 && !s.dot) fillPts5(cv, s.pts, 7 * u, 10 * u, a5(shade, 0.34));
    }

    // formele închise: un strat de culoare, apoi tușe scurte care pleacă din mijloc; lumina vine din stânga sus
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (!s.closed) continue;
      const odd = s.depth % 2 === 1, hue = odd ? second[((s.depth - 1) / 2) % second.length] : fills[i % fills.length];
      const high = blend(turn6(hue, -14, 0.8, 1.1), warm, 0.42), deep = turn6(hue, 16, 1.12, 0.6), other = turn6(hue, odd ? -30 : 28, 1, 0.96);
      fillPts5(cv, s.pts, 0, 0, blend(hue, deep, 0.35));
      if (s.dot) continue;
      const cen = centroid5(s.pts);
      let rad = 0;
      for (let q = 0; q < s.pts.length; q++) rad = Math.max(rad, dist5(s.pts[q], cen));
      // tușa crește odată cu forma, dar încet: o formă cât tot tabloul e acoperită la fel de bine ca o petală
      const wid = Math.max(7 * u, Math.min(17 * u, rad * 0.11)) + Math.min(13 * u, Math.max(0, rad - 250 * u) * 0.05), want = Math.min(700, Math.floor(area6(s.pts) / (wid * wid * 1.25) + 0.5));
      let made = 0;
      for (let t = 0; t < 6000 && made < want; t++) {
        const x = cen.x + in5(r, -rad, rad), y = cen.y + in5(r, -rad, rad);
        const a = Math.atan2(y - cen.y, x - cen.x) + in5(r, -0.5, 0.5), len = wid * in5(r, 2, 3.4);
        const reach = len * 0.5 + wid * 0.25, ex = Math.cos(a) * reach, ey = Math.sin(a) * reach;      // tușa rămâne înăuntrul formei
        if (!within5(s.pts, x, y) || !within5(s.pts, x + ex, y + ey) || !within5(s.pts, x - ex, y - ey)) continue;
        made++;
        const lit = ((x - cen.x) * -0.6 + (y - cen.y) * -0.8) / rad + in5(r, -0.25, 0.25);
        let c = lit > 0 ? blend(hue, high, Math.min(1, lit * 1.05)) : blend(hue, deep, Math.min(1, -lit * 0.95));
        c = blend(c, other, in5(r, 0, 0.3));
        paste6(cv, r, x, y, a, len, wid * in5(r, 0.75, 1.1), c, warm, shade, 1, u);
      }
    }

    // linia omului. Liniile deschise (tulpini, raze) primesc întâi o dungă de culoare, din tușe scurte; apoi linia însăși,
    // pictată din bucăți care îi urmează drumul întocmai, fiecare cu grosimea și nuanța ei, ca trasă cu o pensulă subțire.
    const lineAlt = blend(line, turn6(ground, 0, 1.2, 1.5), 0.3), under = tone6(blend(vivid6(acc5(pal, 4)), warm, 0.1), 0.52);
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (s.closed || s.dot || s.depth % 2 === 1) continue;
      const k = s.len < 110 * u ? 0.7 : 1, step = 15 * k * u;
      let acc = step * 0.5;
      for (let q = 1; q < s.pts.length; q++) {
        let a = s.pts[q - 1];
        const b = s.pts[q], dir = Math.atan2(b.y - a.y, b.x - a.x);
        let d = dist5(a, b);
        while (d > 0 && acc + d >= step) {
          const t = (step - acc) / d;
          a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
          d = dist5(a, b); acc = 0;
          const c = blend(under, r.nextFloat() < 0.5 ? warm : shade, in5(r, 0, 0.2));
          paste6(cv, r, a.x + in5(r, -2, 2) * u, a.y + in5(r, -2, 2) * u, dir + in5(r, -0.12, 0.12), in5(r, 24, 34) * k * u, in5(r, 19, 25) * k * u, c, warm, shade, 0.9, u);
        }
        acc += d;
      }
    }
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i], over = s.depth % 2 === 1;
      if (s.dot) {
        const cen = centroid5(s.pts);
        // un punct: pe o formă plină, închis ca linia; pe fond, un strop de vopsea deschisă, cu umbră și cu margine
        if (!over) { fill.color = a5(shade, 0.4); cv.drawCircle(cen.x + 2.5 * u, cen.y + 3.5 * u, 12.5 * u, fill); fill.color = line; cv.drawCircle(cen.x, cen.y, 12.5 * u, fill); }
        fill.color = over ? line : second[0]; cv.drawCircle(cen.x, cen.y, 9.5 * u, fill);
        fill.color = a5(over ? blend(line, warm, 0.6) : warm, over ? 0.45 : 0.7); cv.drawCircle(cen.x - 2.6 * u, cen.y - 3.2 * u, 2.8 * u, fill);
        continue;
      }
      strokePts5(cv, s.pts, 0, 0, line, (over ? 5 : 6) * u);
      let piece = [s.pts[0]], run = 0, want = in5(r, 26, 60) * u;
      for (let q = 1; q < s.pts.length; q++) {
        piece.push(s.pts[q]);
        run += dist5(s.pts[q], s.pts[q - 1]);
        if (run < want && q < s.pts.length - 1) continue;
        const c = blend(line, lineAlt, in5(r, 0, 1)), wd = in5(r, over ? 5.5 : 6.5, over ? 8.5 : 10.5) * u;
        strokePts5(cv, piece, in5(r, -0.9, 0.9) * u, in5(r, -0.9, 0.9) * u, c, wd);
        piece = [s.pts[q]]; run = 0; want = in5(r, 26, 60) * u;
      }
    }

    // țesătura pânzei și umbra de la margini
    fill.color = a5(BLACK, 0.03);
    for (let y = full.top; y < full.bottom; y += 8 * u) cv.drawRect(full.left, y, full.right, y + 1.5 * u, fill);
    fill.color = a5(rgb(0xFF, 0xF0, 0xD2), 0.022);
    for (let x = full.left; x < full.right; x += 8 * u) cv.drawRect(x, full.top, x + 1.5 * u, full.bottom, fill);
    for (let i = 0; i < 10; i++) {
      const inset = (i * 11 - 30) * u;
      stroke.color = a5(rgb(10, 6, 2), 0.04 - i * 0.003); stroke.width = 70 * u;
      cv.drawRect(full.left + inset, full.top + inset, full.right - inset, full.bottom - inset, stroke);
    }
    // o baghetă aurită la marginea pânzei
    stroke.color = rgb(0x8C, 0x6A, 0x2C); stroke.width = 7 * u;
    cv.drawRect(area.left + 3.5 * u, area.top + 3.5 * u, area.right - 3.5 * u, area.bottom - 3.5 * u, stroke);
    stroke.color = a5(rgb(0xE8, 0xCF, 0x8E), 0.85); stroke.width = 1.6 * u;
    cv.drawRect(area.left + 2.2 * u, area.top + 2.2 * u, area.right - 2.2 * u, area.bottom - 2.2 * u, stroke);
    stroke.color = a5(rgb(0x4A, 0x36, 0x12), 0.9); stroke.width = 1.4 * u;
    cv.drawRect(area.left + 7.6 * u, area.top + 7.6 * u, area.right - 7.6 * u, area.bottom - 7.6 * u, stroke);
  }

  // ---- desenul păstrat din generația 7, în două feluri între care alege sămânța: stampa (un disc plat în spatele desenului, culori
  //      mate tipărite puțin alături de linie, câteva puncte în jur) și creșterea (forme pline, rămurele puține și fine în afară).
  //      În amândouă linia omului e trasă în tuș subțire.

  /** Culoare de tipar: mată, plină, aleasă să se vadă pe hârtia tabloului. */
  function print7(c, dark) { const h = colorToHSV(c); return HSVToColor(h[0], coerce(h[1], F(0.38), F(0.78)), dark ? coerce(h[2], F(0.72), F(0.96)) : coerce(h[2], F(0.5), F(0.84))); }
  /** Linia omului, trasă în tuș: bucăți care îi urmează drumul, fiecare cu grosimea ei. */
  function ink7(cv, r, pts, color, lo, hi, u) {
    strokePts5(cv, pts, 0, 0, color, lo * 0.8 * u);
    let piece = [pts[0]], run = 0, want = in5(r, 30, 70) * u;
    for (let q = 1; q < pts.length; q++) {
      piece.push(pts[q]);
      run += dist5(pts[q], pts[q - 1]);
      if (run < want && q < pts.length - 1) continue;
      strokePts5(cv, piece, in5(r, -0.6, 0.6) * u, in5(r, -0.6, 0.6) * u, color, in5(r, lo, hi) * u);
      piece = [pts[q]]; run = 0; want = in5(r, 30, 70) * u;
    }
  }

  function paintPrint7(cv, area, u, r, pal, shapes) {
    const dark = pal.dark, paper = pal.background;
    const ink = dark ? blend(pal.tip, WHITE, 0.35) : blend(tone6(pal.stem, 0.12), rgb(0x1C, 0x16, 0x1A), 0.4);
    const fills = [print7(pal.ramp[1 % pal.ramp.length], dark), print7(acc5(pal, 4), dark), print7(pal.ramp[2 % pal.ramp.length], dark), print7(acc5(pal, 5), dark)];
    const second = [print7(pal.tip, dark), print7(acc5(pal, 6), dark)], echo = print7(acc5(pal, 5), dark);
    const mid = middle5(shapes);
    const all = [];
    for (let i = 0; i < shapes.length; i++) for (let j = 0; j < shapes[i].pts.length; j++) all.push(shapes[i].pts[j]);
    const b = box5(all), span = b.d;
    // discul din spate: o pată mare, plată, abia mai deschisă sau mai închisă decât hârtia
    const rad = Math.max(250 * u, Math.min(470 * u, span * 0.6)), da = in5(r, 0, 6.2832), dd = in5(r, 0.08, 0.2) * rad;
    fill.color = a5(blend(paper, dark ? pal.stem : acc5(pal, 6), dark ? 0.3 : 0.38), dark ? 0.5 : 0.55);
    // discul rămâne în tablou: dacă desenul e lângă margine, se trage spre mijloc
    const keep = rad + 10 * u, dcx = Math.max(Math.min(area.left + keep, (area.left + area.right) / 2), Math.min(Math.max(area.right - keep, (area.left + area.right) / 2), (b.l + b.r) / 2 + Math.cos(da) * dd));
    const dcy = Math.max(Math.min(area.top + keep, (area.top + area.bottom) / 2), Math.min(Math.max(area.bottom - keep, (area.top + area.bottom) / 2), (b.t + b.b) / 2 + Math.sin(da) * dd));
    cv.drawCircle(dcx, dcy, rad, fill);
    // culoarea e tipărită puțin alături de linie, ca la o stampă trasă de mână
    const oa = in5(r, 0, 6.2832), om = in5(r, 6, 10) * u, ox = Math.cos(oa) * om, oy = Math.sin(oa) * om;
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (!s.closed) continue;
      const odd = s.depth % 2 === 1, c = odd ? second[((s.depth - 1) / 2) % second.length] : fills[i % fills.length];
      fillPts5(cv, s.pts, ox, oy, a5(c, 0.93));
      if (s.dot) continue;
      // cerneala nu acoperă peste tot: mici goluri prin care se vede hârtia
      const sb = box5(s.pts), n = Math.min(160, Math.floor(area6(s.pts) / (1500 * u * u) + 0.5));
      for (let k = 0; k < n; k++) {
        const x = sb.l + r.nextFloat() * sb.w, y = sb.t + r.nextFloat() * sb.h, q = in5(r, 1, 2.6) * u;
        if (!within5(s.pts, x, y)) continue;
        fill.color = a5(paper, 0.4);
        cv.drawCircle(x + ox, y + oy, q, fill);
      }
    }
    // liniile deschise primesc și ele o a doua culoare, tot alături
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (s.closed || s.dot || s.depth % 2 === 1) continue;
      strokePts5(cv, s.pts, ox, oy, a5(echo, 0.9), 7 * u);
    }
    // câteva puncte în jur, în culorile desenului
    for (let i = 0; i < 16; i++) {
      const a = r.nextFloat() * 6.2832, d = rad * in5(r, 0.75, 1.25), x = dcx + Math.cos(a) * d * 0.92, y = dcy + Math.sin(a) * d, q = in5(r, 3, 8) * u;
      const col = i % 4 === 0 ? ink : fills[i % fills.length];
      if (x < area.left + 26 * u || x > area.right - 26 * u || y < area.top + 26 * u || y > area.bottom - 26 * u) continue;
      let inside = false;
      for (let j = 0; j < shapes.length; j++) if (shapes[j].closed && within5(shapes[j].pts, x, y)) inside = true;
      if (inside) continue;
      fill.color = a5(col, 0.9);
      cv.drawCircle(x, y, q, fill);
    }
    // linia omului, în tuș
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (s.dot) { const cen = centroid5(s.pts); fill.color = ink; cv.drawCircle(cen.x, cen.y, 8.5 * u, fill); continue; }
      ink7(cv, r, s.pts, ink, 5, 7.5, u);
    }
  }

  function twig7(cv, r, x, y, a, len, depth, leaf, tip, u) {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    const path = new Path();
    path.moveTo(x, y);
    path.quadTo(x + Math.cos(a + 0.3) * len * 0.5, y + Math.sin(a + 0.3) * len * 0.5, x2, y2);
    stroke.color = a5(leaf, 0.85); stroke.width = (0.9 + depth * 0.7) * u;
    cv.drawPath(path, stroke);
    if (depth <= 1) { fill.color = a5(r.nextFloat() < 0.6 ? tip : leaf, 0.9); cv.drawCircle(x2, y2, in5(r, 2.5, 5) * u, fill); return; }
    const a1 = a + in5(r, 0.35, 0.8), l1 = len * in5(r, 0.5, 0.7);
    twig7(cv, r, x2, y2, a1, l1, depth - 1, leaf, tip, u);
    const a2 = a - in5(r, 0.35, 0.8), l2 = len * in5(r, 0.5, 0.7);
    twig7(cv, r, x2, y2, a2, l2, depth - 1, leaf, tip, u);
  }

  function paintGrowth7(cv, area, u, r, pal, shapes) {
    const dark = pal.dark, paper = pal.background;
    const ink = dark ? blend(pal.tip, WHITE, 0.35) : blend(tone6(pal.stem, 0.12), rgb(0x1C, 0x16, 0x1A), 0.4);
    const fills = [print7(pal.ramp[1 % pal.ramp.length], dark), print7(acc5(pal, 4), dark), print7(pal.ramp[2 % pal.ramp.length], dark), print7(acc5(pal, 5), dark)];
    const second = [print7(pal.tip, dark), print7(acc5(pal, 6), dark)];
    const shade = dark ? BLACK : blend(paper, rgb(0x3A, 0x2A, 0x18), 0.85), light = blend(paper, WHITE, dark ? 0.35 : 0.8), mid = middle5(shapes);
    // umbra desenului pe hârtie, moale
    for (let o = 0; o < 2; o++) {
      const col = a5(shade, (o === 0 ? 0.1 : 0.06) * (dark ? 2 : 1)), dx = (5 + o * 5) * u, dy = (8 + o * 7) * u;
      for (let i = 0; i < shapes.length; i++) if (shapes[i].closed) fillPts5(cv, shapes[i].pts, dx, dy, col);
    }
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (!s.closed) continue;
      const odd = s.depth % 2 === 1, c = odd ? second[((s.depth - 1) / 2) % second.length] : fills[i % fills.length];
      fillPts5(cv, s.pts, 0, 0, a5(c, 0.94));
      if (s.dot) continue;
      const cen = centroid5(s.pts);
      for (let j = 1; j <= 4; j++) {
        const sc = 1 - j * 0.15, ox = cen.x - 12 * j * s.size * u, oy = cen.y - 16 * j * s.size * u, pts = [];
        for (let q = 0; q < s.pts.length; q++) pts.push({ x: ox + (s.pts[q].x - cen.x) * sc, y: oy + (s.pts[q].y - cen.y) * sc });
        fillPts5(cv, pts, 0, 0, a5(light, 0.07));
      }
    }
    // ce crește pe lângă: puține rămurele, subțiri, doar în afară, în culorile desenului
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (s.len < 200 * u || s.depth > 0) continue;
      const cen = s.closed ? centroid5(s.pts) : mid, leaf = fills[(i + 1) % fills.length], tip = fills[i % fills.length];
      let acc = 0, next = in5(r, 80, 180) * u;
      for (let q = 1; q < s.pts.length - 1; q++) {
        acc += dist5(s.pts[q], s.pts[q - 1]);
        if (acc < next) continue;
        acc = 0; next = in5(r, 170, 320) * u;
        const p = s.pts[q], a = Math.atan2(p.y - cen.y, p.x - cen.x) + in5(r, -0.4, 0.4), len = in5(r, 30, 64) * u;
        const ex = p.x + Math.cos(a) * len * 1.3, ey = p.y + Math.sin(a) * len * 1.3;
        if (ex < area.left + 24 * u || ex > area.right - 24 * u || ey < area.top + 24 * u || ey > area.bottom - 24 * u) continue;
        let inside = false;
        for (let j = 0; j < shapes.length; j++) if (shapes[j].closed && within5(shapes[j].pts, ex, ey)) inside = true;
        if (inside) continue;
        twig7(cv, r, p.x, p.y, a, len, 2, leaf, tip, u);
      }
    }
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (s.dot) { const cen = centroid5(s.pts); fill.color = ink; cv.drawCircle(cen.x, cen.y, 8.5 * u, fill); continue; }
      strokePts5(cv, s.pts, 1.5 * u, 2.2 * u, a5(shade, dark ? 0.5 : 0.25), 8 * u);
      ink7(cv, r, s.pts, ink, 5.5, 8, u);
    }
  }

  /** Paleta după care se scriu semnătura și semnul rarității: hârtia e a felului, nu a paletei. */
  function stylePal(pal, style, gen) {
    if (style === WATERCOLOR) return new Palette(pal.name, waterPaper(pal), pal.dark ? pal.background : pal.stem, pal.ramp, pal.tip, false, pal.register);
    if (style === OIL) return new Palette(pal.name, gen >= 6 ? oilGround6(pal) : oilGround(pal), pal.stem, pal.ramp, rgb(0xE8, 0xCF, 0x8E), true, pal.register);
    return pal;
  }

  /** Tabloul care păstrează desenul (de la generația 5; din generația 6, uleiul e cel nou; din generația 7, și desenul păstrat). area = tabloul; full = până unde se întinde hârtia (aceeași, în afară de fundalul telefonului). */
  function paintStyle(cv, area, full, dp, pl, p, style, rd) {
    const u = dp / 3, placed = place5(rd, area), r = new Random(long(p.seed * 59n + 23n));
    if (style === FAITHFUL) {
      background(cv, area, dp, pl.r, pl.pal, pl.texture);
      if (p.gen < 7) paintFaithful(cv, area, u, r, pl.pal, placed.shapes);
      else if (r.nextFloat() < 0.5) paintPrint7(cv, area, u, r, pl.pal, placed.shapes);      // generația 7: sămânța alege între stampă și creștere
      else paintGrowth7(cv, area, u, r, pl.pal, placed.shapes);
    }
    else if (style === WATERCOLOR) paintWatercolor(cv, area, full, u, r, pl.pal, placed.shapes);
    else if (p.gen >= 6) paintOil6(cv, area, full, u, r, pl.pal, placed.shapes);
    else paintOil(cv, area, full, u, r, pl.pal, placed.shapes);
    return placed;
  }

  // ---- gestul ținut cu colțuri (Styles.distill5): se face o singură dată, pe telefonul celui care desenează

  function keep5(raw, cap) {
    const total = len5(raw);
    if (raw.length < 3 || total < 12) return [raw[0], raw[raw.length - 1]];
    let n = Math.max(8, Math.min(420, Math.round(total / 6))), u = even5(raw, n + 1);
    for (let k = 0; k < 3; k++) {
      const s = [u[0]];
      for (let i = 1; i < u.length - 1; i++) s.push({ x: (u[i - 1].x + 2 * u[i].x + u[i + 1].x) / 4, y: (u[i - 1].y + 2 * u[i].y + u[i + 1].y) / 4 });
      s.push(u[u.length - 1]);
      u = s;
    }
    n = u.length - 1;
    if (n < 2) return [u[0], u[u.length - 1]];
    // colțurile: unde direcția se schimbă mult pe o bucată scurtă, o dată pentru fiecare cot
    const win = 4, ang = [], corners = [0];
    for (let i = 0; i <= n; i++) ang.push(i < win || i > n - win ? 0 : Math.abs(turn5(u[i - win], u[i], u[i + win])));
    for (let i = win; i <= n - win; i++) {
      if (ang[i] < 0.96) continue;
      let top = true;
      for (let k = i - win; k <= i + win; k++) if (ang[k] > ang[i] || (ang[k] === ang[i] && k < i)) top = false;
      if (top) corners.push(i);
    }
    corners.push(n);
    // costul fiecărui pas: lungimea lui și cât cotește acolo; punctele se împart după cost
    const t = [0];
    for (let i = 1; i < n; i++) t[i] = i < 3 || i > n - 3 ? 0 : Math.abs(turn5(u[i - 3], u[i], u[i + 3])) / 3;
    t[n] = 0;
    for (const c of corners) for (let j = Math.max(1, c - 3); j <= Math.min(n - 1, c + 3); j++) t[j] = 0;
    let bend = 0;
    for (let i = 1; i < n; i++) bend += t[i];
    const cost = [0];
    for (let i = 1; i <= n; i++) cost[i] = cost[i - 1] + dist5(u[i], u[i - 1]) / total + (bend > 0 ? (t[i - 1] + t[i]) / 2 / bend : 0);
    const segs = [];
    let sum = 0;
    for (let k = 1; k < corners.length; k++) {
      const a = corners[k - 1], b = corners[k], chord = dist5(u[a], u[b]);
      let off = 0;
      for (let i = a + 1; i < b; i++) off = Math.max(off, Math.abs((u[b].x - u[a].x) * (u[a].y - u[i].y) - (u[a].x - u[i].x) * (u[b].y - u[a].y)) / (chord > 0 ? chord : 1));
      const m = chord > 0 && off < Math.max(4, chord * 0.012) ? 1 : Math.max(2, Math.round((cap - 1) * (cost[b] - cost[a]) / cost[n]));
      segs.push({ a, b, m }); sum += m;
    }
    while (sum > cap - 1) {
      let big = segs[0];
      for (const g of segs) if (g.m > big.m) big = g;
      if (big.m <= 1) break;
      big.m--; sum--;
    }
    const out = [u[0]];
    for (const g of segs) {
      let j = g.a;
      for (let q = 1; q < g.m; q++) {
        const want = cost[g.a] + (cost[g.b] - cost[g.a]) * q / g.m;
        while (j < g.b - 1 && cost[j + 1] < want) j++;
        const span = cost[j + 1] - cost[j], fr = span > 0 ? (want - cost[j]) / span : 0;
        out.push({ x: u[j].x + (u[j + 1].x - u[j].x) * fr, y: u[j].y + (u[j + 1].y - u[j].y) * fr });
      }
      out.push(u[g.b]);
    }
    return out.length > cap ? even5(out, cap) : out;
  }

  /**
   * Din gesturile brute, esența lor pentru generația 5: fiecare linie cu colțurile ei, în cel mult 60 de puncte pe grila codului;
   * o atingere, un singur punct. Agitația și încetineala se socotesc ca până acum.
   */
  function distill5(raw, w, h, light, battery) {
    const old = distill(raw, w, h, light, battery);
    // Linkul unui dar e tot mesajul, iar WhatsApp pe iPhone arată doar primele 4096 de semne dintr-un mesaj: un desen cu
    // foarte multe linii ajungea tăiat (1 dec. 2026, 4069 de semne din cod). De aceea liniile au un buget de octeți:
    // dacă desenul nu încape, toate liniile se țin cu mai puține puncte, până încape (Styles.distill).
    let strokes = capture5(raw, w, h, CAPS5[0]);
    for (const cap of CAPS5) {
      if (strokeBytes(strokes) <= STROKE_BUDGET) break;
      strokes = capture5(raw, w, h, cap);
    }
    // (peste 170 de linii nu încap nici cu câte două puncte: rămân primele care încap)
    while (strokes.length > 1 && strokeBytes(strokes) > STROKE_BUDGET) strokes = strokes.slice(0, -1);
    if (strokes.length === 0) return old;
    return { strokes, nervous: old.nervous, slow: old.slow, light: old.light, battery: old.battery };
  }

  /** Câți octeți pot ocupa liniile în codul unui dar, ca linkul întreg să rămână sub 4000 de semne în cel mai rău caz (vezi Styles.STROKE_BUDGET). */
  const STROKE_BUDGET = 1880;
  const CAPS5 = [60, 52, 45, 39, 34, 29, 25, 21, 18, 15, 12, 10, 8, 6, 5, 4, 3, 2];

  function capture5(raw, w, h, cap) {
    const strokes = [];
    for (const st of raw) {
      if (st.points.length === 0) continue;
      const v = st.points.map((q) => ({ x: q.x / w * VW, y: q.y / h * VH }));
      const k = v.length === 1 || len5(v) < 10 ? [v[0]] : keep5(v, cap);
      const line = [];
      for (const q of k) {
        const g = [grid(q.x / VW), grid(q.y / VH)], last = line[line.length - 1];
        if (!last || last[0] !== g[0] || last[1] !== g[1]) line.push(g);
      }
      strokes.push(line);
    }
    return strokes;
  }

  /** Câți octeți ocupă liniile (puncte pe grila codului) în codul unui dar: aceeași socoteală ca în encode. */
  function strokeBytes(strokes) {
    const zl = (v) => { let z = ((v << 1) ^ (v >> 31)) >>> 0, n = 1; while (z > 0x7F) { n++; z >>>= 7; } return n; };
    let total = 1;
    for (const s of strokes.slice(0, 255)) {
      total += 1;
      let px = 0, py = 0, dx = 0, dy = 0;
      s.slice(0, 255).forEach((pt, i) => {
        const x = pt[0], y = pt[1];
        total += i === 0 ? 4 : i === 1 ? zl(x - px) + zl(y - py) : zl((x - px) - dx) + zl((y - py) - dy);
        if (i >= 1) { dx = x - px; dy = y - py; }
        px = x; py = y;
      });
    }
    return total;
  }


  function render(cv, w, h, dp0, p) {
    const dp = f(dp0);
    const pl = plan(w, h, p);
    const r = pl.r, pal = pl.pal, family = pl.family, backdrop = pl.backdrop;
    const inner = innerRect(w, h, pl);
    stroke.shader = null; fill.shader = null;

    frameUnder(cv, w, h, dp, pl, p.seed);
    cv.save();
    cv.clipRect(inner.left, inner.top, inner.right, inner.bottom);
    // generația 5: Seva alege, din gest și din sămânță, dacă tabloul păstrează desenul
    const rd = p.gen >= 5 ? read5(p.strokes) : null, style = rd ? styleOf5(p, rd) : TODAY;
    const spal = stylePal(pal, style, p.gen);
    if (style !== TODAY) paintStyle(cv, inner, inner, dp, pl, p, style, rd);
    else background(cv, inner, dp, r, pal, pl.texture);

    const lay = layout(style !== TODAY ? [] : todayStrokes(p), inner, family, p.gen);
    const fitted = lay.strokes;
    const dpE = mul(dp, lay.scale);
    amount = lay.amount;
    try {
      if (fitted.length > 0) {
        const sinuous = mul(add(0.2, mul(r.nextFloat(), 0.8)), add(0.5, mul(sub(1, p.nervous), 0.8)));
        const extraSmooth = family === "RIBBONS" || family === "WAVES" ? 0.5 : 0;
        const spines = fitted.map((s) => undulate(s, sinuous, r, dpE, Math.min(1, add(p.nervous, extraSmooth))));

        if (backdrop) {
          // fundalul: cealaltă familie, mai mare și palidă, în spate
          const bScale = add(1.15, mul(r.nextFloat(), 0.25));
          cv.saveLayerAlpha(inner.left, inner.top, inner.right, inner.bottom, 0x50 + r.nextIntUntil(0x30));
          scaleAt(cv, bScale, bScale, lay.cx, lay.cy);
          draw(cv, dpE, new Random(long(p.seed * 17n + 3n)), pal, spines, p, backdrop, true);
          cv.restore();
        } else if (family !== "CALLIGRAPHY" && family !== "WAVES") {
          // ecoul: aceeași structură, mai mare și foarte palidă, în spate
          const echoAlpha = 0x14 + r.nextIntUntil(0x14);
          const echoScale = add(1.25, mul(r.nextFloat(), 0.3));
          cv.saveLayerAlpha(inner.left, inner.top, inner.right, inner.bottom, echoAlpha);
          scaleAt(cv, echoScale, echoScale, lay.cx, lay.cy);
          rotateAt(cv, mul(sub(mul(r.nextFloat(), 2), 1), 10), lay.cx, lay.cy);
          draw(cv, dpE, new Random(long(p.seed * 31n + 7n)), pal, spines, p, family, true);
          cv.restore();
        }

        if (pl.volume) {
          pearl = pl.pearl;
          // umbra moale pe hârtie: aceeași compoziție, înnegrită și mutată puțin spre dreapta-jos
          if (pl.relief) {
            cv.saveLayerShadow(inner.left, inner.top, inner.right, inner.bottom, 0.26);
            cv.translate(mul(3.5, dpE), mul(5.5, dpE));
            draw(cv, dpE, new Random(pl.drawSeed), pal, spines, p, family, false);
            cv.restore();
          }
          // neonul luminează: compoziția desenată mic și întinsă la loc devine halou
          if (pal.register === NEON) {
            for (const [k, a] of [[14, 0x70], [6, 0xA8]]) {
              const gw = Math.max(1, trunc(w / k)), gh = Math.max(1, trunc(h / k));
              const gc = cv.offscreen(gw, gh);
              gc.w = gw; gc.h = gh;
              gc.scale(f(gw / w), f(gh / h));
              draw(gc, dpE, new Random(pl.drawSeed), pal, spines, p, family, false);
              cv.drawBitmap(gc, 0, 0, w, h, a);
            }
          }
          draw(cv, dpE, new Random(pl.drawSeed), pal, spines, p, family, false);
        } else {
          draw(cv, dpE, r, pal, spines, p, family, false);
        }
      }
    } finally { amount = 1; pearl = false; fill.shader = null; }

    // semnătura, ca a unui pictor: mică, în colțul din dreapta jos
    if (p.signature && p.signature.trim().length > 0) {
      const m = Math.min(w, h);
      text.size = mul(m, 0.026);
      text.color = withAlpha(ink(spal), 0xD0);
      cv.drawText(p.signature, sub(inner.right, mul(m, 0.05)), sub(inner.bottom, mul(m, 0.05)), text);
    }
    if (pl.tier > 0) rarityMark(cv, inner, Math.min(w, h), spal, pl.tier, p.tierLabel || null);
    cv.restore();
    frameOver(cv, inner, dp, spal, pl.doubleLine);
  }


  // ------------------------------------------------------------------ plicul (Composer.renderEnvelope)

  /** Ștampila „TOP SECRET”: chenar dublu și litere rare, în roșu de tuș, potrivit cu hârtia. */
  function secretStamp(cv, x, y, sw, sh, pal, label) {
    const ruby = pal.dark ? rgb(0xE8, 0x6A, 0x58) : rgb(0xB5, 0x30, 0x25);
    cv.save();
    rotateAt(cv, -7, add(x, div(sw, 2)), add(y, div(sh, 2)));
    stroke.color = withAlpha(ruby, 0xD8); stroke.width = mul(sh, 0.07);
    cv.drawRoundRect(x, y, add(x, sw), add(y, sh), mul(sh, 0.12), stroke);
    stroke.width = mul(sh, 0.025);
    const d = mul(sh, 0.12);
    cv.drawRoundRect(add(x, d), add(y, d), sub(add(x, sw), d), sub(add(y, sh), d), mul(sh, 0.06), stroke);
    const t = { style: "F", bold: true, align: "center", color: withAlpha(ruby, 0xE0), size: mul(sh, 0.46), letterSpacing: F(0.14) };
    while (cv.measureText(label, t) > sub(sw, mul(sh, 0.5)) && t.size > mul(sh, 0.2)) t.size = mul(t.size, 0.94);
    cv.drawText(label, add(x, div(sw, 2)), add(add(y, div(sh, 2)), mul(t.size, 0.36)), t);
    cv.restore();
  }

  /**
   * Plicul în care pleacă un dar: închis, pe lat, în culorile tabloului dinăuntru (hârtia și rama lui),
   * cu un sigiliu și două rânduri de text. Dă de bănuit, fără să arate nimic.
   */
  function renderEnvelope(cv, w, h, p, title, from, secret, occasion, year) {
    const pl = plan(w, h, p);
    renderEnvelopePal(cv, w, h, pl.pal, pl.frameColor, title, from, secret, occasion, year);
  }

  // ---- plicurile de ocazie (doar în pagină: aplicația nu mai desenează plicuri, darul pleacă doar ca link)
  //
  // Ocazia e ambalajul darului, nu tabloul: 1 = zi de naștere (fundă aurie pe sigiliu, confetti), 2 = Crăciun
  // (crenguțe de brad cu boabe roșii, ninsoare, stea pe sigiliu). Plicul rămâne în culorile lui; ornamentele
  // se desenează peste hârtie, sub sigiliu și sub text. Totul e hotărât dinainte, din aceleași numere, ca plicul
  // din conversație și cel din pagină să fie același.

  /**
   * Anul pe care îl sărbătorește un dar de Anul Nou: cel care vine, dacă darul e făcut în decembrie, altfel cel în curs.
   * `at` = clipa darului, în milisecunde; fără ea, clipa de acum.
   */
  function festiveYear(at) {
    const d = at > 0 ? new Date(at) : new Date();
    return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
  }

  /** Un șir de numere „la întâmplare”, mereu același: ornamentele stau la fel pe orice plic. */
  function festiveRandom(seed) {
    let a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /** Locul rămâne liber în jurul sigiliului și al celor două rânduri de text. */
  function festiveFree(x, y, u, bcx, tipY, sr) {
    if (Math.hypot(x - bcx, y - tipY) < sr + 4 * u) return false;
    if (Math.abs(x - bcx) < 46 * u && y > tipY + sr + 3 * u && y < tipY + sr + 23 * u) return false;
    return true;
  }

  /** Ornamentele de pe hârtie, sub sigiliu. */
  function festiveUnder(cv, u, body, pal, occasion, bcx, tipY, sr) {
    const rnd = festiveRandom(occasion === 1 ? 20261 : occasion === 3 ? 20263 : 20262);
    const L = body.left + 4 * u, T = body.top + 4 * u, W = (body.right - body.left) - 8 * u, H = (body.bottom - body.top) - 8 * u;
    if (occasion === 1) {
      // confetti: buline, fâșii de hârtie și câteva serpentine, în culorile plicului și în câteva culori de petrecere
      const cols = [pal.stem, pal.tip, rgb(0xE8, 0xB8, 0x4A), rgb(0xE8, 0x70, 0x5A), rgb(0x4F, 0xB3, 0xA5), rgb(0x9B, 0x7B, 0xD8)];
      for (let i = 0; i < 6; i++) {
        let x = 0, y = 0, k = 0;
        do { x = L + rnd() * W; y = T + rnd() * H; k++; } while (!festiveFree(x, y, u, bcx, tipY, sr + 6 * u) && k < 30);
        const len = (9 + rnd() * 8) * u, ang = rnd() * Math.PI * 2, amp = (1.6 + rnd() * 1.4) * u;
        const dx = Math.cos(ang), dy = Math.sin(ang);
        const path = new Path();
        path.moveTo(x, y);
        const n = 4;
        for (let j = 1; j <= n; j++) {
          const side = j % 2 ? 1 : -1, t0 = (j - 0.5) / n, t1 = j / n;
          path.quadTo(x + dx * len * t0 - dy * amp * side, y + dy * len * t0 + dx * amp * side, x + dx * len * t1, y + dy * len * t1);
        }
        stroke.color = withAlpha(cols[Math.floor(rnd() * cols.length)], 0xD0); stroke.width = 0.55 * u;
        cv.drawPath(path, stroke);
      }
      for (let i = 0; i < 84; i++) {
        const x = L + rnd() * W, y = T + rnd() * H, kind = rnd(), col = cols[Math.floor(rnd() * cols.length)], rot = rnd() * 180, size = 0.8 + rnd() * 0.7;
        if (!festiveFree(x, y, u, bcx, tipY, sr)) continue;
        fill.color = withAlpha(col, 0xE6);
        if (kind < 0.42) cv.drawCircle(x, y, 0.85 * size * u, fill);
        else {
          cv.save(); cv.translate(x, y); cv.rotate(rot);
          if (kind < 0.8) cv.drawRect(-1.5 * size * u, -0.5 * size * u, 1.5 * size * u, 0.5 * size * u, fill);
          else { const tri = new Path(); tri.moveTo(0, -1.1 * size * u); tri.lineTo(1.0 * size * u, 0.8 * size * u); tri.lineTo(-1.0 * size * u, 0.8 * size * u); tri.close(); cv.drawPath(tri, fill); }
          cv.restore();
        }
      }
    } else if (occasion === 3) {
      // Anul Nou: artificii de aur. Câteva jerbe mari, cu dâra rachetei dedesubt, scântei în patru colțuri și pulbere fină.
      const g1 = pal.dark ? rgb(0xF4, 0xD4, 0x82) : rgb(0xB8, 0x8A, 0x2C), g2 = pal.dark ? rgb(0xFF, 0xEE, 0xC4) : rgb(0xD6, 0xA8, 0x40);
      const g3 = pal.dark ? blend(pal.tip, rgb(0xFF, 0xFF, 0xFF), 0.3) : blend(pal.stem, rgb(0xB8, 0x8A, 0x2C), 0.35);
      const spark = function (x, y, r, col, a) {
        const p4 = new Path();
        for (let i = 0; i < 8; i++) {
          const an = (i * Math.PI) / 4, rr = i % 2 ? r * 0.2 : r;
          if (i === 0) p4.moveTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); else p4.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr);
        }
        p4.close(); fill.color = withAlpha(col, a); cv.drawPath(p4, fill);
      };
      // pulberea
      for (let i = 0; i < 70; i++) {
        const x = L + rnd() * W, y = T + rnd() * H, r = (0.22 + rnd() * 0.42) * u, a = 0x60 + Math.floor(rnd() * 0x80);
        if (!festiveFree(x, y, u, bcx, tipY, sr)) continue;
        fill.color = withAlpha(rnd() < 0.5 ? g1 : g2, a); cv.drawCircle(x, y, r, fill);
      }
      // jerbele: [x, y, raza, câte raze, culoarea a doua]
      const bursts = [[0.150, 0.40, 15.5, 18, 0], [0.855, 0.36, 16.5, 20, 1], [0.085, 0.80, 8.5, 12, 1], [0.925, 0.79, 9.5, 14, 0], [0.335, 0.165, 6.5, 11, 1], [0.675, 0.19, 7.2, 12, 0]];
      for (const [fx, fy, R0, n, alt] of bursts) {
        const x = body.left + (body.right - body.left) * fx, y = body.top + (body.bottom - body.top) * fy, R = R0 * u, turn = rnd() * Math.PI;
        // dâra rachetei: un fir subțire, ușor aplecat, care se stinge spre jerbă
        if (R0 > 12) {
          const lean = (fx < 0.5 ? 1 : -1) * 6 * u, y0 = body.bottom - 5 * u, y1 = y + R * 1.12;
          const trail = new Path();
          trail.moveTo(x + lean, y0); trail.quadTo(x + lean * 0.25, (y0 + y1) / 2, x, y1);
          stroke.color = withAlpha(g1, 0x58); stroke.width = 0.22 * u; cv.drawPath(trail, stroke);
        }
        for (let i = 0; i < n; i++) {
          const an = turn + (i * 2 * Math.PI) / n + (rnd() - 0.5) * 0.12, len = R * (0.82 + rnd() * 0.18), dx = Math.cos(an), dy = Math.sin(an);
          const drop = len * 0.1;                             // scânteile încep să cadă spre vârf
          const col = i % 2 ? g1 : (alt ? g3 : g2);
          const ray = new Path();
          ray.moveTo(x + dx * len * 0.2, y + dy * len * 0.2);
          ray.quadTo(x + dx * len * 0.65, y + dy * len * 0.65, x + dx * len, y + dy * len + drop);
          if (!festiveFree(x + dx * len, y + dy * len + drop, u, bcx, tipY, sr)) continue;
          stroke.color = withAlpha(col, 0xD8); stroke.width = (R0 > 12 ? 0.34 : 0.28) * u; cv.drawPath(ray, stroke);
          fill.color = withAlpha(col, 0xF0); cv.drawCircle(x + dx * len, y + dy * len + drop, (R0 > 12 ? 0.62 : 0.48) * u, fill);
          // un rând scurt, între raze
          if (R0 > 8) {
            const a2 = an + Math.PI / n, l2 = len * 0.5;
            stroke.color = withAlpha(g2, 0x90); stroke.width = 0.22 * u;
            cv.drawLine(x + Math.cos(a2) * l2 * 0.45, y + Math.sin(a2) * l2 * 0.45, x + Math.cos(a2) * l2, y + Math.sin(a2) * l2, stroke);
          }
        }
        spark(x, y, R * 0.14, g2, 0xF0);
      }
      // scântei în patru colțuri, risipite
      for (let i = 0; i < 16; i++) {
        let x = 0, y = 0, k = 0;
        do { x = L + rnd() * W; y = T + rnd() * H; k++; } while (!festiveFree(x, y, u, bcx, tipY, sr + 3 * u) && k < 30);
        spark(x, y, (1.1 + rnd() * 1.5) * u, rnd() < 0.6 ? g1 : g2, 0xC0 + Math.floor(rnd() * 0x3F));
      }
    } else {
      // ninsoare: fulgi mărunți peste tot și câțiva fulgi cu șase brațe
      const snow = pal.dark ? rgb(0xFF, 0xFF, 0xFF) : rgb(0x8F, 0xA9, 0xC4);
      for (let i = 0; i < 90; i++) {
        const x = L + rnd() * W, y = T + rnd() * H, r = (0.3 + rnd() * 0.65) * u, a = 0x70 + Math.floor(rnd() * 0x70);
        if (!festiveFree(x, y, u, bcx, tipY, sr)) continue;
        fill.color = withAlpha(snow, a);
        cv.drawCircle(x, y, r, fill);
      }
      for (let i = 0; i < 9; i++) {
        let x = 0, y = 0, k = 0;
        do { x = L + rnd() * W; y = T + rnd() * H; k++; } while (!festiveFree(x, y, u, bcx, tipY, sr + 3 * u) && k < 30);
        const r = (2.0 + rnd() * 1.6) * u, turn = rnd() * 60;
        stroke.color = withAlpha(snow, pal.dark ? 0xD0 : 0xE0); stroke.width = 0.32 * u;
        cv.save(); cv.translate(x, y); cv.rotate(turn);
        for (let j = 0; j < 3; j++) {
          cv.drawLine(-r, 0, r, 0, stroke);
          // săgețile de la capete
          for (const sgn of [-1, 1]) { cv.drawLine(sgn * r * 0.62, 0, sgn * r * 0.9, -r * 0.26, stroke); cv.drawLine(sgn * r * 0.62, 0, sgn * r * 0.9, r * 0.26, stroke); }
          cv.rotate(60);
        }
        cv.restore();
      }
      // crenguțe de brad în două colțuri, cu boabe roșii
      const green = pal.dark ? rgb(0x5A, 0xA8, 0x7C) : rgb(0x2E, 0x6E, 0x4E), deep = pal.dark ? rgb(0x3C, 0x82, 0x5C) : rgb(0x1F, 0x52, 0x39);
      const sprig = function (x0, y0, deg, len) {
        const a = (deg * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
        stroke.color = deep; stroke.width = 0.6 * u;
        cv.drawLine(x0, y0, x0 + dx * len, y0 + dy * len, stroke);
        const step = 1.15 * u, n = Math.floor(len / step);
        for (let i = 1; i <= n; i++) {
          const t = i / n, px = x0 + dx * step * i, py = y0 + dy * step * i, nl = (4.4 - 3.0 * t) * u;
          for (const sgn of [-1, 1]) {
            const b = a + sgn * 0.62, ex = px + Math.cos(b) * nl, ey = py + Math.sin(b) * nl;
            stroke.color = i % 2 ? green : deep; stroke.width = 0.42 * u;
            cv.drawLine(px, py, ex, ey, stroke);
          }
        }
      };
      const berries = function (x, y) {
        for (const [ox, oy, r] of [[0, 0, 1.7], [2.6, 1.3, 1.45], [0.7, 2.9, 1.35]]) {
          fill.color = rgb(0x8E, 0x1F, 0x1A); cv.drawCircle(x + ox * u + 0.2 * u, y + oy * u + 0.3 * u, r * u, fill);
          fill.color = rgb(0xCC, 0x3A, 0x2E); cv.drawCircle(x + ox * u, y + oy * u, r * u, fill);
          fill.color = withAlpha(rgb(0xFF, 0xFF, 0xFF), 0x90); cv.drawCircle(x + (ox - 0.5) * u, y + (oy - 0.5) * u, r * 0.28 * u, fill);
        }
      };
      const ox = body.right - 7 * u, oy = body.top + 7 * u;
      sprig(ox, oy, 152, 27 * u); sprig(ox, oy, 176, 21 * u); sprig(ox, oy, 124, 19 * u);
      berries(ox - 3.2 * u, oy - 0.6 * u);
      const px = body.left + 7 * u, py = body.bottom - 7 * u;
      sprig(px, py, -28, 25 * u); sprig(px, py, -4, 20 * u); sprig(px, py, -56, 17 * u);
      berries(px + 0.6 * u, py - 2.4 * u);
    }
  }

  /** Funda de pe sigiliu: două bucle și două capete de panglică aurie, desenate înaintea cerii. */
  function festiveBow(cv, u, pal, bcx, tipY) {
    const gold = rgb(0xE2, 0xAE, 0x45), dark = rgb(0xB3, 0x82, 0x2C), light = rgb(0xF4, 0xD4, 0x82);
    for (const s of [-1, 1]) {
      // capătul panglicii, cu vârf despicat
      const tail = new Path();
      tail.moveTo(bcx + s * 1.5 * u, tipY + 1 * u);
      tail.lineTo(bcx + s * 16.8 * u, tipY + 8.4 * u);
      tail.lineTo(bcx + s * 13.6 * u, tipY + 9.4 * u);
      tail.lineTo(bcx + s * 14.2 * u, tipY + 12.6 * u);
      tail.lineTo(bcx + s * 0.5 * u, tipY + 5.2 * u);
      tail.close();
      fill.color = dark; cv.drawPath(tail, fill);
    }
    for (const s of [-1, 1]) {
      const loop = new Path();
      loop.moveTo(bcx, tipY);
      loop.quadTo(bcx + s * 8 * u, tipY - 13.5 * u, bcx + s * 18.5 * u, tipY - 7 * u);
      loop.quadTo(bcx + s * 23 * u, tipY - 1.5 * u, bcx + s * 17.5 * u, tipY + 3.6 * u);
      loop.quadTo(bcx + s * 8 * u, tipY + 5.2 * u, bcx, tipY);
      loop.close();
      fill.color = 0x38 << 24;
      cv.save(); cv.translate(0.5 * u, 0.9 * u); cv.drawPath(loop, fill); cv.restore();
      fill.color = gold; cv.drawPath(loop, fill);
      stroke.color = dark; stroke.width = 0.4 * u; cv.drawPath(loop, stroke);
      // adâncimea buclei și un fir de lumină
      const inner = new Path();
      inner.moveTo(bcx + s * 5 * u, tipY - 1.6 * u);
      inner.quadTo(bcx + s * 10 * u, tipY - 8.4 * u, bcx + s * 16.2 * u, tipY - 4.6 * u);
      inner.quadTo(bcx + s * 18.6 * u, tipY - 1.4 * u, bcx + s * 15.4 * u, tipY + 1.2 * u);
      inner.quadTo(bcx + s * 9 * u, tipY + 2.2 * u, bcx + s * 5 * u, tipY - 1.6 * u);
      inner.close();
      fill.color = dark; cv.drawPath(inner, fill);
      const shine = new Path();
      shine.moveTo(bcx + s * 4.5 * u, tipY - 5.2 * u);
      shine.quadTo(bcx + s * 9.5 * u, tipY - 11.2 * u, bcx + s * 16.5 * u, tipY - 7.2 * u);
      stroke.color = withAlpha(light, 0xD0); stroke.width = 0.5 * u; cv.drawPath(shine, stroke);
    }
  }

  /** Steaua de pe sigiliul de Crăciun, în locul inițialei. */
  function festiveStar(cv, cx, cy, r, color) {
    const star = new Path();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r;
      if (i === 0) star.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else star.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    star.close();
    fill.color = color; cv.drawPath(star, fill);
  }

  /**
   * Artificiile de la deschiderea unui dar de Anul Nou (doar în browser): se lasă noaptea peste pagină, rachetele urcă
   * și se sparg în aur și culori, iar jerba cea mare aprinde anul din scântei; apoi scânteile cad și lumina se întoarce.
   * Clipele sunt aceleași ca în sunet (tools/anulnou_sunet.py); aplicația le va urma în Festive.kt.
   * `cv` = pânza pusă peste pagină, `c` = contextul ei, deja la scara ecranului; pânza se scoate singură la sfârșit.
   */
  function fireworks(cv, c, W, H, year) {
    var TOTAL = 8.2, RISE = 0.7, s = Math.max(0.8, Math.min(W, H * 0.62) / 390);
    var SETS = [["#FFE9A8", "#F4D482", "#E8B84A"], ["#FFF6DC", "#FFE9A8", "#F4D482"], ["#FF9A7A", "#FFD0B8", "#F4D482"], ["#7FE0D0", "#D8FFF6", "#F4D482"], ["#C4A8FF", "#EDE0FF", "#F4D482"]];
    // rachetele: lansarea, locul (din lățime și din înălțime), culorile, câte scântei, puterea
    var ROCKETS = [[0.00, 0.27, 0.30, 0, 110, 1.00], [0.40, 0.74, 0.24, 1, 110, 1.05], [0.90, 0.50, 0.17, 2, 120, 1.15], [1.35, 0.17, 0.44, 3, 90, 0.85], [1.70, 0.84, 0.42, 4, 90, 0.85],
      [2.20, 0.36, 0.21, 0, 110, 1.00], [2.50, 0.66, 0.31, 1, 110, 1.00], [2.75, 0.16, 0.27, 0, 150, 1.25], [2.75, 0.84, 0.27, 0, 150, 1.25],
      [3.60, 0.14, 0.50, 0, 56, 0.60], [4.20, 0.87, 0.52, 1, 56, 0.60], [4.75, 0.30, 0.62, 0, 50, 0.55], [5.30, 0.72, 0.63, 1, 50, 0.50]];
    var T_YEAR = 2.75 + RISE, YX = W / 2, YY = H * 0.36;
    var parts = [], glow = [], i;
    for (i = 0; i < ROCKETS.length; i++) ROCKETS[i] = { at: ROCKETS[i][0], x: ROCKETS[i][1] * W, y: ROCKETS[i][2] * H, set: SETS[ROCKETS[i][3]], n: ROCKETS[i][4], p: ROCKETS[i][5], willow: ROCKETS[i][5] > 1.2, lean: (Math.random() - 0.5) * 50 * s, done: false };
    // scânteile anului: punctele cifrelor, luate dintr-o pânză ascunsă
    var year_ = [];
    try {
      var fs = Math.min(W * 0.4, H * 0.2), oc = document.createElement("canvas"), ow = Math.ceil(fs * 2.6), oh = Math.ceil(fs * 1.3);
      oc.width = ow; oc.height = oh;
      var o = oc.getContext("2d");
      // fără Georgia: cifrele anului, drepte
      o.font = "bold " + fs + "px 'Times New Roman', Times, serif"; o.textAlign = "center"; o.textBaseline = "middle"; o.fillStyle = "#fff";
      o.fillText(String(year), ow / 2, oh / 2);
      var px = o.getImageData(0, 0, ow, oh).data, g = fs / 27;
      for (var gy = g / 2; gy < oh; gy += g) for (var gx = g / 2; gx < ow; gx += g) {
        if (px[(Math.floor(gy) * ow + Math.floor(gx)) * 4 + 3] < 128) continue;
        var cset = SETS[Math.random() < 0.2 ? 1 : 0];
        year_.push({ tx: YX + gx - ow / 2 + (Math.random() - 0.5) * g * 0.5, ty: YY + gy - oh / 2 + (Math.random() - 0.5) * g * 0.5, fly: 0.5 + Math.random() * 0.35,
          fall: 6.0 + Math.random() * 0.6, vx: (Math.random() - 0.5) * 26 * s, col: cset[Math.floor(Math.random() * 3)], size: (1.25 + Math.random() * 0.85) * s, ph: Math.random() * 6.28 });
      }
    } catch (e) { year_ = []; }
    function burst(r) {
      var v0 = 330 * s * r.p;
      for (var j = 0; j < r.n; j++) {
        var a = Math.random() * 6.2832, shell = Math.random() < 0.38, v = v0 * (shell ? 0.94 + Math.random() * 0.1 : 0.3 + 0.62 * Math.sqrt(Math.random()));
        // jerba cea mare e o salcie de aur: scânteile ei trăiesc mai mult și se apleacă mai tare
        parts.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: (1.15 + Math.random() * 0.75) * (r.willow ? 1.5 : 1), col: r.set[Math.floor(Math.random() * 3)], size: (1.3 + Math.random() * 1.1) * s, ph: Math.random() * 6.28, g: (r.willow ? 92 : 62) * s, drag: 0.05 });
      }
      glow.push({ x: r.x, y: r.y, age: 0, r: 64 * s * r.p, col: r.set[0] });
    }
    var t0 = 0, last = 0;
    function frame(now) {
      if (!t0) { t0 = now; last = now; }
      var t = (now - t0) / 1000, dt = Math.min((now - last) / 1000, 0.05); last = now;
      if (t >= TOTAL) { cv.remove(); return; }
      c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
      c.clearRect(0, 0, W, H);
      // noaptea
      c.fillStyle = "rgba(6,7,16," + (0.82 * Math.min(t / 0.45, 1) * Math.max(0, Math.min((TOTAL - 0.15 - t) / 1.4, 1))).toFixed(3) + ")";
      c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = "lighter"; c.lineCap = "round";
      var j, p, u, a;
      // rachetele care urcă, cu dâra lor
      for (j = 0; j < ROCKETS.length; j++) {
        var r = ROCKETS[j];
        if (r.done || t < r.at) continue;
        u = (t - r.at) / RISE;
        if (u >= 1) { r.done = true; burst(r); continue; }
        var e = 1 - Math.pow(1 - u, 2.2), rx = r.x + r.lean * (1 - e), ry = H + 12 + (r.y - H - 12) * e;
        c.globalAlpha = 0.95; c.fillStyle = "#FFF6DC"; c.beginPath(); c.arc(rx, ry, 2.1 * s, 0, 6.2832); c.fill();
        for (var q = 0; q < 2; q++) parts.push({ x: rx + (Math.random() - 0.5) * 3 * s, y: ry + Math.random() * 6 * s, vx: (Math.random() - 0.5) * 22 * s, vy: (20 + Math.random() * 50) * s, age: 0, life: 0.28 + Math.random() * 0.3, col: "#F4D482", size: (0.8 + Math.random() * 0.7) * s, ph: 0, g: 40 * s, drag: 0.3 });
      }
      // fulgerul fiecărei jerbe
      for (j = glow.length - 1; j >= 0; j--) {
        var gl = glow[j]; gl.age += dt; u = gl.age / 0.22;
        if (u >= 1) { glow.splice(j, 1); continue; }
        var gr = gl.r * (0.5 + 0.9 * u), grad = c.createRadialGradient(gl.x, gl.y, 0, gl.x, gl.y, gr);
        grad.addColorStop(0, "rgba(255,246,220,1)"); grad.addColorStop(0.35, "rgba(244,212,130,0.45)"); grad.addColorStop(1, "rgba(244,212,130,0)");
        c.globalAlpha = 0.75 * (1 - u) * (1 - u); c.fillStyle = grad; c.beginPath(); c.arc(gl.x, gl.y, gr, 0, 6.2832); c.fill();
      }
      // scânteile: aerul le frânează, greutatea le apleacă, iar spre sfârșit pâlpâie
      for (j = parts.length - 1; j >= 0; j--) {
        p = parts[j]; p.age += dt;
        if (p.age >= p.life) { parts.splice(j, 1); continue; }
        var dr = Math.pow(p.drag, dt);
        p.vx *= dr; p.vy = p.vy * dr + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        u = p.age / p.life; a = Math.min(1, (1 - u) * 2.4);
        if (u > 0.5) a *= 0.55 + 0.45 * Math.sin(t * 38 + p.ph);
        c.globalAlpha = Math.max(0, a); c.strokeStyle = p.col; c.lineWidth = p.size;
        c.beginPath(); c.moveTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06); c.lineTo(p.x, p.y); c.stroke();
      }
      // anul, aprins din scântei
      if (t >= T_YEAR) for (j = 0; j < year_.length; j++) {
        p = year_[j];
        var x, y, tt = t - T_YEAR;
        if (t < p.fall) {
          u = Math.min(tt / p.fly, 1); e = 1 - Math.pow(1 - u, 3);
          x = YX + (p.tx - YX) * e; y = YY + (p.ty - YY) * e + Math.max(0, tt - p.fly) * 2.2 * s;
          a = (0.72 + 0.28 * Math.sin(t * 9 + p.ph)) * Math.min(1, tt / 0.12);
        } else {
          var tf = t - p.fall;
          x = p.tx + p.vx * tf; y = p.ty + (p.fall - T_YEAR - p.fly) * 2.2 * s + 150 * s * tf * tf;
          a = Math.max(0, 1 - tf / 1.1) * (0.6 + 0.4 * Math.sin(t * 30 + p.ph));
        }
        if (a <= 0) continue;
        c.globalAlpha = a * 0.22; c.fillStyle = p.col; c.beginPath(); c.arc(x, y, p.size * 2.6, 0, 6.2832); c.fill();
        c.globalAlpha = a; c.beginPath(); c.arc(x, y, p.size, 0, 6.2832); c.fill();
      }
      c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /** Același plic, dintr-o paletă dată direct: pentru plicurile din cartonașele de link, pe familii de culori. */
  function renderEnvelopePal(cv, w, h, pal, frameColor, title, from, secret, occasion, year) {
    const u = div(h, 100);                                   // unitatea: un procent din înălțime
    cv.drawColor(blend(frameColor, BLACK, 0.35));
    // corpul plicului
    const body = { left: mul(7, u), top: mul(9, u), right: sub(w, mul(7, u)), bottom: sub(h, mul(9, u)) };
    const paper = pal.dark ? blend(pal.background, WHITE, 0.10) : pal.background;
    fill.color = 0x50 << 24;
    cv.drawRoundRect(add(body.left, u), add(body.top, mul(1.6, u)), add(body.right, u), add(body.bottom, mul(1.6, u)), mul(2.4, u), fill);
    fill.color = paper;
    cv.drawRoundRect(body.left, body.top, body.right, body.bottom, mul(2.4, u), fill);
    const inkColor = ink(pal);
    const bcx = rcx(body);
    const tipY = add(body.top, mul(rh(body), 0.5));
    // clapa: un triunghi puțin mai închis sau mai deschis decât hârtia, cu marginea trasă fin
    const flap = new Path();
    flap.moveTo(add(body.left, mul(1.2, u)), add(body.top, mul(1.2, u)));
    flap.lineTo(sub(body.right, mul(1.2, u)), add(body.top, mul(1.2, u)));
    flap.lineTo(bcx, tipY);
    flap.close();
    fill.color = pal.dark ? blend(paper, WHITE, 0.07) : blend(paper, BLACK, 0.06);
    cv.drawPath(flap, fill);
    stroke.color = withAlpha(inkColor, 0x48); stroke.width = mul(0.4, u);
    cv.drawPath(flap, stroke);
    // un filet în culoarea vârfului, de jur împrejur, ca la rama tabloului
    stroke.color = withAlpha(pal.tip, 0x70); stroke.width = mul(0.3, u);
    const e = mul(2.6, u);
    cv.drawRoundRect(add(body.left, e), add(body.top, e), sub(body.right, e), sub(body.bottom, e), mul(1.4, u), stroke);
    // sigiliul: ceară în culoarea tulpinii, cu inel și inițiala
    const sr = mul(8.2, u);
    if (occasion) { festiveUnder(cv, u, body, pal, occasion, bcx, tipY, sr); if (occasion === 1) festiveBow(cv, u, pal, bcx, tipY); }
    fill.color = 0x40 << 24;
    cv.drawCircle(add(bcx, mul(0.5, u)), add(tipY, mul(0.9, u)), sr, fill);
    fill.color = pal.stem;
    cv.drawCircle(bcx, tipY, sr, fill);
    stroke.color = withAlpha(blend(pal.stem, WHITE, 0.35), 0xC0); stroke.width = mul(0.45, u);
    cv.drawCircle(bcx, tipY, mul(sr, 0.78), stroke);
    const bright = add(mul(0.299, red(pal.stem)), mul(0.587, green(pal.stem)), mul(0.114, blue(pal.stem))) > 140;
    const seal = { style: "F", italic: true, align: "center", size: mul(sr, 1.15), color: bright ? blend(pal.stem, BLACK, 0.7) : blend(pal.stem, WHITE, 0.85) };
    if (occasion === 2) festiveStar(cv, bcx, tipY, sr * 0.6, seal.color);
    else if (occasion === 3 && year) {
      // sigiliul Anului Nou poartă anul
      const yr = { style: "F", italic: false, bold: true, lining: true, align: "center", size: sr * 0.6, color: seal.color };
      cv.drawText(String(year), bcx, tipY + sr * 0.21, yr);
    }
    else cv.drawText("S", bcx, add(tipY, mul(sr, 0.4)), seal);
    // cele două rânduri, sub sigiliu
    const line = { style: "F", italic: true, align: "center", color: withAlpha(inkColor, 0xE6), size: mul(7.4, u) };
    const maxW = sub(rw(body), mul(14, u));
    while (cv.measureText(title, line) > maxW && line.size > mul(3, u)) line.size = mul(line.size, 0.94);
    cv.drawText(title, bcx, add(add(tipY, sr), mul(11.5, u)), line);
    line.size = mul(5.2, u); line.color = withAlpha(inkColor, 0xB0);
    while (cv.measureText(from, line) > maxW && line.size > mul(2.5, u)) line.size = mul(line.size, 0.94);
    cv.drawText(from, bcx, add(add(tipY, sr), mul(19.5, u)), line);
    // un dar cu gând secret își poartă ștampila pe plic
    if (secret) secretStamp(cv, add(body.left, mul(7, u)), add(body.top, mul(8, u)), mul(34, u), mul(9.5, u), pal, secret);
  }


  // ------------------------------------------------------------------ spatele cărții poștale (Composer.renderBack)

  /** Fața în mic, ca timbru pentru spate: o cincime din lățime, desenată cu grosimile micșorate la fel. */
  /**
   * Timbrul de pe spate: fața, micșorată la o cincime. E aceeași față, de pe aceeași coală, nu una compusă din nou la
   * mărimea timbrului. `front` = fața deja desenată (o pânză Canvas2D de w x h); fără ea, se desenează acum.
   */
  function stampFor(cv, w, h, dp, p, front) {
    const sw = Math.max(trunc(mul(w, 0.2)), 8), sh = Math.max(trunc(div(mul(sw, h), w)), 8);
    const st = cv.offscreen(sw, sh);
    st.w = sw; st.h = sh;
    let full = front;
    if (!full) { full = cv.offscreen(w, h); render(full, w, h, dp, p); }
    full.w = w; full.h = h;
    st.drawBitmap(full, 0, 0, sw, sh, 255);
    return st;
  }

  /** Rupe gândul în rânduri care încap în lățime; rândurile scrise de om rămân rânduri. */
  function wrapNote(cv, note, paint, width) {
    const lines = [];
    for (const para of String(note).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/).filter((x) => x.length)) {
        const tryLine = line ? line + " " + word : word;
        if (cv.measureText(tryLine, paint) <= width) { line = tryLine; continue; }
        if (line) lines.push(line);
        line = word;
        // un cuvânt mai lat decât cartea se rupe pe litere
        while (cv.measureText(line, paint) > width && line.length > 1) {
          let k = line.length - 1;
          while (k > 1 && cv.measureText(line.slice(0, k), paint) > width) k--;
          lines.push(line.slice(0, k)); line = line.slice(k);
        }
      }
      lines.push(line);
    }
    return lines;
  }

  /**
   * Spatele: aceeași ramă și aceeași hârtie ca fața, un ecou foarte palid al compoziției ca filigran, gândul scris
   * cu serif italic, semnatarul și data jos-dreapta, iar sus-dreapta fața în mic, ca timbru, cu ștampila datei.
   */
  function renderBack(cv, w, h, dp0, p, note, signed, stampDate, stamp, secret, occasion, occasionLabel) {
    const dp = f(dp0);
    const pl = plan(w, h, p);
    const r = pl.r, pal = pl.pal;
    const inner = innerRect(w, h, pl);
    const m = Math.min(w, h);
    stroke.shader = null; fill.shader = null;
    frameUnder(cv, w, h, dp, pl, p.seed);
    cv.save();
    cv.clipRect(inner.left, inner.top, inner.right, inner.bottom);
    background(cv, inner, dp, r, pal, pl.texture);

    // filigranul: compoziția, mare și aproape ștearsă
    // la un tablou care păstrează desenul, filigranul e chiar desenul
    const rd = p.gen >= 5 ? read5(p.strokes) : null, style = rd ? styleOf5(p, rd) : TODAY;
    if (style !== TODAY) {
      const placed = place5(rd, inner);
      cv.saveLayerAlpha(inner.left, inner.top, inner.right, inner.bottom, 0x1A);
      scaleAt(cv, F(1.35), F(1.35), f(placed.cx), f(placed.cy));
      for (let i = 0; i < placed.shapes.length; i++) strokePts5(cv, placed.shapes[i].pts, 0, 0, pal.stem, 17 * dp / 3);
      cv.restore();
    }
    const lay = layout(style !== TODAY ? [] : todayStrokes(p), inner, pl.family, p.gen);
    const dpE = mul(dp, lay.scale);
    amount = lay.amount;
    try {
      if (lay.strokes.length > 0) {
        const sinuous = mul(add(0.2, mul(r.nextFloat(), 0.8)), add(0.5, mul(sub(1, p.nervous), 0.8)));
        const extraSmooth = pl.family === "RIBBONS" || pl.family === "WAVES" ? 0.5 : 0;
        const spines = lay.strokes.map((s) => undulate(s, sinuous, r, dpE, Math.min(1, add(p.nervous, extraSmooth))));
        cv.saveLayerAlpha(inner.left, inner.top, inner.right, inner.bottom, 0x1A);
        scaleAt(cv, F(1.35), F(1.35), lay.cx, lay.cy);
        draw(cv, dpE, new Random(long(p.seed * 13n + 5n)), pal, spines, p, pl.family, true);
        cv.restore();
      }
    } finally { amount = 1; }

    const inkColor = ink(pal);
    const margin = mul(m, 0.09);
    let textTop = add(inner.top, margin);

    // timbrul: fața în mic, ușor înclinată, pe o margine de hârtie; ștampila rotundă peste colțul lui
    if (stamp) {
      const sw = stamp.w, sh = stamp.h;
      const right = sub(inner.right, margin), top = add(inner.top, margin);
      const e = mul(dp, 4);
      cv.save();
      rotateAt(cv, -3, sub(right, div(sw, 2)), add(top, div(sh, 2)));
      fill.color = blend(pal.background, WHITE, 0.55);
      cv.drawRect(sub(sub(right, sw), e), sub(top, e), add(right, e), add(add(top, sh), e), fill);
      cv.drawBitmapAt(stamp, sub(right, sw), top);
      cv.restore();
      // ștampila: două cercuri și data, cu cerneală rară
      const cx = sub(sub(right, sw), mul(m, 0.02)), cy = sub(add(top, sh), mul(m, 0.01));
      // un dar de ocazie (1 = zi de naștere, 2 = Crăciun) are ștampila lui, mai mare: semnul, urarea și data
      const occ = occasion && occasionLabel ? occasion : 0;
      const rad = mul(m, occ ? 0.098 : 0.075);
      stroke.color = withAlpha(inkColor, 0x80); stroke.width = mul(1.3, dp);
      cv.drawCircle(cx, cy, rad, stroke);
      stroke.width = mul(0.8, dp);
      cv.drawCircle(cx, cy, mul(rad, 0.78), stroke);
      if (!occ) {
        const tiny = { style: "F", align: "center", color: withAlpha(inkColor, 0x90), size: mul(rad, 0.34), letterSpacing: F(0.12) };
        cv.drawText("SEVA", cx, sub(cy, mul(rad, 0.08)), tiny);
        tiny.size = mul(rad, 0.26); tiny.letterSpacing = F(0.04);
        cv.drawText(stampDate, cx, add(cy, mul(rad, 0.3)), tiny);
      } else {
        const sy = sub(cy, mul(rad, 0.44));
        stroke.color = withAlpha(inkColor, 0x90); stroke.width = mul(0.9, dp);
        if (occ === 1) {
          // o lumânare: trupul, talpa și flacăra
          cv.drawLine(cx, sub(sy, mul(rad, 0.10)), cx, add(sy, mul(rad, 0.16)), stroke);
          cv.drawLine(sub(cx, mul(rad, 0.10)), add(sy, mul(rad, 0.16)), add(cx, mul(rad, 0.10)), add(sy, mul(rad, 0.16)), stroke);
          fill.color = withAlpha(inkColor, 0x90);
          cv.drawCircle(cx, sub(sy, mul(rad, 0.19)), mul(rad, 0.06), fill);
        } else if (occ === 3) {
          // o jerbă de artificii: opt raze în jurul unui gol, cele patru drepte mai lungi
          const a0 = mul(rad, 0.07), a1 = mul(rad, 0.19), d0 = mul(rad, 0.045), d1 = mul(rad, 0.105);
          cv.drawLine(add(cx, a0), sy, add(cx, a1), sy, stroke); cv.drawLine(sub(cx, a0), sy, sub(cx, a1), sy, stroke);
          cv.drawLine(cx, add(sy, a0), cx, add(sy, a1), stroke); cv.drawLine(cx, sub(sy, a0), cx, sub(sy, a1), stroke);
          cv.drawLine(add(cx, d0), add(sy, d0), add(cx, d1), add(sy, d1), stroke); cv.drawLine(sub(cx, d0), sub(sy, d0), sub(cx, d1), sub(sy, d1), stroke);
          cv.drawLine(add(cx, d0), sub(sy, d0), add(cx, d1), sub(sy, d1), stroke); cv.drawLine(sub(cx, d0), add(sy, d0), sub(cx, d1), add(sy, d1), stroke);
        } else {
          // un fulg: trei linii încrucișate
          const fl = mul(rad, 0.17), hx = mul(fl, 0.5), hy = mul(fl, 0.8660254);
          cv.drawLine(sub(cx, fl), sy, add(cx, fl), sy, stroke);
          cv.drawLine(sub(cx, hx), sub(sy, hy), add(cx, hx), add(sy, hy), stroke);
          cv.drawLine(sub(cx, hx), add(sy, hy), add(cx, hx), sub(sy, hy), stroke);
        }
        const tiny = { style: "F", align: "center", color: withAlpha(inkColor, 0x90), size: mul(rad, 0.21), letterSpacing: F(0.08) };
        while (cv.measureText(occasionLabel, tiny) > mul(rad, 1.42) && tiny.size > mul(rad, 0.1)) tiny.size = mul(tiny.size, 0.94);
        cv.drawText(occasionLabel, cx, add(cy, mul(rad, 0.02)), tiny);
        tiny.size = mul(rad, 0.2); tiny.letterSpacing = F(0.04);
        cv.drawText(stampDate, cx, add(cy, mul(rad, 0.34)), tiny);
      }
      textTop = add(add(top, sh), mul(margin, 0.9));
    }

    // ștampila de secret, sus-stânga, ușor strâmbă, ca pusă de mână
    if (secret) secretStamp(cv, add(inner.left, margin), add(add(inner.top, margin), mul(m, 0.02)), mul(m, 0.40), mul(m, 0.105), pal, secret);

    // gândul: ca scrisul pe o carte poștală, aliniat la stânga, aerisit; se micșorează până încape
    const tp = { style: "F", italic: true, align: "left", color: withAlpha(inkColor, 0xE6), size: mul(m, 0.052) };
    const width = Math.max(trunc(sub(rw(inner), mul(2, margin))), 10);
    const maxH = sub(sub(sub(inner.bottom, mul(margin, 1.5)), mul(m, 0.06)), textTop);
    // înălțimea unui rând, ca la seriful din Android (urcuș 1,07 + coborâș 0,29), cu rândurile rărite de 1,28 ori
    const pitch = () => tp.size * 1.362 * 1.28;
    let lines;
    for (;;) {
      lines = note ? wrapNote(cv, note, tp, width) : [];
      if (lines.length * pitch() <= maxH || tp.size <= mul(m, 0.024)) break;
      tp.size = mul(tp.size, 0.92);
    }
    cv.save();
    cv.translate(add(inner.left, margin), textTop);
    lines.forEach((ln, i) => cv.drawNoteLine(ln, 0, tp.size * 1.069 + i * pitch(), tp));
    cv.restore();

    // semnatarul și data, ca semnătura de pe față
    text.size = mul(m, 0.026);
    text.color = withAlpha(inkColor, 0xD0);
    cv.drawText(signed, sub(inner.right, mul(m, 0.05)), sub(inner.bottom, mul(m, 0.05)), text);
    cv.restore();
    frameOver(cv, inner, dp, pal, pl.doubleLine);
  }

  /** Data de pe ștampila timbrului: 12.11.2026 */
  function stampDate(at) { const d = new Date(at); return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`; }

  // ------------------------------------------------------------------ codul unui dar (Codec.kt)

  const CODE_VERSION = 7, GEN = 7;

  /**
   * Coala: orice tablou se compune mereu la aceeași mărime (ca în aplicație, Composer.SHEET_*), apoi doar se mărește sau
   * se micșorează unde e arătat. Compoziția nu are voie să afle cât de mare e locul: unele alegeri țin de mărime
   * (câte fire de granulație are hârtia), iar un număr diferit de alegeri mută tot ce se trage la sorți după ele.
   */
  const SHEET = { w: 1080, h: 1800, dp: 3 };
  const TIER_NAMES = { ro: [null, "Piesă rară", "Piesă de colecție", "Seva de aur"], en: [null, "Rare piece", "Collector's piece", "Golden Seva"],
    it: [null, "Pezzo raro", "Pezzo da collezione", "Seva d'oro"], es: [null, "Pieza rara", "Pieza de colección", "Seva de oro"] };

  /**
   * Din codul de după # al unui link: tabloul, cu tot ce poartă. Întoarce null dacă nu e un cod de Seva.
   * newer = vine de la o Seva mai nouă decât pagina; atunci nu ghicim tabloul.
   */
  /**
   * Codul, cum călătorește în link: cu o bară „/” după fiecare 40 de semne. WhatsApp pe iPhone nu recunoaște ca link un
   * șir lung și legat de litere și cifre de după # (probat pe 29 nov. 2026: 1000 de semne legate ajung tăiate de tot,
   * iar 2000 și 4000 cu o pauză la fiecare 40 ajung întregi). Bara nu face parte din alfabetul codului, așa că
   * aplicația de Android o sare singură la citire, chiar și cea veche (android.util.Base64 trece peste semnele străine).
   */
  const LINK_GROUP = 40;
  function linkCode(code) { return String(code).replace(new RegExp("(.{" + LINK_GROUP + "})(?=.)", "g"), "$1/"); }
  /**
   * Codul obișnuit, din ce a venit în link: fără bare. Înțelege și forma de o zi a linkurilor /d/ (29 nov. 2026):
   * „s” în față, apoi „00” pentru „0”, „01” pentru „-”, „02” pentru „_”.
   */
  function codeFromLink(text) {
    text = String(text).replace(/[\/\s]/g, "");
    if (text.charAt(0) !== "s") return text;
    return text.slice(1).replace(/0([012])/g, (m, d) => (d === "0" ? "0" : d === "1" ? "-" : "_"));
  }

  function decode(code) {
    try {
      let b64 = String(code).replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const bin = atob(b64);
      const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      let o = 0;
      const u8 = () => { if (o >= u.length) throw new Error("scurt"); return u[o++]; };
      const u16 = () => { const hi = u8(); return (hi << 8) | u8(); };
      const i64 = () => { let v = 0n; for (let i = 0; i < 8; i++) v = (v << 8n) | BigInt(u8()); return BigInt.asIntN(64, v); };
      const str = (n) => { if (o + n > u.length) throw new Error("scurt"); const t = new TextDecoder("utf-8").decode(u.subarray(o, o + n)); o += n; return t; };
      const blank = (t) => t.trim().length === 0;
      const unzig = () => {
        let z = 0, shift = 0;
        for (;;) { const b = u8(); z |= (b & 0x7F) << shift; if ((b & 0x80) === 0) break; shift += 7; if (shift > 28) throw new Error("lung"); }
        return (z >>> 1) ^ -(z & 1);
      };

      const version = u8();
      if (version < 1 || version > 127) return null;
      if (version > CODE_VERSION) return { newer: true, version };
      const seed = i64();
      const createdAt = Number(i64());
      const nervous = u8(), slow = u8();
      let light = 255, battery = 255;
      if (version >= 2) { light = u8(); battery = u8(); }
      // semnele instalărilor (cine l-a făcut, cine l-a trimis): pagina de dar nu are ce face cu ele, aplicația da
      let aid = 0n, fromId = 0n, sender = "";
      if (version >= 3) { aid = i64(); fromId = i64(); }
      const author = str(u8());
      let from = author;
      if (version >= 3) { sender = str(u8()); if (!blank(sender)) from = sender; }
      let note = null, noteBy = null, noteAt = 0, by = "";
      // de la versiunea 7, generația și semnele vin înaintea spatelui, iar spatele doar dacă există
      let gen = 0, flags = 0;
      if (version >= 7) { gen = u8(); flags = u8(); }
      if ((version >= 4 && version <= 6) || (version >= 7 && (flags & 4) !== 0)) {
        noteAt = Number(i64());
        const t = str(u16());
        by = str(u8());
        if (!blank(t)) { note = t; noteBy = blank(by) ? null : by; }
      }
      if (version === 5 || version === 6) gen = u8();
      if (version === 6) flags = u8();
      const burned = (flags & 2) !== 0;
      const secret = !burned && note !== null && (flags & 1) !== 0;
      if (burned) { note = null; noteBy = blank(by) ? null : by; }
      // ocazia darului, în doi biți din semne: 0 = fără, 1 = zi de naștere, 2 = Crăciun (3 = necunoscută, ca fără)
      let occasion = version >= 7 ? (flags >> 3) & 3 : 0;
      // un dar de ocazie fără gând are totuși spate: ștampila, semnatarul și data
      if (occasion && noteBy === null) noteBy = blank(by) ? null : by;
      const n = u8();
      const strokes = [];
      for (let i = 0; i < n; i++) {
        const m = u8(), pts = [];
        if (version >= 7) {
          // primul punct întreg, al doilea ca diferență, restul ca diferență a diferențelor
          let px = 0, py = 0, dx = 0, dy = 0;
          for (let k = 0; k < m; k++) {
            let x, y;
            if (k === 0) { x = u16(); y = u16(); }
            else if (k === 1) { x = px + unzig(); y = py + unzig(); }
            else { x = px + dx + unzig(); y = py + dy + unzig(); }
            if (x < 0 || x > 65535 || y < 0 || y > 65535) throw new Error("grila");
            if (k >= 1) { dx = x - px; dy = y - py; }
            px = x; py = y;
            pts.push([x, y]);
          }
        } else for (let k = 0; k < m; k++) { const x = u16(); pts.push([x, u16()]); }
        strokes.push(pts);
      }
      return { version, seed, createdAt, nervous, slow, light, battery, author, from: blank(from) ? null : from,
        note, noteBy, noteAt, gen, secret, burned, occasion, strokes, newer: gen > GEN,
        aid: String(aid), fromId: String(fromId), sender, by };
    } catch (e) { return null; }
  }

  /**
   * Codul unui dar, ca Codec.encode din aplicație (versiunea 7): același tablou dă același cod, octet cu octet.
   * p: tabloul cu întregii din cod: { seed, createdAt, nervous, slow, light, battery (0..255), aid, author, gen,
   *    note, noteBy, noteAt, secret, burned, occasion, strokes: [[[x, y]...]...] pe grila 0..65535 }.
   * sender, senderId: numele și semnul celui care dăruiește.
   */
  function encode(p, sender, senderId) {
    const out = [];
    const u8 = (v) => { out.push(v & 0xFF); };
    const u16 = (v) => { u8(v >> 8); u8(v); };
    const i64 = (v) => { const x = BigInt.asUintN(64, BigInt(v || 0)); for (let i = 7; i >= 0; i--) out.push(Number((x >> BigInt(i * 8)) & 0xFFn)); };
    const utf8 = (s, max) => { const b = Array.from(new TextEncoder().encode(s || "")); return max ? b.slice(0, max) : b; };
    const bytes = (b) => { for (let i = 0; i < b.length; i++) out.push(b[i]); };
    // un număr mic, cu semn, pe cât mai puțini octeți: zigzag, apoi câte 7 biți, cu bitul de sus ca „mai urmează”
    const zig = (v) => { let z = (v << 1) ^ (v >> 31); while ((z & ~0x7F) !== 0) { u8((z & 0x7F) | 0x80); z >>>= 7; } u8(z); };
    const step = (v, top) => coerce(trunc(f(f(v / top) * top)), 0, top);     // (fracția * 255f).toInt(), cum scrie aplicația

    u8(CODE_VERSION);
    i64(p.seed); i64(p.createdAt);
    u8(step(p.nervous, 255)); u8(step(p.slow, 255));
    u8(p.light === 255 || p.light < 0 ? 255 : step(p.light, 254)); u8(p.battery === 255 || p.battery < 0 ? 255 : step(p.battery, 254));
    i64(p.aid); i64(senderId);
    const name = utf8(p.author, 80); u8(name.length); bytes(name);
    const who = utf8(sender, 80); u8(who.length); bytes(who);
    const note = utf8((p.note || "").substring(0, NOTE_MAX));
    // ocazia darului stă în doi biți din semne (8 și 16); un dar de ocazie are spate și fără gând
    const occasion = coerce(p.occasion | 0, 0, 3);
    const signed = note.length > 0 || !!p.burned || occasion !== 0;
    u8(p.gen);
    u8((p.secret && note.length > 0 ? 1 : 0) | (p.burned ? 2 : 0) | (signed ? 4 : 0) | (occasion << 3));
    if (signed) {
      i64(p.noteAt);
      u16(note.length); bytes(note);
      const by = utf8(p.noteBy, 80); u8(by.length); bytes(by);
    }
    const strokes = p.strokes.slice(0, 255);
    u8(strokes.length);
    for (const s of strokes) {
      const pts = s.slice(0, 255);
      u8(pts.length);
      let px = 0, py = 0, dx = 0, dy = 0;
      pts.forEach((q, i) => {
        const x = q[0], y = q[1];
        if (i === 0) { u16(x); u16(y); }
        else if (i === 1) { zig(x - px); zig(y - py); }
        else { zig((x - px) - dx); zig((y - py) - dy); }
        if (i >= 1) { dx = x - px; dy = y - py; }
        px = x; py = y;
      });
    }
    let bin = "";
    for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  const NOTE_MAX = 240;

  /**
   * Familia de culori a plicului din cartonașul de link (Composer.envelopeKey): l sau d (hârtie deschisă sau închisă)
   * și una din șase nuanțe de sigiliu, cea mai apropiată de tulpina tabloului. Aceleași ca în tools/plicuri.js.
   */
  function envelopeKey(p) {
    const pal = plan(1200, 630, p).pal;
    let h = colorToHSV(pal.stem);
    if (h[1] < F(0.12)) h = colorToHSV(pal.background);
    const centers = [15, 42, 140, 185, 220, 290];
    let best = 0, bestD = 999;
    centers.forEach((c, i) => {
      let d = Math.abs(f(h[0] - c));
      if (d > 180) d = f(360 - d);
      if (d < bestD) { bestD = d; best = i; }
    });
    return (pal.dark ? "d" : "l") + best;
  }

  /** Semnătura de pe tablou, ca Renders.signature: „autor · 12 noiembrie 2026, 10:00”, pe ora telefonului. */
  function signature(author, at, lang) {
    const d = new Date(at), two = (x) => String(x).padStart(2, "0");
    let month;
    try { month = new Intl.DateTimeFormat(lang || "ro", { month: "long" }).format(d); } catch (e) { month = String(d.getMonth() + 1); }
    const date = `${d.getDate()} ${month} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
    return author && author.trim().length ? `${author} · ${date}` : date;
  }

  /** Parametrii compozitorului pentru un dar decodat. */
  function paramsFromPiece(piece, lang) {
    return paramsFromCase({ strokes: piece.strokes, nervous: piece.nervous, slow: piece.slow, light: piece.light, battery: piece.battery,
      seed: piece.seed, gen: piece.gen, signature: signature(piece.author, piece.createdAt, lang),
      tierLabel: piece.gen >= 4 ? (TIER_NAMES[lang] || TIER_NAMES.en)[tierOf(piece.seed)] : null });
  }

  // ------------------------------------------------------------------ planșa de desen (Composer.renderBlank, Composer.distill)

  /** Cartea goală, înainte de gest: aceeași ramă și aceeași hârtie pe care se va naște tabloul. Întoarce cerneala potrivită hârtiei. */
  function renderBlank(cv, w, h, dp0, p) {
    const dp = f(dp0);
    const pl = plan(w, h, p);
    const inner = innerRect(w, h, pl);
    stroke.shader = null; fill.shader = null;
    frameUnder(cv, w, h, dp, pl, p.seed);
    cv.save();
    cv.clipRect(inner.left, inner.top, inner.right, inner.bottom);
    background(cv, inner, dp, pl.r, pl.pal, pl.texture);
    cv.restore();
    frameOver(cv, inner, dp, pl.pal, pl.doubleLine);
    return ink(pl.pal);
  }

  /** Codec.q: un număr 0..1 pe grila 0..65535 (Math.round din Java: jumătățile urcă). */
  const grid = (v) => Math.floor(f(coerce(f(v), 0, 1) * 65535) + 0.5);
  /** Lumina și bateria, cum ajung în cod: 255 = necunoscut; altfel întâi pe 255 de trepte (Composer.q8), apoi pe 254 (Codec). */
  const sense = (v) => (v === undefined || v === null || v < 0 ? 255 : coerce(trunc(mul(f(trunc(mul(coerce(f(v), 0, 1), 255)) / 255), 254)), 0, 254));

  /**
   * Din gesturile brute, esența lor, ca Composer.distill: fiecare formă netezită și reeșantionată pe grila codului,
   * plus cât de agitat și cât de lent a fost totul.
   * raw: [{ points: [{x, y}...], times: [milisecunde întregi...] }], în coordonatele cărții de w pe h.
   * Întoarce forma din cod: { strokes: [[[x, y]...]...] pe grila 0..65535, nervous și slow 0..255, light și battery 0..254 sau 255 }.
   */
  function distill(raw, w, h, light, battery) {
    const usable = [];
    for (const st of raw) {
      if (st.points.length >= 2) usable.push(st);
      else if (st.points.length === 1) {
        // un singur punct e tot un gest, cel mai mic: un mugur scurt, în sus, exact unde s-a atins
        const q = st.points[0], t0 = st.times.length ? st.times[0] : 0;
        usable.push({ points: [pt(f(q.x), add(q.y, mul(h, 0.015))), pt(f(q.x), sub(q.y, mul(h, 0.015)))], times: [t0, t0 + 150] });
      }
    }
    if (usable.length === 0) {
      const pts = [];
      for (let i = 0; i <= 20; i++) { const t = div(i, 20); pts.push([grid(add(0.5, mul(sin(mul(t, 3.1416)), 0.04))), grid(sub(0.78, mul(t, 0.56)))]); }
      return { strokes: [pts], nervous: 25, slow: 127, light: sense(light), battery: sense(battery) };
    }
    let turn = 0, len = 0, dur = 0;
    const strokes = [], TWO_PI = F(2 * Math.PI);
    for (const s of usable) {
      let pts = s.points.map((q) => pt(div(q.x, w), div(q.y, h)));
      for (let i = 2; i < pts.length; i++) {
        const a1 = atan2(sub(pts[i - 1].y, pts[i - 2].y), sub(pts[i - 1].x, pts[i - 2].x));
        const a2 = atan2(sub(pts[i].y, pts[i - 1].y), sub(pts[i].x, pts[i - 1].x));
        let da = sub(a2, a1);
        while (da > Math.PI) da = sub(da, TWO_PI);
        while (da < -Math.PI) da = add(da, TWO_PI);
        turn = add(turn, Math.abs(da));
      }
      len = add(len, length(pts));
      dur = add(dur, f(Math.max(1, Math.round(s.times[s.times.length - 1]) - Math.round(s.times[0])) / 1000));
      for (let k = 0; k < 3; k++) pts = chaikin(pts);
      strokes.push(resample(pts, 60).map((q) => [grid(q.x), grid(q.y)]));
    }
    // temperamentul pe aceeași scară ca în cod (0..255)
    const nervous = trunc(mul(Math.min(1, div(div(turn, Math.max(len, F(0.05))), 40)), 255));
    const slow = trunc(mul(Math.min(1, div(div(dur, Math.max(len, F(0.05))), 6)), 255));
    return { strokes, nervous, slow, light: sense(light), battery: sense(battery) };
  }

  return { Random, colorToHSV, HSVToColor, blend, withAlpha, hex, Palette, pickPalette, plan, innerRect, fit, layout, paramsFromCase, planInfo,
    render, ink, Path, Recorder, Canvas2D, NullCanvas,
    renderEnvelope, decode, signature, paramsFromPiece, CODE_VERSION, GEN, SHEET,
    renderBack, stampFor, stampDate, renderEnvelopePal, festiveYear, fireworks,
    tierOf, renderBlank, distill, distill5, strokeBytes, STROKE_BUDGET, styleOf, read5, drawing5, STYLE_NAMES, todayStrokes, encode, envelopeKey, NOTE_MAX, features, linkCode, codeFromLink,
    ARMONIE, NEON, PASTEL, TUS, BRUT, REGISTERS, _internals: { f, F, hsv, luminance, contrast, mix, generate, wobble } };
});
