/* Benefits Helper V2: Willa's trip through Washington. Test version.
   Everything stays on this phone. Nothing is sent. A box on a form is filled in only from an answer the person gave or confirmed. */
(function () {
  "use strict";
  // ------------------------------------------------------------------ small tools
  const $ = (s) => document.querySelector(s), app = $("#app"), A = self.Art;
  function h(tag, at, ...kids) {
    const e = document.createElement(tag);
    for (const k in at || {}) { const v = at[k]; if (v === undefined || v === null || v === false) continue; if (k === "on") for (const n in v) e.addEventListener(n, v[n]); else if (k === "html") e.innerHTML = v; else if (k === "value") e.value = v; else e.setAttribute(k, v === true ? "" : v); }
    for (const c of kids.flat(9)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c));
    return e;
  }
  const svg = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; };
  const btn = (t, fn, kind, icon) => h("button", { type: "button", class: "btn " + (kind || ""), on: { click: fn } }, icon ? svg(icon) : null, t);
  const p = (...t) => h("p", {}, ...t), b = (t) => h("b", {}, t);
  const CAM = '<svg aria-hidden="true" width="28" height="24" viewBox="0 0 28 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"><path d="M3 6 H8 L10.500 2.500 H17.500 L20 6 H25 V21 H3 Z"></path><circle cx="14" cy="13" r="4.600"></circle></svg>';
  const CHEV = '<svg aria-hidden="true" width="14" height="24" viewBox="0 0 14 24" fill="none" stroke="currentColor" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2 L12 12 L2 22"></path></svg>';
  const BACK = '<svg aria-hidden="true" width="14" height="22" viewBox="0 0 14 24" fill="none" stroke="currentColor" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 L2 12 L12 22"></path></svg>';
  const SAY = '<svg aria-hidden="true" width="26" height="22" viewBox="0 0 26 22" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8 H6 L12 3 V19 L6 14 H2 Z" fill="currentColor"></path><path d="M16 7 Q18.500 11 16 15 M20 4 Q24.500 11 20 18"></path></svg>';
  const sheet = (on, c) => `<svg aria-hidden="true" width="${26 * (c || 1)}" height="${32 * (c || 1)}" viewBox="0 0 26 32"><path d="M2 2 H17 L24 9 V30 H2 Z" fill="${on ? "#FFC83D" : "none"}" stroke="${on ? "#FFC83D" : "currentColor"}" stroke-width="2.600" stroke-linejoin="round"></path>${on ? '<path d="M7 14 H19 M7 20 H19 M7 26 H14" stroke="#14213D" stroke-width="2.600" stroke-linecap="round"></path>' : ""}</svg>`;
  const get = (o, path) => path.split(".").reduce((c, k) => (c && typeof c === "object" ? c[k] : undefined), o);
  const set = (o, path, v) => { const k = path.split("."), last = k.pop(); let c = o; for (const x of k) c = c[x] = c[x] || {}; if (v === undefined || v === "") delete c[last]; else c[last] = v; };
  const money = (n) => "$" + (+n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), whole = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const say = (t) => { $("#live").textContent = ""; setTimeout(() => { $("#live").textContent = t; }, 60); };

  // ------------------------------------------------------------------ what we remember
  const fresh = () => ({ v: 1, who: null, doc: { start: {}, applicant: {}, contact: { state: "WA" }, _app: { gates: {}, seen: {} } }, papers: {}, skipped: {}, q: 0, asked: false, done: {}, forms: {}, stamps: {}, gifts: 0, unseen: [], met: false, help: {}, shift: 0, big: false, pop: false });
  let S = fresh(), db = null, mem = {};
  const open = () => new Promise((ok) => { try { const r = indexedDB.open("bh2", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch (e) { ok(null); } });
  const kv = (mode, fn) => new Promise((ok) => { if (!db) return ok(undefined); const t = db.transaction("kv", mode), r = fn(t.objectStore("kv")); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => ok(undefined); });
  const put = (k, v) => (db ? kv("readwrite", (s) => s.put(v, k)) : (mem[k] = v)), grab = async (k) => (db ? kv("readonly", (s) => s.get(k)) : mem[k]);
  let saving = Promise.resolve();
  const save = () => { const copy = JSON.parse(JSON.stringify(S)); saving = saving.then(() => put("trip", copy)); return saving; };

  // ------------------------------------------------------------------ days
  const DAY = 864e5, now = () => new Date(Date.now() + S.shift * DAY);
  const iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const from = (s) => { const [y, m, d] = s.split("-"); return new Date(+y, m - 1, +d, 12); };
  const plus = (s, n) => { const d = from(s); d.setDate(d.getDate() + n); return iso(d); };
  const today = () => iso(now()), days = (a, z) => Math.round((from(z) - from(a)) / DAY);
  const day = (s) => { const d = from(s); return d.toLocaleDateString("en-US", { month: "long", day: "numeric", ...(d.getFullYear() !== now().getFullYear() ? { year: "numeric" } : {}) }); };
  const usToIso = (s) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || "").trim()); if (!m) return null; const d = new Date(+m[3], m[1] - 1, +m[2], 12); return d.getMonth() === m[1] - 1 && d.getDate() === +m[2] ? iso(d) : null; };
  const isoToUs = (s) => { const [y, m, d] = s.split("-"); return m + "/" + d + "/" + y; };

  // ------------------------------------------------------------------ who this is for
  const D = () => S.doc, self_ = () => S.who !== "helper", first = () => get(D(), "applicant.first") || "";
  const your = () => (self_() ? "your" : first() ? first() + "'s" : "their"), Your = () => { const y = your(); return y[0].toUpperCase() + y.slice(1); };
  const pick = (me, them) => (self_() ? me : them), name = () => ["first", "middle", "last"].map((k) => get(D(), "applicant." + k)).filter(Boolean).join(" ");
  const hi = (t) => (first() && self_() ? t + ", " + first() : t);
  const age = () => { const s = usToIso(get(D(), "applicant.dob")); if (!s) return null; const d = from(s), n = now(); return n.getFullYear() - d.getFullYear() - (n < new Date(n.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0); };
  function facts() {
    const d = D(), f = Bills.facts(d, age()), st = d.start || {}, checks = [].concat(st.disability_checks || []);
    f.disabled = ["yes", "harder"].includes(st.daily_help) || checks.includes("ssdi") || checks.includes("ssi");
    f.medicare = ["ab", "a"].includes(st.medicare); f.served = ["me", "spouse", "both"].includes(st.military); f.noSS = get(d, "ss.receiving") === false; return f;
  }

  // ------------------------------------------------------------------ the forms (all official, filled by the same engine as Version 1)
  const FORMS = {
    phone: { code: "FCC-5629", title: "Phone discount", form: "phone discount form", gives: "A lower phone or internet bill", wait: 30, call: ["Lifeline", "800-234-9473"], where: "Lifeline",
      to: () => ["USAC", "Lifeline Support Center", "PO Box 1000", "Horseheads, NY 14845"], proof: ["Copies of your income papers, or a letter for a program you're in"], sign: "On page 6, write your initials in all 9 boxes. Then sign and date it.", hand: ["The last 4 numbers of your Social Security number"] },
    msp: { code: "HCA-18-005", key: "msp", title: "Medicare costs", form: "Medicare costs form", gives: "Washington may pay your Medicare premium", wait: 45, call: ["Apple Health", "800-562-3022"], where: "the state",
      to: () => (homeCare() ? ["DSHS Home and Community Services", "PO Box 45826", "Olympia, WA 98504-5826"] : ["DSHS Customer Service Center", "PO Box 11699", "Tacoma, WA 98411-6699"]), fax: () => (homeCare() ? "855-635-8305" : "888-338-7410"),
      proof: ["A copy of your Medicare card", "A copy of your Social Security letter"], sign: "Sign and date it where the form says Applicant.", hand: ["Your Social Security number", "Whether you're a U.S. citizen"] },
    food: { code: "DSHS-14-001", key: "basic_food", title: "Food help", form: "food help form", gives: "Money for groceries each month", wait: 30, call: ["DSHS", "877-501-2233"], where: "the state",
      to: () => ["DSHS Customer Service Center", "PO Box 11699", "Tacoma, WA 98411-6699"], fax: () => "888-338-7410", proof: ["A copy of your ID", "A copy of your Social Security letter", "Your rent or mortgage bill, and medical bills if you have them"], sign: "Sign and date page 6.", hand: ["Your Social Security number", "Whether you're a U.S. citizen", "What you pay for rent or a mortgage"] },
    tax: { code: "DOR-64-0002", title: "Property tax", form: "property tax form", gives: "Lower property taxes on your home", wait: 60, call: ["your county assessor", ""], where: "your county", web: ["Find my county assessor", "https://dor.wa.gov/countycontacts"],
      to: () => ["Your county assessor", "Use the button below to find the address"], proof: ["A copy of your ID", "Your deed", "Your tax return or income papers"], sign: "Sign and date page 2.", hand: ["When you bought the home and moved in", "The questions about your home and land", "Your income total, from the county's worksheet"] },
  };
  const ORDER = ["msp", "food", "phone", "tax"];
  let found = null; // the last answer from the engine about what may fit
  const homeCare = () => ["yes", "harder"].includes(get(D(), "start.daily_help")) && (S.care || false);
  let worker = null, seq = 0; const wait = {};
  function engine(fn, ...args) {
    if (!worker) {
      worker = new Worker("worker.js");
      worker.onmessage = (e) => { const m = e.data; if (m.type === "progress") return; const w = wait[m.id]; if (!w) return; delete wait[m.id]; m.error ? w[1](new Error(m.error)) : w[0](m.result); };
      worker.onerror = () => { for (const k in wait) { wait[k][1](new Error("The form filler stopped.")); delete wait[k]; } worker = null; };
    }
    const id = ++seq; return new Promise((ok, no) => { wait[id] = [ok, no]; worker.postMessage({ id, fn, args }); });
  }
  async function look() {
    const r = await engine("state", JSON.stringify(D())); found = {}; for (const x of r.results) found[x.key] = x.status;
    S.care = ["copes", "tsoa", "cfc"].some((k) => found[k]); return found;
  }
  const phoneValues = () => Bills.ITEMS.lifeline.form.docs[0].values(D(), Bills.facts(D(), age()));
  function taxValues() { const v = Bills.ITEMS.property_tax.form.docs[0].values(D(), Bills.facts(D(), age())); delete v.TextField76; delete v.TextField77; return v; }
  /** Fills in the real form with what we know now. Returns { bytes, n } or { off: true } when it doesn't look like a fit. */
  async function make(id) {
    const f = FORMS[id];
    if (id === "phone" || id === "tax") { const v = id === "phone" ? phoneValues() : taxValues(), r = await engine("billForm", JSON.stringify(v), f.code); return { bytes: r.bytes, n: r.filled }; }
    await look(); if (!found[f.key]) return { off: true };
    const r = await engine("fill", JSON.stringify(D()), false, f.key), file = r.files.find((x) => x.name === f.code + ".pdf");
    if (!file) return { off: true }; return { bytes: file.bytes, n: (r.summary[f.code] || {}).filled || 0 };
  }
  const F = (id) => (S.forms[id] = S.forms[id] || {});
  const active = () => ORDER.filter((k) => S.forms[k] && !S.forms[k].off);
  /** Where one form stands: ready, sent, late, more, hearing, yes or closed. */
  function stage(id) { const f = S.forms[id] || {}; if (f.end) return f.end; if (f.need) return "more"; if (f.hearing) return "hearing"; if (f.sent) return f.check <= today() ? "late" : "sent"; return "ready"; }
  const STAGE = { ready: () => "Look over, sign, mail", sent: (f) => "Mailed " + day(f.sent) + ". Watching for a letter", late: () => "No letter yet. Let's call", more: (f) => "They need something" + (f.due ? " by " + day(f.due) : ""), hearing: (f) => "Asking for a hearing" + (f.due ? " by " + day(f.due) : ""), yes: () => "Approved!", closed: () => "Finished" };

  // ------------------------------------------------------------------ stamps, and what Willa packs
  const STAMPS = [["orca", "Show Willa an ID", 1], ["hem", "Show a Medicare card", 1], ["apple", "Show a Social Security letter", 1], ["petriW", "Answer Willa's questions", 1], ["falls", "See what you found", 1], ["rhody", "Finish the trip", 1],
    ["trout", "Sign a form", 2], ["dfly", "Mail a form", 2], ["frog", "Show Willa a letter you got back", 2], ["onion", "Save something from More help", 2], ["marmot", "Get something on your list done", 2], ["mammoth", "See one form through to the end", 2]];
  const GEAR = [[3, "scarf", "a warm scarf"], [6, "pack", "a backpack"], [9, "hat", "a ranger hat"], [12, "gold", "a gold passport"]];
  const count = () => Object.keys(S.stamps).length, wears = () => GEAR.filter(([n, k]) => count() >= n && k !== "gold").map((g) => g[1]).sort((x, y) => "pack scarf hat".indexOf(x) - "pack scarf hat".indexOf(y));
  /* A stamp is earned when a step is done, then waits in S.unseen until a resting screen shows it. It never pops up over a task. */
  function stamp(k) { if (S.stamps[k]) return false; S.stamps[k] = today(); S.unseen.push(k); return true; }
  function newStamps(skip) {
    const ks = S.unseen; if (!ks.length || (!S.met && !skip)) return null; S.unseen = []; const names = ks.map((k) => A.stamps[k].name);
    return h("div", { class: "earned" }, h("span", { class: "pics" }, ks.map(stampPic)), h("p", {}, b(ks.length === 1 ? "New stamp in " + pick("your", "the") + " passport" : ks.length + " new stamps in " + pick("your", "the") + " passport"), h("br"), names.length < 3 ? names.join(" and ") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1]));
  }
  const stampArt = (k) => `<svg role="img" aria-label="Stamp: ${A.stamps[k].name}, ${A.stamps[k].kind.toLowerCase()}" class="stamp" viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="#FFFFFF"></circle><circle cx="50" cy="50" r="44" fill="none" stroke="#B9C2D6" stroke-width="3" stroke-dasharray="1 6" stroke-linecap="round"></circle><g transform="translate(12 11) scale(.76)">${A.stamps[k].art}</g></svg>`;
  const stampPic = (k) => svg(stampArt(k));

  // ------------------------------------------------------------------ pictures of places
  const gear = () => wears().map((g) => A.gear[g]).join("");
  function scene(k, height, scale, noBird) {
    const s = A.scenes[k], [x, y, k0, , paper] = s.bird, z = scale || k0;
    const w = noBird ? "" : `<g transform="translate(${(x - 74 * z).toFixed(1)} ${(y - 162 * z).toFixed(1)}) scale(${z})"><g class="hop">${paper ? A.birdPaper : A.bird}${gear()}</g></g>`;
    return svg(`<svg role="img" aria-label="${s.label}" class="scene" viewBox="0 ${330 - height} 390 ${height}">${s.bg}${w}</svg>`);
  }
  const perch = (w) => svg(`<svg aria-hidden="true" width="${w || 112}" viewBox="-8 -8 192 172" style="display:block;margin:0 1rem -.75rem auto;overflow:visible"><g class="hop">${A.bird}${gear()}</g></svg>`);
  const GROUND = { ...A.grounds, map: "#A9D8E0" };

  // ------------------------------------------------------------------ moving between screens
  const R = {}; let last = null;
  const go = (r, arg) => { const to = "#/" + r + (arg !== undefined ? "/" + arg : ""); if (location.hash === to) draw(); else location.hash = to; };
  const swap = (r, arg) => { history.replaceState(null, "", "#/" + r + (arg !== undefined ? "/" + arg : "")); draw(); };
  async function draw() {
    if (self.speechSynthesis) speechSynthesis.cancel();
    let [r, arg] = location.hash.replace(/^#\//, "").split("/"); if (!R[r]) r = S.who ? "home" : "welcome";
    if (!S.who && !["welcome", "arizona", "tools"].includes(r)) r = "welcome";
    if (r === "home" && S.done.found) stamp("rhody");
    // Only between tasks: on the way to the next picture, the first question, home or the passport
    const between = last && (["home", "cam", "help", "passport"].includes(r) || (r === "ask" && !+arg)), g = GEAR[S.gifts];
    if (between && !S.met && S.unseen.length) r = "firststamp"; else if (between && S.met && g && count() >= g[0]) { arg = undefined; r = "gift"; }
    last = r; await R[r](arg);
  }
  /** One screen. Ground is the color; top is the picture; kids go in the body. */
  function show(o, ...kids) {
    const map = o.ground === "map", c = GROUND[o.ground] || "#143C4C"; document.documentElement.style.setProperty("--ground", c); document.querySelector("meta[name=theme-color]").content = c; document.documentElement.classList.toggle("big", !!S.big);
    const nav = o.nav === false ? null : h("div", { class: "nav" }, o.back === false ? h("span") : h("button", { type: "button", on: { click: o.back || (() => history.back()) } }, svg(BACK), o.backText || "Back"), self.speechSynthesis ? h("button", { type: "button", on: { click: hear } }, svg(SAY), "Read to me") : null);
    const body = h("div", { class: "body" }, nav, ...kids), el = h("div", { class: "scr " + (map ? "map" : "") }, o.top || null, body);
    app.replaceChildren(el); scrollTo(0, 0); const t = el.querySelector("h1"); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); document.title = t.textContent + " | Benefits Helper"; } save(); return el;
  }
  function hear() {
    if (speechSynthesis.speaking) return speechSynthesis.cancel();
    const t = [...app.querySelectorAll("h1,h2,p,.opt,.li,.ln,.fix,.row,.btn,.addr,ul.plain li,summary")].filter((e) => e.offsetParent && !e.parentElement.closest(".opt,.li,.ln,.fix,.row,.btn")).map((e) => e.textContent.trim()).filter(Boolean).join(". ");
    const u = new SpeechSynthesisUtterance(t); u.rate = 0.92; speechSynthesis.speak(u);
  }
  const low = (...x) => h("div", { class: "low" }, ...x), h1 = (t) => h("h1", {}, t), place = (t) => h("p", { class: "place" }, t);
  const strip = (where) => { const n = ["phone", "msp", "food"].filter((k) => S.forms[k] && !S.forms[k].off).length; return h("div", { class: "strip" }, h("span", {}, where), h("span", { class: "pp", role: "img", "aria-label": n + (n === 1 ? " form started" : " forms started") }, [0, 1, 2].map((i) => svg(sheet(i < n, 0.88))))); };
  const row = (title, sub, fn, icon) => h("button", { type: "button", class: "row", on: { click: fn } }, icon ? svg(icon) : null, h("span", { class: "g" }, title, sub ? h("small", {}, sub) : null), svg(CHEV));

  // ------------------------------------------------------------------ 1. hello
  R.welcome = () => show({ ground: "cape", top: scene("cape", 300), nav: false }, place("Cape Disappointment State Park"), h1("Hi, I'm Willa. Let's see Washington."),
    p("Every picture you show me fills in a form. We'll look for help with retirement, disability and bills along the way."),
    low(btn("This is for me", () => start("me")), btn("I'm helping someone", () => start("helper"), "line"), btn("I live in Arizona", () => go("arizona"), "quiet")));
  function start(who) { S.who = who; save(); go("route"); }
  R.arizona = () => { const s = A.scenes.sag, [x, y, z] = s.bird; show({ ground: "sag", top: svg(`<svg role="img" aria-label="${s.label}" class="scene" viewBox="0 30 390 300">${s.bg}<g transform="translate(${x - 74 * z} ${y - 162 * z}) scale(${z})"><g class="hop">${A.birdAZ}</g></g></svg>`) },
    h1("I'm Cody. My trip isn't ready yet."), p("I'm still gathering Arizona's forms. When they're in, we'll start at Saguaro National Park."), h("h2", {}, "Need help today?"), p("The Eldercare Locator is a free government service. A person there can find help near you."),
    low(h("a", { class: "btn", href: "tel:+18006771116" }, "Call 800-677-1116"), btn("See Willa's Washington trip", () => go("welcome"), "quiet"))); };

  // ------------------------------------------------------------------ 2. the route
  const PAPER = { id: { kind: "ID card", title: "ID", fills: "phone", k: "lime", where: "Lime Kiln Point State Park", stamp: "orca", sample: "id", card: '<g transform="translate(33 32)">' + A.cards.id + "</g>", box: "0 0 342 240", tip: "Lay the front face up, in good light." },
    medicare: { kind: "Medicare card", title: "Medicare card", fills: "msp", k: "rain", where: "Mount Rainier National Park", stamp: "hem", sample: "medicare", card: '<g transform="translate(33 32)">' + A.cards.med + "</g>", box: "0 0 342 240", tip: "It's the red, white and blue card." },
    letter: { kind: "Social Security letter", title: "Social Security letter", fills: "food", k: "wen", where: "Wenatchee orchards", stamp: "apple", sample: "letter", card: '<g transform="translate(85 14) scale(.68)">' + A.cards.letter + "</g>", box: "0 0 342 240", tip: "Any page that shows the monthly amount will work." } };
  const PLACES = ["id", "medicare", "letter"], floors = { id: A.floors.id, medicare: A.floors.med, letter: A.floors.letter, reply: A.floors.any };
  const nextPaper = () => PLACES.find((k) => !S.papers[k] && !S.skipped[k]);
  function onward() { const n = nextPaper(); if (n) return go("cam", n); if (!S.asked) return go("ask", S.q || 0); if (!S.done.found) return go("found"); go("home"); }
  function mapPic() {
    const m = A.map, n = PLACES.map((k) => PAPER[k].k); let pins = "";
    m.stops.forEach((s, i) => { const num = n.indexOf(s.k), r = num >= 0 ? 29 : 22, [x, y] = s.at, [cx, cy, cs] = s.crop, done = num >= 0 && S.papers[PLACES[num]]; pins += `<svg x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" viewBox="${cx} ${cy} ${cs} ${cs}"><defs><clipPath id="c${i}"><circle cx="${cx + cs / 2}" cy="${cy + cs / 2}" r="${cs / 2}"></circle></clipPath></defs><g clip-path="url(#c${i})">${A.scenes[s.k].bg}</g></svg><circle cx="${x}" cy="${y}" r="${r - 1}" fill="none" stroke="#FFFFFF" stroke-width="4"></circle>` + (num >= 0 ? `<circle cx="${x + r - 5}" cy="${y - r + 5}" r="13" fill="${done ? "#2F6F4A" : "#FFC83D"}"></circle>` + (done ? `<path d="M${x + r - 11} ${y - r + 5} l4.500 5 l8 -9" stroke="#FFFFFF" stroke-width="3.500" fill="none" stroke-linecap="round" stroke-linejoin="round"></path>` : `<text x="${x + r - 5}" y="${y - r + 11}" text-anchor="middle" font-size="17" font-weight="800" fill="#14213D">${num + 1}</text>`) : ""); });
    return svg(`<svg role="img" aria-label="Map of Washington with our stops" viewBox="-8 -10 360 262" style="display:block;width:100%;height:auto"><path d="${m.path}" transform="translate(4 6)" opacity=".14"></path><path d="${m.path}" fill="#8DB45A" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round"></path>${m.isles.map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.8}" fill="#8DB45A"></ellipse>`).join("")}<path d="M${m.route.map((q) => q.join(" ")).join(" L")}" fill="none" stroke="#14321F" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 11"></path>${pins}</svg>`);
  }
  R.route = () => {
    engine("ping").catch(() => {}); // get the form filler ready while they read
    show({ ground: "map" }, h1("Three pictures. Three forms."), mapPic(), h("ol", { class: "list" }, PLACES.map((k, i) => h("li", { class: "li" }, h("span", { class: "num", "aria-hidden": "true" }, i + 1), h("span", {}, b(Your() + " " + PAPER[k].title), h("small", {}, "fills in the " + FORMS[PAPER[k].fills].form))))),
      low(perch(), btn(nextPaper() === "id" || !nextPaper() ? "Start with " + pick("my", "their") + " ID" : "Keep going", () => (nextPaper() ? onward() : go("cam", "id")))));
  };

  // ------------------------------------------------------------------ 3. taking a picture
  async function shrink(file) {
    const img = await createImageBitmap(file, { imageOrientation: "from-image" }), k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return new Promise((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error("no picture"))), "image/jpeg", 0.88));
  }
  let shot = null, facts_ = null; // the picture in hand, and what was read from it
  const files = (capture, then) => { const i = h("input", { type: "file", accept: "image/*", ...(capture ? { capture: "environment" } : {}), "aria-label": capture ? "Take a picture" : "Choose a picture", class: "sr", tabindex: "-1", "aria-hidden": "true" }); i.addEventListener("change", () => i.files[0] && then(i.files[0])); return i; };
  function camera(o) {
    const got = async (f) => { try { shot = await shrink(f); } catch (e) { const m = $("#camerr"); m.hidden = false; m.textContent = "I can't open that picture. Try taking a new one."; return; } o.then(); };
    const take = files(true, got), pickOne = files(false, got);
    show({ ground: o.ground }, o.where ? strip(o.where) : null, h1(o.title), o.fills ? h("p", { class: "place", style: "display:flex;gap:.6rem;align-items:center" }, svg(sheet(false, 0.85)), o.fills) : null,
      h("div", { class: "camfloor", style: "margin:0 -1.5rem;" + floors[o.floor] }, svg(`<svg role="img" aria-label="${o.alt}" class="frame" viewBox="${o.box}">${o.card}<g fill="none" stroke="#FFC83D" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 46 V6 H46"></path><path d="M296 6 H336 V46"></path><path d="M6 194 V234 H46"></path><path d="M296 234 H336 V194"></path></g></svg>`), h("p", { class: "hint" }, o.tip)),
      h("p", { class: "err", id: "camerr", role: "alert", hidden: true }), take, pickOne,
      low(btn("Take a picture", () => take.click(), "", CAM), o.samples.map(([t, f]) => btn(t, async () => { shot = await (await fetch("samples/" + f + ".jpg")).blob(); o.then(); }, "line")), h("div", { class: "two" }, btn("Choose a photo", () => pickOne.click(), "quiet"), btn(o.noneText || "I don't have it", o.none, "quiet"))));
  }
  R.cam = (k) => { const q = PAPER[k] || PAPER.id; k = PAPER[k] ? k : "id"; if (self.Scan) fetch("../ocr/core.wasm.js").catch(() => {});
    camera({ ground: q.k, where: q.where, title: "Show me " + your() + " " + q.title, fills: "Fills in the " + FORMS[q.fills].form, floor: k, alt: (q.title === "ID" ? "An " : "A ") + q.title + " lined up inside the picture frame", box: q.box, card: q.card, tip: q.tip, samples: [["Try it with a made-up one", q.sample]], then: () => go("reading", k), none: () => go("none", k) }); };
  R.reading = async (k) => {
    if (!shot) return swap(k === "reply" ? "home" : "cam", k === "reply" ? undefined : k); const g = k === "reply" ? "homeW" : PAPER[k].k, url = URL.createObjectURL(shot); let stop = false;
    show({ ground: g, nav: false }, h1("Reading it now"), p("This stays on your phone. It can take up to a minute."), h("div", { class: "read" }, h("img", { src: url, alt: "The picture you took" })), low(perch(), btn("Stop, and I'll type it", () => { stop = true; facts_ = { kind: null, facts: {} }; swap(k === "reply" ? "said" : "check", k === "reply" ? R._reply : k); }, "quiet")));
    say("Reading your picture"); const here = location.hash;
    try { facts_ = await Scan.look(k === "reply" ? "Decision letter" : PAPER[k].kind, [new Uint8Array(await shot.arrayBuffer())], () => stop || location.hash !== here); } catch (e) { facts_ = { kind: null, facts: {} }; }
    URL.revokeObjectURL(url); if (stop || location.hash !== here) return;
    if (k === "reply") return swap("said", R._reply);
    const other = PLACES.find((x) => PAPER[x].kind === facts_.kind); // they showed a different paper: use it anyway
    if (Object.keys(facts_.facts).length && other && other !== k) { facts_.other = PAPER[other].title; k = other; } swap("check", k);
  };

  // ------------------------------------------------------------------ 4. "Did I read that right?"
  const val = (k) => (facts_ && facts_.facts[k] ? facts_.facts[k].value : undefined), shaky = (k) => !!(facts_ && facts_.facts[k] && facts_.facts[k].unsure);
  const CHECK = {
    id: { rows: [["Name", ["first", "middle", "last"], ["First name", "Middle name, if any", "Last name"]], ["Born", ["dob"], ["Date of birth"]], ["Address", ["street", "apt", "city", "zip"], ["Street", "Apartment, if any", "City", "ZIP"]]],
      load: () => { const g = String(val("first") || "").split(" "); return { first: g[0], middle: g.slice(1).join(" "), last: val("last"), dob: val("dob"), street: val("street"), city: val("city"), zip: val("zip"), state: val("state") }; }, say: (v) => ({ Name: [v.first, v.middle, v.last].filter(Boolean).join(" "), Born: v.dob, Address: [[v.street, v.apt].filter(Boolean).join(", "), [v.city, v.zip && "WA " + v.zip].filter(Boolean).join(", ")].filter(Boolean).join(", ") }),
      bad: (v) => (!v.first || !v.last ? ["Name", "I need a first and last name."] : !usToIso(v.dob) || usToIso(v.dob) > today() ? ["Born", "Check the birth date. Use the month, day and all 4 numbers of the year."] : !v.street || !v.city || !/^\d{5}$/.test(v.zip || "") ? ["Address", "I need the street, city and 5-number ZIP."] : v.state && v.state !== "WA" ? ["Address", "This ID is from " + v.state + ". Put in the Washington address."] : !/^98|^99[0-4]/.test(v.zip) ? ["Address", "That ZIP isn't in Washington. This trip only covers Washington for now."] : null),
      keep: (v) => { const d = D(); for (const k of ["first", "middle", "last", "dob"]) set(d, "applicant." + k, v[k]); if (val("sex")) set(d, "applicant.sex", val("sex")); for (const k of ["street", "apt", "city", "zip"]) set(d, "contact." + k, v[k]); d.contact.state = "WA"; d.start.helper = self_() ? "self" : "client"; F("phone"); } },
    medicare: { rows: [["Medicare number", ["mbi"], ["Medicare number"]], ["Covers", ["parts"], ["What does the card list?"]]], load: () => ({ mbi: val("mbi"), parts: val("parts") }),
      say: (v) => ({ "Medicare number": v.mbi, Covers: { ab: "Hospital (Part A) and Medical (Part B)", a: "Hospital (Part A) only" }[v.parts] }), bad: (v) => (!v.mbi ? null : !Scan.goodMbi(v.mbi) ? ["Medicare number", "That number doesn't look right. It has 11 letters and numbers. You can also leave it empty."] : null) || (!v.parts ? ["Covers", "Pick what the card lists."] : null),
      keep: (v) => { const d = D(); set(d, "medicare.number", v.mbi); set(d, "medicare.has_part_a", true); set(d, "medicare.has_part_b", v.parts === "ab"); d.start.medicare = v.parts; F("msp"); } },
    letter: { rows: [["Each month, before anything is taken out", ["gross"], ["Monthly amount"]], ["Taken out for Medicare", ["premium"], ["Amount, if any"]]], load: () => ({ gross: val("gross") || val("ssi"), premium: val("premium"), ssi: !!val("ssi") }), say: (v) => ({ "Each month, before anything is taken out": v.gross && money(v.gross), "Taken out for Medicare": v.premium ? money(v.premium) : undefined }),
      bad: (v) => (!(+v.gross > 0) || +v.gross > 9999 ? ["Each month, before anything is taken out", "Type the monthly amount, like 1480."] : null),
      keep: (v) => { const d = D(), type = v.ssi ? "SSI" : "Social Security"; d.income = [...(d.income || []).filter((r) => !/social security|ssi/i.test(r.type)), { type, who: first(), monthly_gross: +v.gross }]; if (v.ssi) d.start.disability_checks = ["ssi"]; else set(d, "ss.receiving", true); if (+v.premium > 0) set(d, "medical.premiums_monthly", +v.premium); F("food"); } },
  };
  R.check = async (k) => {
    const q = PAPER[k], c = CHECK[k]; if (!q) return go("home"); if (!facts_) facts_ = { kind: null, facts: {} };
    const v = c.load(), none = !Object.keys(facts_.facts).length, edit = new Set(none ? c.rows.map((r) => r[0]) : c.rows.filter(([, ks]) => ks.some((x) => ["first", "last", "dob", "street", "city", "zip", "gross", "parts"].includes(x) && !v[x])).map((r) => r[0]));
    const other = val("name"), odd = k === "medicare" && other && first() && !String(other).toLowerCase().includes(String(get(D(), "applicant.last")).toLowerCase());
    const page = (err) => {
      const text = c.say(v), box = h("div", { class: "paper flat" }), inputs = {};
      for (const [label, ks, labels] of c.rows) {
        const bad = err && err[0] === label;
        if (edit.has(label)) box.append(h("div", { style: "padding:.4rem 0;display:grid;gap:.6rem" }, bad ? h("p", { class: "err", role: "alert" }, err[1]) : null, ks.map((x, i) => { if (x === "parts") { const s = h("select", {}, h("option", { value: "" }, "Pick one"), h("option", { value: "ab" }, "Hospital and Medical"), h("option", { value: "a" }, "Hospital only")); s.value = v.parts || ""; inputs[x] = s; return h("label", { class: "f" }, labels[i], s); }
          const kind = { dob: "date", zip: "zip" }[x], inp = h("input", { type: "text", autocomplete: "off", autocapitalize: x === "mbi" ? "characters" : "words", spellcheck: "false", ...(["gross", "premium"].includes(x) ? { inputmode: "decimal" } : {}) }); inp.value = v[x] === undefined ? "" : v[x]; if (kind) Typing.attach(inp, kind); inputs[x] = inp; return h("label", { class: "f" }, labels[i], inp); })));
        else if (text[label] || label !== "Taken out for Medicare") box.append(h("div", { class: "fix" + (ks.some(shaky) ? " unsure" : "") }, h("div", {}, h("span", { class: "lab" }, label), b(text[label] || "Not on the card"), ks.some(shaky) ? h("em", {}, "Hard to read. Check it closely.") : null, ks[0] === "mbi" && facts_.facts.mbi && facts_.facts.mbi.strip ? [h("span", { class: "lab" }, "Compare it with your card:"), h("img", { class: "strippic", src: facts_.facts.mbi.strip, alt: "The number from your picture" })] : null), h("button", { type: "button", "aria-label": "Fix " + label.toLowerCase(), on: { click: () => { pull(); edit.add(label); page(); const f = box_first(label); if (f) f.focus(); } } }, "Fix")));
      }
      const pull = () => { for (const x in inputs) { let t = inputs[x].value.trim(); if (x === "mbi" && t) { const s = t.toUpperCase().replace(/[^A-Z0-9]/g, ""); t = s.length === 11 ? s.slice(0, 4) + "-" + s.slice(4, 7) + "-" + s.slice(7) : t; } if (x === "gross" || x === "premium") t = t.replace(/[$,\s]/g, ""); v[x] = t || undefined; } };
      const box_first = (label) => { const l = c.rows.find((r) => r[0] === label)[2][0]; return [...app.querySelectorAll("label.f")].filter((e) => e.textContent.startsWith(l)).map((e) => e.querySelector("input,select"))[0]; };
      show({ ground: q.k, top: none ? null : scene(q.k, 180, 0.42), back: () => go("cam", k) }, strip(q.where), h1(none ? "Let's type it in" : "Did I read that right?"), none ? p(facts_.typed ? "Take your time. I'll put it on the forms." : "I couldn't read that picture. You can type it, or go back and try again.") : null,
        facts_.other ? p("That's a " + facts_.other + ". I'll use it.") : null, odd ? h("p", { class: "err" }, "Check the name. This card says " + other + ", and this trip is for " + name() + ".") : null, box,
        low(btn(edit.size ? "Save and go on" : "Yes, that's right", async () => { pull(); const e = c.bad(v); if (e) { edit.add(e[0]); page(e); const f = box_first(e[0]); if (f) f.focus(); return; } c.keep(v); S.papers[k] = { on: today(), typed: none }; delete S.skipped[k]; if (shot && !none) await put("pic:" + k, shot); shot = null; facts_ = null; stamp(q.stamp); save(); go("filled", k); }), k === "id" && !edit.has("Address") ? btn(pick("I moved. My address is different", "They moved. The address is different"), () => { for (const x of ["street", "apt", "city", "zip", "state"]) v[x] = undefined; edit.add("Address"); page(); }, "quiet") : null));
    };
    page();
  };
  R.none = (k) => {
    const q = PAPER[k] || PAPER.id, type = () => { facts_ = { kind: null, facts: {}, typed: true }; shot = null; go("check", k); }, opt = (t, fn) => h("button", { type: "button", class: "opt", on: { click: fn } }, t), skip = () => { S.skipped[k] = 1; save(); onward(); };
    if (k === "id") return show({ ground: q.k, top: scene(q.k, 200, 0.5) }, h1("No ID? No problem."), p("I only need a name, birth date and address."), low(btn("I'll type it in", type), btn("I'll come back later", () => go("home"), "quiet")));
    if (k === "medicare") return show({ ground: q.k, top: scene(q.k, 200, 0.5) }, h1(pick("Do you have Medicare?", "Do they have Medicare?")), h("div", { class: "opts" }, opt("Yes, I'll type what the card says", type), opt("Yes, but I can't find the card", () => { D().start.medicare = "unsure"; F("msp"); skip(); }), opt("No", () => { D().start.medicare = "none"; F("msp").off = true; skip(); }), opt("I'm not sure", skip)));
    show({ ground: q.k, top: scene(q.k, 200, 0.5) }, h1(pick("Do you get money from Social Security?", "Do they get money from Social Security?")), h("div", { class: "opts" }, opt("Yes, I'll type the amount", type), opt("Yes, but I don't know how much", () => { F("food"); skip(); }), opt("No", () => { set(D(), "ss.receiving", false); F("food"); skip(); }), opt("I'm not sure", () => { F("food"); skip(); })));
  };

  // ------------------------------------------------------------------ 5. the form fills in
  const boxes = (t, n) => h("div", { class: "boxes", role: "img", "aria-label": t || "empty" }, [...(t || "").padEnd(n).slice(0, n)].map((c, i) => h("i", { "aria-hidden": "true" }, c === " " ? "" : h("span", { style: `animation-delay:${i * 45}ms` }, c)))), lab = (t) => h("span", { class: "lab" }, t);
  const ln = (l, v, isNew) => h("div", { class: "ln" }, lab(l), h("span", { class: "val" + (isNew ? " new" : "") }, v || ""));
  R.filled = async (k) => {
    const q = PAPER[k]; if (!q || !S.papers[k]) return go("home"); const d = D(), id = q.fills, up = (s) => String(s || "").toUpperCase(), ss = (d.income || [])[0], paper = [];
    const n = h("p", { "aria-live": "polite" }, "Filling in the real form…");
    if (k === "id") paper.push(h("div", { class: "paper" }, h("h2", {}, "Phone discount form"), lab("Name"), boxes(up(d.applicant.first), 12), d.applicant.middle ? boxes(up(d.applicant.middle), 12) : null, boxes(up(d.applicant.last), 12), lab("Date of birth"), boxes(d.applicant.dob.replace(/\D/g, ""), 8), lab("Address"), boxes(up(d.contact.street), 14), boxes(up(d.contact.city), 14), boxes("WA " + d.contact.zip, 8)));
    if (k === "medicare") paper.push(h("div", { class: "paper r" }, h("h2", {}, "Medicare costs form"), ln("Name", name()), ln("Born", d.applicant.dob), ln("Home", [d.contact.street, d.contact.city].filter(Boolean).join(", ")), ss ? ln("Money each month", money(ss.monthly_gross)) : h("div", { class: "ln" }, lab("Money each month"), h("span", { class: "chip" }, "Next picture"))));
    if (k === "letter") paper.push(h("div", { class: "paper" }, h("h2", {}, "Food help form"), ln("Name", name()), ln("Money each month", money(ss.monthly_gross), 1)), S.forms.msp && !S.forms.msp.off ? h("div", { class: "paper r" }, h("h2", {}, "Medicare costs form"), ln("Money each month", money(ss.monthly_gross), 1)) : null);
    const more = nextPaper(), t = { id: Your() + " ID started a form!", medicare: "On to form two already!", letter: S.forms.msp && !S.forms.msp.off ? "One letter, two forms!" : "Another form started!" }[k];
    show({ ground: q.k, top: scene(q.k, 180, 0.42), back: false }, strip(q.where), h("div", { class: "head" }, h1(t), h("span", { id: "seal" })), k === "medicare" ? p("I used " + pick("your", "the") + " ID again, so " + pick("you", "nobody") + (self_() ? " didn't have to repeat anything." : " had to repeat anything.")) : null, paper, n, h("div", { id: "seeit" }),
      low(btn(more ? "Fill in another form" : S.asked ? "Back to my forms" : "Now a few quick questions", onward, "", more ? CAM : null), more || !S.asked ? btn("Stop here for now", () => go("home"), "quiet") : null));
    const here = location.hash, seal = () => { if (location.hash !== here || !S.met) return; const pic = stampPic(q.stamp); pic.classList.add("sealed"); $("#seal").replaceChildren(pic); const w = S.unseen.indexOf(q.stamp); if (w >= 0) { S.unseen.splice(w, 1); $("#seal").parentElement.after(h("p", { class: "place" }, "New stamp: " + A.stamps[q.stamp].name)); } save(); };
    try { const m = await make(id); if (location.hash !== here) return; if (m.off) { F(id).off = true; save(); n.textContent = "This program doesn't look like a fit for the money coming in, so I set that form aside."; return; }
      F(id).n = m.n; save(); n.textContent = m.n + (id === "phone" ? " boxes are filled in on the real form." : " answers are in on the real form."); $("#seeit").replaceChildren(h("button", { type: "button", class: "linkb", on: { click: () => openPdf(m.bytes, FORMS[id].code + ".pdf") } }, "See the real form")); }
    catch (e) { if (location.hash === here) n.textContent = "The form isn't ready yet. I'll try again when you open it."; } finally { seal(); }
  };
  const isApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  async function openPdf(bytes, file) {
    const f = new File([bytes], file, { type: "application/pdf" }), url = URL.createObjectURL(f);
    if (isApp() && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === "AbortError") return; } }
    const w = self.open(url, "_blank"); if (!w) h("a", { href: url, download: file }).click(); setTimeout(() => URL.revokeObjectURL(url), 120000);
  }
  async function sharePdf(bytes, file) {
    const f = new File([bytes], file, { type: "application/pdf" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === "AbortError") return; } }
    const url = URL.createObjectURL(f); h("a", { href: url, download: file }).click(); setTimeout(() => URL.revokeObjectURL(url), 120000);
  }

  // ------------------------------------------------------------------ 6. a few questions, one tap each
  const gate = (k, v) => { D()._app.gates[k] = v; }, st = () => D().start;
  const QS = [
    { t: () => pick("Does any other money come in each month?", "Does any other money come in each month?"), o: [["none", "No, that's all"], ["Pension", "Yes, a pension"], ["Paycheck", "Yes, a paycheck"], ["Other", "Yes, something else"]], done: (v) => { const d = D(); d.income = (d.income || []).filter((r) => !["Pension", "Paycheck", "Other"].includes(r.type)); if (v === "none") { if (!d.income.length) gate("income", false); return; } return "amount/" + v; } },
    { t: () => pick("Are you married?", "Are they married?"), o: [["married", "Yes"], ["widowed", "Widowed"], ["divorced", "Divorced"], ["single", "Never married"]], done: (v) => { st().marital = v; } },
    { t: () => pick("Who lives with you?", "Who lives with them?"), o: () => [["alone", "Nobody else"], ...(st().marital === "married" ? [["spouse", "Just a husband or wife"]] : []), ["others", "Other family or friends"]], done: (v) => { delete D().bills; if (v === "others") { delete D()._app.gates.household; return "people"; } gate("household", false); if (st().marital === "married") st().living_apart = v === "alone" ? "yes" : "no"; } },
    { t: () => pick("How much do you have in savings and checking?", "How much do they have in savings and checking?"), s: "A guess is fine.", o: [["under_2000", "Less than $2,000"], ["2000_20000", "$2,000 to $20,000"], ["20000_100000", "$20,000 to $100,000"], ["over_100000", "More than $100,000"]], done: (v) => { st().savings_band = v; } },
    { t: () => pick("Do you own your home?", "Do they own their home?"), o: [["own", "Yes"], ["rent", "No, I rent"], ["subsidized", "I rent, with help paying it"], ["family", "I live with family or friends"]], done: (v) => { set(D(), "housing.situation", v); set(D(), "home.owns", v === "own"); } },
    { t: () => pick("Is it hard to do everyday things by yourself?", "Is it hard for them to do everyday things alone?"), s: "Like bathing, getting dressed or cooking.", o: [["yes", "Yes, I need help now"], ["harder", "It's getting harder"], ["no", "No, doing fine"]], done: (v) => { st().daily_help = v; } },
    { t: () => pick("Do you already get any of these?", "Do they already get any of these?"), s: "Pick all that fit.", many: true, o: [["food", "Food help (an EBT card)"], ["apple", "Apple Health (Medicaid)"], ["ssi", "SSI"], ["ssdi", "Social Security disability"]], done: (v) => { set(D(), "food.has_basic_food", v.includes("food")); st().apple_health = v.includes("apple") ? "yes" : "no"; const c = ["ssi", "ssdi"].filter((x) => v.includes(x)); st().disability_checks = c.length ? c : ["none"]; } },
    { t: () => pick("Did you or your husband or wife serve in the military?", "Did they or their husband or wife serve in the military?"), o: [["me", "Yes, I did"], ["spouse", "Yes, my husband or wife did"], ["no", "No"]], done: (v) => { st().military = v; } },
    { t: () => pick("What phone number should they call?", "What phone number should they call?"), s: "It goes on each form.", phone: true, done: (v) => { set(D(), "contact.phone", v); } },
  ];
  const them = (t) => (self_() ? t : t.replace(/, I need help now/, ", they need help now").replace("No, I rent", "No, they rent").replace(/^I rent/, "They rent").replace(/^I live/, "They live").replace("Yes, I did", "Yes, they did").replace("my husband", "their husband"));
  R.ask = (n) => {
    n = Math.max(0, Math.min(QS.length - 1, +n || 0)); const q = QS[n], o = typeof q.o === "function" ? q.o() : q.o; S.q = n; const next = (v) => { const to = v === undefined ? null : q.done(v); if (q.phone || n === QS.length - 1) { S.asked = true; S.done.fresh = true; stamp("petriW"); save(); return go(S.done.found ? "home" : "found"); } S.q = n + 1; save(); if (to) { const [r, a] = to.split("/"); return go(r, a); } go("ask", n + 1); };
    let body, foot = null;
    if (q.phone) { const i = h("input", { type: "tel", autocomplete: "off" }); i.value = get(D(), "contact.phone") || ""; Typing.attach(i, "phone"); const e = h("p", { class: "err", role: "alert", hidden: true }, "Type all 10 numbers."); body = [h("label", { class: "f" }, "Phone number", i), e]; foot = btn("Next", () => { if (i.value.replace(/\D/g, "").length !== 10) { e.hidden = false; return i.focus(); } next(i.value); }); }
    else if (q.many) { const cs = o.map(([v, t]) => { const c = h("input", { type: "checkbox", value: v }); return [c, h("label", { class: "opt" }, c, t)]; }); body = h("div", { class: "opts" }, cs.map((c) => c[1])); foot = [btn("None of these", () => next([]), "line"), btn("Next", () => { const v = cs.filter((c) => c[0].checked).map((c) => c[0].value); if (!v.length) return say("Pick one, or tap None of these."); next(v); })]; }
    else body = h("div", { class: "opts" }, o.map(([v, t]) => h("button", { type: "button", class: "opt", on: { click: () => next(v) } }, them(t))));
    show({ ground: "step", top: scene("step", 176, 0.4) }, h("p", { class: "place" }, "Question " + (n + 1) + " of " + QS.length), h1(q.t()), q.s ? p(q.s) : null, body, low(foot, btn(q.phone ? "Skip this one" : "I'm not sure", () => next(undefined), "quiet")));
  };
  R.amount = (kind) => {
    const i = h("input", { type: "text", inputmode: "decimal", autocomplete: "off" }), e = h("p", { class: "err", role: "alert", hidden: true }, "Type an amount, like 350.");
    show({ ground: "step", top: scene("step", 176, 0.4) }, h1({ Pension: "How much is the pension each month?", Paycheck: "How much is the paycheck each month?", Other: "How much is it each month?" }[kind] || "How much is it each month?"), p("Before anything is taken out. A close guess is fine."), h("label", { class: "f" }, "Amount each month", i), e,
      low(btn("Next", () => { const v = parseFloat(i.value.replace(/[$,\s]/g, "")); if (!(v > 0)) { e.hidden = false; return i.focus(); } D().income = [...(D().income || []).filter((r) => r.type !== kind), { type: kind, who: first(), monthly_gross: v }]; go("ask", 1); }), btn("I'm not sure", () => go("ask", 1), "quiet")));
  };
  R.people = () => { const opt = (v, t) => h("button", { type: "button", class: "opt", on: { click: () => { set(D(), "bills.people", v); go("ask", 3); } } }, t);
    show({ ground: "step", top: scene("step", 176, 0.4) }, h1("How many people live in the home?"), p(pick("Count yourself.", "Count them too.")), h("div", { class: "opts" }, opt(2, "2"), opt(3, "3"), opt(4, "4"), opt(5, "5"), opt(6, "6 or more"))); };

  // ------------------------------------------------------------------ 7. what we found
  const surprise = () => { const f = facts(), I = Services.ITEMS; return I.natpass.fit(f) ? "natpass" : I.parksdis.fit(f) ? "parksdis" : "arrayrx"; };
  R.found = async () => {
    show({ ground: "pal", top: scene("pal", 210) , back: false }, place("Palouse Falls State Park"), h1("Looking…"), p("I'm checking your answers against each program's limits.")); const here = location.hash; let ok = true;
    try { await look(); } catch (e) { ok = false; } if (location.hash !== here) return; const f = Bills.facts(D(), age()), life = Bills.ITEMS.lifeline.status(f), out = [];
    if (ok) { if (!found.msp) { if (S.forms.msp) S.forms.msp.off = true; } else if (S.forms.msp) delete S.forms.msp.off; if (!found.basic_food && !get(D(), "food.has_basic_food")) { if (S.forms.food) S.forms.food.off = true; } if (get(D(), "food.has_basic_food")) F("food").off = true; }
    const big = found && found.msp === "likely" && get(D(), "medicare.has_part_b"), inc = f.total;
    for (const id of ["msp", "food", "phone"]) if (S.forms[id] && !S.forms[id].off && !(big && id === "msp")) { const s = id === "phone" ? life[0] : found && found[FORMS[id].key]; out.push([FORMS[id].title, FORMS[id].gives.replace("your", your()) + ". " + (s === "likely" ? "Looks like a good fit." : s === "over" ? "Money coming in may be over the limit." : "May fit.")]); }
    S.done.found = true; stamp("falls");
    show({ ground: "pal", top: scene("pal", 210), back: () => go("home"), backText: "My forms" }, place("Palouse Falls State Park"), h1(hi("Look what we found") + "!"),
      big ? h("div", { class: "card" }, h("h2", {}, "Washington may pay " + your() + " Medicare premium"), h("b", { class: "big" }, "$209.40"), p("a month in 2027, the usual amount. " + (inc !== null ? whole(inc) + " a month is under Washington's limit." : ""))) : null,
      out.length ? h("ul", { class: "list" }, out.map(([t, s]) => h("li", { class: "li" }, svg(sheet(true)), h("span", {}, b(t), h("small", {}, s))))) : big ? null : p("None of the three forms looks like a fit right now. There's still more help to see."), p("These are good guesses. Each office makes its own decision."), newStamps(), low(btn("One more surprise", () => go("surprise"))));
  };
  R.surprise = () => { const k = surprise(), s = Services.ITEMS[k], why = typeof s.why === "function" ? s.why(facts()) : s.why, art = `<svg aria-hidden="true" viewBox="0 60 390 215" style="display:block;width:100%">${A.scenes.rain.bg}</svg>`;
    show({ ground: "pal" }, h1(k === "arrayrx" ? hi("Pay less at the pharmacy") + "." : hi("Come see the parks for less") + "."), h("div", { class: "post" }, h("div", { class: "pic" }, svg(art)), h("div", { style: "padding:.8rem .6rem 0;display:grid;gap:.2rem" }, b(s.title), h("b", { style: "font-size:1.5rem;font-weight:800;line-height:1.15" }, s.line), p(why))), p(s.steps[0]), low(perch(), btn("Add it to my list", () => { S.help[k] = { on: today() }; stamp("onion"); go("home"); }), btn("No thanks", () => go("home"), "quiet"))); };

  // ------------------------------------------------------------------ 8. home base
  const picks = () => { const f = facts(); return Object.keys(Services.ITEMS).map((k) => [k, Services.ITEMS[k].fit(f)]).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]); };
  function nextUp() {
    const acts = active(), at = (s) => acts.find((k) => stage(k) === s);
    let k = at("more"); if (k) return { t: "Send what they asked for", s: FORMS[k].title + (F(k).due ? ", by " + day(F(k).due) : ""), go: () => go("track", k), b: "See what they need" };
    k = at("hearing"); if (k) return { t: "Ask for the hearing", s: FORMS[k].title + (F(k).due ? ", by " + day(F(k).due) : ""), go: () => go("track", k), b: "See how" };
    k = at("late"); if (k) return { t: "Time to check on " + pick("your", "the") + " " + FORMS[k].form, s: "No letter yet? I'll tell you who to call and what to say.", go: () => go("track", k), b: "Let's check" };
    if (nextPaper()) return { t: "Show me " + your() + " " + PAPER[nextPaper()].title, s: "It fills in the " + FORMS[PAPER[nextPaper()].fills].form + ".", go: () => go("cam", nextPaper()), b: "Take a picture" };
    if (!S.asked) return { t: "Answer a few quick questions", s: "Just tap. You can skip any of them.", go: onward, b: "Keep going" };
    k = at("ready"); if (k) return { t: "Sign and mail " + pick("your", "the") + " " + FORMS[k].form, s: "Nothing has been sent yet.", go: () => go("form", k), b: "Finish this form" };
    k = at("sent"); if (k) return { t: "Watch for a letter", s: FORMS[k].title + ". If nothing comes by " + day(F(k).check) + ", we'll check on it.", go: () => go("track", k), b: "I got a letter" };
    return { t: "All caught up", s: "Want to see what else may help?", go: () => go("help"), b: "See more help" };
  }
  R.home = () => {
    const n = nextUp(), acts = active(), due = reminders().filter((r) => r.on <= today()).length, helpN = picks().filter((x) => x[1] === 2 && !S.help[x[0]]).length;
    show({ ground: "homeW", top: scene("homeW", 215), nav: false }, h1(first() ? (self_() ? "Hi, " + first() + "." : "Helping " + first() + ".") : "Home base"), h("div", { class: "card" }, h("h2", {}, n.t), h("p", { style: "margin:.2rem 0 .7rem" }, n.s), h("button", { type: "button", class: "btn", style: "background:#14213D;color:#fff", on: { click: n.go } }, n.b)), newStamps(),
      acts.length ? [h("h2", {}, "My forms"), h("div", { class: "rows" }, acts.map((k) => row(FORMS[k].title, STAGE[stage(k)](F(k)), () => go(stage(k) === "ready" ? "form" : "track", k), sheet(stage(k) !== "closed", 0.95).replace("currentColor", "#14213D"))))] : null,
      h("h2", {}, "More from Willa"), h("div", { class: "rows" }, row("More help for " + (self_() || !first() ? "you" : first()), helpN ? helpN + " look like a good fit" : "Services to know about", () => go("help")), row("My travel passport", count() + " of 12 stamps", () => go("passport")), row("Reminders", due ? due + " due now" : reminders().length ? "Next: " + day(reminders()[0].on) : "None yet", () => go("reminders")), row("See the route", "", () => go("route"))),
      h("div", { class: "two" }, btn(S.big ? "Smaller words" : "Bigger words", () => { S.big = !S.big; draw(); }, "quiet"), btn("Fix my answers", () => go("answers"), "quiet")));
  };
  R.answers = () => show({ ground: "homeW" }, h1("Fix " + your() + " answers"), p("Change anything here. The forms update themselves."), h("div", { class: "rows" }, S.papers.id ? row("Name, birth date and address", name(), () => { const d = D(); facts_ = { kind: "ID card", facts: { first: { value: [d.applicant.first, d.applicant.middle].filter(Boolean).join(" ") }, last: { value: d.applicant.last }, dob: { value: d.applicant.dob }, street: { value: d.contact.street }, city: { value: d.contact.city }, zip: { value: d.contact.zip } } }; go("check", "id"); }) : null,
    PLACES.filter((k) => !S.papers[k]).map((k) => row("Add " + your() + " " + PAPER[k].title, "", () => go("cam", k))), ["medicare", "letter"].filter((k) => S.papers[k]).map((k) => row("New picture of " + your() + " " + PAPER[k].title, "", () => go("cam", k))), row("The quick questions", "9 taps", () => { S.asked = false; go("ask", 0); })));

  // ------------------------------------------------------------------ 9. finish a form: look, sign, send
  const say2 = (t) => (self_() ? t : t.replace(/\byour\b/g, "their").replace(/\bYour\b/g, "Their").replace(/\byou're\b/g, "they're").replace(/\byou\b/g, "they"));
  R.form = async (id) => {
    const f = FORMS[id]; if (!f) return go("home"); const m = F(id), ready = h("div", { class: "opts" }, p("Filling in the form…")); let bytes = null;
    const signed = h("input", { type: "checkbox" }); signed.checked = !!m.signed; signed.addEventListener("change", () => { m.signed = signed.checked ? today() : undefined; if (signed.checked) stamp("trout"); save(); });
    const both = (id === "msp" && !homeCare() && active().includes("food") && !F("food").sent) || (id === "food" && !homeCare() && active().includes("msp") && !F("msp").sent), hand = [...f.hand]; if (!get(D(), "contact.phone") && id !== "tax") hand.unshift("Your phone number"); if (id === "phone") hand.push(...Bills.ITEMS.lifeline.form.left(D(), Bills.facts(D(), age())).map((x) => x[0]));
    show({ ground: "homeW", back: () => go("home"), backText: "Home" }, h1(FORMS[id].title), p(say2(f.gives) + ". Nothing has been sent yet."), h("ol", { class: "steps" },
      h("li", {}, h("span", { class: "num" }, "1"), h("div", {}, h("h2", {}, "Look it over"), ready, h("p", {}, "I left these for you to write in:"), h("ul", { class: "plain" }, [...new Set(hand)].map((x) => h("li", {}, say2(x)))), p("Anything " + pick("you", "they") + " skipped is blank too."))),
      h("li", {}, h("span", { class: "num" }, "2"), h("div", {}, h("h2", {}, "Sign it"), p(f.sign), h("label", { class: "opt" }, signed, "It's signed"))),
      h("li", {}, h("span", { class: "num" }, "3"), h("div", {}, h("h2", {}, "Mail it"), h("p", { class: "addr" }, f.to().map((x, i) => [i ? h("br") : null, x])), id === "msp" && homeCare() ? p("It goes here because it also asks about care at home.") : null, both ? p("The Medicare costs and food help forms can share one envelope.") : null, f.fax ? p("Or fax it to " + f.fax() + ".") : null, h("p", {}, "Put in:"), h("ul", { class: "plain" }, f.proof.map((x) => h("li", {}, say2(x)))), f.web ? h("a", { class: "btn line", href: f.web[1], target: "_blank", rel: "noopener" }, f.web[0]) : null))),
      low(btn("I mailed it", () => go("mailed", id)), btn("Ask someone to look with me", async () => { if (bytes) sharePdf(bytes, f.code + ".pdf"); }, "quiet")));
    const here = location.hash;
    try { const r = await make(id); if (location.hash !== here) return; if (r.off) { m.off = true; save(); ready.replaceChildren(p("This one doesn't look like a fit right now, so I set it aside.")); return; } bytes = r.bytes; m.n = r.n; save(); ready.replaceChildren(btn("Open the form", () => openPdf(bytes, f.code + ".pdf"), "white"), btn("Print or share", () => sharePdf(bytes, f.code + ".pdf"), "line")); }
    catch (e) { if (location.hash === here) ready.replaceChildren(h("p", { class: "err", role: "alert" }, "I couldn't fill in the form. Check your internet, then try again."), btn("Try again", draw, "white")); }
  };
  R.mailed = (id) => {
    if (!FORMS[id]) return go("home"); const set_ = (d) => { const f = F(id); Object.assign(f, { sent: d, check: plus(d, FORMS[id].wait), need: undefined, hearing: undefined }); if (!f.signed) f.signed = d; stamp("trout"); stamp("dfly"); save(); go("track", id); }, opt = (t, d) => h("button", { type: "button", class: "opt", on: { click: () => set_(d) } }, h("span", {}, t, h("small", {}, day(d))));
    const i = h("input", { type: "text" }), e = h("p", { class: "err", role: "alert", hidden: true }, "Type the date, like 01/04/2027. It can't be in the future."); Typing.attach(i, "date");
    show({ ground: "homeW", top: scene("homeW", 170, 0.55) }, h1("When did it go in the mail?"), h("div", { class: "opts" }, opt("Today", today()), opt("Yesterday", plus(today(), -1))), h("label", { class: "f" }, "Another day", i), e, low(btn("Save that day", () => { const d = usToIso(i.value); if (!d || d > today()) { e.hidden = false; return i.focus(); } set_(d); })));
  };

  // ------------------------------------------------------------------ 10. following up, one form at a time
  const postcard = (text, k) => h("div", { class: "post" }, h("div", { class: "pic" }, svg(`<svg aria-hidden="true" viewBox="0 70 390 250">${A.scenes.cape.bg}<g transform="translate(66 138)">${A.birdPaper}${gear()}</g></svg>`), h("strong", {}, "Greetings from", b("Washington"))), h("div", { class: "tx" }, h("div", {}, text), h("div", { class: "stampbox" }, stampPic(k || "rhody"))));
  R.track = (id) => {
    const f = FORMS[id], m = S.forms[id]; if (!f || !m) return go("home"); const s = stage(id); if (s === "ready") return swap("form", id);
    const o = { ground: "homeW", back: () => go("home"), backText: "Home" }, letterBtn = (kind) => btn("I got a letter", () => go("reply", id), kind || "", CAM), hey = p(b("Hi" + (first() ? " " + (self_() ? first() : "there") : "") + ","));
    if (s === "sent") return show(o, h1(f.title), postcard([hey, p(pick("You", "They") + " mailed the " + f.form + " on ", b(day(m.sent)), "."), p("Watch for a letter from " + f.where + ". If nothing comes by ", h("mark", {}, day(m.check)), ", I'll tell you who to call and what to say."), p(b("Willa"))], "dfly"), newStamps(), low(letterBtn(), btn("Put it on my calendar", () => calendar([{ on: m.check, id: "check-" + id, t: "Willa: check on your mail" }]), "line")));
    if (s === "late") return show(o, h1("Let's check on it"), p("It's been " + days(m.sent, today()) + " days since the " + f.form + " was mailed."), f.call[1] ? [h("h2", {}, "Call " + f.call[0]), h("p", { class: "addr" }, f.call[1])] : p("Call your county assessor."), h("h2", {}, "What to say"), h("div", { class: "paper flat" }, p("“Hello. I mailed an application for " + { msp: "the Medicare Savings Program", food: "Basic Food", phone: "Lifeline", tax: "the property tax exemption" }[id] + " on " + day(m.sent) + ". The name is " + (name() || "____") + ". Did you get it? Is anything missing?”")), p("Write down the name of the person you talk to."),
      low(f.call[1] ? h("a", { class: "btn", href: "tel:+1" + f.call[1].replace(/\D/g, "") }, "Call now") : null, letterBtn("line"), h("div", { class: "two" }, btn("They said to wait", () => { m.check = plus(today(), 14); save(); draw(); }, "quiet"), btn("They never got it", () => { Object.assign(m, { sent: undefined, check: undefined }); save(); go("form", id); }, "quiet"))));
    if (s === "more") return show(o, h1("They need something from " + pick("you", "them")), m.due ? h("div", { class: "card" }, h("h2", {}, "Send it by " + day(m.due)), p(days(today(), m.due) >= 0 ? days(today(), m.due) + " days left" : "That date has passed. Call today and ask for more time.")) : null, h("h2", {}, "What to do"), h("ol", { class: "steps" }, ["Find the list in the letter. Gather copies, not the originals.", "Write the case or client number from the letter on every page.", "Mail or fax it to the address in the letter."].map((t, i) => h("li", {}, h("span", { class: "num" }, i + 1), h("div", {}, p(t))))), p("Can't get something in time? Call " + (f.call[1] ? f.call[0] + " at " + f.call[1] : f.call[0]) + " and ask for help. They can often give more time."), h("div", { id: "pic" }), newStamps(),
      low(btn("I sent it", () => { Object.assign(m, { need: undefined, due: undefined, sent: today(), check: plus(today(), 30) }); save(); draw(); }), m.due ? btn("Put the date on my calendar", () => calendar([{ on: plus(m.due, -3), id: "due-" + id, t: "Willa: send the papers they asked for" }]), "line") : null, letterBtn("quiet"))), lastLetter(id);
    if (s === "hearing") return show(o, h1("Ask for a hearing"), m.due ? h("div", { class: "card" }, h("h2", {}, "Ask by " + day(m.due))) : null, p("The letter says how to ask. You can usually do it by phone or mail."), h("h2", {}, "Free legal help"), p("CLEAR is a free legal help line in Washington."), h("p", { class: "addr" }, "888-201-1014"), newStamps(), low(h("a", { class: "btn", href: "tel:+18882011014" }, "Call CLEAR"), letterBtn("line"), btn("I'm finished with this one", () => finish(id, "closed"), "quiet")));
    if (s === "yes") return show({ ...o, top: scene("cape", 240) }, h1("They said yes!"), p({ msp: "Washington will start paying " + your() + " Medicare premium. It can take a few months to show up in the Social Security check. Extra Help with medicine costs comes along with it.", food: "Watch the mail for an EBT card. It works like a debit card at the store.", phone: "One more step: call " + your() + " phone or internet company and ask them to add Lifeline.", tax: "The county will take it off the tax bill." }[id]), m.renew ? p("Once a year they'll ask if anything changed. I'll remind you around " + day(m.renew) + ".") : null, newStamps(), low(btn("See more help", () => go("help")), letterBtn("quiet")));
    show(o, h1(f.title + ": finished"), p("You saw this one through. If things change, you can apply again."), newStamps(), low(btn("See more help", () => go("help")), btn("Start this form again", () => { S.forms[id] = {}; save(); go("form", id); }, "quiet")));
  };
  async function lastLetter(id) { const pic = await grab("pic:reply-" + id), at = $("#pic"); if (pic && at) at.append(h("details", {}, h("summary", {}, "See the letter"), h("img", { src: URL.createObjectURL(pic), alt: "The letter you showed me", style: "width:100%" }))); }
  function finish(id, how) { const m = F(id); Object.assign(m, { end: how, need: undefined, hearing: undefined, due: undefined }); if (how === "yes" && id !== "tax") m.renew = plus(today(), 305); stamp("mammoth"); save(); go("track", id); }
  R._reply = null;
  R.reply = (id) => { if (!FORMS[id]) return go("home"); R._reply = id; camera({ ground: "homeW", title: "Show me the letter", fills: null, floor: "reply", alt: "A letter lined up inside the picture frame", box: PAPER.letter.box, card: PAPER.letter.card, tip: "The page that says what they decided.", samples: [["Made-up: yes", "yes"], ["Made-up: they need more", "more"], ["Made-up: no", "no"]], then: () => go("reading", "reply"), noneText: "No picture", none: () => { shot = null; facts_ = { kind: null, facts: {}, typed: true }; go("said", id); } }); };
  R.said = (id) => {
    if (!FORMS[id]) return go("home"); const g = val("says"), due = val("due"), W = { yes: ["They said yes", "Approved"], more: ["They need something", "More papers or information"], no: ["They said no", "Denied or closed"] };
    const ok = async (v) => { const m = F(id); stamp("frog"); if (shot) await put("pic:reply-" + id, shot); shot = null; (m.letters = m.letters || []).push({ on: today(), says: v }); delete m.end; if (v === "yes") return finish(id, "yes"); if (v === "wait") { m.check = plus(today(), 14); save(); return go("track", id); } save(); go("when", id + "~" + v); };
    show({ ground: "homeW", back: () => go("reply", id) }, h1(g ? "I think it says this" : "What does it say?"), g ? p("You know best. Tap the one that's right.") : p(facts_ && facts_.typed ? "Look for a word like approved, denied or needed." : "I couldn't tell from the picture. Look for a word like approved, denied or needed."),
      h("div", { class: "opts" }, Object.keys(W).sort((x, y) => (y === g) - (x === g)).map((k) => h("button", { type: "button", class: "opt" + (k === g ? " guess" : ""), on: { click: () => ok(k) } }, h("span", {}, W[k][0], h("small", {}, W[k][1] + (k === g && due && k !== "yes" ? ", with a date of " + day(usToIso(due)) : "")))))), low(perch(), btn("Something else, or I'm not sure", () => ok("wait"), "quiet")));
  };
  R.when = (x) => {
    const [id, v] = String(x).split("~"); if (!FORMS[id]) return go("home"); const i = h("input", { type: "text" }), e = h("p", { class: "err", role: "alert", hidden: true }, "Type the date, like 02/12/2027."); Typing.attach(i, "date"); const read = val("due"); i.value = read || "";
    const next = (d) => { const m = F(id); m.due = d; m.need = m.hearing = undefined; m[v === "no" ? "hearing" : "need"] = true; facts_ = null; save(); go("track", id); };
    show({ ground: "homeW", top: scene("homeW", 160, 0.52), back: () => go("said", id) }, h1(v === "no" ? "A no isn't always the end" : "When do they need it?"), v === "no" ? p("You can ask for a hearing, where someone new looks at it. The letter gives a last day to ask.") : p("The letter gives a last day to send it."), read ? p("I read this date. Is it right?") : null, h("label", { class: "f" }, v === "no" ? "Last day to ask" : "Last day to send it", i), e,
      low(btn("Save the date", () => { const d = usToIso(i.value); if (!d) { e.hidden = false; return i.focus(); } next(d); }), btn("I can't find a date", () => next(undefined), "quiet"), v === "no" ? btn("I'm finished with this one", () => finish(id, "closed"), "quiet") : null));
  };

  // ------------------------------------------------------------------ 11. more help for you
  const helpRow = (k) => { const s = Services.ITEMS[k], st = S.help[k]; return row(s.title, st ? (st.done ? "Done" : "On your list") : s.line, () => go("service", k)); };
  R.help = () => {
    const all = picks(), f = facts(), top = all.filter((x) => x[1] === 2 && !S.help[x[0]]).slice(0, 3).map((x) => x[0]), mine = Object.keys(S.help).filter((k) => Services.ITEMS[k]);
    show({ ground: "map", back: () => go("home"), backText: "Home" }, h("div", { class: "head" }, h1("More help for " + (self_() || !first() ? "you" : first()))), mine.length ? [h("h2", {}, "On your list"), h("div", { class: "rows" }, mine.map(helpRow))] : null, top.length ? [h("h2", {}, "Willa's picks"), h("div", { class: "rows" }, top.map(helpRow))] : null, h("h2", {}, "Look around"),
      h("div", {}, Services.GROUPS.map(([g, t]) => { const ks = all.filter((x) => Services.ITEMS[x[0]].group === g).map((x) => x[0]); return ks.length ? h("details", {}, h("summary", {}, t), h("div", { class: "rows" }, ks.map(helpRow))) : null; })), f.age === null ? p("Show me an ID and I'll find more that fits.") : null, h("p", { style: "font-size:1.05rem" }, "Checked " + Services.CHECKED + ". Each office makes its own decision."));
  };
  R.service = (k) => {
    const s = Services.ITEMS[k]; if (!s) return go("help"); const f = facts(), mine = S.help[k], why = typeof s.why === "function" ? s.why(f) : s.why;
    show({ ground: "map" }, h1(s.title), h("p", { style: "font-size:1.4rem;font-weight:700;line-height:1.2" }, s.line), p(why), h("h2", {}, "What to do"), h("ol", { class: "steps" }, s.steps.map((t, i) => h("li", {}, h("span", { class: "num" }, i + 1), h("div", {}, p(t))))), s.bring ? [h("h2", {}, "Have ready"), h("ul", { class: "plain" }, s.bring.map((t) => h("li", {}, t)))] : null, s.wait && name() ? row(pick("My", "Their") + " answers to copy", "Name, birth date, address and phone", () => go("copy", k)) : null,
      h("div", { class: "opts" }, s.call ? h("a", { class: "btn white", href: "tel:" + (s.call[1].length > 3 ? "+1" : "") + s.call[1].replace(/\D/g, "") }, h("span", {}, s.call[0] + " ", h("span", { class: "nw" }, s.call[1]))) : null, s.web ? h("a", { class: "btn line", href: s.web[1], target: "_blank", rel: "noopener" }, s.web[0]) : null), newStamps(),
      low(s.form ? btn("Start this form", () => { if (!S.forms[s.form]) S.forms[s.form] = {}; S.help[k] = S.help[k] || { on: today() }; stamp("onion"); go("form", s.form); }) : !mine ? btn("Save it to my list", () => { S.help[k] = { on: today() }; stamp("onion"); draw(); }) : mine.done ? p(b("Done " + day(mine.done) + ". Nice work.")) : btn("I did it", () => { mine.done = today(); stamp("marmot"); draw(); }), mine ? btn("Take it off my list", () => { delete S.help[k]; draw(); }, "quiet") : null));
  };
  R.copy = (k) => { const s = Services.ITEMS[k], d = D(), a = d.applicant, c = d.contact; if (!s) return go("help"); show({ ground: "map" }, h1("Answers to copy"), p("For the " + s.wait + "."), h("div", { class: "paper flat" }, [["Last name", a.last], ["First name", a.first], ["Middle name", a.middle], ["Date of birth", a.dob], ["Address", [c.street, c.apt].filter(Boolean).join(", ")], ["City", c.city], ["State and ZIP", c.zip ? "WA " + c.zip : ""], ["Phone", c.phone]].filter((x) => x[1]).map((x) => ln(x[0], x[1]))), low(perch())); };

  // ------------------------------------------------------------------ 12. the travel passport
  R.passport = () => {
    S.unseen = [];
    const n = count(), next = GEAR.find((g) => n < g[0]), gold = n >= 12, page = (no, t) => [h("h2", {}, t), h("ul", { class: "pass" }, STAMPS.filter((s) => s[2] === no).map(([k, how], i) => S.stamps[k] ? h("li", {}, stampPic(k), b(A.stamps[k].name), h("span", {}, from(S.stamps[k]).toLocaleDateString("en-US", { month: "short", day: "numeric" }))) : h("li", {}, h("span", { class: "empty", "aria-hidden": "true" }, STAMPS.findIndex((s) => s[0] === k) + 1), h("span", {}, how))))];
    show({ ground: "map", back: () => go("home"), backText: "Home" }, h1("My travel passport"), h("div", { class: "cover" + (gold ? " gold" : "") }, svg(`<svg aria-hidden="true" viewBox="-8 -8 192 172">${A.bird}${gear()}</svg>`), h("div", { style: "flex:1" }, h("b", { style: "font-size:1.6rem;line-height:1.1;display:block" }, n + " of 12 stamps"), p(gold ? "You did it all. That's a gold passport." : (next[0] - n) + " more and Willa " + (next[1] === "gold" ? "gives you " : "gets ") + next[2] + "."))),
      h("div", { class: "meter", role: "img", "aria-label": n + " of 12 stamps" }, h("i", { style: "width:" + (n / 12) * 100 + "%" })), h("ul", { class: "gear" }, GEAR.map(([g, k, t]) => h("li", { class: n >= g ? "on" : "" }, h("b", {}, g), t.replace(/^a (warm )?/, "").replace(/^./, (x) => x.toUpperCase())))), page(1, "The trip"), page(2, "Seeing it through"), row("How stamps work", "", () => go("firststamp")),
      low(n >= 6 ? btn("Send a postcard from my trip", sendCard) : p("At 6 stamps, you can send a Washington postcard."), btn("Tell a friend about Willa", async () => { const o = { title: "Benefits Helper with Willa", text: "Willa helps fill in forms for benefits in Washington. This is a test version.", url: location.origin + location.pathname }; try { if (navigator.share) return await navigator.share(o); await navigator.clipboard.writeText(o.url); say("The link is copied."); alertBox("The link is copied."); } catch (e) { /* they changed their mind */ } }, "quiet")));
  };
  const alertBox = (t) => { document.querySelectorAll(".toast").forEach((x) => x.remove()); const e = h("div", { class: "toast", role: "status" }, t); document.body.append(e); setTimeout(() => e.remove(), 3500); };
  async function sendCard() { // a picture with no name, form or benefit on it
    const s = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 390 260"><rect width="390" height="260" fill="#fff"/><svg x="8" y="8" width="374" height="244" viewBox="0 76 390 254">${A.scenes.cape.bg}<g transform="translate(66 138)">${A.bird}${gear()}</g></svg><text x="24" y="38" font-family="sans-serif" font-size="13" font-weight="700" fill="#14213D">Greetings from</text><text x="24" y="64" font-family="sans-serif" font-size="28" font-weight="800" fill="#14213D">Washington</text></svg>`;
    const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s); await img.decode(); const c = document.createElement("canvas"); c.width = 1200; c.height = 800; c.getContext("2d").drawImage(img, 0, 0, 1200, 800); const blob = await new Promise((ok) => c.toBlob(ok, "image/png")), f = new File([blob], "washington-postcard.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === "AbortError") return; } } h("a", { href: URL.createObjectURL(f), download: f.name }).click();
  }
  R.firststamp = () => {
    const k = !S.met && S.unseen[0], back = location.hash === "#/firststamp"; if (k) S.unseen.shift(); S.met = true; const s = k && A.stamps[k], line = (n, t, d) => h("li", { class: "li" }, h("span", { class: "num", "aria-hidden": "true" }, n), h("span", {}, b(t), h("small", {}, d)));
    show({ ground: "map", nav: back ? undefined : false }, h1(k ? pick("You earned your", "You earned the") + " first stamp!" : "How stamps work"), h("div", { class: "firstpic" }, svg(`<svg aria-hidden="true" viewBox="-8 -8 192 172"><g class="hop">${A.bird}${gear()}</g></svg>`), stampPic(k || "orca")), k ? p("This is the " + s.name[0].toLowerCase() + s.name.slice(1) + ", Washington's " + s.kind.toLowerCase() + ".") : null,
      h("ol", { class: "list" }, line(1, "Finish a step, get a stamp", "Like showing a card or mailing a form."), line(2, "They go in " + pick("your", "the") + " travel passport", "There are 12 to find. See them any time from Home."), line(3, "Willa packs as you go", "Every 3 stamps, she adds something for the trip.")), p("They're just for fun. Stamps never change what help " + pick("you", "they") + " can get."),
      low(back ? btn("Got it", () => history.back()) : [btn("Keep going", draw), btn("See my passport", () => go("passport"), "quiet")]));
  };
  R.gift = () => { const g = GEAR[S.gifts]; if (!g) return swap("home"); S.gifts++; const last_ = g[1] === "gold"; show({ ground: "map", nav: false }, h("div", { style: "height:1rem" }), h1(last_ ? "Twelve stamps. Your passport is gold!" : g[0] + " stamps! Willa packed " + g[2] + "."), svg(`<svg role="img" aria-label="Willa wearing ${g[2]}" viewBox="-30 -20 230 190" style="width:100%;max-height:44vh"><g class="hop">${A.bird}${gear()}</g></svg>`), newStamps(), p(last_ ? "You showed up, signed, mailed and followed through. That's the hard part, and you did it." : S.gifts === 2 ? "You can send a postcard from the trip now, too." : "Nice work. That's another part of the trip done."), low(btn("Keep going", draw), S.gifts === 2 ? btn("Send a postcard", sendCard, "line") : null, btn("See my passport", () => go("passport"), "quiet"))); };

  // ------------------------------------------------------------------ 13. reminders
  function reminders() {
    const r = [], y = now().getFullYear();
    for (const k of active()) { const f = F(k), s = stage(k), t = FORMS[k].title; if (s === "sent" || s === "late") r.push({ on: f.check, id: "check-" + k, t: "Check on the " + FORMS[k].form, go: ["track", k], cal: "Willa: check on your mail" }); if ((s === "more" || s === "hearing") && f.due) r.push({ on: plus(f.due, -3), id: "due-" + k, t: (s === "more" ? "Send what they asked for: " : "Ask for the hearing: ") + t, s: "Last day is " + day(f.due), go: ["track", k], cal: "Willa: a date is coming up" }); if (s === "yes" && f.renew) r.push({ on: f.renew, id: "renew-" + k, t: "Watch for renewal papers: " + t, go: ["track", k], cal: "Willa: watch for renewal papers" }); }
    for (const k of Object.keys(S.help)) { const s = Services.ITEMS[k]; if (s && s.season && !S.help[k].done) { let on = y + "-" + s.season[0]; if (days(on, today()) > 20) on = y + 1 + "-" + s.season[0]; r.push({ on, id: "season-" + k, t: s.season[1], go: ["service", k], cal: "Willa: " + (k === "taxhelp" ? "make a tax help appointment" : "spring sign-ups open") }); } }
    return r.sort((x, z) => (x.on < z.on ? -1 : 1));
  }
  const pad = (n) => String(n).padStart(2, "0");
  function calendar(list) { // plain words only: a calendar can show on a locked screen
    const z = new Date(), at = `${z.getUTCFullYear()}${pad(z.getUTCMonth() + 1)}${pad(z.getUTCDate())}T${pad(z.getUTCHours())}${pad(z.getUTCMinutes())}00Z`;
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Benefits Helper//V2//EN", ...list.flatMap((r) => { const d = r.on.replace(/-/g, ""); return ["BEGIN:VEVENT", `UID:${r.id}-${d}@benefits-helper`, "DTSTAMP:" + at, `DTSTART:${d}T100000`, `DTEND:${d}T101500`, "SUMMARY:" + (r.cal || r.t), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + (r.cal || r.t), "TRIGGER:PT0M", "END:VALARM", "END:VEVENT"]; }), "END:VCALENDAR"].join("\r\n") + "\r\n";
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" })); h("a", { href: url, download: "willa-reminder.ics" }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000); alertBox("Open the file to add it to your calendar.");
  }
  R.reminders = () => {
    const r = reminders(), can = "Notification" in self;
    show({ ground: "map", back: () => go("home"), backText: "Home" }, h1("Reminders"), r.length ? h("div", { class: "rows" }, r.map((x) => row(x.on <= today() ? "Now: " + x.t : x.t, (x.on <= today() ? "Since " : "") + day(x.on) + (x.s ? ". " + x.s : ""), () => go(...x.go)))) : p("Nothing yet. When you mail a form, I'll keep track of the dates here."),
      r.length ? btn("Put these on my calendar", () => calendar(r.filter((x) => x.on >= today()).concat(r.filter((x) => x.on < today()).map((x) => ({ ...x, on: today() })))), "") : null, h("h2", {}, "Pop-up reminders"), p("Your calendar will buzz on the right day, even if this app is closed. Willa's own pop-ups only show when the app is open."),
      can ? (S.pop && Notification.permission === "granted" ? btn("Show me one now", () => pop([{ t: "This is what a reminder looks like.", id: "test" }]), "line") : btn("Turn on Willa's pop-ups", async () => { const a = await Notification.requestPermission(); S.pop = a === "granted"; save(); if (a !== "granted") alertBox("Your phone is blocking pop-ups. The calendar still works."); draw(); }, "line")) : p("This phone doesn't offer them here. The calendar still works."), low(perch()));
  };
  async function pop(list) { if (!S.pop || !("Notification" in self) || Notification.permission !== "granted") return; const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration()); for (const r of list) { const o = { body: r.id === "test" ? r.t : "Open the app to see what's next.", icon: "icons/icon-192.png", tag: r.id }; try { reg ? await reg.showNotification("A note from Willa", o) : new Notification("A note from Willa", o); } catch (e) { /* not offered */ } } }
  function badge() { const due = reminders().filter((r) => r.on <= today()); try { due.length ? navigator.setAppBadge && navigator.setAppBadge(due.length) : navigator.clearAppBadge && navigator.clearAppBadge(); } catch (e) { /* not offered */ } const k = today() + due.map((r) => r.id).join(); if (due.length && S.told !== k) { S.told = k; pop(due.slice(0, 2)); save(); } }

  // ------------------------------------------------------------------ test tools
  R.tools = () => show({ ground: "homeW", back: () => go(S.who ? "home" : "welcome") }, h1("Test tools"), p("For trying things out. These won't be in the real app."), p("Willa thinks today is ", b(from(today()).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })), "."), h("div", { class: "rows" },
    row("Jump ahead 7 days", "", () => { S.shift += 7; draw(); badge(); }), row("Jump ahead 45 days", "See what happens when no letter comes", () => { S.shift += 45; draw(); badge(); }), S.shift ? row("Back to the real date", "", () => { S.shift = 0; draw(); }) : null, row("Skip to home with Ruth's trip done", "A made-up person, 74", ruth), row("Start over", "Erases everything here", wipe)),
    h("h2", {}, "About"), p("Answers and pictures stay on this device. Nothing is sent. They aren't locked yet, so use made-up information only."), low(btn("Close", () => go(S.who ? "home" : "welcome"), "line")));
  async function wipe() { const big = S.big; S = fresh(); S.big = big; found = null; if (db) await kv("readwrite", (s) => s.clear()); mem = {}; await save(); go("welcome"); }
  async function ruth() {
    const shift = S.shift; S = fresh(); S.shift = shift; S.who = "me"; S.asked = true; S.q = 8; S.done = { found: true }; S.papers = { id: { on: today() }, medicare: { on: today() }, letter: { on: today() } }; S.forms = { phone: {}, msp: {}, food: {} };
    S.doc = { start: { helper: "self", medicare: "ab", marital: "widowed", savings_band: "under_2000", daily_help: "no", disability_checks: ["none"], apple_health: "no", military: "no" }, applicant: { first: "Ruth", middle: "Ann", last: "Sample", dob: "04/18/1952", sex: "Female" }, contact: { street: "100 Example St", city: "Issaquah", state: "WA", zip: "98027", phone: "425-555-0142" }, medicare: { number: "1EG4-TE5-MK73", has_part_a: true, has_part_b: true }, medical: { premiums_monthly: 202.9 }, ss: { receiving: true }, income: [{ type: "Social Security", who: "Ruth", monthly_gross: 1480 }], housing: { situation: "own" }, home: { owns: true }, food: { has_basic_food: false }, _app: { gates: { household: false }, seen: {} } };
    for (const s of STAMPS.slice(0, 6)) S.stamps[s[0]] = today(); S.gifts = 2; S.met = true; S.unseen = []; await save(); go("home");
  }

  // ------------------------------------------------------------------ go
  addEventListener("hashchange", draw); $("#tools").addEventListener("click", () => go("tools"));
  (async () => {
    db = await open(); const old = await grab("trip"); if (old && old.v === 1) { S = { ...fresh(), ...old }; if (old.met === undefined && Object.keys(old.stamps || {}).length > 1) S.met = true; }
    if (S.who && !location.hash) history.replaceState(null, "", "#/home"); await draw(); badge();
    if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
  })();
  self.__v2 = { get S() { return S; }, set S(v) { S = v; }, go, make, look, facts, reminders, STAMPS, R, phoneValues };
})();
