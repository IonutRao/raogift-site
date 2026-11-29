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
    { id: "i", n: 600, where: "?c=", sep: "-", what: "după ?c=, cu liniuță la fiecare 40" },
    // proba 2: trimise de pe un iPhone, câte un link pe mesaj, la lungimea unui tablou adevărat
    { id: "k", n: 2000, where: "#", sep: "", what: "2000, legate (ca acum)", two: true },
    { id: "l", n: 2000, where: "#", sep: "-", what: "2000, cu liniuță la fiecare 40", two: true },
    { id: "m", n: 2000, where: "#", sep: "/", what: "2000, cu / la fiecare 40", two: true },
    { id: "n", n: 1000, where: "#", sep: "", what: "1000, legate", two: true },
    { id: "o", n: 4000, where: "#", sep: "-", what: "4000, cu liniuță la fiecare 40", two: true },
    { id: "p", n: 2000, where: "?c=", sep: "-", what: "după ?c=, 2000, cu liniuță", two: true }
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
  var m = /\/t\/([a-p])\//.exec(location.pathname), mine = null, results = load();
  if (m) {
    mine = TESTS.filter(function (t) { return t.id === m[1]; })[0];
    var want = payload(mine), got = "";
    if (mine.where === "#") got = location.hash ? location.hash.substring(1) : "";
    else { var q = /[?&]c=([^&#]*)/.exec(location.search || ""); got = q ? q[1] : ""; }
    var same = 0;
    while (same < got.length && same < want.length && got.charAt(same) === want.charAt(same)) same++;
    var whole = got === want;
    var now = whole ? "întreg" : "tăiat: " + same + " din " + want.length + (got.length !== same ? " (au venit " + got.length + ")" : "");
    // la proba 2 fiecare link e atins de două ori (plicul, apoi textul): se țin minte toate atingerile, în ordine
    results[mine.id] = mine.two && results[mine.id] ? results[mine.id] + " · " + now : now;
    save(results);
    root.appendChild(el("p", "big" + (whole ? " ok" : " bad"), "Proba " + mine.id + ": " + now));
  } else {
    // pagina de pornire. Întâi proba 2, de făcut de pe un iPhone: fiecare buton deschide fereastra de partajare cu un singur link,
    // exact cum face Seva la un dar; omul îl trimite pe WhatsApp (sieși sau altui iPhone) și apoi atinge plicul și textul.
    root.appendChild(el("p", "say", "Proba 2, de făcut de pe un iPhone."));
    root.appendChild(el("p", "say left", "1. Apasă pe rând cele șase butoane. La fiecare alege WhatsApp și trimite linkul către tine („Mesaj către tine”) sau către alt iPhone."));
    root.appendChild(el("p", "say left", "2. În WhatsApp, atinge plicul fiecărui mesaj. Apoi, la fiecare, atinge și textul albastru de sub plic (după „Citește mai mult”)."));
    root.appendChild(el("p", "say left", "3. Fă o captură de ecran cu tabelul și trimite-o."));
    TESTS.filter(function (t) { return t.two; }).forEach(function (t) {
      var b = el("button", "btn", "Trimite proba " + t.id);
      b.addEventListener("click", function () {
        var url = link(t);
        if (navigator.share) navigator.share({ url: url }).then(function () { b.textContent = "Proba " + t.id + " a plecat"; b.className = "btn soft"; }, function () { });
        else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { b.textContent = "Proba " + t.id + ": copiat"; });
      });
      root.appendChild(b);
    });
    root.appendChild(el("p", "say sep", "Proba 1 (făcută): un singur mesaj cu nouă linkuri."));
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
  // tabelul probei din care face parte pagina; pe pagina de pornire, al probei 2
  var group = TESTS.filter(function (t) { return !!t.two === (mine ? !!mine.two : true); });
  group.forEach(function (t) {
    var r = el("div", "row" + (mine && mine.id === t.id ? " now" : ""));
    r.appendChild(el("span", "id", t.id));
    r.appendChild(el("span", "what", t.what));
    var res = results[t.id];
    if (res) done++;
    r.appendChild(el("span", "res" + (res ? (res.indexOf("tăiat") < 0 ? " ok" : " bad") : ""), res || "neîncercat"));
    table.appendChild(r);
  });
  root.appendChild(table);
  if (mine) root.appendChild(el("p", "say", done === group.length ? "Toate au fost încercate cel puțin o dată. Când ai terminat, fă o captură de ecran cu tabelul și trimite-o. Mulțumim!" : "Întoarce-te în WhatsApp și atinge-l pe următorul. Încercate: " + done + " din " + group.length + "."));
  var again = el("button", "btn soft small", "Șterge rezultatele");
  again.addEventListener("click", function () { save({}); location.reload(); });
  root.appendChild(again);
})();
