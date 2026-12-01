// Seva, atelierul de probă: gestul păstrat cu colțuri cu tot.
// Azi aplicația rotunjește fiecare linie înainte s-o țină minte (60 de puncte, la pas egal). Aici, tot în cel mult 60 de puncte,
// colțurile rămân colțuri: punctele se pun mai des unde linia cotește și mai rar unde merge drept, iar un colț e ținut exact.
// La desenat, linia trece lin prin puncte și se frânge doar unde unghiul dintre vecini e mare. Nimic de aici nu e în aplicație.
(function (root) {
  "use strict";
  var MAX = 60, GRID = 65535, SHARP = 0.87;                 // 0,87 rad, cam 50 de grade: de aici în sus e colț
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function length(p) { var l = 0; for (var i = 1; i < p.length; i++) l += dist(p[i], p[i - 1]); return l; }
  function box(p) { var b = { l: 1e9, t: 1e9, r: -1e9, b: -1e9 }; p.forEach(function (q) { b.l = Math.min(b.l, q.x); b.r = Math.max(b.r, q.x); b.t = Math.min(b.t, q.y); b.b = Math.max(b.b, q.y); }); b.w = b.r - b.l; b.h = b.b - b.t; b.d = Math.hypot(b.w, b.h); return b; }
  function turn(a, b, c) { var d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
  /** n + 1 puncte la pas egal de-a lungul liniei. */
  function even(p, n) {
    var total = length(p), out = [p[0]], step = total / n, acc = 0, j = 1, prev = p[0];
    if (total <= 0) return [p[0], p[p.length - 1]];
    while (out.length < n && j < p.length) { var d = dist(prev, p[j]);
      if (acc + d >= step && d > 0) { var t = (step - acc) / d; prev = { x: prev.x + (p[j].x - prev.x) * t, y: prev.y + (p[j].y - prev.y) * t }; out.push(prev); acc = 0; }
      else { acc += d; prev = p[j]; j++; } }
    out.push(p[p.length - 1]);
    return out;
  }

  /** Linia degetului (puncte pe coală, în ordinea trasă) devine cel mult 60 de puncte, cu tot cu colțuri. */
  function keep(raw, w, h) {
    var total = length(raw);
    if (raw.length < 3 || total < 12) return snap(raw.length < 2 ? raw : [raw[0], raw[raw.length - 1]], w, h);
    var n = Math.max(8, Math.min(420, Math.round(total / 6))), u = even(raw, n), i, k;
    for (k = 0; k < 3; k++) { var s = [u[0]]; for (i = 1; i < u.length - 1; i++) s.push({ x: (u[i - 1].x + 2 * u[i].x + u[i + 1].x) / 4, y: (u[i - 1].y + 2 * u[i].y + u[i + 1].y) / 4 }); s.push(u[u.length - 1]); u = s; }
    n = u.length - 1;
    // colțurile: unde direcția se schimbă mult pe o bucată scurtă, o dată pentru fiecare cot
    var win = 4, ang = [], corners = [0];
    for (i = 0; i <= n; i++) ang.push(i < win || i > n - win ? 0 : Math.abs(turn(u[i - win], u[i], u[i + win])));
    for (i = win; i <= n - win; i++) { if (ang[i] < 0.96) continue; var top = true; for (k = i - win; k <= i + win; k++) if (ang[k] > ang[i] || (ang[k] === ang[i] && k < i)) top = false; if (top) corners.push(i); }
    corners.push(n);
    // costul fiecărui pas: lungimea lui și cât cotește acolo; punctele se împart după cost
    var cost = [0], bend = 0, t = [0];
    for (i = 1; i < n; i++) t[i] = i < 3 || i > n - 3 ? 0 : Math.abs(turn(u[i - 3], u[i], u[i + 3])) / 3;      // cotul, măsurat pe o bucată mai lungă: tremurul degetului nu se pune
    t[n] = 0;
    corners.forEach(function (c) { for (var j = Math.max(1, c - 3); j <= Math.min(n - 1, c + 3); j++) t[j] = 0; });   // cotul unui colț nu cere puncte: colțul e ținut oricum
    for (i = 1; i < n; i++) bend += t[i];
    for (i = 1; i <= n; i++) cost[i] = cost[i - 1] + dist(u[i], u[i - 1]) / total + (bend > 0 ? (t[i - 1] + t[i]) / 2 / bend : 0);
    var segs = [], sum = 0;
    for (k = 1; k < corners.length; k++) { var a = corners[k - 1], b = corners[k], c = cost[b] - cost[a], off = 0, chord = dist(u[a], u[b]);
      for (i = a + 1; i < b; i++) off = Math.max(off, Math.abs((u[b].x - u[a].x) * (u[a].y - u[i].y) - (u[a].x - u[i].x) * (u[b].y - u[a].y)) / (chord || 1));
      var m = chord > 0 && off < Math.max(4, chord * 0.012) ? 1 :      // o bucată aproape dreaptă e o linie dreaptă: două puncte
         Math.max(2, Math.round((MAX - 1) * c / cost[n])); segs.push({ a: a, b: b, m: m }); sum += m; }
    while (sum > MAX - 1) { var big = segs[0]; segs.forEach(function (g) { if (g.m > big.m) big = g; }); if (big.m <= 1) break; big.m--; sum--; }
    var out = [u[0]];
    segs.forEach(function (g) { var j = g.a; for (var q = 1; q < g.m; q++) { var want = cost[g.a] + (cost[g.b] - cost[g.a]) * q / g.m; while (j < g.b - 1 && cost[j + 1] < want) j++;
        var f = (want - cost[j]) / Math.max(1e-9, cost[j + 1] - cost[j]); out.push({ x: u[j].x + (u[j + 1].x - u[j].x) * f, y: u[j].y + (u[j + 1].y - u[j].y) * f }); }
      out.push(u[g.b]); });
    return snap(out, w, h);
  }
  /** Punctele se așază pe aceeași grilă pe care le ține minte și codul unui tablou (0..65535 pe fiecare latură). */
  function snap(p, w, h) { return p.map(function (q) { return { x: Math.round(Math.max(0, Math.min(1, q.x / w)) * GRID) / GRID * w, y: Math.round(Math.max(0, Math.min(1, q.y / h)) * GRID) / GRID * h }; }); }

  /** Din punctele ținute minte, linia de desenat: lină printre puncte, frântă la colțuri. */
  function curve(p) {
    var n = p.length; if (n < 2) return p.slice();
    var sharp = [true], i; for (i = 1; i < n - 1; i++) sharp.push(Math.abs(turn(p[i - 1], p[i], p[i + 1])) > SHARP); sharp.push(true);
    var unit = function (a, b) { var d = dist(a, b) || 1; return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }; }, out = [p[0]];
    for (i = 0; i < n - 1; i++) { var a = p[i], b = p[i + 1], L = dist(a, b), steps = Math.max(1, Math.round(L / 9));
      var ta = sharp[i] ? unit(a, b) : unit(p[i - 1], b), tb = sharp[i + 1] ? unit(a, b) : unit(a, p[i + 2]);
      for (var s = 1; s <= steps; s++) { var t = s / steps, t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2;
        out.push({ x: h1 * a.x + h2 * ta.x * L + h3 * b.x + h4 * tb.x * L, y: h1 * a.y + h2 * ta.y * L + h3 * b.y + h4 * tb.y * L }); } }
    return out;
  }

  function within(p, x, y) { var c = false; for (var i = 0, j = p.length - 1; i < p.length; j = i++) { if (((p[i].y > y) !== (p[j].y > y)) && (x < (p[j].x - p[i].x) * (y - p[i].y) / (p[j].y - p[i].y) + p[i].x)) c = !c; } return c; }
  /** O linie care se întoarce de unde a plecat închide o formă. */
  function loops(p) {
    var b = box(p), len = length(p), near = Math.max(26, b.d * 0.16), n = p.length, i;
    if (len < b.d * 1.7 || b.d < 30) return false;
    if (dist(p[0], p[n - 1]) < near) return true;
    for (i = Math.floor(n * 0.7); i < n; i++) if (dist(p[0], p[i]) < near * 0.6) return true;      // a trecut peste început
    for (i = 0; i < Math.ceil(n * 0.3); i++) if (dist(p[n - 1], p[i]) < near * 0.6) return true;
    return false;
  }

  /**
   * Gestul întreg, pe coală: fiecare linie ținută cu colțurile ei, formele închise recunoscute (dintr-o linie sau din mai multe
   * care se întâlnesc cap la cap), totul așezat și mărit cât să încapă frumos în ramă.
   * strokes: [{points:[{x,y}]}] în punctele planșei (cw x ch). Întoarce formele pentru stiluri și câte puncte a ținut.
   */
  function read(strokes, cw, ch, W, H) {
    var lines = [], kept = 0, corners = 0;
    strokes.forEach(function (s) {
      var raw = s.points.map(function (q) { return { x: q.x / cw * W, y: q.y / ch * H }; });
      if (raw.length === 1 || length(raw) < 10) { lines.push({ dot: raw[0] }); kept += 1; return; }
      var k = keep(raw, W, H); kept += k.length; lines.push({ pts: curve(k) });
      for (var i = 1; i < k.length - 1; i++) if (Math.abs(turn(k[i - 1], k[i], k[i + 1])) > SHARP) corners++;
    });
    var all = []; lines.forEach(function (l) { if (l.dot) all.push(l.dot); else l.pts.forEach(function (q) { all.push(q); }); });
    var whole = box(all), join = Math.max(34, Math.min(90, whole.d * 0.09)), shapes = [], open = [];
    lines.forEach(function (l) {
      if (l.dot) { var c = []; for (var i = 0; i <= 12; i++) c.push({ x: l.dot.x + Math.cos(i / 12 * 6.2832) * 9, y: l.dot.y + Math.sin(i / 12 * 6.2832) * 9 }); shapes.push({ pts: c, closed: true, dot: true }); }
      else if (loops(l.pts)) shapes.push({ pts: l.pts, closed: true });
      else open.push(l.pts); });
    // linii deschise care se întâlnesc cap la cap și se întorc la început: împreună închid o formă
    var used = open.map(function () { return false; });
    open.forEach(function (first, i) {
      if (used[i]) return;
      var chain = [i], flip = [false], end = first[first.length - 1], done = false;
      while (chain.length < 6 && !done) {
        var best = -1, bd = join, rev = false;
        open.forEach(function (o, j) { if (used[j] || chain.indexOf(j) >= 0) return; var d1 = dist(end, o[0]), d2 = dist(end, o[o.length - 1]); if (d1 < bd) { bd = d1; best = j; rev = false; } if (d2 < bd) { bd = d2; best = j; rev = true; } });
        if (best < 0) break;
        chain.push(best); flip.push(rev); end = rev ? open[best][0] : open[best][open[best].length - 1];
        if (dist(end, first[0]) < join) done = true;
      }
      if (!done || chain.length < 2) return;
      var pts = []; chain.forEach(function (j, k) { used[j] = true; var o = flip[k] ? open[j].slice().reverse() : open[j]; o.forEach(function (q) { pts.push(q); }); });
      shapes.push({ pts: pts, closed: true });
    });
    open.forEach(function (o, i) { if (!used[i]) shapes.push({ pts: o, closed: false }); });
    // așezarea: desenul rămâne unde a fost făcut, dar se mărește dacă e mic și se strânge dacă atinge rama
    var mx = W * 0.115, my = H * 0.085, iw = W - 2 * mx, ih = H - 2 * my, fill = Math.max(whole.w / iw, whole.h / ih), k = 1;
    if (fill > 1) k = 1 / fill; else if (fill > 0 && fill < 0.62) k = Math.min(2.6, 0.62 / fill);
    var cx = (whole.l + whole.r) / 2, cy = (whole.t + whole.b) / 2, nw = whole.w * k, nh = whole.h * k;
    var tx = Math.max(mx + nw / 2, Math.min(W - mx - nw / 2, cx)), ty = Math.max(my + nh / 2, Math.min(H - my - nh / 2, cy));
    shapes.forEach(function (s) {
      s.pts = s.pts.map(function (q) { return { x: tx + (q.x - cx) * k, y: ty + (q.y - cy) * k }; });
      var b = box(s.pts); s.len = length(s.pts); s.size = Math.max(0.25, Math.min(1.5, b.d / 620));
    });
    // o formă așezată înăuntrul alteia (o ușă în casă, un ochi pe o față) știe asta, ca să primească altă culoare decât cea de sub ea
    shapes.forEach(function (s) { var cx = 0, cy = 0; s.pts.forEach(function (q) { cx += q.x; cy += q.y; }); cx /= s.pts.length; cy /= s.pts.length;
      s.depth = shapes.filter(function (o) { return o !== s && o.closed && !o.dot && box(o.pts).d > box(s.pts).d * 1.15 && within(o.pts, cx, cy); }).length; });
    // formele mari întâi, ca cele mici să rămână deasupra
    shapes.sort(function (a, b) { return (b.closed ? box(b.pts).d : 0) - (a.closed ? box(a.pts).d : 0); });
    return { shapes: shapes, kept: kept, corners: corners, strokes: strokes.length, closed: shapes.filter(function (s) { return s.closed && !s.dot; }).length, open: shapes.filter(function (s) { return !s.closed; }).length, dots: shapes.filter(function (s) { return s.dot; }).length };
  }

  root.SevaGest = { read: read, keep: keep, curve: curve, MAX: MAX };
})(window);
