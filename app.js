/* Benefits Helper, Porch light: the screens.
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
  const HELPER = self.HELPER, MASONS = self.MASONS, PLAIN = self.PLAIN;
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
    goalQs: [], bill: null, goalLost: null, flush: null, mem: new Map(), declined: false, review: false, saving: null, savedAt: null, idleTimer: null, installEvt: null, changes: null, samples: null,
  };
  const IDLE_MS = 10 * 60 * 1000;

  async function loadJson(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(url); return r.json(); }

  async function ensureCatalog() {
    if (S.cat) return;
    await Engine.readyP;
    S.cat = JSON.parse(JSON.stringify(await Engine.call("catalog")).replaceAll(`${HELPER.name}`, HELPER.name));
    const all = [...S.cat.starter, ...S.cat.contact.questions, ...S.cat.modules.flatMap((m) => m.questions), ...S.cat.details.questions];
    for (const q of [...all, ...Bills.QUESTIONS]) if (!S.qById[q.id]) S.qById[q.id] = q;
  }

  function recordOnly() {
    const r = {};
    for (const [k, v] of Object.entries(S.doc)) if (!k.startsWith("_")) r[k] = v;
    return r;
  }

  async function refresh() {
    await ensureCatalog();
    const rec = JSON.stringify(recordOnly());
    S.st = await Engine.call("state", rec);
    const a = S.doc._app;
    if (a.goal && !S.st.results.some((r) => r.key === a.goal)) { S.goalLost = a.goal; a.goal = null; }
    if (S.bill) setBillQs();
    S.goalQs = a.goal ? await Engine.call("program", rec, a.goal) : [];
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
    if (!S.key) { const m = "mem:" + uid(); S.mem.set(m, bytes); return { ...meta, blob: m, size: bytes.length, added: new Date().toISOString() }; }
    const id = S.file.id + "/" + uid();
    await Store.put({ id, fileId: S.file.id, data: await MRSCrypto.sealBytes(bytes, S.key) });
    return { ...meta, blob: id, size: bytes.length, added: new Date().toISOString() };
  }
  async function getBlob(id) { if (S.mem.has(id)) return S.mem.get(id).slice(); const row = await Store.get(id); return MRSCrypto.openBytes(row.data, S.key); }

  async function dropBlob(id) { if (S.mem.has(id)) S.mem.delete(id); else { try { await Store.remove(id); } catch (e) { /* gone */ } } }

  /** Lock from any screen: keep what's on it first, even if Next wasn't tapped. */
  async function lockNow(reason) { if (S.flush) { try { S.flush(); } catch (e) { /* nothing to keep */ } } await saveNow(); lock(reason); }

  function lock(reason) {
    clearTimeout(S.idleTimer);
    if (S.saving) { clearTimeout(S.saving); S.saving = null; }
    S.key = null; S.doc = null; S.file = null; S.st = null; S.flush = null; S.goalQs = []; S.mem.clear(); S.declined = false;
    try { speechSynthesis.cancel(); } catch (e) { /* none */ }
    scrStart(reason);
  }
  function poke() {
    if (!S.doc) return;
    clearTimeout(S.idleTimer);
    S.idleTimer = setTimeout(() => lockNow(S.key ? "Locked after 10 minutes without use. Your answers are saved." : "Closed after 10 minutes without use. Nothing was saved."), IDLE_MS);
  }
  const unsaved = () => !!(S.doc && !S.key && !S.doc._app.sample && (Object.keys(recordOnly()).length));
  addEventListener("beforeunload", (e) => { if (unsaved()) e.preventDefault(); });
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
    for (const f of [...S.doc._app.papers, ...S.doc._app.forms]) if (S.mem.has(f.blob)) { const b = S.mem.get(f.blob); S.mem.delete(f.blob); Object.assign(f, await putBlob(b, {})); }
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
    S.doc = upgrade(await MRSCrypto.open(row.data, S.key));
    S.file = { id, label: row.label, row };
    poke();
  }

  function newDoc(record, sample) {
    const d = record ? JSON.parse(JSON.stringify(record)) : {};
    delete d._note;
    d._app = Object.assign({ pos: null, gates: {}, have: {}, papers: [], forms: [], seen: {}, turnedIn: {}, goal: null, sample: !!sample, created: new Date().toISOString(), lastCopy: null }, d._app || {});
    return upgrade(d);
  }
  /** Files made before this version: fill in what the new screens expect. */
  function upgrade(d) {
    const a = d._app; a.seen = a.seen || {}; a.turnedIn = a.turnedIn || {};
    const m = d.masonic || {}, st = (d.start || {}).masonic;
    const tie = m.is_member ? "member" : m.widow_of_member ? "widow" : m.spouse_of_member ? "spouse" : m.family_of_member ? "family" : "";
    if (!st && tie) { d.start = d.start || {}; d.start.masonic = tie; }
    return d;
  }

  // ------------------------------------------------------------------ layout
  const chev = () => { const t = document.createElement("template"); t.innerHTML = '<svg aria-hidden="true" class="chev" width="11" height="18" viewBox="0 0 12 20"><path d="M2 2 L10 10 L2 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'; return t.content.firstChild; };
  const svg = (s) => { const t = document.createElement("template"); t.innerHTML = s; return t.content.firstChild; };
  const BACK = '<svg aria-hidden="true" width="12" height="20" viewBox="0 0 12 20"><path d="M10 2 L2 10 L10 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SPEAK = '<svg aria-hidden="true" width="24" height="22" viewBox="0 0 24 22"><path d="M2 8 H6 L12 3 V19 L6 14 H2 Z" fill="currentColor"/><path d="M16 7 C18 9 18 13 16 15 M19 4 C23 8 23 14 19 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const row = (title, sub, onclick) => h("button", { type: "button", class: "rowbtn", on: { click: onclick } }, h("span", {}, h("strong", {}, title), sub ? h("span", { class: "sub" }, sub) : null), chev());

  /** One screen. opts: back, backLabel, right (top-right button), step (small line above the title), hero (goes in the dark top), art, wide. */
  function frame(title, body, opts = {}) {
    const m = main();
    S.flush = opts.flush || null;
    m.replaceChildren();
    const right = opts.right || (S.key ? h("button", { type: "button", class: "link", on: { click: () => lockNow("Your file is locked.") } }, "Lock")
      : S.doc && S.doc._app.sample ? h("button", { type: "button", class: "link", on: { click: () => lock() } }, "Leave example") : null);
    const bar = opts.back || right || opts.hello ? h("div", { class: "bar" },
      opts.back ? h("button", { type: "button", class: "link back", on: { click: opts.back } }, svg(BACK), opts.backLabel || "Back") : h("span", { class: "hello" }, opts.hello || ""), right) : null;
    const t = h("h1", { tabindex: "-1", id: "title" }, title);
    const inner = opts.sign
      ? h("div", { class: "in" }, bar, S.doc && S.doc._app.sample ? sampleTag() : self.TEST_NOTE ? h("p", { class: "tag test" }, self.TEST_NOTE) : null, opts.above || null, h("div", { class: "sign" }, h("div", {}, t, opts.hero || null)), opts.below || null)
      : h("div", { class: "in" }, bar, S.doc && S.doc._app.sample ? sampleTag() : self.TEST_NOTE ? h("p", { class: "tag test" }, self.TEST_NOTE) : null, opts.art || null, opts.step ? h("p", { class: "step" }, opts.step) : null, opts.lead ? h("p", { class: "lead" }, opts.lead) : null, t, opts.hero || null);
    m.append(h("header", { class: "top" + (opts.full ? " full" : "") }, inner), h("div", { class: "sheet" }, body));
    m.classList.toggle("start", !!opts.full);
    t.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  const sampleTag = () => h("p", { class: "tag" }, "Example person, not real");
  const card = (...kids) => h("section", { class: "card" }, ...kids);

  function progressBlock(forms) {
    return h("div", { class: "loading" },
      h("p", { id: "engine-step" }, Engine.progress.step || "Getting ready"),
      h("progress", { id: "engine-bar", max: 100, value: Engine.progress.pct || 0, "aria-label": "Getting ready" }),
      forms ? null : h("p", { class: "muted" }, "The first time takes a little longer."));
  }

  async function withEngine(title, fn) {
    if (!Engine.ready) {
      frame(title, h("div", {}, progressBlock()));
      try { await Engine.readyP; } catch (e) { return frame("The app didn't finish loading", h("div", {}, h("p", {}, "Check your internet connection, then try again."), h("p", { class: "muted small" }, e.message), btn("Try again", () => location.reload(), "primary"))); }
    }
    return fn();
  }

  // ------------------------------------------------------------------ start, set up, unlock
  const HOUSE = '<svg aria-hidden="true" class="house" viewBox="0 8 390 330"><path d="M195 62 L70 276 H320 Z" fill="#ffc24a" opacity="0.13"/><rect x="118" y="142" width="154" height="134" fill="#2c3f8a"/><path d="M118 142 Q195 82 272 142 Z" fill="#2c3f8a"/><g transform="translate(195 66) scale(0.98)" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="M-44 6 L0 50 L44 6" stroke="#fff" stroke-width="12" stroke-linecap="butt"/><path d="M-36 6 L-32 10 M-26 16 L-22 20 M-16 26 L-12 30 M36 6 L32 10 M26 16 L22 20 M16 26 L12 30" stroke="#1c2b66" stroke-width="2.4"/><path d="M0 -46 L-30 38 M0 -46 L30 38" stroke="#ffc24a" stroke-width="9"/><circle cx="0" cy="-48" r="9" fill="#ffc24a"/><path d="M-18 -8 Q0 4 18 -8" stroke="#ffc24a" stroke-width="5"/><path d="M11 6 A12.5 12.5 0 1 0 12.5 18 H3" stroke="#ffc24a" stroke-width="5.5"/></g><path d="M150 276 V194 Q150 148 195 148 Q240 148 240 194 V276 Z" fill="#f4e3b8"/><path d="M195 150 V276" stroke="#d3bd86" stroke-width="3"/><circle cx="187" cy="222" r="4" fill="#1c2b66"/><circle cx="203" cy="222" r="4" fill="#1c2b66"/><rect x="67" y="150" width="34" height="116" fill="#f4e3b8"/><path d="M76 152 V264 M84 152 V264 M92 152 V264" stroke="#d3bd86" stroke-width="2.5"/><path d="M59 150 L65 134 H103 L109 150 Z" fill="#fff"/><rect x="59" y="264" width="50" height="12" fill="#fff"/><circle cx="84" cy="117" r="17" fill="#4a5fb3"/><path d="M67 117 H101 M84 100 Q71 117 84 134 M84 100 Q97 117 84 134" fill="none" stroke="#f4e3b8" stroke-width="2.4"/><rect x="289" y="150" width="34" height="116" fill="#f4e3b8"/><path d="M298 152 V264 M306 152 V264 M314 152 V264" stroke="#d3bd86" stroke-width="2.5"/><path d="M281 150 L287 134 H325 L331 150 Z" fill="#fff"/><rect x="281" y="264" width="50" height="12" fill="#fff"/><circle cx="306" cy="117" r="17" fill="#4a5fb3"/><path d="M289 117 H323 M306 100 Q293 117 306 134 M306 100 Q319 117 306 134" fill="none" stroke="#f4e3b8" stroke-width="2.4"/><path d="M96 276 H294 L390 338 H0 Z" fill="#fff"/><path d="M115.8 276 H135.6 L125.4 287 H102.2 Z" fill="#101a45"/><path d="M155.4 276 H175.2 L171.8 287 H148.6 Z" fill="#101a45"/><path d="M195.0 276 H214.8 L218.2 287 H195.0 Z" fill="#101a45"/><path d="M234.6 276 H254.4 L264.6 287 H241.4 Z" fill="#101a45"/><path d="M274.2 276 H294.0 L311.0 287 H287.8 Z" fill="#101a45"/><path d="M79.0 287 H102.2 L84.8 301 H57.3 Z" fill="#101a45"/><path d="M125.4 287 H148.6 L139.9 301 H112.4 Z" fill="#101a45"/><path d="M171.8 287 H195.0 L195.0 301 H167.5 Z" fill="#101a45"/><path d="M218.2 287 H241.4 L250.1 301 H222.5 Z" fill="#101a45"/><path d="M264.6 287 H287.8 L305.2 301 H277.6 Z" fill="#101a45"/><path d="M84.8 301 H112.4 L96.6 318 H63.8 Z" fill="#101a45"/><path d="M139.9 301 H167.5 L162.2 318 H129.4 Z" fill="#101a45"/><path d="M195.0 301 H222.5 L227.8 318 H195.0 Z" fill="#101a45"/><path d="M250.1 301 H277.6 L293.4 318 H260.6 Z" fill="#101a45"/><path d="M305.2 301 H332.7 L359.0 318 H326.2 Z" fill="#101a45"/><path d="M31.0 318 H63.8 L39.0 338 H0.0 Z" fill="#101a45"/><path d="M96.6 318 H129.4 L117.0 338 H78.0 Z" fill="#101a45"/><path d="M162.2 318 H195.0 L195.0 338 H156.0 Z" fill="#101a45"/><path d="M227.8 318 H260.6 L273.0 338 H234.0 Z" fill="#101a45"/><path d="M293.4 318 H326.2 L351.0 338 H312.0 Z" fill="#101a45"/><path d="M132 276 H258 V285 H132 Z M122 285 H268 V295 H122 Z M112 295 H278 V306 H112 Z" fill="#cbd3f2"/><path d="M132 285 H258 M122 295 H268" stroke="#7d8bc4" stroke-width="2"/></svg>', EMBLEM = '<svg aria-hidden="true" class="badge" width="46" height="46" viewBox="-58 -62 116 122"><g transform="translate(0 0) scale(1)" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="M-44 6 L0 50 L44 6" stroke="#fff" stroke-width="12" stroke-linecap="butt"/><path d="M-36 6 L-32 10 M-26 16 L-22 20 M-16 26 L-12 30 M36 6 L32 10 M26 16 L22 20 M16 26 L12 30" stroke="#1c2b66" stroke-width="2.4"/><path d="M0 -46 L-30 38 M0 -46 L30 38" stroke="#ffc24a" stroke-width="9"/><circle cx="0" cy="-48" r="9" fill="#ffc24a"/><path d="M-18 -8 Q0 4 18 -8" stroke="#ffc24a" stroke-width="5"/><path d="M11 6 A12.5 12.5 0 1 0 12.5 18 H3" stroke="#ffc24a" stroke-width="5.5"/></g></svg>', TOOLS = ['<svg aria-hidden="true" class="tool" width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M4 16 H40 V28 H4 Z M16 16 V22 M28 16 V22 M10 16 V20 M22 16 V20 M34 16 V20"/></svg>', '<svg aria-hidden="true" class="tool" width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M8 6 H16 V28 H38 V36 H8 Z M16 12 H12 M16 18 H12 M22 28 V32 M30 28 V32"/></svg>', '<svg aria-hidden="true" class="tool" width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M4 8 L28 14 L16 28 Z M22 21 L28 27 L32 27 M31 26 L40 36"/></svg>'];

  async function scrStart(note) {
    const files = await Store.list();
    const body = h("div", {});
    if (files.length) {
      if (note) body.append(h("p", { class: "note", role: "status" }, note));
      for (const f of files) body.append(row(f.label, "Open", () => scrUnlock(f)));
      body.append(btn("Start for someone new", begin), btn("See an example", scrSamples, "ghost"), btn("Open a saved copy", scrImport, "ghost"), btn("About this app", () => scrWelcome(null, () => scrStart()), "ghost"));
      if (!standalone() && !inFrame()) body.append(installHint());
      return frame("Welcome back", body, { hero: h("p", {}, "Whose file would you like to open?") });
    }
    scrWelcome(note);
  }

  /** The front page: what this is, how it works, what it helps with. back: opened from inside the app. */
  function scrWelcome(note, back) {
    const step = (n, t, d) => h("li", {}, h("span", { class: "num", "aria-hidden": "true" }, String(n + 1)), h("div", {}, h("strong", {}, t), h("p", { class: "sub" }, d)), svg(TOOLS[n]));
    const item = (t, d) => h("li", {}, h("strong", {}, t), h("span", { class: "sub" }, d));
    const body = h("div", {},
      h("h2", {}, "How it works"),
      h("ol", { class: "todo" }, step(0, "Answer a few questions", "One at a time, in plain words. Skip any you don't know."),
        step(1, "See what may fit", "We show the best places to start. You pick one."),
        step(2, "Sign and turn in your form", "We fill it in, then show you where to sign and where it goes.")),
      h("h2", {}, "What it can help with"),
      h("ul", { class: "plain" }, item("Masonic help", "Emergency help from the Grand Lodge, and a Masons Care case manager"),
        item("Social Security and Medicare", "Retirement, disability, SSI and Medicare costs"),
        item("State services", "Apple Health, care at home, food and disability services"),
        item("Everyday bills", "Food, medicine, power, phone and property tax"),
        item("Veterans' benefits", "VA pension and health care")),
      h("h2", {}, "Good to know"),
      h("ul", { class: "tight" }, h("li", {}, "It's for Masons, their wives and widows, and their direct family."), h("li", {}, "Your answers stay on this phone. We don't see them."), h("li", {}, "It isn't run by the government or the Grand Lodge. Each one makes its own decision.")),
      back ? null : [btn("Start", begin, "primary"), btn("Open a saved copy", scrImport, "ghost")],
      !back && !standalone() && !inFrame() ? installHint() : null);
    frame("Help for Masons and their families", body, { full: true, art: svg(HOUSE), back, hero: h("div", { class: "startbody" },
      note ? h("p", { class: "note", role: "status" }, note) : null,
      h("p", {}, "Benefits Helper finds Masonic, Social Security and state help that may fit, and fills in the forms for you."),
      h("p", { class: "quiet" }, HELPING),
      back ? null : h("div", { class: "actions" }, btn("Start", begin, "primary"), btn("See an example first", scrSamples, "ghost"))) });
  }

  /** Start answering right away. Nothing is saved until the person sets up their four words. */
  function begin() {
    S.key = null; S.file = null; S.mem.clear(); S.declined = false; S.bill = null;
    S.doc = newDoc({}); poke();
    withEngine("Getting ready", async () => { await refresh(); goStep(steps()[0]); });
  }

  function installHint() {
    if (inFrame()) return null;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (S.installEvt) return card(h("p", {}, "Put the app on your Home Screen so it opens like any other app."), btn("Add to Home Screen", async () => { S.installEvt.prompt(); S.installEvt = null; }, "primary"));
    return h("details", { class: "card" }, h("summary", {}, "Put the app on your Home Screen"),
      h("p", {}, ios ? "In Safari, tap the Share button (the square with an arrow), then “Add to Home Screen”." : "In Chrome, tap the menu (three dots), then “Add to Home screen” or “Install app”."));
  }

  async function scrSamples() {
    S.samples = S.samples || await loadJson("data/samples.json");
    const body = h("div", {});
    for (const s of S.samples) body.append(row(s.label, s.note, () => {
      S.key = null; S.file = null; S.mem.clear(); S.doc = newDoc(s.record, true); S.doc._app.starterDone = true; poke(); scrHome();
    }));
    frame("See an example", body, { back: () => scrStart(), hero: h("p", {}, "These people are made up. Pick one to look around. Nothing is saved.") });
  }

  /** Offer to save: shown the first time there is something worth keeping. next() runs after either choice. */
  function scrKeep(next, back) {
    frame("Save your answers", h("div", {},
      h("p", {}, "We'll give you four words that lock your answers on this phone. Next time, type them to pick up where you left off."),
      h("p", { class: "muted" }, "Have a pen and paper ready."),
      btn("Get my four words", () => scrSetup({ next, back: () => scrKeep(next, back) }), "primary"),
      btn("Not now", () => { S.declined = true; next(); }, "ghost"),
      h("p", { class: "muted small" }, "If you pick “Not now” and close the app, you'll have to start over.")), { back, hero: h("p", {}, "So far, nothing is saved.") });
  }

  function scrSetup({ imported, importPass, next, back }) {
    const first = !imported && S.doc && getPath(S.doc, "applicant.first");
    const st = { label: first ? first + "'s file" : "My file", pass: importPass || MRSCrypto.passphrase(S.words), recovery: MRSCrypto.recoveryCode() };
    const step2 = () => {
      const words = h("p", { class: "pass", id: "pass" }, st.pass);
      frame("Your four words", h("div", {},
        h("p", {}, "Write these down now, in small letters. They open your file."), words,
        h("div", { class: "row" }, btn("Read them to me", () => say(st.pass.split(" ").join(", "))), btn("Different words", () => { st.pass = MRSCrypto.passphrase(S.words); words.textContent = st.pass; })),
        h("p", { class: "muted" }, `Only you know these words. ${HELPER.name} can't see them.`),
        btn("I wrote them down", step3, "primary")), { back, step: "Step 1 of 3" });
    };
    const step3 = () => {
      const inp = h("input", { id: "confirm", type: "text", autocomplete: "off", autocapitalize: "none", spellcheck: false, "aria-describedby": "confirm-err" });
      const err = h("p", { class: "err", role: "alert", id: "confirm-err" });
      frame("Type your four words", h("form", { on: { submit: (e) => { e.preventDefault(); if (normPass(inp.value) === st.pass) step4(); else err.textContent = "Those words don't match. Check what you wrote down and try again."; } } },
        h("label", { for: "confirm" }, "This checks that you wrote them down right."), inp, err,
        h("button", { class: "btn primary", type: "submit" }, "Next")), { back: step2, step: "Step 2 of 3" });
    };
    const step4 = () => {
      const ok = h("input", { type: "checkbox", id: "stored", on: { change: () => { err.textContent = ""; } } });
      const err = h("p", { class: "err", role: "alert" });
      const go = btn("Save my file", async () => {
        if (!ok.checked) { err.textContent = "Tick the box above once you've written the code down or printed it."; ok.focus(); return; }
        go.disabled = true; go.textContent = "Locking your file…";
        await createFile({ label: st.label, pass: st.pass, recovery: st.recovery, doc: imported ? newDoc(imported.record) : S.doc });
        if (imported) await restoreBlobs(imported.record);
        await saveNow();
        next ? next() : scrHome();
      }, "primary");
      frame("Your backup code", h("div", {},
        h("p", {}, "This opens your file if you forget the four words. Keep it at home with your important papers."),
        h("p", { class: "code", id: "rcode" }, st.recovery),
        h("div", { class: "row" }, inFrame() ? null : btn("Print it", () => printThis(recoveryCard(st))), btn("Read it to me", () => say(st.recovery.split("").join(" ")))),
        h("p", { class: "warn" }, `If you lose both the words and this code, nobody can open the file, not even ${HELPER.name}.`),
        h("label", { class: "check" }, ok, " I wrote it down or printed it"), err, go), { back: imported ? () => scrStart() : step3, step: imported ? null : "Step 3 of 3" });
    };
    imported ? step4() : step2();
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
    const swap = btn("Use my backup code instead", () => { kind = kind === "passphrase" ? "recovery" : "passphrase"; lab.textContent = kind === "recovery" ? "Type your backup code" : "Type your four words"; swap.textContent = kind === "recovery" ? "Use my four words instead" : "Use my backup code instead"; inp.value = ""; inp.focus(); }, "ghost");
    frame("Open " + f.label, h("div", {},
      h("form", { on: { submit: async (e) => {
        e.preventDefault(); err.textContent = ""; go.disabled = true; go.textContent = "Opening…";
        try { await openFile(f.id, inp.value, kind); Engine.start(); scrHome(); }
        catch (x) { err.textContent = kind === "recovery" ? "That code didn't open the file. Check each letter and number." : "Those words didn't open the file. Check the spelling, and put a space between words."; go.disabled = false; go.textContent = "Open"; }
      } } }, lab, inp, show, err, go),
      swap,
      btn("I lost my words and my code", () => scrForgot(f), "ghost")), { back: () => scrStart() });
  }

  /** No words and no code: the file can't be opened, so offer a clean start. Works while it's locked. */
  function scrForgot(f) {
    const ok = h("input", { type: "checkbox", id: "sure", on: { change: () => { err.textContent = ""; } } }), err = h("p", { class: "err", role: "alert" });
    frame("Delete this file?", h("div", {},
      h("p", {}, "Without the four words or the backup code, nobody can open this file. You can delete it and start fresh."),
      h("p", { class: "note" }, "First, check your important papers for the words or the code. If a helper has their own words, those open it too."),
      h("p", {}, "Deleting removes its answers, papers and forms from this phone. It can't be undone."),
      h("label", { class: "check" }, ok, " I understand it will be gone for good"), err,
      btn("Delete this file", async () => {
        if (!ok.checked) { err.textContent = "Tick the box above first."; ok.focus(); return; }
        await Store.removeAll(f.id + "/"); await Store.remove(f.id);
        scrStart("The file was deleted from this phone.");
      }, "danger"),
      btn("Keep it", () => scrUnlock(f), "ghost")), { back: () => scrUnlock(f), hero: h("p", {}, f.label) });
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

  const plain = (r) => { const p = PLAIN[r.key]; return p ? { title: p[0], what: p[1] } : { title: r.program, what: "" }; };
  const goalRes = () => S.st.results.find((r) => r.key === S.doc._app.goal);
  const isDone = (q) => answered(q) || !!S.doc._app.seen[q.id];
  const goalForms = (key) => S.doc._app.forms.filter((f) => f.goal === key);

  const DOT = '<svg aria-hidden="true" width="18" height="14" viewBox="0 0 18 14"><path d="M2 7 L7 12 L16 2" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const stop = (done, t, sub) => h("li", { class: done ? "stop done" : "stop" }, h("span", { class: "dot" }, done ? svg(DOT) : null), h("span", {}, h("strong", {}, t), h("span", { class: "sub" }, sub)));

  async function scrHome(note) {
    S.review = false; S.bill = null;
    if (!S.doc._app.starterDone && getPath(S.doc, "start.masonic") === "none") return scrV2(); // no way around the first question
    await withEngine("Getting ready", async () => {
      await refresh();
      if (!S.changes) { try { S.changes = await loadJson("data/changes.json"); } catch (e) { S.changes = { items: [] }; } }
      const a = S.doc._app, seq = steps(), starter = seq.filter((s) => s.q && s.part === "starter"), left = a.starterDone ? [] : starter.filter((s) => !isDone(s.q));
      const g = goalRes(), above = [], below = [];
      let title, hero;
      if (left.length) {
        const n = starter.length - left.length;
        title = n ? "Finish your first questions" : "Answer a few first questions";
        hero = [h("p", {}, n ? `${n} of ${starter.length} answered` : `${starter.length} short questions`), btn(n ? "Keep going" : "Start", () => goStep(nextStep(null)), "primary")];
        below.push(stop(false, "Pick what to apply for", "We show what may fit"), stop(false, "Sign and turn in your form", "We fill it in for you"));
      } else if (!g) {
        above.push(stop(true, "Your first answers", "Done"));
        title = Object.keys(a.turnedIn).length ? "Pick what to do next" : "Pick what to apply for";
        hero = [h("p", {}, `${S.st.results.length} programs may fit you`), btn("See my matches", () => scrResults(), "primary")];
        below.push(stop(false, "Sign your form", "We fill it in for you"), stop(false, "Turn it in", "We show you where it goes"));
      } else {
        const p = plain(g), qs = seq.filter((s) => s.q && s.part === "goal"), n = qs.filter((s) => isDone(s.q)).length, made = goalForms(g.key);
        above.push(stop(true, "Your first answers", "Done"));
        if (!g.forms.length) {
          title = p.title; hero = [h("p", {}, "No form to fill in. We'll show you how to apply."), btn("How to apply", () => scrProgram(g.key), "primary")];
        } else if (n < qs.length) {
          title = p.title; hero = [h("p", {}, `${n} of ${qs.length} questions done`), btn(n ? "Keep going" : "Start", () => goStep(nextStep(null)), "primary")];
          below.push(stop(false, "Sign your form", "We fill it in for you"), stop(false, "Turn it in", "We show you where it goes"));
        } else {
          above.push(stop(true, "Questions for this form", "Done"));
          title = made.length ? "Sign your form" : "Get your form";
          hero = [h("p", {}, p.title), btn(made.length ? "See my form" : "Fill in my form", () => scrForms(g.key), "primary")];
          below.push(stop(false, "Turn it in", "We show you where it goes"));
        }
      }
      const body = h("div", {});
      if (S.goalLost) { const l = PLAIN[S.goalLost]; S.goalLost = null; body.append(h("p", { class: "note", role: "status" }, `With your new answers, “${l ? l[0] : "that program"}” may not fit any more.`)); }
      if (note && typeof note === "string") body.append(h("p", { class: "note", role: "status" }, note));
      if (unsaved()) body.append(row("Save my answers", "Not saved yet", () => scrKeep(() => scrHome("Your answers are saved on this phone."), () => scrHome())));
      const soon = a.sample ? [] : dueItems().filter((d) => d.when - today() <= 60 * 864e5 && !(d.copy && !S.key)), ch = changeMatches();
      const bits = [soon.length ? `${soon.length} coming up` : "", ch.length ? `${ch.length} rule change${ch.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
      if (!left.length) body.append(row("Help that may fit", `${S.st.results.length} programs found`, () => scrResults()));
      if (!left.length) body.append(row("Help with everyday bills", "Food, medicine, power, phone", () => scrBills()));
      if (a.forms.length) body.append(row("My forms", `${a.forms.filter((f) => f.name !== SUMMARY).length} filled in`, () => scrAllForms()));
      body.append(row("My papers", a.papers.length ? `${a.papers.length} saved` : "Letters, cards and bills", () => scrPapers()));
      if (!left.length) body.append(row("Dates to remember", bits || "Nothing due soon", () => scrReminders()));
      body.append(row("Settings and backup", "Text size, helpers, copies", () => scrSettings()));
      if (!standalone() && !inFrame() && S.key) body.append(installHint());
      const first = getPath(S.doc, "applicant.first");
      frame(title, body, { hello: [svg(EMBLEM), first ? "Hello, " + (getPath(S.doc, "start.masonic") === "member" ? "Brother " : "") + first : "Hello"], sign: true, hero, above: above.length ? h("ol", { class: "trail" }, above) : null, below: below.length ? h("ol", { class: "trail after" }, below) : null });
    });
  }

  // ------------------------------------------------------------------ the questions
  const TIE_Q = { id: "start.masonic", kind: "choice", text: "What is your tie to the Masons?", help: "", fields: ["start.masonic"],
    options: [["member", "I am a Mason"], ["spouse", "My husband is a Mason"], ["widow", "My late husband was a Mason"], ["family", "My father, grandfather or son is or was a Mason"], ["none", "None of these"]] };

  function steps() {
    const st = S.st, a = S.doc._app, seq = [];
    if (S.bill) return [...S.billQs.filter((id) => S.qById[id]).map((id) => ({ id, part: "bill", q: S.qById[id] })), { id: "@sheet", part: "sheet" }];
    const q = (id, part) => S.qById[id] && seq.push({ id, part, q: S.qById[id] });
    if (!a.starterDone) {
      seq.push({ id: TIE_Q.id, part: "starter", q: TIE_Q });
      if (getPath(S.doc, "start.masonic") === "none") return [...seq, { id: "@v2", part: "closed" }];
      st.starter.filter((id) => id !== "start.masonic").forEach((id) => q(id, "starter"));
    }
    seq.push({ id: "@results", part: "results" });
    if (a.goal) { S.goalQs.forEach((id) => q(id, "goal")); seq.push({ id: "@forms", part: "forms" }); }
    return seq;
  }
  /** null: the first question not answered or passed over yet. Otherwise the one after fromId. */
  function nextStep(fromId) {
    const seq = steps();
    if (fromId === null) return seq.find((s) => s.q && !isDone(s.q)) || seq[seq.length - 1];
    const i = seq.findIndex((s) => s.id === fromId);
    if (!S.review) return seq.slice(i + 1).find((s) => s.id === "@v2" || (s.q && !isDone(s.q))) || seq.find((s) => s.q && !isDone(s.q)) || seq[seq.length - 1];
    return seq[Math.min(i + 1, seq.length - 1)] || seq[0];
  }
  function prevStep(fromId) {
    const seq = steps();
    const i = seq.findIndex((s) => s.id === fromId);
    return i > 0 ? seq[i - 1] : null;
  }

  async function goStep(s) {
    if (s.id === "@results") return scrResults();
    if (s.id === "@sheet") return Bills.ITEMS[S.bill].form ? scrBillForm(S.bill) : scrSheet(S.bill);
    if (s.id === "@forms") return scrForms(S.doc._app.goal);
    if (s.id === "@v2") return scrV2();
    return scrQuestion(s);
  }

  /** Not a Mason and no Mason in the family: V1 stops here and points to V2. */
  function scrV2() {
    frame("This version is for Masons and their families", h("div", {},
      h("p", {}, "Benefits Helper Version 2 is for everyone. It's still being built, so it can't fill in forms yet."),
      h("a", { class: "btn primary", href: "v2/" }, "See Version 2"),
      h("h2", { class: "gap" }, "Need help today?"),
      h("p", {}, "The Eldercare Locator is a free government service that finds help near you."),
      h("a", { class: "btn", href: "tel:8006771116" }, "Call 800-677-1116"),
      btn("Change my answer", () => goStep(steps()[0]), "ghost")), { back: () => goStep(steps()[0]) });
  }

  /** How to reach the Grand Lodge. Nothing here is sent anywhere: the person decides whether to call. */
  function scrLodge() {
    frame("Reach the Grand Lodge", h("div", {},
      h("p", {}, h("strong", {}, MASONS.name), h("br"), MASONS.address),
      h("a", { class: "btn primary", href: "tel:" + MASONS.phone.replace(/\D/g, "") }, "Call " + MASONS.phone),
      h("a", { class: "btn", href: MASONS.web, target: "_blank", rel: "noopener" }, "Visit their website"),
      h("p", { class: "muted small" }, "We don't share your name or answers with them.")), { back: () => scrSettings() });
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
      const given = getPath(S.doc, q.fields[0]) === undefined && Bills.suggest(q.id, S.doc);
      const cur = new Set(given || (readValue(q).map ? readValue(q) : String(readValue(q)).split(/,\s*/)));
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
        if (v === undefined && q.kind === "money") v = Bills.suggest(q.id, S.doc);
        const attrs = { id: iid, type: "text", value: v === undefined ? "" : String(v), "aria-describedby": desc, autocomplete: "off" };
        if (q.kind === "money" || q.kind === "number") Object.assign(attrs, { inputmode: "decimal", placeholder: q.kind === "money" ? "$" : "" });
        if (f === "bank.type") {
          const sel = h("select", { id: iid, "aria-describedby": desc }, [["", "Choose one"], ["checking", "Checking"], ["savings", "Savings"]]
            .map(([c, l]) => h("option", { value: c, selected: String(v || "").toLowerCase().startsWith(c || "-") }, l)));
          wrap.append(h("label", { for: iid }, labels[i]), sel);
          return [f, sel];
        }
        const inp = h("input", attrs), kind = Typing.kindOf(f, q.kind);
        if (kind) Typing.attach(inp, kind);
        wrap.append(labels[i] ? h("label", { for: iid }, labels[i]) : (q.fields.length === 1 ? h("label", { for: iid, class: "sr" }, q.text) : null), inp);
        return [f, inp];
      });
      collect = () => {
        for (const [f, inp] of ins) {
          let v = inp.value.trim();
          if (inp.dataset.kind) v = Typing.format(inp.dataset.kind, v, true);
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
          const col = Typing.kindOf(c), box = h("input", { id: iid, type: "text", value: r[c] === undefined ? "" : String(r[c]), inputmode: MONEY_COLS.has(c) ? "decimal" : null,
            on: { input: (e) => { const v = e.target.value.trim(); if (v === "") delete r[c]; else r[c] = MONEY_COLS.has(c) && !isNaN(parseFloat(v.replace(/[$,]/g, ""))) ? parseFloat(v.replace(/[$,]/g, "")) : v; } } });
          if (col) Typing.attach(box, col);
          fs.append(h("label", { for: iid }, colLabel(c)), box);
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
    wrap.append(rowsBox);
    drawRows();
    return { el: wrap, collect: () => {
      const keep = rows.filter((r) => Object.keys(r).length);
      if (q.gate) S.doc._app.gates[q.list] = gateVal;
      if (q.gate && gateVal === false) delete S.doc[q.list]; else if (keep.length) S.doc[q.list] = keep; else delete S.doc[q.list];
    } };
  }

  /** What's wrong with the answers on screen, in plain words, or nothing. Marks the box it's about. */
  function problem(q, el) {
    if (el) {
      for (const box of el.querySelectorAll("input[data-kind]")) {
        if (box.closest("[hidden]")) continue;
        box.removeAttribute("aria-invalid");
        const bad = Typing.check(box.dataset.kind, Typing.format(box.dataset.kind, box.value.trim(), true));
        if (bad) { box.setAttribute("aria-invalid", "true"); box.focus(); return bad; }
      }
    }
    const v4 = q.id === "bills.ssn4" && getPath(S.doc, "bills.ssn4"), n = q.id === "bills.people" ? getPath(S.doc, "bills.people") : undefined;
    if (v4 && !/^\d{4}$/.test(v4)) return "Type just the last 4 numbers.";
    if (q.kind === "money" && q.id.startsWith("bills.") && q.fields.some((f) => { const v = getPath(S.doc, f); return v !== undefined && !(typeof v === "number" && (v >= 0 || f === "bills.agi")); })) return "Type an amount, like 1200.";
    if (n !== undefined && !(Number.isInteger(n) && n >= 1 && n <= 20)) return "Type a number, like 2.";
    const dob = q.id === "applicant.dob" && getPath(S.doc, q.fields[0]);
    return dob && new Date(dob) > today() ? "That date is in the future. Check the year." : "";
  }
  /** When locking or leaving mid-answer: drop a half-typed date or number so it never reaches a form. */
  function dropBad(q) {
    if (q.kind === "list") { for (const r of S.doc[q.list] || []) for (const c of Object.keys(r)) { const k = Typing.kindOf(c); if (k && Typing.check(k, r[c])) delete r[c]; } return; }
    for (const f of q.fields) { const k = Typing.kindOf(f, q.kind); if (k && Typing.check(k, getPath(S.doc, f))) setPath(S.doc, f, undefined); }
  }

  /** The reminder for helpers sits above these questions, not under them. */
  const HELPING = "If you're helping someone, answer for them.", LEAD = { "start.masonic": HELPING, "start.helper": HELPING };

  async function scrQuestion(s) {
    if (!s || !s.q) return goStep(s || { id: "@results" });
    const lead = LEAD[s.q.id], q = lead ? { ...s.q, help: "" } : s.q, a = S.doc._app;
    a.pos = s.id;
    const seq = steps();
    let inPart = seq.filter((x) => x.part === s.part && x.q);
    // A program's questions are counted from the ones still open when the person chose it, so the count
    // matches the "Answer N questions" button. A question that only now applies joins the end of the count.
    if (s.part === "goal" && Array.isArray(a.ask) && a.ask.length) {
      if (!a.ask.includes(s.id)) a.ask.push(s.id);
      inPart = a.ask.map((id) => ({ id }));
    }
    const n = inPart.findIndex((x) => x.id === s.id) + 1;
    const inp = inputFor(q);
    const err = h("p", { class: "err", role: "alert" });
    const collect = () => {
      const was = getPath(S.doc, "start.masonic");
      inp.collect();
      // Changing the tie clears what the old answer set.
      if (q.id === "start.masonic" && was !== getPath(S.doc, "start.masonic") && S.doc.masonic) for (const k of ["is_member", "widow_of_member", "spouse_of_member", "family_of_member"]) delete S.doc.masonic[k];
    };
    /** On lock or leaving: keep the answer unless it's a date that can't be right. */
    const guess = S.bill && getPath(S.doc, q.fields[0]) === undefined && Bills.suggest(q.id, S.doc) !== undefined;
    const flush = () => { collect(); dropBad(q); if (guess) setPath(S.doc, q.fields[0], undefined); }; // a guess counts only once they tap Next
    const move = async (dir) => {
      if (dir > 0) { collect(); const bad = problem(q, inp.el); if (bad) { err.textContent = bad; return; } a.seen[q.id] = true; } else flush();
      save();
      await refresh();
      if (dir === "stop" && getPath(S.doc, "start.masonic") === "none" && !a.starterDone) return scrV2();
      if (dir === "stop") return unsaved() ? scrKeep(() => scrHome(S.key ? "Saved. You can pick up here any time." : ""), () => scrQuestion(s)) : scrHome(S.key ? "Saved. You can pick up here any time." : "");
      const t = dir > 0 ? nextStep(s.id) : prevStep(s.id);
      if (!t && S.bill) return scrBill(S.bill);
      if (!t || (dir < 0 && t.id === "@results")) return S.st && dir < 0 && s.part === "starter" && !S.key ? leaveStart() : scrHome();
      goStep(t);
    };
    const speak = h("button", { type: "button", class: "link", on: { click: () => say([lead, q.text, q.help, ...(q.options || []).map((o) => o[1])].filter(Boolean).join(". ")) } }, svg(SPEAK), "Read aloud");
    const g = s.part === "goal" && goalRes();
    frame(q.text, h("form", { class: "q", on: { input: () => { err.textContent = ""; inp.el.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid")); }, submit: (e) => { e.preventDefault(); move(1); } } },
      q.help ? h("p", { class: "help", id: "q-" + q.id.replace(/\W/g, "_") + "-help" }, q.help) : null,
      inp.el.querySelector('input[data-kind="date"],input[data-kind="month"]') && q.kind !== "list" ? h("p", { class: "muted small tip" }, "Just type the numbers. The slashes fill in by themselves.") : null,
      inp.el, err,
      h("div", { class: "actions" }, h("button", { class: "btn primary", type: "submit" }, "Next"), btn("Save and stop", () => move("stop"), "ghost"))),
    { back: () => move(-1), right: speak, step: (g ? plain(g).title + ", question " : S.bill ? Bills.ITEMS[S.bill].title + ", question " : "Question ") + (S.bill && (Bills.ITEMS[S.bill].form || {}).grows ? n : `${n} of ${inPart.length}`), lead, flush });
  }
  async function leaveStart() {
    if (Object.keys(recordOnly()).length && !(await confirmBox("Go back to the start? Your answers so far won't be saved."))) return goStep(steps()[0]);
    lock();
  }

  // ------------------------------------------------------------------ results
  const ORDER = ["ss_appeal", "gl_relief", "msp", "copes", "cfc", "ss_retirement", "medicare_b", "hwd", "ssi", "dda_eligibility", "ssdi", "dac", "ss_survivor", "apple_health_abd", "magi_adult", "basic_food"];
  function ranked() {
    const a = S.doc._app;
    const w = (r) => r.key === "consent" ? 9 : r.key === "legal" ? 8 : r.status === "action" ? 0 : r.key === "gl_relief" ? 1 : r.status === "likely" ? (r.forms.length ? 2 : 3) : r.status === "maybe" ? (r.forms.length ? 4 : 5) : 6;
    const o = (r) => { const i = ORDER.indexOf(r.key); return i < 0 ? 99 : i; };
    return S.st.results.filter((r) => !a.have[r.key] && !a.turnedIn[r.key]).sort((x, y) => w(x) - w(y) || o(x) - o(y));
  }
  const fits = (r) => ({ likely: "Likely fits.", maybe: "Worth checking.", action: "Do this first." }[r.status] || "");

  async function scrResults() {
    S.review = false; S.bill = null;
    await withEngine("Help that may fit", async () => {
      await refresh();
      const list = ranked(), top = list.slice(0, 3), rest = list.slice(3), used = S.st.results.filter((r) => !list.includes(r));
      const body = h("div", {});
      if (!list.length) body.append(h("p", {}, "Nothing new has come up. If your income, health or home changes, answer the questions again."));
      top.forEach((r, i) => {
        const p = plain(r), urgent = r.status === "action" || r.key === "gl_relief";
        if (i === 0) body.append(h("section", { class: "lamp" }, h("h2", {}, p.title), h("p", {}, urgent ? "Do this first. " + (r.key === "gl_relief" ? "You told us something is urgent." : p.what) : fits(r) + " " + p.what), btn("Choose this", () => scrProgram(r.key), "primary", { "aria-label": "Choose " + p.title })));
        else body.append(row(p.title, fits(r) + " " + p.what, () => scrProgram(r.key)));
      });
      if (rest.length) body.append(h("details", { class: "more", on: { toggle: (e) => { e.target.querySelector("summary").textContent = e.target.open ? "Show fewer" : `See ${rest.length} more`; } } }, h("summary", {}, `See ${rest.length} more`), rest.map((r) => row(plain(r).title, [r.key === "legal" ? "" : fits(r), plain(r).what].join(" ").trim(), () => scrProgram(r.key)))));
      if (used.length) body.append(h("details", { class: "more" }, h("summary", {}, `Already have or turned in (${used.length})`), used.map((r) => row(plain(r).title, S.doc._app.have[r.key] ? "You get this now" : "Turned in", () => scrProgram(r.key)))));
      body.append(h("p", { class: "muted small" }, "These are good guesses, not decisions. The agency decides."));
      frame(top.length > 1 ? `Start with ${top.length === 3 ? "one of these three" : "one of these"}` : "Help that may fit", body, { back: () => scrHome(), backLabel: "Home", hero: h("p", {}, "Pick one. We'll ask only what it needs.") });
    });
  }

  /** Phone numbers in the forms tool's text become links that call. */
  function withPhones(text) {
    return String(text).split(/((?:1-)?\d{3}-\d{3}-\d{4})/).map((t, i) => i % 2 ? h("a", { href: "tel:" + t.replace(/\D/g, "") }, t) : t);
  }

  async function scrProgram(key, from) {
    await refresh();
    const r = S.st.results.find((x) => x.key === key), a = S.doc._app;
    if (!r) return scrResults();
    const p = plain(r), hasForms = r.forms.length > 0, ids = hasForms ? await Engine.call("program", JSON.stringify(recordOnly()), key) : [];
    const n = ids.map((id) => S.qById[id]).filter((q) => q && !isDone(q)).length;
    const files = r.forms.map((c) => formTitle(c + ".pdf").title);
    const start = () => {
      const go = async () => { a.goal = key; a.ask = ids.filter((id) => S.qById[id] && !isDone(S.qById[id])); save(); await refresh(); const s = nextStep(null); s.q ? goStep(s) : scrForms(key); };
      unsaved() && !S.declined ? scrKeep(go, () => scrProgram(key, from)) : go();
    };
    const body = h("div", {}, h("h2", {}, "Why it may fit"), h("p", {}, r.reason));
    if (hasForms) {
      body.append(h("h2", {}, "What we'll fill in"), h("ul", { class: "tight" }, files.map((t) => h("li", {}, t))),
        btn(n ? `Answer ${n} question${n > 1 ? "s" : ""}` : "Fill in my form", start, "primary"));
    } else {
      body.append(h("h2", {}, "How to apply"), h("p", {}, withPhones(r.action)), r.contact ? h("p", { class: "contact" }, withPhones(r.contact)) : null,
        btn(a.turnedIn[key] ? "I haven't done this yet" : "I've done this", () => { if (a.turnedIn[key]) delete a.turnedIn[key]; else a.turnedIn[key] = new Date().toISOString(); if (a.goal === key) a.goal = null; save(); scrResults(); }, "primary"));
    }
    body.append(h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!a.have[key], on: { change: (e) => { if (e.target.checked) a.have[key] = { since: "" }; else delete a.have[key]; save(); } } }), " I already get this"));
    if (hasForms) body.append(h("details", { class: "more" }, h("summary", {}, "Other ways to apply"), h("p", {}, withPhones(r.action)), r.contact ? h("p", {}, withPhones(r.contact)) : null));
    frame(p.title, body, { back: from || (() => scrResults()), hero: h("p", {}, p.what) });
  }

  // ------------------------------------------------------------------ forms
  const SUMMARY = "00_Start_Here.pdf";
  function formTitle(name) {
    const code = name.replace(/(_SAMPLE)?\.pdf$/, "");
    if (name === SUMMARY) return { code: "", title: "Summary to keep" };
    const f = S.cat.forms[code] || S.cat.generated[code] || {};
    return { code, title: f.title || code, submit: f.submit, signers: f.signers, agency: f.agency };
  }

  async function makeForms(key) {
    const a = S.doc._app, res = await Engine.call("fill", JSON.stringify({ ...recordOnly(), _app: { gates: a.gates, seen: a.seen } }), a.sample, key);
    for (const f of a.forms.filter((x) => x.goal === key)) await dropBlob(f.blob);
    const list = [];
    for (const f of res.files) list.push(await putBlob(new Uint8Array(f.bytes), { name: f.name, kind: "form", goal: key }));
    list.sort((x, y) => (x.name === SUMMARY) - (y.name === SUMMARY) || x.name.localeCompare(y.name));
    a.forms = [...a.forms.filter((x) => x.goal !== key), ...list];
    a.formsMade = new Date().toISOString(); a.madeFrom = a.madeFrom || {}; a.madeFrom[key] = JSON.stringify(recordOnly()).length;
    a.skipped = res.skipped;
    await saveNow();
  }

  async function scrForms(key) {
    if (!key) return scrAllForms();
    await withEngine("Your form", async () => {
      await refresh();
      const a = S.doc._app, r = S.st.results.find((x) => x.key === key);
      if (r && !goalForms(key).length) {
        frame("Filling in your form", h("div", {}, progressBlock(true)));
        try { await makeForms(key); } catch (e) {
          return frame("The form couldn't be made", h("div", {}, h("p", {}, "Your answers are fine. Try again, and if it still doesn't work, tell " + HELPER.name + "."), h("p", { class: "muted small" }, String(e.message).slice(-200)), btn("Try again", () => scrForms(key), "primary")), { back: () => scrHome(), backLabel: "Home" });
        }
      }
      const list = goalForms(key), main1 = list.filter((f) => f.name !== SUMMARY), sum = list.find((f) => f.name === SUMMARY), many = main1.length > 1;
      const signed = main1.map((f) => formTitle(f.name)).filter((t) => t.signers);
      const li = (n, t, ...kids) => h("li", {}, h("span", { class: "num", "aria-hidden": "true" }, String(n)), h("div", {}, h("strong", {}, t), kids));
      const body = h("div", {}, h("ol", { class: "todo" },
        li(1, "Read it over", h("p", {}, "We left a box blank if you skipped the question or weren't sure. Fill those in by hand."), main1.map((f) => h("div", { class: "file" }, many ? h("p", {}, formTitle(f.name).title) : null, h("div", { class: "row" }, btn("Open", () => openBlob(f), "primary", { "aria-label": "Open " + formTitle(f.name).title }), btn("Print or share", () => saveBlob(f), "", { "aria-label": "Print or share " + formTitle(f.name).title }))))),
        signed.length ? li(2, "Sign it", h("p", {}, "We left every signature and date blank."), signed.map((t) => h("p", { class: "sub" }, many ? t.title + ": " : "Who signs: ", t.signers))) : null,
        li(signed.length ? 3 : 2, "Turn it in", main1.map((f) => formTitle(f.name)).filter((t) => t.submit).map((t) => h("p", { class: "sub" }, many ? h("strong", {}, t.title + ": ") : null, withPhones(t.submit))))),
      btn("I've turned it in", () => { a.turnedIn[key] = new Date().toISOString(); if (a.goal === key) a.goal = null; save(); scrHome("Well done. That one is turned in."); }, "primary"),
      btn("Update it with my latest answers", async () => { for (const f of goalForms(key)) await dropBlob(f.blob); a.forms = a.forms.filter((f) => f.goal !== key); scrForms(key); }, "ghost"),
      sum ? btn("Open a summary to keep", () => openBlob(sum), "ghost") : null,
      (a.skipped || []).length ? h("details", { class: "more" }, h("summary", {}, "Forms not made"), h("ul", {}, a.skipped.map((s) => h("li", {}, s)))) : null);
      frame(many ? "Your forms are filled in" : "Your form is filled in", body, { back: () => scrHome(), backLabel: "Home", hero: h("p", {}, r ? plain(r).title : (PLAIN[key] || ["Your form"])[0]) });
    });
  }

  const billOf = (k) => (k && k.startsWith("bill_") ? Bills.ITEMS[k.slice(5)] : null);
  async function scrAllForms() {
    await withEngine("My forms", async () => {
      await refresh();
      const a = S.doc._app, keys = [...new Set(a.forms.map((f) => f.goal))], body = h("div", {});
      if (!keys.length) body.append(h("p", {}, "No forms yet. Pick a program and we'll fill in the form for you."), btn("See my matches", () => scrResults(), "primary"));
      for (const k of keys) {
        const n = goalForms(k).filter((f) => f.name !== SUMMARY).length;
        body.append(row(k ? (billOf(k) ? billOf(k).title : (PLAIN[k] || [k])[0]) : "Forms from before", `${n} form${n === 1 ? "" : "s"}, ${a.turnedIn[k] ? "turned in" : "ready to sign"}`, () => billOf(k) ? scrBillForm(k.slice(5)) : scrForms(k)));
      }
      frame("My forms", body, { back: () => scrHome(), backLabel: "Home" });
    });
  }

  // ------------------------------------------------------------------ everyday bills
  const billFacts = () => Bills.facts(S.doc, S.st.screen.age);
  const FIT = { open: "Open to everyone.", likely: "Likely fits.", maybe: "Worth checking.", over: "Your income may be too high." };
  function setBillQs() { const f = billFacts(); S.billQs = Bills.ITEMS[S.bill].sheet.ask(f, S.doc); }
  const ext = (label, url, cls) => h("a", { class: "btn " + (cls || ""), href: url, target: "_blank", rel: "noopener" }, label);
  const tel = (label, num, cls) => h("a", { class: "btn " + (cls || ""), href: "tel:" + num.replace(/\D/g, "") }, label);
  const checkedLine = () => h("p", { class: "muted small" }, `Checked ${Bills.CHECKED}. Amounts change, and each program makes its own decision.`);

  async function scrBills() {
    S.bill = null; S.review = false;
    await withEngine("Help with everyday bills", async () => {
      await refresh();
      const body = h("div", {}, Bills.GROUPS.map(([id, title, sub]) => row(title, sub, () => scrBillGroup(id))),
        h("p", { class: "note" }, "Need something else, like rent or a ride? Call ", h("a", { href: "tel:211" }, "211"), ". It's free, and they know what's near you."));
      frame("Help with everyday bills", body, { back: () => scrHome(), backLabel: "Home", hero: h("p", {}, "We'll use the answers you already gave us.") });
    });
  }

  async function scrBillGroup(id) {
    S.bill = null; await refresh();
    const a = S.doc._app, f = billFacts(), [, title, , keys] = Bills.GROUPS.find((g) => g[0] === id), body = h("div", {});
    for (const k of keys) {
      const r = S.st.results.find((x) => x.key === k);
      if (r) body.append(row(plain(r).title, a.have[k] ? "You get this now." : a.turnedIn[k] ? "Turned in." : fits(r) + " " + plain(r).what, () => scrProgram(k, () => scrBillGroup(id))));
    }
    for (const k of Bills.list(id, f)) {
      const b = Bills.ITEMS[k];
      body.append(row(b.title, a.have["bill_" + k] ? "You get this now." : a.turnedIn["bill_" + k] ? "Applied." : FIT[b.status(f)[0]] + " " + b.line, () => scrBill(k)));
    }
    frame(title, body, { back: () => scrBills() });
  }

  async function scrBill(key) {
    S.bill = null; await refresh();
    const b = Bills.ITEMS[key], a = S.doc._app, f = billFacts(), id = "bill_" + key, [st, why] = b.status(f), body = h("div", {});
    body.append(h("h2", {}, st === "over" ? "Why it may not fit" : st === "open" ? "Who it's for" : "Why it may fit"), h("p", {}, why || "Your answers suggest this one isn't for you."));
    if (b.sheet && f.minor && !b.sheet.anyAge) {
      body.append(h("p", { class: "note" }, "An adult in the home applies for this one. Start a file for that person and we'll get their answers ready."));
    } else if (b.sheet) {
      const ids = b.sheet.ask(f, S.doc), n = ids.map((x) => S.qById[x]).filter((q) => q && !isDone(q)).length;
      const go = async () => { S.bill = key; await refresh(); goStep(nextStep(null)); };
      const more = b.form && b.form.more ? b.form.more(S.doc) : 0;
      body.append(btn(n ? `Answer ${more ? "about " : ""}${n + more} question${n + more > 1 ? "s" : ""}` : b.form ? (b.form.docs.length > 1 ? "Fill in my forms" : "Fill in my form") : "Get my answers ready", () => unsaved() && !S.declined ? scrKeep(go, () => scrBill(key)) : go(), "primary"),
        h("p", { class: "muted" }, b.form ? (b.form.docs.length > 1 ? "We fill in the official forms. You sign." : "We fill in the official form. You sign it.") : "We put your answers in one place, so you can copy them into the application."));
    } else {
      const i = b.info;
      body.append(...[h("h2", {}, "What to do"), ...i.do.map((t) => h("p", {}, t)), i.call && key !== "heating" ? tel(...i.call, "primary") : null, i.web ? ext(...i.web, i.call && key !== "heating" ? "" : "primary") : null, i.call && key === "heating" ? tel(...i.call) : null].filter(Boolean));
    }
    body.append(h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!a.have[id], on: { change: (e) => { if (e.target.checked) a.have[id] = { since: "" }; else delete a.have[id]; save(); } } }), " I already get this"), checkedLine());
    frame(b.title, body, { back: () => scrBillGroup(b.group), hero: h("p", {}, b.line) });
  }

  /** The answers one application asks for, in its order, each ready to copy. */
  async function scrSheet(key) {
    S.bill = null; await refresh();
    const b = Bills.ITEMS[key], s = b.sheet, a = S.doc._app, f = billFacts(), id = "bill_" + key;
    const back = { back: () => b.form ? scrBillForm(key) : scrBill(key) };
    if (key === "utility" && f.utility !== "pse") {
      const scl = f.utility === "scl", none = f.utility === "none";
      return frame(none ? "No bill in your name" : "Ask your utility", h("div", {},
        none ? h("p", {}, "The discount goes to the person named on the bill. If your landlord pays, ask them about it. You can still ask about help paying for heat.")
          : scl ? h("p", {}, "Seattle City Light takes 60% off the electric bill for people under its income limit. You apply on its website.")
            : h("p", {}, "Call the number on your bill and ask: “Do you have a discount for people with low incomes, seniors or people with disabilities?”"),
        scl ? ext("Open Seattle City Light's page", "https://seattle.gov/city-light/paymentassistance", "primary") : btn("Help paying for heat", () => scrBill("heating"), "primary"),
        btn("Change my utility", () => { delete a.seen["bills.utility"]; setPath(S.doc, "bills.utility", undefined); S.bill = key; refresh().then(() => goStep(nextStep(null))); }, "ghost")), back);
    }
    const rows = s.rows(S.doc, f).map(([l, v, q]) => [l, v === undefined || v === null ? "" : String(v), q]).filter((r) => r[1] || (r[2] && S.qById[r[2]] && !(r[2] === "contact.email" && a.seen[r[2]])));
    const miss = rows.filter((r) => !r[1]).length, web = typeof s.web === "function" ? s.web(f) : s.web;
    const fix = (q) => { S.bill = key; refresh().then(() => { if (!S.billQs.includes(q)) S.billQs.push(q); scrQuestion({ id: q, part: "bill", q: S.qById[q] }); }); };
    const line = ([l, v, q]) => {
      const pick = q && ["choice", "yesno"].includes((S.qById[q] || {}).kind), c = v && pick ? null : v ? btn("Copy", async () => { if (await copyText(v)) { c.textContent = "Copied"; announce(l + " copied"); setTimeout(() => { c.textContent = "Copy"; }, 2000); } }, "mini", { "aria-label": "Copy " + l }) : btn("Add", () => fix(q), "mini", { "aria-label": "Add " + l });
      return h("li", {}, h("span", {}, h("span", { class: "sub" }, l), v ? h("strong", {}, v) : h("span", {}, "Not answered")), c);
    };
    const li = (n, t, ...kids) => h("li", {}, h("span", { class: "num", "aria-hidden": "true" }, String(n)), h("div", {}, h("strong", {}, t), kids));
    const body = h("div", {}, h("ol", { class: "todo" },
      li(1, "Get ready", h("p", {}, s.before)),
      li(2, "Open the application", ext(...web, "primary"), s.web2 ? ext(...s.web2) : null, s.call ? h("p", { class: "sub" }, "Need help? ", withPhones("Call " + s.call[1])) : null),
      li(3, "Copy in your answers", h("p", { class: "sub" }, "Switch back here for each one."))),
    h("ul", { class: "sheetlist" }, rows.map(line)),
    h("p", { class: "note" }, s.after),
    btn(a.turnedIn[id] ? "I haven't applied yet" : "I've applied", () => { if (a.turnedIn[id]) delete a.turnedIn[id]; else a.turnedIn[id] = new Date().toISOString(); save(); scrBillGroup(b.group); }, "primary"),
    inFrame() ? null : btn("Print my answers", () => printThis(h("div", {}, h("h2", {}, b.title), h("table", {}, rows.map(([l, v]) => h("tr", {}, h("td", {}, l), h("td", {}, v || "________")))))), "ghost"),
    checkedLine());
    frame(miss ? `Almost ready: ${miss} left` : "Your answers are ready", body, { ...back, hero: h("p", {}, `${b.title}, for ${s.where}`) });
  }
  /** One official form, filled in fresh from the latest answers, and what's left for the person to do. */
  async function scrBillForm(key) {
    S.bill = null; await refresh();
    const b = Bills.ITEMS[key], F = b.form, a = S.doc._app, f = billFacts(), id = "bill_" + key;
    await withEngine("Your form", async () => {
      frame("Filling in your form", h("div", {}, progressBlock(true)));
      let files;
      try {
        const made = [];
        for (const doc of F.docs) made.push([doc, await Engine.call("billForm", JSON.stringify(doc.values(S.doc, f)), doc.code)]);
        for (const x of goalForms(id)) await dropBlob(x.blob);
        files = []; for (const [doc, r] of made) files.push([doc.title, await putBlob(new Uint8Array(r.bytes), { name: doc.file, kind: "form", goal: id })]);
        a.forms = [...a.forms.filter((x) => x.goal !== id), ...files.map((x) => x[1])]; await saveNow();
      } catch (e) {
        return frame("The form couldn't be made", h("div", {}, h("p", {}, "Your answers are fine. Try again, and if it still doesn't work, tell " + HELPER.name + "."), h("p", { class: "muted small" }, String(e.message).slice(-200)), btn("Try again", () => scrBillForm(key), "primary")), { back: () => scrBill(key) });
      }
      const miss = b.sheet.rows(S.doc, f).filter(([, v, q]) => q && S.qById[q] && (v === undefined || v === null || v === "") && !(q === "contact.email" && a.seen[q]));
      const add = (q) => { S.bill = key; refresh().then(() => { if (!S.billQs.includes(q)) S.billQs.push(q); scrQuestion({ id: q, part: "bill", q: S.qById[q] }); }); };
      const li = (n, t, ...kids) => h("li", {}, h("span", { class: "num", "aria-hidden": "true" }, String(n)), h("div", {}, h("strong", {}, t), kids));
      const many = files.length > 1, note = F.note ? F.note(S.doc, f) : "", left = F.left(S.doc, f), online = !b.sheet.onlineIf || b.sheet.onlineIf(f); let n = 0;
      const body = h("div", {}, h("ol", { class: "todo" },
        li(++n, "Read it over", note ? h("p", {}, note) : null, files.map(([t, file]) => h("div", { class: "file" }, many ? h("p", {}, t) : null, h("div", { class: "row" }, btn("Open", () => openBlob(file), "primary", { "aria-label": "Open the " + t.toLowerCase() }), btn("Print or share", () => saveBlob(file), "", { "aria-label": "Print or share the " + t.toLowerCase() }))))),
        miss.length || left.length ? li(++n, "Finish what's blank", miss.map(([l, , q]) => h("div", { class: "blank" }, h("span", {}, l), btn("Add", () => add(q), "mini", { "aria-label": "Add " + l }))), left.map(([t, link]) => [h("p", {}, t), link ? ext(...link) : null])) : null,
        li(++n, "Sign it", h("p", {}, F.sign)),
        li(++n, "Turn it in", h("p", {}, F.turnin), F.web ? ext(...F.web) : null)),
      btn(a.turnedIn[id] ? "I haven't turned it in yet" : "I've turned it in", () => { if (a.turnedIn[id]) delete a.turnedIn[id]; else a.turnedIn[id] = new Date().toISOString(); save(); scrBillGroup(b.group); }, "primary"),
      online ? btn("Apply online instead", () => scrSheet(key), "ghost") : null,
      checkedLine());
      frame(many ? "Your forms are filled in" : "Your form is filled in", body, { back: () => scrBill(key), hero: h("p", {}, b.title) });
    });
  }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* older phones and previews */ }
    const x = h("textarea", { style: "position:fixed;top:0;opacity:0" }); x.value = t; document.body.append(x); x.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* no */ }
    x.remove(); if (!ok) announce("Couldn't copy. Press and hold the answer to copy it."); return ok;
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
      const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
      return { bytes: new Uint8Array(await blob.arrayBuffer()), type: "image/jpeg", w: c.width, hgt: c.height };
    } catch (e) { return { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type }; }
  }

  const PAPER_KINDS = ["Social Security letter", "Medicare card", "Apple Health (ProviderOne) card", "Driver's license or state ID", "Bank statement", "Medical record or doctor's letter", "Bill or notice", "Other paper"];

  /** Pictures as one PDF, a page each. Made on the phone. */
  function picturesToPdf(pages) {
    const enc = new TextEncoder(), parts = [], at = []; let len = 0;
    const put = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, head, data) => { at[n] = len; put(`${n} 0 obj\n${head}\n`); if (data) { put("stream\n"); put(data); put("\nendstream\n"); } put("endobj\n"); };
    put("%PDF-1.4\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => 3 + i * 3 + " 0 R").join(" ")}] >>`);
    pages.forEach((p, i) => {
      const n = 3 + i * 3, wide = p.w > p.h, W = wide ? 792 : 612, H = wide ? 612 : 792, k = Math.min((W - 36) / p.w, (H - 36) / p.h), w = p.w * k, hh = p.h * k;
      const draw = enc.encode(`q ${w.toFixed(2)} 0 0 ${hh.toFixed(2)} ${((W - w) / 2).toFixed(2)} ${((H - hh) / 2).toFixed(2)} cm /P Do Q`);
      obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
      obj(n + 1, `<< /Length ${draw.length} >>`, draw);
      obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>`, p.bytes);
    });
    const start = len, n = 3 + pages.length * 3;
    put(`xref\n0 ${n}\n0000000000 65535 f \n` + at.slice(1).map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    const out = new Uint8Array(len); let i = 0; for (const b of parts) { out.set(b, i); i += b.length; }
    return out;
  }
  const isPdf = (b) => b[0] === 37 && b[1] === 80 && b[2] === 68 && b[3] === 70;
  async function keepPaper(label, bytes) {
    S.doc._app.papers.push(await putBlob(bytes, { name: `${label.replace(/\W+/g, "-").replace(/^-|-$/g, "")}-${ymd(new Date())}.pdf`, label, type: "application/pdf", kind: "paper" }));
    await saveNow();
  }
  /** A file button that looks like the others. capture: go straight to the camera. */
  function fileButton(id, label, cls, onfiles, capture) {
    const inp = h("input", { type: "file", id, class: "sr filepick", accept: capture ? "image/*" : "image/*,application/pdf", capture: capture ? "environment" : null, on: { change: (e) => { const f = [...e.target.files]; e.target.value = ""; if (f.length) onfiles(f); } } });
    if (!capture) inp.multiple = true;
    return [inp, h("label", { for: id, class: "btn " + cls }, label)];
  }

  function scrPapers(note) {
    const body = h("div", {}), list = S.doc._app.papers;
    if (typeof note === "string") body.append(h("p", { class: "note", role: "status" }, note));
    body.append(btn("Add a paper", () => scrAddPaper(), "primary"));
    if (!list.length) body.append(h("p", {}, "No papers yet. Keep letters, cards and signed forms here, so they're handy when an agency asks for proof."));
    for (const p of list) {
      body.append(h("section", { class: "card" }, h("h2", {}, p.label), h("p", { class: "muted" }, "Added " + nice(new Date(p.added))),
        h("div", { class: "row" }, btn("Open", () => openBlob(p), "", { "aria-label": "Open " + p.label }), btn("Print or share", () => saveBlob(p), "", { "aria-label": "Print or share " + p.label })),
        btn("Delete", async () => {
          if (!(await confirmBox(`Delete this paper (${p.label})? This can't be undone.`))) return;
          await dropBlob(p.blob); S.doc._app.papers = list.filter((x) => x !== p); await saveNow(); scrPapers("Deleted.");
        }, "ghost", { "aria-label": "Delete " + p.label })));
    }
    frame("My papers", body, { back: () => scrHome(), backLabel: "Home" });
  }

  // ------------------------------------------------------------------ reading a paper: we show what we saw, and use it only when they say it's right
  const YOURS = "This stays on your phone.";
  function scrReading(label, pages) {
    let on = true;
    const stop = () => { on = false; }, body = h("div", {},
      h("div", { class: "pages" }, picOf(pages[0], "Your picture")),
      h("div", { class: "busybar", "aria-hidden": "true" }, h("i", {})),
      h("p", { role: "status" }, "This can take up to a minute. " + YOURS),
      btn("Skip and just save the paper", () => { stop(); savePaper(label, pages); }, "ghost"));
    frame("Reading your paper", body, { back: () => { stop(); scrAddPaper(label, pages); } });
    const here = () => on && body.isConnected && S.doc;
    Scan.look(label, pages.map((p) => p.bytes), () => !here()).then((r) => { if (here()) scrFound(r, pages, label); }, () => { if (here()) scrFound({ kind: label, facts: {} }, pages, label); });
  }
  const picOf = (p, alt) => { const u = URL.createObjectURL(new Blob([p.bytes], { type: "image/jpeg" })); return h("figure", {}, h("img", { src: u, alt, on: { load: () => URL.revokeObjectURL(u) } })); };
  async function savePaper(label, pages, filled) {
    await keepPaper(label, picturesToPdf(pages));
    scrPapers(`${filled ? `Done. ${filled} ${filled === 1 ? "answer" : "answers"} filled in, and your paper is saved.` : "Saved as a PDF."} ${S.key ? "It's locked in your file." : "Save your answers to keep it."}`);
  }
  const moneyText = (n) => "$" + (+n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const plainName = (s) => String(s || "").toLowerCase().replace(/[^a-z ]/g, "").trim();

  /** What each fact fills in. now() is the answer already there; use() returns how many answers changed. */
  function factFields(facts) {
    const d = S.doc, first = getPath(d, "applicant.first"), out = [];
    const mine = (re) => { const rows = (d.income || []).filter((r) => re.test(String(r.type || ""))); return rows.find((r) => first && plainName(r.who).includes(plainName(first))) || (rows.length === 1 && !rows[0].who ? rows[0] : null); };
    const pay = (key, label, type, re) => { const old = mine(re); out.push({ key, label, help: "Before anything is taken out.", value: (+facts[key].value).toFixed(2), kind: "money", now: old && +old.monthly_gross ? moneyText(old.monthly_gross) : "",
      same: (v) => old && +old.monthly_gross === v, use: (v) => { if (old) old.monthly_gross = v; else (d.income = d.income || []).push({ type, ...(first ? { who: first } : {}), monthly_gross: v }); d._app.gates.income = true; } }); };
    const set = (path) => (v) => setPath(d, path, v), is = (path) => (v) => getPath(d, path) === v;
    if (facts.name && !first) { const w = facts.name.value.split(" ").filter((x) => !/^(jr|sr|ii|iii|iv)$/i.test(x)); out.push({ key: "name", label: "First name", value: w[0], same: () => false, use: set("applicant.first") }, { key: "name", label: "Last name", value: w[w.length - 1], same: () => false, use: set("applicant.last") }); }
    if (facts.mbi) out.push({ key: "mbi", label: "Medicare number", value: facts.mbi.value, kind: "mbi", compare: true, now: getPath(d, "medicare.number") || "", same: (v) => String(getPath(d, "medicare.number") || "").replace(/[^A-Z0-9]/gi, "").toUpperCase() === String(v).replace(/[^A-Z0-9]/gi, "").toUpperCase(), use: set("medicare.number") });
    if (facts.parts) { const was = getPath(d, "start.medicare"), names = { ab: "Part A and Part B", a: "Part A only" }; out.push({ key: "parts", label: "Medicare you have", value: "ab", options: names, now: { ...names, none: "No Medicare", unsure: "Not sure" }[was] || "", same: is("start.medicare"), use: (v) => { setPath(d, "start.medicare", v); setPath(d, "medicare.has_part_a", true); setPath(d, "medicare.has_part_b", v === "ab"); } }); }
    if (facts.gross) pay("gross", "Social Security each month", "Social Security", /social security(?! income)|ssdi/i);
    if (facts.ssi) pay("ssi", "SSI each month", "SSI", /\bssi\b|supplemental security/i);
    if (facts.utility) { const names = { pse: "Puget Sound Energy", scl: "Seattle City Light" }; out.push({ key: "utility", label: "Power company", value: facts.utility.value, options: names, now: { ...names, other: "Another company", none: "No bill in your name" }[getPath(d, "bills.utility")] || "", same: is("bills.utility"), use: set("bills.utility") }); }
    if (facts.account) out.push({ key: "account", label: "Account number", value: facts.account.value, kind: "digits", now: getPath(d, "bills.account") || "", same: is("bills.account"), use: set("bills.account") });
    return out;
  }

  function scrFound(r, pages, label) {
    const kind = r.kind, facts = r.facts, fields = factFields(facts), back = { back: () => scrAddPaper(kind, pages) };
    if (!fields.length) return frame("We couldn't read it", h("div", {},
      h("p", {}, "Nothing was filled in. A clearer picture may work."),
      h("ul", { class: "plain" }, ["Lay the paper flat, in bright light.", "Hold the phone straight above it.", "Fill the screen with the paper, and hold still."].map((t) => h("li", {}, t))),
      btn("Take it again", () => scrAddPaper(kind), "primary"), btn("Just save this one", () => savePaper(label, pages), "")), back);
    const body = h("div", {}), first = getPath(S.doc, "applicant.first"), last = getPath(S.doc, "applicant.last");
    if (facts.name && first) { const on = plainName(facts.name.value).split(" "), ok = [first, last].filter(Boolean).every((n) => plainName(n).split(" ").every((w) => on.includes(w)));
      if (!ok) body.append(h("p", { class: "note warn" }, h("strong", {}, "Check the name. "), `This paper says ${facts.name.value}. This file is for ${[first, last].filter(Boolean).join(" ")}.`)); }
    else if (kind !== "Medicare card" && first && r.saw && ![first, last].filter(Boolean).every(r.saw)) body.append(h("p", { class: "note warn" }, h("strong", {}, "Check the name. "), `We didn't see ${[first, last].filter(Boolean).join(" ")} on this paper. Make sure it's the right person's.`));
    if (kind !== label) body.append(h("p", { class: "note" }, `This looks like a ${kind === "Bill or notice" ? "bill" : kind}, so we'll save it as one.`));
    body.append(h("div", { class: "pages small" }, picOf(pages[0], "Your picture")));
    const boxes = fields.map((f, i) => {
      const id = "found" + i, unsure = !!facts[f.key].unsure, strip = f.options ? null : facts[f.key].strip, err = h("p", { class: "err", id: id + "e", role: "alert" });
      const box = f.options ? h("select", { id }, [...Object.entries(f.options), ["", "Don't use this"]].map(([v, t]) => h("option", { value: v, selected: v === f.value }, t)))
        : h("input", { id, type: "text", value: f.value, autocomplete: "off", autocapitalize: f.kind === "mbi" ? "characters" : null, spellcheck: "false", inputmode: f.kind === "money" ? "decimal" : f.kind === "digits" ? "numeric" : null, "aria-describedby": `${id}h ${id}e`, on: { input: () => { err.textContent = ""; box.removeAttribute("aria-invalid"); } } });
      const tips = [f.help, unsure ? "Hard to read. Check each one against your paper." : f.compare ? "Check each letter and number." : "", f.now && !f.same(f.kind === "money" ? parseFloat(f.value) : f.value) ? `You told us ${f.now} before. This will replace it.` : ""].filter(Boolean);
      if (f.options && tips.length) box.setAttribute("aria-describedby", id + "h");
      body.append(h("div", { class: "found" + (unsure ? " look" : "") }, h("label", { for: id }, f.label), strip ? h("img", { class: "strip", src: strip, alt: "The same spot on your paper" }) : null, box, h("div", { id: id + "h" }, tips.map((t) => h("p", { class: "tip" }, t))), err));
      return { f, box, err };
    });
    body.append(btn("Yes, that's right", async () => {
      const good = []; let bad = null;
      for (const { f, box, err } of boxes) {
        let v = box.value.trim(), msg = ""; err.textContent = "";
        if (!v) continue; // left empty: not used
        if (f.kind === "mbi") { if (Scan.goodMbi(v)) { v = v.toUpperCase().replace(/[^A-Z0-9]/g, ""); v = `${v.slice(0, 4)}-${v.slice(4, 7)}-${v.slice(7)}`; } else msg = "A Medicare number has 11 letters and numbers, like 1EG4-TE5-MK72. Check it, or leave it blank."; }
        else if (f.kind === "money") { const n = parseFloat(v.replace(/[$,\s]/g, "")); if (isFinite(n) && n > 0 && /^\$?[\d,\s]+(\.\d{1,2})?$/.test(v)) v = n; else msg = "Type an amount, like 1,234.50, or leave it blank."; }
        else if (f.kind === "digits" && v.replace(/\D/g, "").length < 6) msg = "That looks too short. Check it, or leave it blank.";
        if (msg) { err.textContent = msg; box.setAttribute("aria-invalid", "true"); bad = bad || box; } else good.push([f, v]);
      }
      if (bad) return bad.focus();
      let n = 0; for (const [f, v] of good) if (!f.same(v)) { f.use(v); n++; }
      await savePaper(kind, pages, n);
    }, "primary"), btn("Just save the paper", () => savePaper(kind, pages), "ghost"), h("p", { class: "muted small" }, "Leave a box blank if you don't want to use it. " + YOURS));
    frame("Is this right?", body, back);
  }
  function scrAddPaper(label, pages) {
    pages = pages || [];
    const kind = h("select", { id: "pkind" }, PAPER_KINDS.map((k) => h("option", { value: k, selected: k === label }, k)));
    const err = h("p", { class: "err", role: "alert" }), status = h("p", { role: "status" });
    const take = async (files) => {
      err.textContent = ""; status.textContent = "Adding…";
      let pdfs = 0; const bad = [];
      for (const f of files) {
        try {
          const raw = f.type === "application/pdf" || /\.pdf$/i.test(f.name) ? new Uint8Array(await f.arrayBuffer()) : null;
          if (raw) { if (!isPdf(raw)) throw new Error("not a PDF"); await keepPaper(kind.value, raw); pdfs++; continue; }
          const { bytes, type, w, hgt } = await shrink(f);
          if (type !== "image/jpeg" || !w) throw new Error("not a picture");
          pages.push({ bytes, w, h: hgt });
        } catch (e) { bad.push(f.name); }
      }
      if (bad.length) { status.textContent = ""; err.textContent = "That file couldn't be read. Try a photo or a PDF."; if (!pages.length || pages.length === shown) return; }
      if (pdfs && !pages.length) return scrPapers(`Added. ${S.key ? "It's locked in your file." : KEEP}`);
      scrAddPaper(kind.value, pages);
    };
    const shown = pages.length, KEEP = "Save your answers to keep it.";
    const readIt = btn("Fill in my answers from this", () => scrReading(kind.value, pages), "primary"), saveIt = btn(shown > 1 ? `Save ${shown} pages as a PDF` : "Save as a PDF", () => savePaper(kind.value, pages));
    const fits = () => { const can = Scan.can(kind.value); readIt.hidden = !can; saveIt.classList.toggle("primary", !can); };
    kind.addEventListener("change", fits); fits();
    const body = h("div", {}, h("label", { for: "pkind" }, "What is it?"), kind);
    if (shown) {
      body.append(h("div", { class: "pages" }, pages.map((p, i) => { const u = URL.createObjectURL(new Blob([p.bytes], { type: "image/jpeg" })); return h("figure", {}, h("img", { src: u, alt: `Page ${i + 1}`, on: { load: () => URL.revokeObjectURL(u) } }), btn("Remove", () => scrAddPaper(kind.value, pages.filter((x) => x !== p)), "ghost", { "aria-label": `Remove page ${i + 1}` })); })),
        readIt, saveIt,
        ...fileButton("cam", "Take another page", "", take, true));
    } else {
      body.append(...fileButton("cam", "Take a picture", "primary", take, true), ...fileButton("pick", "Choose a photo or PDF", "", take, false),
        h("p", { class: "muted" }, "Lay the paper flat in good light. More than one page? Take them one after another."), h("p", { class: "muted" }, "We can fill in answers from a Medicare card, a Social Security letter or a power bill."));
    }
    body.append(status, err, h("p", { class: "muted small" }, S.key ? "It stays in your locked file on this phone." : "Papers aren't kept until you save your answers."));
    frame(shown ? "Can you read it?" : "Add a paper", body, { back: () => scrPapers() });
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
      inFrame() ? null : btn("Print my year", () => printThis(yearSheet(items)))));
    body.append(h("p", { class: "muted" }, "Calendar entries say only “Benefits paperwork due: open the app”, because calendars copy to the cloud."));
    body.append(h("h2", {}, "Programs you get now"));
    body.append(h("p", { class: "muted" }, "Tell the app when each one started or was last renewed, and it works out the next review."));
    const have = S.st.reviews.filter((r) => S.doc._app.have[r.key]);
    if (!have.length) body.append(h("p", {}, "None marked yet. When you pick a program, tick “I already get this” if you have it."));
    for (const r of have) {
      const iid = "since-" + r.key;
      const cur = S.doc._app.have[r.key].since || "";
      body.append(h("section", { class: "card" }, h("h3", {}, plain(r).title === r.program ? r.program : plain(r).title), h("p", { class: "muted" }, r.what),
        r.every_months ? [h("label", { for: iid }, "Started or last renewed"), h("input", { id: iid, type: "date", value: cur, on: { change: (e) => { S.doc._app.have[r.key].since = e.target.value; save(); } } })] : h("p", {}, "No set review date.")));
    }
    const ch = changeMatches();
    if (ch.length) body.prepend(row(`${ch.length} rule change${ch.length > 1 ? "s" : ""} may affect you`, "Read what's changing", () => scrChanges()));
    frame("Dates to remember", body, { back: () => scrHome(), backLabel: "Home" });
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
    frame("Changes that may affect you", body, { back: () => scrReminders() });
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
    for (const f of rec._forms || []) forms.push(await putBlob(b64.dec(f.data), { name: f.name, kind: "form", goal: f.goal }));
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
      if (!ok) { err.textContent = `Those aren't this file's four words. The copy has to use the same words so it opens on ${HELPER.name}'s laptop.`; go.disabled = false; go.textContent = "Make the locked copy"; return; }
      await onOk(normPass(inp.value));
    } } }, h("p", {}, why), h("label", { for: "xp" }, "Type your four words"), inp, err, go), { back: () => scrSave() });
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
    if (!S.key) return S.doc._app.sample ? scrSettings() : scrKeep(() => S.key ? scrSave() : scrSettings(), () => scrSettings());
    const body = h("div", {});
    if (typeof note === "string" && note) body.append(h("p", { class: "note", role: "status" }, note));
    const last = S.doc._app.lastCopy;
    body.append(h("p", {}, last ? "Last locked copy: " + nice(new Date(last)) + "." : "You haven't saved a locked copy yet. Once a month is a good habit."));
    body.append(card(h("h2", {}, "Save a copy"), h("p", {}, `One locked file with everything: answers, papers and forms. Keep it on a thumb drive, or hand it to ${HELPER.name} or a lawyer.`),
      h("p", { class: "muted" }, `Handing it to ${HELPER.name}: in person only, never by email or text. You both sign the hand-off form first, and he erases his copy the same day.`),
      btn("Save a copy", () => askPass("Save a copy", `The copy is locked with your four words. ${HELPER.name}'s laptop asks for the same words, and you type them there yourself.`, (p) => makeCopy(p, "drive")), "primary")));
    body.append(card(h("h2", {}, "Save a locked copy to my cloud"), h("p", {}, "Pick iCloud Drive or Google Drive when your phone asks where to save. The copy stays locked there."),
      btn("Save to my cloud", () => askPass("Save a locked copy to my cloud", "The copy is locked with your four words before it leaves this phone.", (p) => makeCopy(p, "cloud")))));
    body.append(btn("Open a saved copy", scrImport, "ghost"));
    frame("Save a copy", body, { back: () => scrSettings() });
  }

  function scrImport() {
    const status = h("p", { role: "status" });
    let blob = null;
    const pick = h("input", { type: "file", id: "mrs", accept: ".mrs,.json,application/octet-stream", on: { change: async (e) => { const f = e.target.files[0]; if (f) { blob = new Uint8Array(await f.arrayBuffer()); status.textContent = "Chosen: " + f.name; } } } });
    const inp = h("input", { id: "ip", type: "password", autocomplete: "off", autocapitalize: "none" });
    const err = h("p", { class: "err", role: "alert" });
    frame("Open a saved copy", h("form", { on: { submit: async (e) => {
      e.preventDefault(); err.textContent = "";
      if (!blob) { err.textContent = "Choose the .mrs file first."; return; }
      try {
        const rec = await MRSCrypto.unlockRecord(blob, normPass(inp.value));
        if (S.key) { await saveNow(); lock(); }
        if (S.doc) lock(); scrSetup({ imported: { record: rec }, importPass: normPass(inp.value) });
      } catch (x) { err.textContent = x.message === "not-a-locked-file" ? `That isn't a locked copy from this app or ${HELPER.name}'s laptop.` : "Those words didn't open the copy."; }
    } } }, h("label", { for: "mrs" }, "The locked copy (.mrs)"), pick, status, h("label", { for: "ip" }, "The four words it was locked with"), inp, err,
      h("p", { class: "muted" }, "It becomes a file on this phone, opened with the same words and a new backup code."),
      h("button", { class: "btn primary", type: "submit" }, "Open it")), { back: () => (S.key ? scrSave() : scrStart()) });
  }

  // ------------------------------------------------------------------ settings
  function setSize(v) { document.documentElement.style.fontSize = v + "%"; try { localStorage.setItem("size", v); } catch (e) { /* none */ } }

  function scrSettings() {
    const body = h("div", {});
    let size = 100; try { size = +localStorage.getItem("size") || 100; } catch (e) { /* none */ }
    body.append(card(h("h2", {}, "Text size"), h("div", { class: "row" }, [100, 115, 130, 150].map((v) => btn(v === 100 ? "Normal" : v + "%", () => { setSize(v); scrSettings(); }, v === size ? "primary" : "")))));
    if (S.key) {
      const keys = S.file.row.keys, name = h("input", { id: "fname", type: "text", value: S.file.label, autocomplete: "off" });
      body.append(card(h("h2", {}, "Backup"), h("p", {}, S.doc._app.lastCopy ? "Last copy: " + nice(new Date(S.doc._app.lastCopy)) + "." : "No copy yet. Save one in case your phone is lost."), btn("Save a copy", () => scrSave())));
      body.append(card(h("h2", {}, "Let someone help"), h("p", {}, "Give a family member or helper their own four words. You can remove them any time."), btn("Add a helper", addSupporter),
        keys.filter((k) => k.kind === "supporter").map((k) => btn("Remove " + k.label, async () => { if (!(await confirmBox(`Remove ${k.label}? They won't be able to open the file.`))) return; S.file.row.keys = keys.filter((x) => x !== k); await Store.put(S.file.row); scrSettings(); }, "ghost"))));
      body.append(card(h("label", { for: "fname" }, "Name of this file"), h("p", { class: "muted" }, "It shows before the file is unlocked, so don't use a full name."), name,
        btn("Change the name", async () => { const v = name.value.trim(); if (!v) return; S.file.label = S.file.row.label = v; await Store.put(S.file.row); announce("Name changed."); scrSettings(); })));
    } else if (!S.doc._app.sample) body.append(card(h("h2", {}, "Backup"), h("p", {}, "Your answers aren't saved yet."), btn("Save my answers", () => scrKeep(() => scrSettings(), () => scrSettings()), "primary")));
    body.append(row("My first answers", "Look them over or change them", () => { S.doc._app.starterDone = false; S.review = true; refresh().then(() => goStep(steps()[0])); }), row("About this app", "What it does and how it works", () => scrWelcome(null, () => scrSettings())), row("Reach the Grand Lodge", "Phone, address and website", () => scrLodge()));
    body.append(h("p", { class: "muted small" }, "Not built yet: Face ID, automatic cloud backup and phone notifications."));
    if (S.key) body.append(btn("Remove this file from this phone", async () => {
      if (!(await confirmBox(`Remove “${S.file.label}” from this phone? Without a saved copy, it can't be brought back.`))) return;
      const id = S.file.id; await Store.removeAll(id + "/"); await Store.remove(id); lock("The file was removed from this phone.");
    }, "danger"));
    frame("Settings and backup", body, { back: () => scrHome(), backLabel: "Home" });
  }

  function addSupporter() {
    const name = h("input", { id: "sname", type: "text", autocomplete: "off" });
    const pass = MRSCrypto.passphrase(S.words);
    frame("Add a helper", h("form", { on: { submit: async (e) => {
      e.preventDefault();
      // The open file's key can't be read back out of the browser, so the owner's words unlock it once more to add the new key.
      askPassForSupporter("Helper: " + (name.value.trim() || "helper"), pass);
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
      announce("Helper added.");
    } } }, h("label", { for: "own" }, "Type your own four words to add the key"), inp, err, h("button", { class: "btn primary", type: "submit" }, "Add the key")), { back: scrSettings });
  }

  // ------------------------------------------------------------------ start up
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); S.installEvt = e; });
  if ("serviceWorker" in navigator && !inFrame()) navigator.serviceWorker.register("sw.js").catch(() => { /* runs without offline */ });
  try { const v = +localStorage.getItem("size"); if (v) setSize(v); } catch (e) { /* none */ }
  Engine.start();
  scrStart();
  self.__app = { S, Engine, steps, scrHome, scrForms, scrResults, scrProgram, refresh, recordOnly, scrBillForm, scrBills, scrBillGroup, scrBill, scrSheet }; // for the automated tests
}
