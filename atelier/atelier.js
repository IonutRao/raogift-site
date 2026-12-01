// Seva, atelierul de probă: planșa. Desenezi, apeși Compune și vezi același gest în felul de azi și în cele trei feluri noi.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var S = Seva.SHEET, stage = $("stage"), board = $("board"), hint = $("hint"), styles = $("styles");
  var btn = { clear: $("clear"), compose: $("compose"), another: $("another"), again: $("again") };
  var mk = function (w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  var sheet = mk(S.w, S.h);
  var last = 0n, lastW = 0, lastH = 0;
  var card = { w: 0, h: 0 }, strokes = [], current = null, pointer = null, composed = false, style = "auto", chosen = "today", seed = newSeed(), gesture = null, ink = "#333";

  function newSeed() { var s = BigInt(Date.now()); if (typeof last !== "undefined" && s <= last) s = last + 1n; last = s; return s; }
  function params(st) { return Seva.paramsFromCase({ strokes: st ? st.strokes : [], nervous: st ? st.nervous : 0, slow: st ? st.slow : 0, light: 255, battery: 255, seed: seed, gen: Seva.GEN, reveal: false }); }
  function fresh() { sheet.width = S.w; return new Seva.Canvas2D(sheet.getContext("2d"), S.w, S.h, mk); }
  function css(color, a) { return "rgba(" + ((color >>> 16) & 255) + "," + ((color >>> 8) & 255) + "," + (color & 255) + "," + a + ")"; }

  function place() {
    var w = lastW = stage.clientWidth - 24, h = lastH = stage.clientHeight - 12, cw = Math.floor(Math.min(w, h * S.w / S.h)), chh = Math.floor(cw * S.h / S.w), dpr = Math.min(3, window.devicePixelRatio || 1);
    board.style.width = cw + "px"; board.style.height = chh + "px";
    board.style.left = Math.round((stage.clientWidth - cw) / 2) + "px"; board.style.top = Math.round((stage.clientHeight - chh) / 2) + "px";
    board.width = Math.round(cw * dpr); board.height = Math.round(chh * dpr);
    // gestul e ținut în punctele planșei: dacă planșa își schimbă mărimea, se mută odată cu ea
    if (card.w && card.w !== cw) strokes.forEach(function (s) { s.points.forEach(function (q) { q.x *= cw / card.w; q.y *= chh / card.h; }); });
    card.w = cw; card.h = chh;
    paint();
  }

  /**
   * Cum alege Seva felul, singură: după cât de mult seamănă gestul cu un desen. Forme închise, multe linii, puncte puse lângă altceva
   * și colțuri spun că omul a desenat ceva anume, deci desenul merită păstrat; o linie liberă rămâne la tablourile de azi.
   * Gestul dă doar șansele; sămânța hotărăște, deci „Alt tablou” poate aduce alt fel pe același desen. Preferințele omului vin mai târziu.
   */
  function drawing(g) {
    var d = 0;
    if (g.closed >= 1) d += 0.6 + Math.min(0.3, (g.closed - 1) * 0.15);
    if (g.strokes >= 5) d += 0.35; else if (g.strokes >= 3) d += 0.2;
    if (g.dots >= 1 && g.strokes > g.dots) d += 0.15;
    if (g.corners >= 2) d += 0.15;
    return Math.min(1, d);
  }
  function chances(g) { var d = drawing(g), today = 0.8 - 0.7 * d, rest = 1 - today; return { today: today, faithful: rest * 0.44, watercolor: rest * 0.28, oil: rest * 0.28 }; }
  function choose(g, sd) {
    var a = (Number(sd % 4294967296n) ^ 0x5EFA5EFA) >>> 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    var roll = ((t ^ t >>> 14) >>> 0) / 4294967296, c = chances(g), acc = 0, pick = "oil";
    ["today", "faithful", "watercolor", "oil"].some(function (k) { acc += c[k]; if (roll < acc) { pick = k; return true; } return false; });
    return pick;
  }

  /** Tabloul, în felul ales, pe coala mare. */
  function render() {
    var pal = Seva.plan(S.w, S.h, params(null)).pal;
    if (!composed) { ink = css(Seva.renderBlank(fresh(), S.w, S.h, S.dp, params(null)), 0.8); return; }      // cerneala planșei, ca în aplicație
    chosen = style === "auto" ? choose(gesture, seed) : style;
    if (chosen === "today") { Seva.render(fresh(), S.w, S.h, S.dp, params(Seva.distill(strokes, card.w, card.h, -1, -1))); return; }
    sheet.width = S.w;
    var c = sheet.getContext("2d"), n = Number(seed % 4294967296n);
    SevaNou[chosen](c, gesture.shapes, pal, n);
  }

  function paint() {
    var c = board.getContext("2d"), k = board.width / card.w;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
    c.drawImage(sheet, 0, 0, S.w, S.h, 0, 0, board.width, board.height);
    if (composed) return;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.lineCap = "round"; c.lineJoin = "round"; c.lineWidth = Math.max(3, card.w * 0.012); c.strokeStyle = ink; c.fillStyle = ink;
    strokes.concat(current ? [current] : []).forEach(function (s) {
      if (s.points.length === 1) { c.beginPath(); c.arc(s.points[0].x, s.points[0].y, c.lineWidth * 0.7, 0, 6.2832); c.fill(); return; }
      c.beginPath(); c.moveTo(s.points[0].x, s.points[0].y); for (var i = 1; i < s.points.length; i++) c.lineTo(s.points[i].x, s.points[i].y); c.stroke(); });
  }
  var queued = false;
  function invalidate() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; paint(); }); }

  var NAMES = { today: "ca azi", faithful: "desen păstrat", watercolor: "acuarelă", oil: "ulei" };
  function words(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function state() {
    var n = strokes.length;
    btn.clear.hidden = btn.compose.hidden = composed || n === 0;
    btn.another.hidden = btn.again.hidden = !composed;
    styles.style.visibility = composed ? "visible" : "hidden";      // rândul își ține locul, ca planșa să nu sară
    Array.prototype.forEach.call(styles.querySelectorAll(".chip"), function (b) { b.classList.toggle("on", b.dataset.style === style); });
    if (!composed) hint.textContent = n === 0 ? "Desenează cu degetul, apoi apasă Compune." : "Mai adaugă linii sau apasă Compune.";
    else { var g = gesture, parts = [];
      if (g.closed) parts.push(words(g.closed, "formă închisă", "forme închise")); if (g.open) parts.push(words(g.open, "linie", "linii")); if (g.dots) parts.push(words(g.dots, "punct", "puncte"));
      hint.textContent = "Seva a văzut: " + parts.join(", ") + "." + (style === "auto" ? "\nA ales: " + NAMES[chosen] + "." : "\n\u00a0"); }
  }
  function refresh() {
    try { render(); state(); } catch (e) { hint.textContent = "Tabloul nu a putut fi desenat: " + e.message; }
    paint();
  }

  function at(e) { var r = board.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  board.addEventListener("pointerdown", function (e) {
    if (pointer !== null || composed) return;
    pointer = e.pointerId;
    try { board.setPointerCapture(e.pointerId); } catch (x) { }
    current = { points: [at(e)], times: [Math.round(e.timeStamp)] };
    invalidate(); e.preventDefault();
  });
  board.addEventListener("pointermove", function (e) {
    if (e.pointerId !== pointer || !current) return;
    var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (!evs || evs.length === 0) evs = [e];
    for (var i = 0; i < evs.length; i++) { var q = at(evs[i]), l = current.points[current.points.length - 1];
      if (Math.hypot(q.x - l.x, q.y - l.y) >= 2) { current.points.push(q); current.times.push(Math.round(evs[i].timeStamp || e.timeStamp)); } }
    invalidate(); e.preventDefault();
  });
  function lift(e) { if (e.pointerId !== pointer) return; pointer = null; if (current) strokes.push(current); current = null; state(); invalidate(); }
  board.addEventListener("pointerup", lift);
  board.addEventListener("pointercancel", lift);

  btn.compose.addEventListener("click", function () {
    if (!strokes.length) return;
    gesture = SevaGest.read(strokes, card.w, card.h, S.w, S.h);
    composed = true; state(); refresh();
  });
  btn.clear.addEventListener("click", function () { strokes = []; current = null; state(); invalidate(); });
  btn.another.addEventListener("click", function () { seed = newSeed(); refresh(); });          // același gest, altă sămânță: alte culori
  btn.again.addEventListener("click", function () { composed = false; strokes = []; gesture = null; seed = newSeed(); state(); refresh(); });
  styles.addEventListener("click", function (e) { var s = e.target && e.target.dataset && e.target.dataset.style; if (!s || s === style) return; style = s; state(); refresh(); });

  window.addEventListener("resize", place);
  if (window.ResizeObserver) new ResizeObserver(function () { if (stage.clientWidth - 24 !== lastW || stage.clientHeight - 12 !== lastH) place(); }).observe(stage);
  document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
  // pentru probele de aici, din atelier
  window.SevaAtelier = { draw: function (list) { strokes = list.map(function (p) { return { points: p.map(function (q) { return { x: q[0] * card.w, y: q[1] * card.h }; }), times: p.map(function (q, i) { return i * 16; }) }; }); state(); invalidate(); },
    seed: function (s) { seed = BigInt(s); refresh(); }, style: function (s) { style = s; state(); refresh(); }, gesture: function () { return gesture; }, chosen: function () { return chosen; }, chances: function () { return chances(gesture); }, choose: function (s) { return choose(gesture, BigInt(s)); } };

  state(); render(); place();
})();
