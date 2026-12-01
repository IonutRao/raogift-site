// Seva, atelierul de probă: felurile noi de a compune, încă în lucru. Nimic de aici nu e în aplicație.
// Toate desenează doar din forme (linii, poligoane, cercuri cu transparență), fără estompare, ca să poată fi făcute
// la fel pe Android și în pagină. Culorile vin din paleta Sevei pentru sămânța tabloului.
(function (root) {
  "use strict";
  var W = 1080, H = 1800;
  function rng(seed) {
    var a = seed >>> 0;
    var r = function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    r.g = function () { var u = 0, v; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
    r.in = function (lo, hi) { return lo + (hi - lo) * r(); };
    return r;
  }
  function rgb(c) { c = c >>> 0; return [(c >> 16) & 255, (c >> 8) & 255, c & 255]; }
  function col(c, a) { var v = rgb(c); return "rgba(" + v[0] + "," + v[1] + "," + v[2] + "," + (a === undefined ? 1 : a) + ")"; }
  function mix(a, b, t) { t = Math.max(0, Math.min(1, t)); var x = rgb(a), y = rgb(b); return (Math.round(x[0] + (y[0] - x[0]) * t) << 16) | (Math.round(x[1] + (y[1] - x[1]) * t) << 8) | Math.round(x[2] + (y[2] - x[2]) * t); }
  function lum(c) { var v = rgb(c); return (v[0] * 0.299 + v[1] * 0.587 + v[2] * 0.114) / 255; }
  var BLACK = 0x000000, WHITE = 0xFFFFFF;

  function trace(c, pts) { c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (var i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y); }
  function centroid(pts) { var x = 0, y = 0; pts.forEach(function (q) { x += q.x; y += q.y; }); return { x: x / pts.length, y: y / pts.length }; }
  function inside(pts, x, y) { var c = false; for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) { if (((pts[i].y > y) !== (pts[j].y > y)) && (x < (pts[j].x - pts[i].x) * (y - pts[i].y) / (pts[j].y - pts[i].y) + pts[i].x)) c = !c; } return c; }
  function length(pts) { var l = 0; for (var i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return l; }
  function middle(shapes) { var all = []; shapes.forEach(function (s) { s.pts.forEach(function (q) { all.push(q); }); }); return centroid(all); }
  function ribbon(pts, half) {
    var L = [], R = [];
    for (var i = 0; i < pts.length; i++) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], t = Math.atan2(b.y - a.y, b.x - a.x) + 1.5708, k = half * (0.55 + 0.45 * Math.sin(i / (pts.length - 1) * 3.1416));
      L.push({ x: pts[i].x + Math.cos(t) * k, y: pts[i].y + Math.sin(t) * k }); R.push({ x: pts[i].x - Math.cos(t) * k, y: pts[i].y - Math.sin(t) * k }); }
    return L.concat(R.reverse());
  }
  function grain(c, r, n, color, a) { c.fillStyle = col(color, a); for (var i = 0; i < n; i++) { c.beginPath(); c.arc(r() * W, r() * H, r.in(0.6, 1.8), 0, 6.2832); c.fill(); } }
  function frame(c, mat, line, wid) { c.lineWidth = wid; c.strokeStyle = mat; c.strokeRect(wid / 2, wid / 2, W - wid, H - wid); c.lineWidth = 3; c.strokeStyle = line; c.strokeRect(wid + 10, wid + 10, W - 2 * wid - 20, H - 2 * wid - 20); }

  // ---------------------------------------------------------------- desenul păstrat
  // Linia rămâne exact cum a fost trasă. Formele închise primesc culoare, iar tabloul crește doar pe lângă desen.
  function twig(c, r, x, y, a, len, depth, leaf, tip) {
    var x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a + 0.3) * len * 0.5, y + Math.sin(a + 0.3) * len * 0.5, x2, y2);
    c.lineWidth = 1.2 + depth * 1.1; c.strokeStyle = col(leaf, 0.9); c.stroke();
    if (depth <= 1) { c.beginPath(); c.arc(x2, y2, r.in(4, 8), 0, 6.2832); c.fillStyle = col(r() < 0.6 ? tip : leaf, 0.9); c.fill(); return; }
    twig(c, r, x2, y2, a + r.in(0.35, 0.8), len * r.in(0.5, 0.7), depth - 1, leaf, tip); twig(c, r, x2, y2, a - r.in(0.35, 0.8), len * r.in(0.5, 0.7), depth - 1, leaf, tip);
  }
  function faithful(c, shapes, pal, seed) {
    var r = rng(seed), dark = pal.dark, paper = pal.background, shade = dark ? BLACK : mix(paper, 0x3A2A18, 0.85), light = mix(paper, WHITE, dark ? 0.35 : 0.8);
    var line = pal.stem, deep = mix(line, BLACK, 0.45), leaf = pal.accents[4], tip = pal.tip;
    var fills = pal.ramp.map(function (f) { return mix(f, paper, dark ? 0.15 : 0.3); });
    c.fillStyle = col(paper); c.fillRect(0, 0, W, H);
    for (var i = 0; i < 14; i++) { c.lineWidth = 60; c.strokeStyle = col(shade, 0.012 + i * 0.0025); c.strokeRect(-30 + i * 6, -30 + i * 6, W + 60 - i * 12, H + 60 - i * 12); }
    grain(c, r, 2600, dark ? light : shade, dark ? 0.05 : 0.07);
    var mid = middle(shapes), k = dark ? 2.2 : 1;
    c.lineCap = "round"; c.lineJoin = "round";
    // umbra desenului pe hârtie: copii întunecate, tot mai departe și mai șterse
    [[7, 11, 0.10], [12, 18, 0.07], [18, 26, 0.045]].forEach(function (o) { c.save(); c.translate(o[0], o[1]);
      shapes.forEach(function (s) { trace(c, s.pts); if (s.closed) { c.fillStyle = col(shade, o[2] * k); c.fill(); } c.lineWidth = 22; c.strokeStyle = col(shade, o[2] * k); c.stroke(); }); c.restore(); });
    // formele închise primesc culoare, cu o lumină înăuntru
    shapes.forEach(function (s, n) { if (!s.closed) return; var f = fills[n % fills.length], cen = centroid(s.pts);
      if (s.depth % 2) f = mix(f, line, 0.38);
      trace(c, s.pts); c.fillStyle = col(f, s.depth ? 0.92 : 0.8); c.fill();
      if (s.dot) return;
      for (var j = 1; j <= 5; j++) { var sc = 1 - j * 0.13; c.beginPath(); s.pts.forEach(function (q, m) { var x = cen.x - 14 * j * s.size + (q.x - cen.x) * sc, y = cen.y - 18 * j * s.size + (q.y - cen.y) * sc; if (m) c.lineTo(x, y); else c.moveTo(x, y); }); c.closePath(); c.fillStyle = col(light, 0.085); c.fill(); } });
    // ce crește pe lângă: rămurele scurte, doar în afară, și puncte de polen
    shapes.forEach(function (s) { if (s.len < 140) return; var cen = s.closed ? centroid(s.pts) : mid, acc = 0, next = r.in(30, 80);
      for (var i = 1; i < s.pts.length - 1; i++) { acc += Math.hypot(s.pts[i].x - s.pts[i - 1].x, s.pts[i].y - s.pts[i - 1].y); if (acc < next) continue; acc = 0; next = r.in(60, 120);
        var q = s.pts[i], a = Math.atan2(q.y - cen.y, q.x - cen.x) + r.in(-0.5, 0.5), len = r.in(34, 88), ex = q.x + Math.cos(a) * len * 1.3, ey = q.y + Math.sin(a) * len * 1.3;
        if (ex < 60 || ex > W - 60 || ey < 60 || ey > H - 60) continue;
        if (shapes.some(function (o) { return o.closed && inside(o.pts, ex, ey); })) continue;
        twig(c, r, q.x, q.y, a, len, 3, leaf, tip); } });
    for (i = 0; i < 90; i++) { var a = r() * 6.2832, d = r.in(260, 620), x = mid.x + Math.cos(a) * d * 0.8, y = mid.y + Math.sin(a) * d; if (x < 70 || x > W - 70 || y < 70 || y > H - 70) continue; c.beginPath(); c.arc(x, y, r.in(2, 6), 0, 6.2832); c.fillStyle = col(r() < 0.5 ? tip : leaf, r.in(0.25, 0.6)); c.fill(); }
    // linia omului: o parte întunecată dedesubt, linia, o dungă de lumină deasupra
    shapes.forEach(function (s) { var w = 17;
      c.save(); c.translate(2.5, 3.5); trace(c, s.pts); c.lineWidth = w; c.strokeStyle = col(deep); c.stroke(); c.restore();
      trace(c, s.pts); c.lineWidth = w; c.strokeStyle = col(line); c.stroke();
      c.save(); c.translate(-3, -3.5); trace(c, s.pts); c.lineWidth = 4; c.strokeStyle = col(mix(line, WHITE, 0.75), 0.5); c.stroke(); c.restore(); });
    frame(c, col(mix(paper, dark ? WHITE : 0x8A7450, 0.18)), col(deep, 0.5), 30);
  }

  // ---------------------------------------------------------------- acuarelă
  // Multe straturi aproape transparente, fiecare cu marginea deformată puțin altfel; deasupra, linia omului în tuș subțire.
  function deform(poly, depth, variance, r) {
    var pts = poly;
    for (var d = 0; d < depth; d++) { var out = []; for (var i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; out.push(a); var len = Math.hypot(b.x - a.x, b.y - a.y), ang = r() * 6.2832, m = Math.abs(r.g()) * len * variance; out.push({ x: (a.x + b.x) / 2 + Math.cos(ang) * m, y: (a.y + b.y) / 2 + Math.sin(ang) * m }); } pts = out; }
    return pts;
  }
  /** Conturul unei forme, în n puncte la pas egal: așa marginea unei pete se mișcă la fel de mult peste tot, oricât de drept e desenul. */
  function thin(poly, n) {
    var per = 0, i, m = poly.length; for (i = 0; i < m; i++) per += Math.hypot(poly[(i + 1) % m].x - poly[i].x, poly[(i + 1) % m].y - poly[i].y);
    if (per <= 0) return poly;
    var out = [], step = per / n, acc = 0, want = 0;
    for (i = 0; i < m && out.length < n; i++) { var a = poly[i], b = poly[(i + 1) % m], d = Math.hypot(b.x - a.x, b.y - a.y);
      while (want <= acc + d && out.length < n) { var t = d > 0 ? (want - acc) / d : 0; out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); want += step; }
      acc += d; }
    return out;
  }
  function wash(c, r, poly, color, layers, alpha, variance) {
    var base = deform(thin(poly, 40), 2, variance, r);
    for (var l = 0; l < layers; l++) { var p = deform(base, 2, variance * 1.1, r); c.beginPath(); for (var i = 0; i < p.length; i++) { if (i) c.lineTo(p[i].x, p[i].y); else c.moveTo(p[i].x, p[i].y); } c.closePath(); c.fillStyle = col(color, alpha); c.fill(); }
  }
  function blob(r, cx, cy, rad) { var a = []; for (var i = 0; i < 24; i++) { var t = i / 24 * 6.2832, k = rad * r.in(0.7, 1.15); a.push({ x: cx + Math.cos(t) * k, y: cy + Math.sin(t) * k * 1.15 }); } return a; }
  function watercolor(c, shapes, pal, seed) {
    var r = rng(seed), paper = mix(0xF7F2E8, pal.dark ? pal.stem : pal.background, 0.12), ink = mix(pal.dark ? pal.background : pal.stem, 0x2A2228, 0.6);
    var strong = function (x) { return lum(x) > 0.72 ? mix(x, pal.stem, 0.45) : x; };
    var fills = pal.ramp.map(strong), second = [strong(pal.accents[5]), strong(pal.accents[4]), strong(pal.tip)], sky = [mix(pal.accents[4], WHITE, 0.45), mix(pal.tip, WHITE, 0.5), mix(pal.accents[5], WHITE, 0.45)];
    c.fillStyle = col(paper); c.fillRect(0, 0, W, H);
    grain(c, r, 5000, 0x8A7F6A, 0.06);
    var mid = middle(shapes);
    sky.forEach(function (s) { wash(c, r, blob(r, mid.x + r.in(-220, 220), mid.y + r.in(-330, 330), r.in(300, 420)), s, 26, 0.022, 0.55); });
    shapes.forEach(function (s, n) {
      if (s.closed) { wash(c, r, s.pts, s.depth % 2 ? second[n % second.length] : fills[n % fills.length], 46, 0.034, 0.3);
        if (s.dot) return;
        var cen = centroid(s.pts); wash(c, r, s.pts.map(function (q) { return { x: cen.x + 22 * s.size + (q.x - cen.x) * 0.6, y: cen.y + 30 * s.size + (q.y - cen.y) * 0.6 }; }), s.depth % 2 ? fills[n % fills.length] : second[n % second.length], 34, 0.016, 0.8);
        for (var j = 0; j < 5; j++) { c.save(); c.translate(r.in(-3, 3), r.in(-3, 3)); trace(c, s.pts); c.lineWidth = r.in(4, 9); c.strokeStyle = col(second[n % second.length], 0.06); c.stroke(); c.restore(); } }
      else if (s.len > 120) wash(c, r, ribbon(s.pts, 15), fills[(n + 1) % fills.length], 14, 0.03, 0.28); });
    for (var i = 0; i < 70; i++) { var a = r() * 6.2832, d = r.in(120, 560); c.beginPath(); c.arc(mid.x + Math.cos(a) * d * 0.85, mid.y + Math.sin(a) * d, Math.pow(r(), 3) * 12 + 1.5, 0, 6.2832); c.fillStyle = col(fills[i % fills.length], r.in(0.12, 0.4)); c.fill(); }
    c.lineCap = "round"; c.lineJoin = "round";
    shapes.forEach(function (s) { for (var j = 0; j < 2; j++) { c.save(); c.translate(r.in(-1.5, 1.5), r.in(-1.5, 1.5)); trace(c, s.pts); c.lineWidth = j ? 3 : 5.5; c.strokeStyle = col(ink, j ? 0.5 : 0.82); c.stroke(); c.restore(); } });
    frame(c, "#FBF8F1", "rgba(138,127,106,0.5)", 36);
  }

  // ---------------------------------------------------------------- ulei
  // Tușe groase, cu umbră, urme de peri și o creastă luminată; fundal întunecat cu o lumină în spatele desenului; pânză și ramă aurită.
  function dab(c, r, x, y, a, len, wid, color, dark, relief) {
    var dx = Math.cos(a) * len / 2, dy = Math.sin(a) * len / 2, bend = r.in(-0.25, 0.25) * len;
    var path = function (ox, oy) { c.beginPath(); c.moveTo(x - dx + ox, y - dy + oy); c.quadraticCurveTo(x + Math.cos(a + 1.5708) * bend + ox, y + Math.sin(a + 1.5708) * bend + oy, x + dx + ox, y + dy + oy); };
    c.lineCap = "round";
    path(3, 4); c.lineWidth = wid; c.strokeStyle = col(dark, 0.45 * relief); c.stroke();
    path(0, 0); c.lineWidth = wid; c.strokeStyle = color; c.stroke();
    for (var k = 0; k < 4; k++) { var o = (k - 1.5) / 4 * wid * 0.8; path(Math.cos(a + 1.5708) * o, Math.sin(a + 1.5708) * o); c.lineWidth = 1.6; c.strokeStyle = col(r() < 0.5 ? WHITE : BLACK, 0.06 * relief); c.stroke(); }
    path(-2.5, -3); c.lineWidth = Math.max(2, wid * 0.16); c.strokeStyle = col(0xFFF2D6, 0.22 * relief); c.stroke();
  }
  function oil(c, shapes, pal, seed) {
    var r = rng(seed), base = pal.dark ? pal.background : mix(pal.stem, BLACK, 0.55), ground = mix(base, 0x1C1611, 0.55), darkest = mix(ground, BLACK, 0.6);
    var back = [mix(ground, pal.stem, 0.22), mix(ground, pal.accents[4], 0.2), mix(ground, pal.accents[5], 0.2), mix(ground, 0x4A3A28, 0.5), mix(ground, pal.tip, 0.12)];
    var glow = mix(mix(pal.tip, 0x9A7438, 0.6), ground, 0.25), bright = function (x) { return lum(x) < 0.3 ? mix(x, 0xD9A441, 0.55) : x; };
    var fills = pal.ramp.map(bright), high = mix(fills[0], 0xFFF0D0, 0.65), deep = mix(fills[0], BLACK, 0.6), line = mix(bright(pal.stem), 0xF6E6C0, 0.45);
    c.fillStyle = col(ground); c.fillRect(0, 0, W, H);
    var mid = middle(shapes), far = 760;
    [[460, 240, 430, 120, 200, 0.12, 0.6], [700, 110, 210, 54, 92, 0.26, 0.35]].forEach(function (ps) {
      for (var i = 0; i < ps[0]; i++) { var x = r() * W, y = r() * H, d = Math.hypot(x - mid.x, (y - mid.y) * 0.8);
        var a = (r() < 0.3 ? Math.atan2(y - mid.y, x - mid.x) + 1.5708 : -0.5) + r.in(-0.45, 0.45);
        var k = mix(back[Math.floor(r() * back.length)], back[0], ps[6]); k = mix(k, glow, Math.pow(Math.max(0, 1 - d / far), 1.2) * r.in(0.6, 1)); k = mix(k, ground, r.in(0, 0.2));
        dab(c, r, x, y, a, r.in(ps[1], ps[2]), r.in(ps[3], ps[4]), col(k, 0.92), darkest, ps[5]); } });
    var L = { x: -0.6, y: -0.8 };
    shapes.forEach(function (s, n) { if (!s.closed || s.dot) return; var cen = centroid(s.pts), rad = 0; s.pts.forEach(function (q) { rad = Math.max(rad, Math.hypot(q.x - cen.x, q.y - cen.y)); });
      var f = s.depth % 2 ? mix(fills[n % fills.length], deep, 0.6) : fills[n % fills.length], m = 0, wid = Math.max(14, Math.min(44, rad * 0.22));
      for (var i = 0; i < 7000 && m < Math.round(rad * rad / (wid * 8)); i++) { var x = cen.x + r.in(-rad, rad), y = cen.y + r.in(-rad, rad); if (!inside(s.pts, x, y)) continue; m++;
        var t = ((x - cen.x) * L.x + (y - cen.y) * L.y) / rad, k = t > 0 ? mix(f, high, t * 0.75) : mix(f, deep, -t * 0.8); k = mix(k, fills[(n + 1) % fills.length], r.in(0, 0.3));
        dab(c, r, x, y, Math.atan2(y - cen.y, x - cen.x) + 1.5708 + r.in(-0.4, 0.4), wid * r.in(1.3, 2), wid * r.in(0.75, 1.05), col(k), darkest, 0.75); } });
    // linia omului, din tușe puse cap la cap; ce e desenat peste o formă plină se face închis la culoare, ca să se vadă
    shapes.forEach(function (s) { var over = s.depth % 2 === 1, tone = over ? mix(deep, darkest, 0.4) : line, k = over ? 0.72 : 1;
      if (s.dot) { var cen = centroid(s.pts); dab(c, r, cen.x, cen.y, r.in(-0.6, 0.6), 12, 22, col(tone), darkest, 1); return; }
      var acc = 10; for (var i = 1; i < s.pts.length; i++) { var a = s.pts[i - 1], b = s.pts[i], d = Math.hypot(b.x - a.x, b.y - a.y), dir = Math.atan2(b.y - a.y, b.x - a.x);
        while (acc + d >= 20 && d > 0) { var t = (20 - acc) / d; a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; d = Math.hypot(b.x - a.x, b.y - a.y); acc = 0;
          dab(c, r, a.x + r.in(-3, 3), a.y + r.in(-3, 3), dir + r.in(-0.18, 0.18), r.in(36, 50) * k, r.in(18, 24) * k, col(mix(tone, r() < 0.5 ? high : deep, r.in(0, over ? 0.12 : 0.3))), darkest, 1); }
        acc += d; } });
    for (var y = 0; y < H; y += 6) { c.fillStyle = "rgba(0,0,0,0.05)"; c.fillRect(0, y, W, 1.5); }
    for (var x = 0; x < W; x += 6) { c.fillStyle = "rgba(255,240,210,0.035)"; c.fillRect(x, 0, 1.5, H); }
    for (var i = 0; i < 16; i++) { c.lineWidth = 70; c.strokeStyle = "rgba(10,6,2," + (0.035 - i * 0.002) + ")"; c.strokeRect(-35 + i * 9, -35 + i * 9, W + 70 - i * 18, H + 70 - i * 18); }
    c.lineWidth = 44; c.strokeStyle = "#8C6A2C"; c.strokeRect(22, 22, W - 44, H - 44);
    c.lineWidth = 6; c.strokeStyle = "#D9B766"; c.strokeRect(6, 6, W - 12, H - 12); c.strokeStyle = "#5E4519"; c.strokeRect(42, 42, W - 84, H - 84); c.lineWidth = 3; c.strokeStyle = "#E8CF8E"; c.strokeRect(26, 26, W - 52, H - 52);
  }

  root.SevaNou = { W: W, H: H, faithful: faithful, watercolor: watercolor, oil: oil, length: length };
})(window);
