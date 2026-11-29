// Proba linkurilor: ce formă de link ajunge întreagă când e atinsă în WhatsApp pe iPhone.
// Fiecare pagină /t/<literă>/ știe ce ar fi trebuit să primească și ține minte ce a primit; tabelul de jos le arată pe toate.
(function () {
  "use strict";
  var ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  var TESTS = [
    { id: "a", n: 600, where: "#", sep: "", what: "după #, 600 de litere și cifre, legate" },
    { id: "b", n: 600, where: "#", sep: "/", what: "după #, cu / la fiecare 40" },
    { id: "c", n: 600, where: "#", sep: ".", what: "după #, cu punct la fiecare 40" },
    { id: "d", n: 600, where: "#", sep: "-", what: "după #, cu liniuță la fiecare 40" },
    { id: "e", n: 600, where: "#", sep: "_", what: "după #, cu _ la fiecare 40" },
    { id: "f", n: 60, where: "#", sep: "", what: "după #, doar 60, legate" },
    { id: "g", n: 200, where: "#", sep: "", what: "după #, 200, legate" },
    { id: "h", n: 600, where: "?c=", sep: "", what: "după ?c=, 600, legate" },
    { id: "i", n: 600, where: "?c=", sep: "-", what: "după ?c=, cu liniuță la fiecare 40" }
  ];
  function payload(t) {
    var s = "", x = 7 + t.id.charCodeAt(0) * 131;
    for (var k = 0; k < t.n; k++) {
      x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff;
      if (t.sep && k > 0 && k % 40 === 0) s += t.sep;
      s += ABC.charAt((x >>> 8) % 62);
    }
    return s;
  }
  function link(t) { return "https://sevarao.com/t/" + t.id + "/" + t.where + payload(t); }
  function load() { try { return JSON.parse(localStorage.getItem("seva.t") || "{}") || {}; } catch (e) { return {}; } }
  function save(o) { try { localStorage.setItem("seva.t", JSON.stringify(o)); } catch (e) { } }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  var root = document.getElementById("root");
  var m = /\/t\/([a-i])\//.exec(location.pathname), mine = null, results = load();
  if (m) {
    mine = TESTS.filter(function (t) { return t.id === m[1]; })[0];
    var want = payload(mine), got = "";
    if (mine.where === "#") got = location.hash ? location.hash.substring(1) : "";
    else { var q = /[?&]c=([^&#]*)/.exec(location.search || ""); got = q ? q[1] : ""; }
    var same = 0;
    while (same < got.length && same < want.length && got.charAt(same) === want.charAt(same)) same++;
    var whole = got === want;
    results[mine.id] = whole ? "întreg" : "tăiat: " + same + " din " + want.length + (got.length !== same ? " (au venit " + got.length + ")" : "");
    save(results);
    root.appendChild(el("p", "big" + (whole ? " ok" : " bad"), "Proba " + mine.id + ": " + results[mine.id]));
  } else {
    // pagina de pornire: cel care trimite proba
    root.appendChild(el("p", "say", "Proba linkurilor pentru iPhone. Trimite mesajul de mai jos, pe WhatsApp, cuiva cu iPhone. Omul atinge pe rând fiecare link albastru (după „Citește mai mult”), iar la sfârșit face o captură de ecran cu tabelul."));
    var text = "Proba Seva pentru iPhone. Apasa intai \"Citeste mai mult\", apoi atinge pe rand fiecare link albastru (nu cartonasul). Dupa ultimul, fa o captura de ecran cu tabelul si trimite mi o.\n\n" +
      TESTS.map(function (t) { return t.id + "\n" + link(t); }).join("\n\n");
    var send = el("button", "btn", "Trimite pe WhatsApp");
    send.addEventListener("click", function () {
      if (navigator.share) navigator.share({ text: text }).catch(function () { });
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { send.textContent = "Copiat. Lipește-l în WhatsApp."; });
    });
    root.appendChild(send);
    var copy = el("button", "btn soft", "Copiază mesajul");
    copy.addEventListener("click", function () { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { copy.textContent = "Copiat"; }); });
    root.appendChild(copy);
    window.SevaProba = { text: text, tests: TESTS, link: link };
  }
  var done = 0, table = el("div", "table");
  TESTS.forEach(function (t) {
    var r = el("div", "row" + (mine && mine.id === t.id ? " now" : ""));
    r.appendChild(el("span", "id", t.id));
    r.appendChild(el("span", "what", t.what));
    var res = results[t.id];
    if (res) done++;
    r.appendChild(el("span", "res" + (res ? (res === "întreg" ? " ok" : " bad") : ""), res || "neîncercat"));
    table.appendChild(r);
  });
  root.appendChild(table);
  if (mine) root.appendChild(el("p", "say", done === TESTS.length ? "Gata, toate au fost încercate. Fă o captură de ecran cu tabelul și trimite-o. Mulțumim!" : "Întoarce-te în WhatsApp și atinge linkul următor. Încercate: " + done + " din " + TESTS.length + "."));
  var again = el("button", "btn soft small", "Șterge rezultatele");
  again.addEventListener("click", function () { save({}); location.reload(); });
  root.appendChild(again);
})();
