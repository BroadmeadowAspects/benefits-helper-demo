/* Benefits Helper (demo): the screens.
 * The questions, the screener and the form filling all come from the forms tool (masonic-forms), which runs
 * inside the app (worker.js). This file only shows them, keeps the person's file locked on this device,
 * and handles papers, reminders and copies.
 */
"use strict";
{
  // ------------------------------------------------------------------ small helpers
  const $ = (s) => document.querySelector(s);
  const main = () => $("#main");
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === "class") el.className = v;
      else if (k in el && typeof v !== "string") el[k] = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const btn = (label, onclick, cls = "", extra = {}) => h("button", { type: "button", class: "btn " + cls, on: { click: onclick }, ...extra }, label);
  const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const nice = (d) => d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  const normPass = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
  const b64 = { enc(u8) { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); },
    dec(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; } };
  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => x.toString(16).padStart(2, "0")).join("");
  const inFrame = () => { try { return !!(window.claude && typeof window.claude.use === "function") || window.top !== window.self; } catch (e) { return true; } };
  const standalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  function announce(msg) { const el = $("#live"); el.textContent = ""; setTimeout(() => { el.textContent = msg; }, 50); }
  function say(text) {
    try {
      if (!("speechSynthesis" in window)) return announce("Reading aloud isn't available on this device.");
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.9;
      speechSynthesis.speak(u);
    } catch (e) { /* not available */ }
  }

  // ------------------------------------------------------------------ the forms engine (worker.js)
  const Engine = {
    w: null, n: 0, pending: new Map(), ready: false, progress: { step: "Starting", pct: 0 }, readyP: null,
    start() {
      if (this.w) return;
      this.w = new Worker("worker.js");
      this.w.onmessage = (e) => {
        const m = e.data;
        if (m.type === "progress") { this.progress = m; const bar = $("#engine-bar"); if (bar) bar.value = m.pct; const t = $("#engine-step"); if (t) t.textContent = m.step; return; }
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        m.error ? p.reject(new Error(m.error)) : p.resolve(m.result);
      };
      this.readyP = this.call("ping").then(() => { this.ready = true; });
    },
    call(fn, ...args) {
      return new Promise((resolve, reject) => { const id = ++this.n; this.pending.set(id, { resolve, reject }); this.w.postMessage({ id, fn, args }); });
    },
  };

  // ------------------------------------------------------------------ app state
  const S = {
    cat: null, st: null, qById: {}, words: self.MRS_WORDS || [],
    file: null,      // { id, label, row }
    key: null,       // CryptoKey for the open file (kept in memory only while unlocked)
    doc: null,       // the open file: the person's answers plus _app (progress, papers list, forms list)
    saving: null, savedAt: null, idleTimer: null, installEvt: null, changes: null, samples: null,
  };
  const IDLE_MS = 10 * 60 * 1000;

  async function loadJson(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(url); return r.json(); }

  async function ensureCatalog() {
    if (S.cat) return;
    await Engine.readyP;
    S.cat = await Engine.call("catalog");
    const all = [...S.cat.starter, ...S.cat.contact.questions, ...S.cat.modules.flatMap((m) => m.questions), ...S.cat.details.questions];
    for (const q of all) if (!S.qById[q.id]) S.qById[q.id] = q;
  }

  function recordOnly() {
    const r = {};
    for (const [k, v] of Object.entries(S.doc)) if (!k.startsWith("_")) r[k] = v;
    return r;
  }

  async function refresh() {
    await ensureCatalog();
    S.st = await Engine.call("state", JSON.stringify(recordOnly()));
  }

  // ------------------------------------------------------------------ record get/set
  function getPath(obj, path) { let c = obj; for (const p of path.split(".")) { if (!c || typeof c !== "object" || !(p in c)) return undefined; c = c[p]; } return c; }
  function setPath(obj, path, val) {
    const ps = path.split("."); let c = obj;
    for (const p of ps.slice(0, -1)) { if (!c[p] || typeof c[p] !== "object") c[p] = {}; c = c[p]; }
    if (val === undefined || val === null || val === "") delete c[ps[ps.length - 1]]; else c[ps[ps.length - 1]] = val;
  }
  const MONEY_COLS = new Set(["monthly_gross", "value", "monthly_cost", "gross_amount", "amount_owed"]);
  const COL_LABELS = { name: "Name", address: "Street address", city: "City", state: "State", zip: "ZIP", phone: "Phone", began: "Started (month/year)",
    ended: "Stopped (month/year, blank if still there)", self_employment: "Self-employed? (yes or no)", who: "Whose job or money", gross_amount: "Amount earned, before taxes",
    pay_frequency: "How often paid (monthly, weekly...)", job_title: "Job title", business_type: "Kind of business", type: "What kind", monthly_gross: "Monthly amount before taxes",
    owner: "Whose", location: "Where it's kept (bank name)", value: "About how much it's worth", year: "Year", make: "Make", model: "Model", amount_owed: "Amount still owed",
    leased: "Leased? (yes or no)", medical_use: "Used for medical trips? (yes or no)", monthly_cost: "Monthly cost", last_seen: "Last visit (month/year)", what_for: "What for",
    dob: "Birth date (MM/DD/YYYY)", ssn: "Social Security number (if known)", relationship: "How they're related", spouse_name: "Their name", spouse_ssn: "Their Social Security number",
    spouse_dob: "Their birth date", married_date: "Date married", married_place: "Where married", ended_how: "How it ended", ended_date: "Date it ended", ended_place: "Where it ended",
    performed_by_official: "Done by clergy or an official? (yes or no)", spouse_date_of_death: "Date they died (if they have)", first: "First name", middle: "Middle name", last: "Last name",
    sex: "Sex", wants_coverage: "Wants Apple Health? (yes or no)", us_citizen: "U.S. citizen? (yes or no)", in_school_or_employed: "In school or working? (yes or no)",
    under_18_or_disabled: "Under 18 or disabled? (yes or no)", lives_with_him: "Lives with you? (yes or no)", date: "Date", to_whom: "Given or sold to whom" };
  const colLabel = (c) => COL_LABELS[c] || c.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());

  function answered(q) {
    if (q.kind === "list") return !!(S.doc._app.gates[q.list] !== undefined || (S.doc[q.list] || []).length);
    return q.fields.some((f) => { const v = getPath(S.doc, f); return v !== undefined && v !== "" && !(Array.isArray(v) && !v.length); });
  }

  // ------------------------------------------------------------------ locked storage
  async function saveNow() {
    if (!S.file || !S.key) return;
    S.doc._app.updated = new Date().toISOString();
    const row = S.file.row;
    row.data = await MRSCrypto.seal(S.doc, S.key);
    row.updated = S.doc._app.updated;
    await Store.put(row);
    S.savedAt = new Date();
    const el = $("#saved"); if (el) el.textContent = "Saved just now";
  }
  function save() { clearTimeout(S.saving); S.saving = setTimeout(() => saveNow().catch((e) => announce("Could not save: " + e.message)), 300); }

  async function putBlob(bytes, meta) {
    const id = S.file.id + "/" + uid();
    await Store.put({ id, fileId: S.file.id, data: await MRSCrypto.sealBytes(bytes, S.key) });
    return { ...meta, blob: id, size: bytes.length, added: new Date().toISOString() };
  }
  async function getBlob(id) { const row = await Store.get(id); return MRSCrypto.openBytes(row.data, S.key); }

  function lock(reason) {
    clearTimeout(S.idleTimer);
    if (S.saving) { clearTimeout(S.saving); S.saving = null; }
    S.key = null; S.doc = null; S.file = null; S.st = null;
    try { speechSynthesis.cancel(); } catch (e) { /* none */ }
    scrStart(reason);
  }
  function poke() {
    if (!S.key) return;
    clearTimeout(S.idleTimer);
    S.idleTimer = setTimeout(async () => { await saveNow(); lock("Locked after 10 minutes without use."); }, IDLE_MS);
  }
  ["pointerdown", "keydown", "input"].forEach((ev) => addEventListener(ev, poke, true));

  async function createFile({ label, pass, recovery, doc }) {
    const raw = MRSCrypto.newFileKey();
    const keys = [
      { kind: "passphrase", label: "Passphrase", blob: await MRSCrypto.lockBytes(raw, normPass(pass)) },
      { kind: "recovery", label: "Recovery card", blob: await MRSCrypto.lockBytes(raw, MRSCrypto.cleanRecovery(recovery)) },
    ];
    const id = "f-" + uid();
    const row = { id, label, created: new Date().toISOString(), keys };
    S.key = await MRSCrypto.importFileKey(raw);
    S.file = { id, label, row };
    S.doc = doc;
    await saveNow();
    await Store.askToKeep();
    poke();
  }

  async function openFile(id, secret, kind) {
    const row = await Store.get(id);
    const sec = kind === "recovery" ? MRSCrypto.cleanRecovery(secret) : normPass(secret);
    let raw = null;
    for (const k of row.keys.filter((k) => kind === "any" || k.kind === kind || (kind === "passphrase" && k.kind === "supporter"))) {
      try { raw = await MRSCrypto.unlockBytes(k.blob, sec); break; } catch (e) { /* try the next key */ }
    }
    if (!raw) throw new Error("wrong");
    S.key = await MRSCrypto.importFileKey(raw);
    S.doc = await MRSCrypto.open(row.data, S.key);
    S.file = { id, label: row.label, row };
    poke();
  }

  function newDoc(record, sample) {
    const d = record ? JSON.parse(JSON.stringify(record)) : {};
    delete d._note;
    d._app = Object.assign({ pos: null, gates: {}, have: {}, papers: [], forms: [], sample: !!sample, created: new Date().toISOString(), lastCopy: null }, d._app || {});
    return d;
  }

  // ------------------------------------------------------------------ layout
  function frame(title, body, opts = {}) {
    const m = main();
    m.replaceChildren();
    const head = h("header", { class: "bar" },
      opts.back ? btn("‹ Back", opts.back, "ghost back", { "aria-label": "Back" }) : h("span"),
      h("span", { class: "who" }, S.file ? S.file.label : ""),
      S.key ? btn("Lock", () => saveNow().then(() => lock("Your file is locked.")), "ghost") : h("span"));
    const t = h("h1", { tabindex: "-1", id: "title" }, title);
    const banners = [];
    if (S.doc && S.doc._app.sample) banners.push(h("p", { class: "banner" }, "Made-up person for the demo. Form file names end in SAMPLE."));
    if (inFrame() && opts.home) banners.push(h("p", { class: "banner" }, "You're trying the app inside Claude. Here it can't install or work offline. Bradley can send you the app's own address for that."));
    m.append(head, ...banners, t, body);
    t.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  const card = (...kids) => h("section", { class: "card" }, ...kids);

  function progressBlock() {
    return h("div", { class: "loading" },
      h("p", { id: "engine-step" }, Engine.progress.step || "Getting ready"),
      h("progress", { id: "engine-bar", max: 100, value: Engine.progress.pct || 0, "aria-label": "Getting ready" }),
      h("p", { class: "muted" }, "The first time takes a little longer. After that the app works with no internet."));
  }

  async function withEngine(title, fn) {
    if (!Engine.ready) {
      frame(title, progressBlock());
      try { await Engine.readyP; } catch (e) { return frame("Something went wrong", card(h("p", {}, "The forms engine didn't start: " + e.message), btn("Try again", () => location.reload(), "primary"))); }
    }
    return fn();
  }

  // ------------------------------------------------------------------ start, set up, unlock
  async function scrStart(note) {
    const files = await Store.list();
    const body = h("div", {});
    if (note) body.append(h("p", { class: "note", role: "status" }, note));
    if (files.length) {
      body.append(h("p", {}, "Choose whose file to open."));
      for (const f of files) body.append(btn(f.label, () => scrUnlock(f), "big file", { "aria-label": "Open " + f.label }));
      body.append(h("hr"));
    } else {
      body.append(card(h("p", { class: "lead" }, "One set of questions, then the forms you may need, filled in and ready to sign."),
        h("p", {}, "Everything stays on this phone, locked with words only you know. Nothing is sent anywhere.")));
    }
    body.append(btn(files.length ? "Start a file for someone else" : "Start my file", () => scrSetup({}), files.length ? "" : "primary"),
      btn("Try it with a made-up person", scrSamples),
      btn("Open a locked copy (.mrs)", scrImport, "ghost"));
    if (!standalone() && !inFrame()) body.append(installHint());
    frame(files.length ? "Welcome back" : "Benefits Helper", body);
  }

  function installHint() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (S.installEvt) return card(h("p", {}, "Put the app on your Home Screen so it opens like any other app."), btn("Add to Home Screen", async () => { S.installEvt.prompt(); S.installEvt = null; }, "primary"));
    return h("details", { class: "card" }, h("summary", {}, "Put the app on your Home Screen"),
      h("p", {}, ios ? "In Safari, tap the Share button (the square with an arrow), then “Add to Home Screen”." : "In Chrome, tap the menu (three dots), then “Add to Home screen” or “Install app”."));
  }

  async function scrSamples() {
    S.samples = S.samples || await loadJson("data/samples.json");
    const body = h("div", {}, h("p", {}, "These people are made up. Pick one to see how the app works with real-looking answers."));
    for (const s of S.samples) body.append(btn([h("strong", {}, s.label), h("span", { class: "sub" }, s.note)], () => scrSetup({ sample: s }), "big"));
    frame("Try it with a made-up person", body, { back: () => scrStart() });
  }

  function scrSetup({ sample, imported, importPass }) {
    const st = { label: sample ? "Demo: " + sample.label.split(",")[0] : "", pass: importPass || MRSCrypto.passphrase(S.words), recovery: MRSCrypto.recoveryCode() };
    const step1 = () => {
      const inp = h("input", { id: "label", type: "text", value: st.label, autocomplete: "off", "aria-describedby": "label-help" });
      frame("Name this file", h("form", { on: { submit: (e) => { e.preventDefault(); st.label = inp.value.trim() || "My file"; importPass ? step4() : step2(); } } },
        h("label", { for: "label" }, "What should this file be called on this phone?"),
        h("p", { id: "label-help", class: "muted" }, "For example “My file” or “Dad's file”. This name shows before the file is unlocked, so don't use a full name."),
        inp, h("button", { class: "btn primary", type: "submit" }, "Next")), { back: () => scrStart() });
    };
    const step2 = () => {
      const words = h("p", { class: "pass", id: "pass" }, st.pass);
      frame("Your passphrase", h("div", {},
        h("p", {}, "These four words open your file. Write them down now, in small letters with spaces, exactly as shown."),
        words,
        h("div", { class: "row" }, btn("Read them to me", () => say(st.pass.split(" ").join(", "))), btn("Give me different words", () => { st.pass = MRSCrypto.passphrase(S.words); words.textContent = st.pass; })),
        h("p", { class: "muted" }, "Bradley never knows these words. If you hand him a locked copy, you type them on his laptop yourself."),
        btn("I wrote them down", step3, "primary")), { back: step1 });
    };
    const step3 = () => {
      const inp = h("input", { id: "confirm", type: "text", autocomplete: "off", autocapitalize: "none", spellcheck: false });
      const err = h("p", { class: "err", role: "alert" });
      frame("Type the four words", h("form", { on: { submit: (e) => { e.preventDefault(); if (normPass(inp.value) === st.pass) step4(); else err.textContent = "Those words don't match. Check what you wrote down and try again."; } } },
        h("label", { for: "confirm" }, "Type your four words to check you have them."), inp, err,
        h("button", { class: "btn primary", type: "submit" }, "Check")), { back: step2 });
    };
    const step4 = () => {
      const ok = h("input", { type: "checkbox", id: "stored" });
      const go = btn("Make my file", async () => {
        if (!ok.checked) return announce("Please tick the box once the card is put away.");
        go.disabled = true; go.textContent = "Locking your file…";
        let doc = imported ? newDoc(imported.record) : newDoc(sample && sample.record, !!sample);
        await createFile({ label: st.label, pass: st.pass, recovery: st.recovery, doc });
        if (imported) await restoreBlobs(imported.record);
        await saveNow();
        scrHome("Your file is ready and locked on this phone.");
      }, "primary");
      frame("Your recovery card", h("div", {},
        h("p", {}, "This code opens your file if you forget the four words. Print it or write it down, and keep it at home with your important papers."),
        h("p", { class: "code", id: "rcode" }, st.recovery),
        h("div", { class: "row" }, btn("Print the card", () => printThis(recoveryCard(st))), btn("Read it to me", () => say(st.recovery.split("").join(" ")))),
        h("p", { class: "warn" }, "If the four words and this card are both lost, nobody can open the file, not even Bradley. Your original papers are still yours, so you would answer the questions again."),
        h("label", { class: "check" }, ok, " I have the card written down or printed, and put away"),
        go), { back: importPass ? step1 : step3 });
    };
    step1();
  }

  function recoveryCard(st) {
    return h("div", {}, h("h2", {}, "Recovery card"), h("p", {}, "File: " + st.label), h("p", { class: "code" }, st.recovery),
      h("p", {}, "This opens the file in the Benefits Helper app if the four words are forgotten. Keep it at home with your will or power of attorney papers."),
      h("p", {}, "Made " + nice(new Date())));
  }

  function scrUnlock(f) {
    let kind = "passphrase";
    const inp = h("input", { id: "secret", type: "password", autocomplete: "off", autocapitalize: "none", spellcheck: false });
    const lab = h("label", { for: "secret" }, "Type your four words");
    const err = h("p", { class: "err", role: "alert" });
    const show = h("label", { class: "check" }, h("input", { type: "checkbox", on: { change: (e) => { inp.type = e.target.checked ? "text" : "password"; } } }), " Show what I type");
    const go = h("button", { class: "btn primary", type: "submit" }, "Open");
    const swap = btn("Use my recovery card instead", () => { kind = kind === "passphrase" ? "recovery" : "passphrase"; lab.textContent = kind === "recovery" ? "Type the code from your recovery card" : "Type your four words (or a supporter's words)"; swap.textContent = kind === "recovery" ? "Use my four words instead" : "Use my recovery card instead"; inp.value = ""; inp.focus(); }, "ghost");
    frame("Open " + f.label, h("div", {},
      h("form", { on: { submit: async (e) => {
        e.preventDefault(); err.textContent = ""; go.disabled = true; go.textContent = "Opening…";
        try { await openFile(f.id, inp.value, kind); Engine.start(); scrHome(); }
        catch (x) { err.textContent = kind === "recovery" ? "That code didn't open the file. Check each letter and number." : "Those words didn't open the file. Check the spelling and spaces."; go.disabled = false; go.textContent = "Open"; }
      } } }, lab, inp, show, err, go),
      swap,
      btn("Face ID or fingerprint (after we test it on real phones)", () => {}, "ghost", { disabled: true })), { back: () => scrStart() });
  }

  // ------------------------------------------------------------------ home
  function dueItems() {
    const out = [];
    const t = today();
    for (const r of (S.st && S.st.reviews) || []) {
      const have = S.doc._app.have[r.key];
      if (!have || !have.since || !r.every_months) continue;
      const since = new Date(have.since + "T00:00:00");
      if (isNaN(since)) continue;
      const due = new Date(since);
      while (due <= t) due.setMonth(due.getMonth() + r.every_months);
      out.push({ when: due, what: r.program, how: r.what });
    }
    const med = (S.doc.start || {}).medicare;
    if (med === "ab" || med === "a" || S.doc._app.have.medicare_b) {
      const y = t.getMonth() > 11 || (t.getMonth() === 11 && t.getDate() > 7) ? t.getFullYear() + 1 : t.getFullYear();
      out.push({ when: new Date(y, 9, 15), what: "Medicare open enrollment (October 15 to December 7)", how: "Check your drug plan and health plan for next year." });
    }
    if (S.doc._app.papers.some((p) => /id|license/i.test(p.label))) { /* reserved for ID expiry dates, not asked yet */ }
    const last = S.doc._app.lastCopy ? new Date(S.doc._app.lastCopy) : null;
    const copyDue = last ? new Date(last.getTime() + 30 * 864e5) : t;
    out.push({ when: copyDue < t ? t : copyDue, what: "Save a locked copy of your file", how: "Once a month, in case the phone is lost or replaced.", copy: true });
    return out.sort((a, b) => a.when - b.when);
  }

  function changeMatches() {
    if (!S.changes || !S.st) return [];
    const keys = new Set(S.st.results.map((r) => r.key));
    return S.changes.items.filter((c) => c.programs.some((p) => keys.has(p)));
  }

  async function scrHome(note) {
    await withEngine("Getting ready", async () => {
      await refresh();
      if (!S.changes) { try { S.changes = await loadJson("data/changes.json"); } catch (e) { S.changes = { items: [] }; } }
      const seq = steps();
      const qs = seq.filter((s) => s.q);
      const done = qs.filter((s) => answered(s.q)).length;
      const res = S.st.results;
      const likely = res.filter((r) => r.status === "likely").length;
      const soon = dueItems().filter((d) => d.when - today() <= 60 * 864e5);
      const ch = changeMatches();
      const body = h("div", {});
      if (note) body.append(h("p", { class: "note", role: "status" }, note));
      body.append(card(h("h2", {}, "Your answers"), h("p", {}, `${done} of ${qs.length} questions answered.`),
        h("progress", { max: qs.length, value: done, "aria-label": "Questions answered" }),
        btn(done ? "Keep going" : "Start the questions", () => scrQuestion(nextStep(null)), "primary")));
      body.append(card(h("h2", {}, "What may fit"),
        h("p", {}, res.length ? `${res.length} programs came up${likely ? `, ${likely} likely` : ""}.` : "Answer the first questions to see what may fit."),
        res.length ? btn("See what may fit", scrResults) : null));
      body.append(card(h("h2", {}, "Due in the next 60 days"),
        soon.length ? h("ul", { class: "plain" }, soon.map((d) => h("li", {}, h("strong", {}, nice(d.when)), " · ", d.what))) : h("p", {}, "Nothing due."),
        btn("Reminders", scrReminders)));
      if (ch.length) body.append(card(h("h2", {}, `${ch.length} change${ch.length > 1 ? "s" : ""} may affect you`), h("ul", { class: "plain" }, ch.map((c) => h("li", {}, c.title))), btn("Read about the changes", scrChanges)));
      body.append(h("div", { class: "grid" },
        btn("Make my forms", scrForms, "tile"), btn("Add a paper", () => scrPapers(true), "tile"),
        btn("My papers", () => scrPapers(false), "tile"), btn("Save a copy", scrSave, "tile"),
        btn("Settings", scrSettings, "tile")));
      body.append(h("p", { class: "muted", id: "saved" }, "Your file is locked on this phone." + (S.savedAt ? " Saved just now." : "")));
      if (!standalone() && !inFrame()) body.append(installHint());
      frame("Home", body, { home: true });
    });
  }

  // ------------------------------------------------------------------ the questions
  function steps() {
    const st = S.st, c = S.cat, seq = [];
    const q = (id, part, title) => S.qById[id] && seq.push({ id, part, title, q: S.qById[id] });
    st.starter.forEach((id) => q(id, "starter", "Getting started"));
    st.contact.forEach((id) => q(id, "contact", c.contact.title));
    seq.push({ id: "@results", part: "results" });
    for (const p of st.parts) p.questions.forEach((id) => q(id, p.id, p.title));
    seq.push({ id: "@forms", part: "forms" });
    return seq;
  }
  function nextStep(fromId) {
    const seq = steps();
    if (fromId === null) {
      const first = seq.find((s) => s.q && !answered(s.q));
      return first || seq.find((s) => s.id === S.doc._app.pos) || seq[0];
    }
    const i = seq.findIndex((s) => s.id === fromId);
    return seq[Math.min(i + 1, seq.length - 1)] || seq[0];
  }
  function prevStep(fromId) {
    const seq = steps();
    const i = seq.findIndex((s) => s.id === fromId);
    return i > 0 ? seq[i - 1] : null;
  }

  async function goStep(s) {
    if (s.id === "@results") return scrResults(true);
    if (s.id === "@forms") return scrForms();
    return scrQuestion(s);
  }

  function readValue(q) {
    if (q.kind === "yesno") { const v = getPath(S.doc, q.fields[0]); return v === true ? "yes" : v === false ? "no" : v === "unsure" ? "unsure" : typeof v === "string" ? v : undefined; }
    if (q.kind === "checklist") return getPath(S.doc, q.fields[0]) || [];
    return getPath(S.doc, q.fields[0]);
  }

  function inputFor(q) {
    const id = "q-" + q.id.replace(/\W/g, "_");
    const desc = q.help ? id + "-help" : null;
    const wrap = h("div", { class: "answer" });
    let collect;
    if (q.kind === "choice" || q.kind === "yesno") {
      const cur = readValue(q);
      const fs = h("fieldset", {}, h("legend", { class: "sr" }, q.text));
      for (const [code, lab] of q.options || []) {
        fs.append(h("label", { class: "choice" }, h("input", { type: "radio", name: id, value: code, checked: String(cur) === String(code) }), h("span", {}, lab)));
      }
      wrap.append(fs);
      collect = () => {
        const v = (wrap.querySelector("input:checked") || {}).value;
        if (q.kind === "yesno") setPath(S.doc, q.fields[0], v === "yes" ? true : v === "no" ? false : v === "unsure" ? "unsure" : undefined);
        else setPath(S.doc, q.fields[0], v);
      };
    } else if (q.kind === "checklist") {
      const cur = new Set(readValue(q).map ? readValue(q) : String(readValue(q)).split(/,\s*/));
      const fs = h("fieldset", {}, h("legend", { class: "sr" }, q.text));
      for (const [code, lab] of q.options || []) {
        fs.append(h("label", { class: "choice" }, h("input", { type: "checkbox", value: code, checked: cur.has(code),
          on: { change: (e) => { if (e.target.checked && (code === "none" || code === "unsure")) fs.querySelectorAll("input").forEach((x) => { if (x !== e.target) x.checked = false; });
            else if (e.target.checked) fs.querySelectorAll('input[value="none"],input[value="unsure"]').forEach((x) => { x.checked = false; }); } } }), h("span", {}, lab)));
      }
      wrap.append(fs);
      collect = () => { const v = [...wrap.querySelectorAll("input:checked")].map((x) => x.value); setPath(S.doc, q.fields[0], v.length ? v : undefined); };
    } else if (q.kind === "list") {
      return listInput(q, wrap);
    } else {
      const labels = q.labels || [null];
      const ins = q.fields.map((f, i) => {
        const iid = id + "-" + i;
        let v = getPath(S.doc, f);
        const attrs = { id: iid, type: "text", value: v === undefined ? "" : String(v), "aria-describedby": desc, autocomplete: "off" };
        if (q.kind === "money" || q.kind === "number") Object.assign(attrs, { inputmode: "decimal", placeholder: q.kind === "money" ? "$" : "" });
        if (q.kind === "date") Object.assign(attrs, { inputmode: "numeric", placeholder: "MM/DD/YYYY" });
        if (q.kind === "month") Object.assign(attrs, { inputmode: "numeric", placeholder: "MM/YYYY" });
        if (/ssn|routing|account/.test(f)) Object.assign(attrs, { inputmode: "numeric" });
        const inp = h("input", attrs);
        wrap.append(labels[i] ? h("label", { for: iid }, labels[i]) : (q.fields.length === 1 ? h("label", { for: iid, class: "sr" }, q.text) : null), inp);
        return [f, inp];
      });
      collect = () => {
        for (const [f, inp] of ins) {
          let v = inp.value.trim();
          if ((q.kind === "money" || q.kind === "number") && v !== "") { const n = parseFloat(v.replace(/[$,\s]/g, "")); v = isNaN(n) ? v : n; }
          setPath(S.doc, f, v === "" ? undefined : v);
        }
      };
    }
    return { el: wrap, collect };
  }

  function listInput(q, wrap) {
    const rowsBox = h("div", { class: "rows" });
    let rows = JSON.parse(JSON.stringify(S.doc[q.list] || []));
    const gateCur = S.doc._app.gates[q.list] !== undefined ? S.doc._app.gates[q.list] : (rows.length ? true : undefined);
    const drawRows = () => {
      rowsBox.replaceChildren();
      rows.forEach((r, i) => {
        const fs = h("fieldset", { class: "card" }, h("legend", {}, `${q.list === "employers" ? "Job" : "Item"} ${i + 1}`));
        for (const c of q.columns) {
          const iid = `l-${q.list}-${i}-${c}`;
          fs.append(h("label", { for: iid }, colLabel(c)), h("input", { id: iid, type: "text", value: r[c] === undefined ? "" : String(r[c]), inputmode: MONEY_COLS.has(c) ? "decimal" : null,
            on: { input: (e) => { const v = e.target.value.trim(); if (v === "") delete r[c]; else r[c] = MONEY_COLS.has(c) && !isNaN(parseFloat(v.replace(/[$,]/g, ""))) ? parseFloat(v.replace(/[$,]/g, "")) : v; } } }));
        }
        fs.append(btn("Remove this one", () => { rows.splice(i, 1); drawRows(); }, "ghost"));
        rowsBox.append(fs);
      });
      rowsBox.append(btn(rows.length ? "Add another" : "Add one", () => { rows.push({}); drawRows(); rowsBox.querySelector("fieldset:last-of-type input").focus(); }));
    };
    let gateVal = gateCur;
    if (q.gate) {
      const fs = h("fieldset", {}, h("legend", {}, q.gate));
      for (const [code, lab] of [["yes", "Yes"], ["no", "No"]]) fs.append(h("label", { class: "choice" }, h("input", { type: "radio", name: "gate-" + q.list, value: code, checked: gateCur === (code === "yes"),
        on: { change: () => { gateVal = code === "yes"; rowsBox.hidden = !gateVal; if (gateVal && !rows.length) { rows.push({}); drawRows(); } } } }), h("span", {}, lab)));
      wrap.append(fs);
      rowsBox.hidden = gateCur !== true;
    }
    if (q.list_title) wrap.append(h("p", { class: "muted" }, q.list_title));
    wrap.append(rowsBox);
    drawRows();
    return { el: wrap, collect: () => {
      const keep = rows.filter((r) => Object.keys(r).length);
      if (q.gate) S.doc._app.gates[q.list] = gateVal;
      if (q.gate && gateVal === false) delete S.doc[q.list]; else if (keep.length) S.doc[q.list] = keep; else delete S.doc[q.list];
    } };
  }

  async function scrQuestion(s) {
    if (!s || !s.q) return goStep(s || { id: "@results" });
    const q = s.q;
    S.doc._app.pos = s.id;
    const seq = steps();
    const inPart = seq.filter((x) => x.part === s.part);
    const n = inPart.findIndex((x) => x.id === s.id) + 1;
    const inp = inputFor(q);
    const err = h("p", { class: "err", role: "alert" });
    const move = async (dir) => {
      inp.collect();
      if (q.kind === "date") { const v = getPath(S.doc, q.fields[0]); if (v && !/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v)) { err.textContent = "Please write the date like 03/14/1951."; return; } }
      if (q.kind === "month") { const v = getPath(S.doc, q.fields[0]); if (v && !/^\d{1,2}\/\d{4}$/.test(v)) { err.textContent = "Please write the month like 07/2027."; return; } }
      save();
      await refresh();
      if (dir === "home") return scrHome();
      const t = dir > 0 ? nextStep(s.id) : prevStep(s.id);
      if (!t) return scrHome();
      goStep(t);
    };
    const partTitle = s.part === "starter" ? "Getting started" : s.title;
    frame(q.text, h("form", { on: { submit: (e) => { e.preventDefault(); move(1); } } },
      h("p", { class: "step" }, `${partTitle} · ${n} of ${inPart.length}`),
      q.help ? h("p", { class: "help", id: "q-" + q.id.replace(/\W/g, "_") + "-help" }, q.help) : null,
      inp.el, err,
      h("div", { class: "row nav" }, btn("Back", () => move(-1)), h("button", { class: "btn primary", type: "submit" }, "Next")),
      h("div", { class: "row" }, btn("Read this to me", () => say([q.text, q.help, ...(q.options || []).map((o) => o[1])].filter(Boolean).join(". ")), "ghost"),
        btn("Save and go home", () => move("home"), "ghost"))), { back: () => move("home") });
  }

  // ------------------------------------------------------------------ results
  async function scrResults(inFlow) {
    await withEngine("What may fit", async () => {
      await refresh();
      const st = S.st, words = S.cat.status_words;
      const body = h("div", {});
      if (st.screen.estimated) body.append(h("p", { class: "note" }, "This is from your first answers, using money ranges. It firms up as you answer the next parts."));
      if (st.paths.length) body.append(h("p", {}, "Your paths: ", st.paths.map((p) => h("span", { class: "chip" }, S.cat.paths[p].title))));
      const order = ["action", "likely", "maybe", "soon", "setup"];
      const res = [...st.results].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
      for (const r of res) {
        const have = S.doc._app.have[r.key];
        body.append(h("section", { class: "card result s-" + r.status },
          h("p", { class: "status" }, words[r.status] || r.status),
          h("h2", {}, r.program),
          h("p", {}, r.reason),
          h("p", {}, h("strong", {}, "Next step: "), r.action),
          r.contact ? h("p", { class: "muted" }, r.contact) : null,
          h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!have, on: { change: (e) => { if (e.target.checked) S.doc._app.have[r.key] = { since: "" }; else delete S.doc._app.have[r.key]; save(); } } }), " I get this now")));
      }
      if (!res.length) body.append(h("p", {}, "Nothing has come up yet. Answer the first questions and come back."));
      body.append(h("p", { class: "muted small" }, st.screen.limits_note));
      if (inFlow === true) {
        const parts = st.parts;
        body.append(card(h("h2", {}, parts.length ? "Next: a few more questions" : "Next: your forms"),
          parts.length ? h("p", {}, `Only the parts that fit you: ${parts.map((p) => p.title).join(", ")}.`) : null,
          btn("Keep going", () => goStep(nextStep("@results")), "primary")));
      } else body.append(btn("Make my forms", scrForms, "primary"));
      frame("What may fit", body, { back: () => scrHome() });
    });
  }

  // ------------------------------------------------------------------ forms
  function formTitle(name) {
    const code = name.replace(/(_SAMPLE)?\.pdf$/, "");
    if (code === "00_Start_Here") return { code, title: "Start here: what may fit, and what to do with each form" };
    const f = S.cat.forms[code] || S.cat.generated[code] || {};
    return { code, title: f.title || code, submit: f.submit, signers: f.signers, agency: f.agency };
  }

  async function scrForms() {
    await withEngine("Your forms", async () => {
      await refresh();
      const body = h("div", {});
      const made = S.doc._app.forms;
      const status = h("div", { role: "status" });
      const make = btn(made.length ? "Make them again with my latest answers" : "Make my forms", async () => {
        make.disabled = true;
        status.replaceChildren(progressBlock());
        try {
          const res = await Engine.call("fill", JSON.stringify(recordOnly()), S.doc._app.sample);
          for (const f of S.doc._app.forms) { try { await Store.remove(f.blob); } catch (e) { /* gone */ } }
          const list = [];
          for (const f of res.files) list.push(await putBlob(new Uint8Array(f.bytes), { name: f.name, kind: "form" }));
          list.sort((a, b) => a.name.localeCompare(b.name));
          S.doc._app.forms = list;
          S.doc._app.formsMade = new Date().toISOString();
          S.doc._app.skipped = res.skipped;
          await saveNow();
          scrForms();
        } catch (e) {
          status.replaceChildren(h("p", { class: "err" }, "The forms couldn't be made: " + e.message));
          make.disabled = false;
        }
      }, made.length ? "" : "primary");
      if (!made.length) {
        const n = new Set(S.st.results.flatMap((r) => r.forms)).size;
        body.append(card(h("p", {}, n ? `About ${n} forms fit your answers so far. The app fills in what it knows and leaves every signature line blank for you.` : "No forms fit your answers yet."),
          h("p", { class: "muted" }, "Answer more questions first and the forms come out more complete."), make, status));
      } else {
        body.append(h("p", {}, `Made ${nice(new Date(S.doc._app.formsMade))}. Signature and date lines are left blank: you sign them yourself.`));
        for (const f of made) {
          const t = formTitle(f.name);
          body.append(h("section", { class: "card" }, h("h2", {}, t.title), h("p", { class: "muted" }, t.code + (t.agency ? " · " + t.agency : "")),
            t.submit ? h("p", {}, h("strong", {}, "How to send it: "), t.submit) : null,
            h("div", { class: "row" }, btn("Open", () => openBlob(f), "primary"), btn("Save or share", () => saveBlob(f)))));
        }
        if ((S.doc._app.skipped || []).length) body.append(h("details", { class: "card" }, h("summary", {}, "Forms not made"), h("ul", {}, S.doc._app.skipped.map((s) => h("li", {}, s)))));
        body.append(make, status);
      }
      frame("Your forms", body, { back: () => scrHome() });
    });
  }

  // ------------------------------------------------------------------ files out: open, save, share
  async function saveBytes(bytes, name, type) {
    if (inFrame()) {
      const dl = await window.claude.use("downloads");
      if (!dl) return announce("Saving files isn't available in this preview.");
      try { await dl.save({ filename: name, data: new Blob([bytes], { type }) }); announce("Saved."); } catch (e) { announce(e.code === "declined" ? "Not saved." : "Couldn't save: " + (e.message || e.code)); }
      return;
    }
    const file = new File([bytes], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(file);
    const a = h("a", { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function openBlob(f) {
    const bytes = await getBlob(f.blob);
    const type = f.type || (f.name.endsWith(".pdf") ? "application/pdf" : "image/jpeg");
    if (inFrame()) return saveBytes(bytes, f.name, type);
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const w = window.open(url, "_blank");
    if (!w) location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60000);
  }
  async function saveBlob(f) { await saveBytes(await getBlob(f.blob), f.name, f.type || "application/pdf"); }

  function printThis(node) {
    const p = $("#print");
    p.replaceChildren(node);
    try { window.print(); } catch (e) { announce("Printing isn't available here. Please write it down."); }
  }

  // ------------------------------------------------------------------ papers (camera)
  async function shrink(file) {
    if (!/^image\//.test(file.type)) return { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type || "application/octet-stream" };
    try {
      const img = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
      return { bytes: new Uint8Array(await blob.arrayBuffer()), type: "image/jpeg" };
    } catch (e) { return { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type }; }
  }

  const PAPER_KINDS = ["Social Security letter", "Medicare card", "Apple Health (ProviderOne) card", "Driver's license or state ID", "Bank statement", "Medical record or doctor's letter", "Bill or notice", "Other paper"];

  function scrPapers(add) {
    const body = h("div", {});
    const kind = h("select", { id: "pkind" }, PAPER_KINDS.map((k) => h("option", { value: k }, k)));
    const status = h("p", { role: "status" });
    const cam = h("input", { type: "file", accept: "image/*,application/pdf", capture: "environment", id: "cam", class: "sr", on: { change: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      status.textContent = "Locking the picture…";
      const { bytes, type } = await shrink(f);
      const ext = type === "application/pdf" ? "pdf" : "jpg";
      const meta = await putBlob(bytes, { name: `${kind.value.replace(/\W+/g, "-")}-${ymd(new Date())}.${ext}`, label: kind.value, type, kind: "paper" });
      S.doc._app.papers.push(meta); await saveNow();
      e.target.value = "";
      scrPapers(false);
      announce("Saved and locked.");
    } } });
    body.append(card(h("h2", {}, "Add a paper"), h("label", { for: "pkind" }, "What is it?"), kind,
      h("label", { for: "cam", class: "btn primary" }, "Take a picture"), cam,
      h("p", { class: "muted" }, "The picture goes straight into your locked file. It isn't saved to your photo library."), status));
    const list = S.doc._app.papers;
    body.append(h("h2", {}, "Your papers"));
    if (!list.length) body.append(h("p", {}, "No papers yet."));
    for (const p of list) {
      body.append(h("section", { class: "card" }, h("h3", {}, p.label), h("p", { class: "muted" }, "Added " + nice(new Date(p.added))),
        h("div", { class: "row" }, btn("Look at it", () => openBlob(p)), btn("Delete", async () => {
          if (!(await confirmBox(`Delete this ${p.label}? This can't be undone.`))) return;
          await Store.remove(p.blob); S.doc._app.papers = list.filter((x) => x !== p); await saveNow(); scrPapers(false);
        }, "ghost"))));
    }
    frame(add ? "Add a paper" : "My papers", body, { back: () => scrHome() });
    if (add) setTimeout(() => kind.focus(), 50);
  }

  function confirmBox(text) {
    return new Promise((resolve) => {
      const d = h("dialog", { class: "dlg" }, h("p", {}, text), h("div", { class: "row" },
        btn("Yes", () => { d.close(); d.remove(); resolve(true); }, "danger"), btn("No", () => { d.close(); d.remove(); resolve(false); })));
      document.body.append(d);
      try { d.showModal(); } catch (e) { resolve(false); }
    });
  }

  // ------------------------------------------------------------------ reminders
  async function scrReminders() {
    await refresh();
    const body = h("div", {});
    const items = dueItems();
    body.append(h("h2", {}, "Coming up"));
    body.append(h("ul", { class: "plain dates" }, items.map((d) => h("li", {}, h("strong", {}, nice(d.when)), h("span", {}, d.what), h("span", { class: "muted" }, d.how)))));
    body.append(h("div", { class: "row" }, btn("Add to my calendar", () => saveBytes(new TextEncoder().encode(ics(items)), "benefits-reminders.ics", "text/calendar"), "primary"),
      btn("Print my year", () => printThis(yearSheet(items)))));
    body.append(h("p", { class: "muted" }, "Calendar entries say only “Benefits paperwork due: open the app”, because calendars copy to the cloud."));
    body.append(h("h2", {}, "Programs you get now"));
    body.append(h("p", { class: "muted" }, "Tell the app when each one started or was last renewed, and it works out the next review."));
    const have = S.st.reviews.filter((r) => S.doc._app.have[r.key]);
    if (!have.length) body.append(h("p", {}, "None marked yet. On “What may fit”, tick “I get this now” for each program you have."));
    for (const r of have) {
      const iid = "since-" + r.key;
      const cur = S.doc._app.have[r.key].since || "";
      body.append(h("section", { class: "card" }, h("h3", {}, r.program), h("p", { class: "muted" }, r.what),
        r.every_months ? [h("label", { for: iid }, "Started or last renewed"), h("input", { id: iid, type: "date", value: cur, on: { change: (e) => { S.doc._app.have[r.key].since = e.target.value; save(); } } })] : h("p", {}, "No set review date.")));
    }
    frame("Reminders", body, { back: () => scrHome() });
  }

  function ics(items) {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Benefits Helper//EN", "CALSCALE:GREGORIAN"];
    for (const d of items) {
      const day = ymd(d.when).replace(/-/g, "");
      lines.push("BEGIN:VEVENT", `UID:${day}-${uid()}@benefits-helper`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day}`,
        "SUMMARY:Benefits paperwork due: open the app", "BEGIN:VALARM", "TRIGGER:-P7D", "ACTION:DISPLAY", "DESCRIPTION:Benefits paperwork due in a week", "END:VALARM", "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.join("\r\n");
  }
  function yearSheet(items) {
    return h("div", {}, h("h2", {}, "My benefits dates"), h("table", {}, h("tbody", {}, items.map((d) => h("tr", {}, h("td", {}, nice(d.when)), h("td", {}, d.what), h("td", {}, d.how))))),
      h("p", {}, "Printed " + nice(new Date())));
  }

  // ------------------------------------------------------------------ rule changes
  async function scrChanges() {
    const ch = changeMatches();
    const body = h("div", {}, h("p", { class: "muted" }, `From the public list of program changes${S.changes.updated ? ", updated " + S.changes.updated : ""}. It names no one; the app compares it with your answers on this phone.`));
    for (const c of ch) body.append(h("section", { class: "card" }, h("p", { class: "status" }, "Starts " + c.starts), h("h2", {}, c.title), h("p", {}, c.what), h("p", {}, h("strong", {}, "What to do: "), c.todo), h("p", { class: "muted" }, "Source: " + c.source)));
    frame("Changes that may affect you", body, { back: () => scrHome() });
  }

  // ------------------------------------------------------------------ copies, hand-off, backup
  async function exportDoc() {
    const d = JSON.parse(JSON.stringify(S.doc));
    d._papers = [];
    for (const p of S.doc._app.papers) d._papers.push({ ...p, data: b64.enc(await getBlob(p.blob)) });
    d._forms = [];
    for (const f of S.doc._app.forms) d._forms.push({ ...f, data: b64.enc(await getBlob(f.blob)) });
    return d;
  }
  async function restoreBlobs(rec) {
    const papers = [], forms = [];
    for (const p of rec._papers || []) papers.push(await putBlob(b64.dec(p.data), { name: p.name, label: p.label, type: p.type, kind: "paper" }));
    for (const f of rec._forms || []) forms.push(await putBlob(b64.dec(f.data), { name: f.name, kind: "form" }));
    delete S.doc._papers; delete S.doc._forms;
    S.doc._app.papers = papers; S.doc._app.forms = forms;
  }

  function askPass(title, why, onOk) {
    const inp = h("input", { id: "xp", type: "password", autocomplete: "off", autocapitalize: "none", spellcheck: false });
    const err = h("p", { class: "err", role: "alert" });
    const go = h("button", { class: "btn primary", type: "submit" }, "Make the locked copy");
    frame(title, h("form", { on: { submit: async (e) => {
      e.preventDefault(); err.textContent = ""; go.disabled = true; go.textContent = "Locking…";
      const ok = await Promise.any(S.file.row.keys.filter((k) => k.kind === "passphrase").map((k) => MRSCrypto.unlockBytes(k.blob, normPass(inp.value)))).then(() => true, () => false);
      if (!ok) { err.textContent = "Those aren't this file's four words. The copy has to use the same words so it opens on Bradley's laptop."; go.disabled = false; go.textContent = "Make the locked copy"; return; }
      await onOk(normPass(inp.value));
    } } }, h("p", {}, why), h("label", { for: "xp" }, "Type your four words"), inp, err, go), { back: scrSave });
  }

  async function makeCopy(pass, how) {
    const bytes = await MRSCrypto.lockRecord(await exportDoc(), pass);
    const name = `${S.file.label.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "file"}-${ymd(new Date())}.mrs${inFrame() ? ".json" : ""}`;
    S.doc._app.lastCopy = new Date().toISOString();
    await saveNow();
    await saveBytes(bytes, name, "application/octet-stream");
    scrSave(how === "cloud" ? "Your locked copy is ready. If you picked iCloud Drive or Google Drive, it's saved there, still locked." : "Your locked copy is ready.");
  }

  function scrSave(note) {
    const body = h("div", {});
    if (note) body.append(h("p", { class: "note", role: "status" }, note));
    const last = S.doc._app.lastCopy;
    body.append(h("p", {}, last ? "Last locked copy: " + nice(new Date(last)) + "." : "You haven't saved a locked copy yet. Once a month is a good habit."));
    body.append(card(h("h2", {}, "Export my file"), h("p", {}, "Saves one locked copy (.mrs) of everything: answers, papers and forms. Use it for a thumb drive, or to hand to Bradley or a lawyer."),
      h("p", { class: "muted" }, "Handing it to Bradley: in person only, never by email or text. You both sign the hand-off form first, and he erases his copy the same day."),
      btn("Export my file", () => askPass("Export my file", "The copy is locked with your four words. Bradley's laptop asks for the same words, and you type them there yourself.", (p) => makeCopy(p, "drive")), "primary")));
    body.append(card(h("h2", {}, "Save a locked copy to my cloud"), h("p", {}, "Pick iCloud Drive or Google Drive when your phone asks where to save. The copy stays locked there."),
      btn("Save to my cloud", () => askPass("Save a locked copy to my cloud", "The copy is locked with your four words before it leaves this phone.", (p) => makeCopy(p, "cloud")))));
    body.append(card(h("h2", {}, "Automatic cloud backup"), h("p", {}, S.doc._app.autoBackup ? "You agreed to automatic backup. It isn't built yet in this demo, so nothing is being sent." : "Off. Your file stays on this phone only."),
      btn(S.doc._app.autoBackup ? "Turn it off" : "Turn it on", () => S.doc._app.autoBackup ? (delete S.doc._app.autoBackup, save(), scrSave("Automatic backup is off.")) : autoBackup1())));
    body.append(btn("Open a locked copy", scrImport, "ghost"));
    frame("Save a copy", body, { back: () => scrHome() });
  }

  function autoBackup1() {
    const ok = h("input", { type: "checkbox", id: "terms" });
    frame("Privacy terms for automatic backup", h("div", {},
      h("p", {}, "Draft wording, for a lawyer to review before use:"),
      h("ul", {}, h("li", {}, "A locked copy of your file is saved to your own iCloud or Google account each week."), h("li", {}, "It's locked with your four words before it leaves the phone. Apple, Google and Bradley can't read it."),
        h("li", {}, "You can turn it off at any time and delete the copies from your account.")),
      h("label", { class: "check" }, ok, " I agree to these terms"),
      btn("Next", () => ok.checked ? autoBackup2() : announce("Tick the box to agree, or go back."), "primary")), { back: scrSave });
  }
  function autoBackup2() {
    frame("Are you sure?", h("div", {}, h("p", { class: "lead" }, "Your data will be stored in the cloud, in your own account, locked."),
      btn("Yes, store it in the cloud", () => { S.doc._app.autoBackup = new Date().toISOString(); save(); scrSave("Saved your choice. In this demo nothing is sent yet: the backup itself comes in a later version."); }, "primary"),
      btn("No, keep it on this phone only", () => scrSave("Nothing changed. Your file stays on this phone only."))), { back: autoBackup1 });
  }

  function scrImport() {
    const status = h("p", { role: "status" });
    let blob = null;
    const pick = h("input", { type: "file", id: "mrs", accept: ".mrs,.json,application/octet-stream", on: { change: async (e) => { const f = e.target.files[0]; if (f) { blob = new Uint8Array(await f.arrayBuffer()); status.textContent = "Chosen: " + f.name; } } } });
    const inp = h("input", { id: "ip", type: "password", autocomplete: "off", autocapitalize: "none" });
    const err = h("p", { class: "err", role: "alert" });
    frame("Open a locked copy", h("form", { on: { submit: async (e) => {
      e.preventDefault(); err.textContent = "";
      if (!blob) { err.textContent = "Choose the .mrs file first."; return; }
      try {
        const rec = await MRSCrypto.unlockRecord(blob, normPass(inp.value));
        if (S.key) { await saveNow(); lock(); }
        scrSetup({ imported: { record: rec }, importPass: normPass(inp.value) });
      } catch (x) { err.textContent = x.message === "not-a-locked-file" ? "That isn't a locked copy from this app or Bradley's laptop." : "Those words didn't open the copy."; }
    } } }, h("label", { for: "mrs" }, "The locked copy (.mrs)"), pick, status, h("label", { for: "ip" }, "The four words it was locked with"), inp, err,
      h("p", { class: "muted" }, "It becomes a file on this phone, opened with the same words and a new recovery card."),
      h("button", { class: "btn primary", type: "submit" }, "Open it")), { back: () => (S.key ? scrSave() : scrStart()) });
  }

  // ------------------------------------------------------------------ settings
  function setSize(v) { document.documentElement.style.fontSize = v + "%"; try { localStorage.setItem("size", v); } catch (e) { /* none */ } }

  function scrSettings() {
    const body = h("div", {});
    let size = 100; try { size = +localStorage.getItem("size") || 100; } catch (e) { /* none */ }
    body.append(card(h("h2", {}, "Text size"), h("div", { class: "row" }, [100, 115, 130, 150].map((v) => btn(v === 100 ? "Normal" : v + "%", () => setSize(v), v === size ? "primary" : "")))));
    const keys = S.file.row.keys;
    body.append(card(h("h2", {}, "Ways to open this file"), h("ul", { class: "plain" }, keys.map((k) => h("li", {}, k.label))),
      btn("Add a supporter key", addSupporter),
      h("p", { class: "muted" }, "A family member, guardian or supporter can have their own words. You can remove theirs at any time, and yours stay the same."),
      keys.filter((k) => k.kind === "supporter").map((k) => btn("Remove " + k.label, async () => { if (!(await confirmBox(`Remove ${k.label}? They won't be able to open the file.`))) return; S.file.row.keys = keys.filter((x) => x !== k); await Store.put(S.file.row); scrSettings(); }, "ghost"))));
    body.append(card(h("h2", {}, "Face ID or fingerprint"), h("p", {}, "Coming after a hands-on test on an iPhone and an Android phone.")));
    body.append(card(h("h2", {}, "About this demo"), h("p", {}, "Works: questions, what may fit, filled forms, papers, reminders, locked copies, supporter keys. Not built yet: Face ID, automatic cloud backup, phone notifications.")));
    body.append(btn("Lock now", () => saveNow().then(() => lock("Your file is locked.")), "primary"));
    body.append(btn("Remove this file from this phone", async () => {
      if (!(await confirmBox(`Remove “${S.file.label}” from this phone? Without a locked copy, it can't be brought back.`))) return;
      const id = S.file.id; await Store.removeAll(id + "/"); await Store.remove(id); lock("The file was removed from this phone.");
    }, "danger"));
    frame("Settings", body, { back: () => scrHome() });
  }

  function addSupporter() {
    const name = h("input", { id: "sname", type: "text", autocomplete: "off" });
    const pass = MRSCrypto.passphrase(S.words);
    frame("Add a supporter key", h("form", { on: { submit: async (e) => {
      e.preventDefault();
      // The open file's key can't be read back out of the browser, so the owner's words unlock it once more to add the new key.
      askPassForSupporter("Supporter: " + (name.value.trim() || "supporter"), pass);
    } } }, h("label", { for: "sname" }, "Who is it for? (first name is enough)"), name,
      h("p", {}, "Their own four words:"), h("p", { class: "pass" }, pass),
      h("p", { class: "muted" }, "Give these to them on paper. They open the same file with their words."),
      h("button", { class: "btn primary", type: "submit" }, "Next")), { back: scrSettings });
  }

  function askPassForSupporter(label, spass) {
    const inp = h("input", { id: "own", type: "password", autocomplete: "off", autocapitalize: "none" });
    const err = h("p", { class: "err", role: "alert" });
    frame("Confirm it's you", h("form", { on: { submit: async (e) => {
      e.preventDefault();
      let raw = null;
      for (const k of S.file.row.keys.filter((k) => k.kind === "passphrase")) { try { raw = await MRSCrypto.unlockBytes(k.blob, normPass(inp.value)); } catch (x) { /* next */ } }
      if (!raw) { err.textContent = "Those words didn't match."; return; }
      S.file.row.keys.push({ kind: "supporter", label, blob: await MRSCrypto.lockBytes(raw, spass) });
      raw.fill(0);
      await Store.put(S.file.row);
      scrSettings();
      announce("Supporter key added.");
    } } }, h("label", { for: "own" }, "Type your own four words to add the key"), inp, err, h("button", { class: "btn primary", type: "submit" }, "Add the key")), { back: scrSettings });
  }

  // ------------------------------------------------------------------ start up
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); S.installEvt = e; });
  if ("serviceWorker" in navigator && !inFrame()) navigator.serviceWorker.register("sw.js").catch(() => { /* runs without offline */ });
  try { const v = +localStorage.getItem("size"); if (v) setSize(v); } catch (e) { /* none */ }
  Engine.start();
  scrStart();
  self.__app = { S, Engine, steps, scrHome, scrForms, scrResults }; // for the automated tests
}
