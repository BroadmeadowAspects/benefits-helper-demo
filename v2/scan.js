/* Reading a paper: turns a picture into words on this phone, then looks for the few facts we use.
   Nothing here goes to the internet, and nothing found is used until the person says it's right. */
(function () {
  "use strict";
  let lib = null;
  const loadLib = () => lib || (lib = new Promise((ok, no) => { const s = document.createElement("script"); s.src = "../ocr/tesseract.min.js"; s.onload = ok; s.onerror = () => { lib = null; no(new Error("The reader didn't load.")); }; document.head.append(s); }));

  /** Gray picture at a size the reader likes, turned if asked. */
  async function prep(bytes, turn, size) {
    const img = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" })), big = Math.max(img.width, img.height), k = Math.min(2, (2000 * size) / big);
    const w = Math.round(img.width * k), hh = Math.round(img.height * k), rad = (turn * Math.PI) / 180, sn = Math.abs(Math.sin(rad)), cs = Math.abs(Math.cos(rad)), c = document.createElement("canvas");
    c.width = Math.round(w * cs + hh * sn); c.height = Math.round(w * sn + hh * cs);
    const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#777"; x.fillRect(0, 0, c.width, c.height); x.translate(c.width / 2, c.height / 2); x.rotate(rad); x.drawImage(img, -w / 2, -hh / 2, w, hh);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data; let lo = 255, hi = 0; const hist = new Uint32Array(256);
    for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 77 + p[i + 1] * 150 + p[i + 2] * 29) >> 8; p[i] = g; hist[g]++; }
    const n = p.length / 4; let a = 0; for (let g = 0; g < 256; g++) { a += hist[g]; if (a > n * 0.01) { lo = g; break; } } a = 0; for (let g = 255; g >= 0; g--) { a += hist[g]; if (a > n * 0.01) { hi = g; break; } }
    const s = 255 / Math.max(40, hi - lo); for (let i = 0; i < p.length; i += 4) { const g = Math.max(0, Math.min(255, (p[i] - lo) * s)); p[i] = p[i + 1] = p[i + 2] = g; }
    x.putImageData(d, 0, 0); if (img.close) img.close(); return c;
  }

  /** Looks at the pictures more than once. A fact is sure only when two separate looks agree on it; anything else
      comes back marked unsure, so the person checks it. Returns { kind, facts: { fact: { value, unsure, strip } } },
      where strip is the bit of the photo a number came from, and kind is what the paper turned out to be. */
  async function look(kind, pictures, stopped) {
    let R = READERS[kind]; const end = Date.now() + 60000, halt = () => (stopped && stopped()) || Date.now() > end;
    await loadLib();
    const at = (f) => new URL("../ocr" + f, location.href).href, late = (pr, ms) => Promise.race([pr, new Promise((_, no) => setTimeout(() => no(new Error("The reader took too long.")), ms))]);
    let onfail; const failed = new Promise((_, no) => { onfail = no; }); failed.catch(() => {});
    const w = await late(Promise.race([failed, self.Tesseract.createWorker("eng", 1, { workerPath: at("/worker.min.js"), corePath: at("/core.wasm.js"), langPath: at(""), gzip: false, workerBlobURL: false, cacheMethod: "none", logger: () => {}, errorHandler: (e) => onfail(new Error(String(e))) })]), 45000);
    let all = ""; const votes = {}, strips = {}, seen = new Set(); let looks = 0;
    let slow = false;
    const pass = async (...how) => { if (slow) return 0; try { return await onePass(...how); } catch (e) { if (!/too long/.test(e.message)) throw e; slow = true; return 0; } }; // keep what's already found
    const onePass = async (turn, psm, light, size) => {
      const id = [turn, psm, light, size].join(); if (seen.has(id)) return 0; seen.add(id); // the same look twice would only agree with itself
      let text = ""; const said = []; looks++;
      for (const pic of pictures) {
        await w.setParameters({ tessedit_pageseg_mode: psm, thresholding_method: light, user_defined_dpi: "300" });
        const canvas = await prep(pic, turn, size), d = (await late(Promise.race([failed, w.recognize(canvas, {}, { text: true, tsv: true })]), 30000)).data; text += d.text + "\n";
        for (const l of (d.tsv || "").split("\n")) { const c = l.split("\t"); if (c[0] === "5" && /\d/.test(c[11] || "")) said.push({ t: c[11].toUpperCase().replace(/[^A-Z0-9]/g, ""), conf: +c[10], line: c.slice(1, 5).join(), box: c.slice(6, 10).map(Number), canvas }); }
      }
      all += " " + text; let f = R.find(text);
      if (!Object.keys(f).length && !Object.keys(votes).length) { const k = Object.keys(READERS).find((x) => STRONG[x](READERS[x].find(text))); if (k) { kind = k; R = READERS[k]; f = R.find(text); } } // they picked the wrong kind of paper
      // a number the reader itself was shaky on is not a clean look
      for (const k of ["mbi", "gross", "ssi", "account"]) if (f[k]) {
        const v = typeof f[k].value === "number" ? f[k].value.toFixed(2).replace(".", "") : f[k].value.replace(/[^A-Z0-9]/g, "");
        const c = said.filter((x) => x.t.length > 2 && (x.t.includes(v) || v.includes(x.t) || (k === "mbi" && x.t.length === 11 && (fixMbi(x.t) || {}).value === f[k].value))).sort((x, y) => y.t.length - x.t.length);
        // Medicare numbers mix letters and digits, which always scores low, so the person is asked to compare that one every time
        if (k !== "mbi" && (!c.length || Math.max(...c.map((x) => x.conf)) < SURE)) f[k].unsure = true;
        if (c.length) { const same = c.filter((x) => x.line === c[0].line && x.canvas === c[0].canvas), key = k + f[k].value; if (!strips[key] || !f[k].unsure) strips[key] = cut(c[0].canvas, same.map((x) => x.box)); }
      }
      for (const k of Object.keys(f)) { const v = (votes[k] = votes[k] || {}), key = String(f[k].value), e = (v[key] = v[key] || { value: f[k].value, n: 0, clean: 0 }); e.n++; if (!f[k].unsure) e.clean++; }
      return Object.keys(f).length;
    };
    const result = () => { const out = {}; for (const k of Object.keys(votes)) { const c = Object.values(votes[k]).sort((a, b) => b.clean - a.clean || b.n - a.n); out[k] = { value: c[0].value, unsure: c[0].n < 2 || !c[0].clean || (!!c[1] && c[1].clean >= c[0].clean) }; } return out; };
    const done = () => { const r = result(); return R.wants.every((k) => r[k] && !r[k].unsure); };
    // [layout, "0" plain or "2" shadow-proof, size]
    const upright = [["3", "0", 1], ["11", "2", 0.8], ["6", "2", 1], ["6", "0", 0.7]];
    try {
      let turn = 0, hits = await pass(0, ...upright[0]);
      if (!hits && !halt()) hits = await pass(0, ...upright[1]);
      if (!hits) for (const t of [90, 270, 180]) { if (halt()) break; if (await pass(t, ...upright[2])) { turn = t; hits = 1; break; } }
      if (!hits) for (const t of [6, -6]) { if (halt()) break; if (await pass(t, ...upright[1])) { turn = t; hits = 1; break; } }
      if (hits) for (const [lean, ...how] of [[0, ...upright[1]], [0, ...upright[2]], [6, ...upright[1]], [-6, ...upright[1]], [0, ...upright[3]]]) { if (done() || halt()) break; await pass(turn + lean, ...how); }
      const facts = result(); for (const k of Object.keys(facts)) if (strips[k + facts[k].value]) facts[k].strip = strips[k + facts[k].value];
      const heard = all.toLowerCase().replace(/[^a-z]+/g, " ").split(" ");
      return { kind, facts, looks, saw: (name) => String(name).toLowerCase().replace(/[^a-z]+/g, " ").trim().split(" ").every((n) => heard.includes(n)) };
    } finally { await w.terminate(); }
  }

  // ------------------------------------------------------------------ Medicare number: 11 places, each a digit or a letter, never S L O I B Z
  const SHAPE = "9AX9AX9AA99", TO_DIGIT = { O: "0", Q: "0", D: "0", I: "1", L: "1", "|": "1", Z: "2", S: "5", B: "8", G: "6" }, TO_LETTER = { 6: "G", 4: "A", 7: "T" };
  const LET = /[AC-HJKMNP-RT-Y]/;
  function fixMbi(s) {
    let out = "", fixes = 0;
    for (let i = 0; i < 11; i++) {
      let c = s[i]; const k = SHAPE[i], ok = (v) => (k === "9" ? /\d/.test(v) : k === "A" ? LET.test(v) : /\d/.test(v) || LET.test(v));
      if (!ok(c)) { c = k === "A" ? TO_LETTER[c] : TO_DIGIT[c]; fixes++; if (!c || !ok(c)) return null; }
      out += c;
    }
    return out[0] === "0" ? null : { value: out.slice(0, 4) + "-" + out.slice(4, 7) + "-" + out.slice(7), fixes };
  }
  const goodMbi = (v) => { const s = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), f = s.length === 11 && fixMbi(s); return !!f && f.fixes === 0; };
  function findMbi(text) {
    const seen = {};
    for (const line of text.toUpperCase().split("\n")) {
      // grouped the way the card prints it (4-3-4), or 11 in a row
      for (const m of line.matchAll(/(?:^|[^A-Z0-9])([A-Z0-9|]{4})\s?[-–—. ]\s?([A-Z0-9|]{3})\s?[-–—. ]\s?([A-Z0-9|]{4})(?![A-Z0-9])/g)) { const f = fixMbi(m[1] + m[2] + m[3]); if (f && f.fixes <= 3) (seen[f.value] = seen[f.value] || []).push(f.fixes); }
      for (const m of line.matchAll(/(?:^|[^A-Z0-9])([A-Z0-9|]{11})(?![A-Z0-9])/g)) { const f = fixMbi(m[1]); if (f && f.fixes <= 1) (seen[f.value] = seen[f.value] || []).push(f.fixes); }
    }
    const all = Object.entries(seen).map(([value, f]) => ({ value, fixes: Math.min(...f), times: f.length })).sort((a, b) => a.fixes - b.fixes || b.times - a.times);
    return all.length ? { value: all[0].value, unsure: all[0].fixes > 0 || all.length > 1 } : null;
  }

  const lines = (t) => t.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const cap = (s) => s.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  function nameFrom(l) { const w = (l || "").replace(/[^A-Za-z' -]/g, " ").trim().split(/\s+/).filter((x) => /^[A-Za-z][A-Za-z'-]*$/.test(x)); return w.length >= 2 && w.length <= 5 && w[0].length > 1 && w[w.length - 1].length > 1 && !/medicare|number|nombre|name|health|insurance|hospital|social|security|date|claim|notice/i.test(w.join(" ")) ? cap(w.join(" ")) : null; }
  const dollars = (s) => { const n = parseFloat(String(s).replace(/[, ]/g, "")); return isFinite(n) ? n : null; };
  const MONEY = "\\$\\s?(\\d{1,3}(?:,?\\d{3})?\\s?[.]\\s?\\d{2})(?!\\d)"; // cents and all: a smudged amount is left out

  const SURE = 80;
  const STRONG = { "Medicare card": (f) => f.mbi && (f.parts || f.name), "Social Security letter": (f) => f.gross || f.ssi, "ID card": (f) => f.dob && f.last && f.zip, "Decision letter": (f) => f.says };
  /** The strip of the photo around a number, for the person to compare. */
  function cut(canvas, boxes) {
    const x0 = Math.min(...boxes.map((b) => b[0])), y0 = Math.min(...boxes.map((b) => b[1])), x1 = Math.max(...boxes.map((b) => b[0] + b[2])), y1 = Math.max(...boxes.map((b) => b[1] + b[3])), p = (y1 - y0) * 0.5;
    const X = Math.max(0, x0 - p), Y = Math.max(0, y0 - p), W = Math.min(canvas.width, x1 + p) - X, H = Math.min(canvas.height, y1 + p) - Y, c = document.createElement("canvas"), k = Math.min(3, 640 / W);
    c.width = W * k; c.height = H * k; c.getContext("2d").drawImage(canvas, X, Y, W, H, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.85);
  }
  const READERS = {
    "Medicare card": {
      wants: ["mbi", "name", "parts"],
      find(t) {
        const L = lines(t), out = {}, mbi = findMbi(t);
        if (mbi) out.mbi = mbi;
        for (let i = 0; i < L.length && !out.name; i++) if (/\bname|nombre/i.test(L[i])) { const n = nameFrom(L[i + 1]) || nameFrom(L[i + 2]); if (n) out.name = { value: n }; }
        for (let i = 1; i < L.length && !out.name; i++) if (/medicare\s*num/i.test(L[i])) { const n = nameFrom(L[i - 1]); if (n) out.name = { value: n }; }
        const card = /medicare/i.test(t), date = /\d{1,2}\s?[-/.]\s?\d{1,2}\s?[-/.]\s?(19|20)\d{2}/;
        const part = (re) => L.some((l, i) => re.test(l) && (date.test(l) || date.test(L[i + 1] || "")));
        const A = part(/hospital|part\s*a\b/i), B = part(/\bmedical\b|part\s*b\b/i);
        if (card && A && B) out.parts = { value: "ab" }; // one line missing may only mean it was hard to read, so that is never taken as "no Part B"
        return out;
      },
    },
    "Social Security letter": {
      wants: ["gross"],
      find(t) {
        const one = lines(t).join(" "), out = {}, get = (...res) => { for (const re of res) { const m = one.match(re); if (m) { const n = dollars(m[1]); if (n && n < 20000) return n; } } return null; };
        const ssi = /supplemental security income/i.test(one) && !/full monthly social security benefit/i.test(one);
        const gross = get(new RegExp("full monthly social security benefit[^$]{0,60}" + MONEY, "i"), new RegExp("(?:monthly )?(?:benefit|amount)[^$.]{0,40}before (?:any )?deductions?[^$]{0,60}" + MONEY, "i"), new RegExp("before (?:any )?deductions?(?: is| will be)?:?[^$]{0,25}" + MONEY, "i"));
        const net = get(new RegExp("regular monthly social security payment[^$]{0,40}" + MONEY, "i"));
        if (/social security/i.test(one)) {
          if (ssi) { const s = get(new RegExp("supplemental security income[^$]{0,120}" + MONEY, "i")); if (s) out.ssi = { value: s }; }
          else if (gross) {
            // the letter's own math: amount, less what's taken out, rounded down, is the payment
            const took = [...one.matchAll(new RegExp("(?:we )?deduct[^$]{0,20}" + MONEY, "gi"))].map((m) => dollars(m[1])).filter((n) => n !== gross).reduce((a, b) => a + b, 0);
            const med = one.match(new RegExp("deduct[^$]{0,20}" + MONEY + "[^.]{0,20} for medical insurance", "i")); if (med) out.premium = { value: dollars(med[1]) };
            const adds = net && took ? Math.floor(gross - took + 1e-6) === Math.floor(net) : null;
            out.gross = { value: gross, unsure: adds === false || !!(net && net > gross) };
          }
        }
        return out;
      },
    },
    "ID card": {
      wants: ["first", "last", "dob", "street", "city", "zip", "sex"],
      // Most licenses number their lines the same way: 1 last name, 2 first names, 3 birth date, 8 address.
      find(t) {
        const L = lines(t), one = L.join(" "), out = {};
        if (!/\bdob\b|date of birth|driver|licen[sc]e|identification/i.test(one)) return out;
        const clean = (v) => cap(v.replace(/[^A-Za-z' -]/g, " ").replace(/\s+/g, " ").trim()), ok = (v) => /^[A-Za-z][A-Za-z' -]{1,28}$/.test(v) && !/licen|identif|sample|driver|washington|class|sex|exp|iss/i.test(v.replace(/^sample$/i, ""));
        const born = one.match(/(?:\bdob|birth)[^0-9]{0,8}(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?((?:19|20)\d{2})/i);
        if (born && +born[1] <= 12 && +born[2] <= 31) out.dob = { value: born[1].padStart(2, "0") + "/" + born[2].padStart(2, "0") + "/" + born[3] };
        const sex = one.match(/\bsex\b[^A-Za-z0-9]{0,4}([MFX])\b/i); if (sex && sex[1].toUpperCase() !== "X") out.sex = { value: sex[1].toUpperCase() === "F" ? "Female" : "Male" };
        // City, state and ZIP make the one line that is easy to know; the street is above it, and the names are above that.
        const at = L.findIndex((l) => /[A-Za-z]{3,}[,.]?\s+[A-Z]{2}[,.]?\s+\d{5}\b/.test(l));
        if (at >= 0) {
          const m = L[at].match(/([A-Za-z][A-Za-z .'-]{2,}?)[,.]?\s+([A-Z]{2})[,.]?\s+(\d{5})\b/);
          if (m) { out.city = { value: clean(m[1]) }; out.state = { value: m[2] }; out.zip = { value: m[3] }; }
          for (let i = at - 1; i >= Math.max(0, at - 2) && !out.street; i--) { const st = L[i].match(/(?:^|\s)(\d{1,6}\s+[A-Za-z0-9][A-Za-z0-9 .#'-]{3,})$/); if (st) { let v = st[1].trim(); const eight = v.match(/^[8B]\s+(\d{1,6}\s+.+)$/); if (eight) v = eight[1]; out.street = { value: cap(v).replace(/\b(Ne|Nw|Se|Sw)\b/g, (x) => x.toUpperCase()) }; out._at = i; } }
        }
        const top = L.slice(0, out._at === undefined ? L.length : out._at); delete out._at;
        const num = (re) => { for (const l of top) { const m = l.match(re); if (m && ok(m[1].trim())) return clean(m[1]); } return null; };
        let last = num(/(?:^|\s)[1lI|]\s*[.:]?\s+([A-Z][A-Z' -]+)$/), first = num(/(?:^|\s)[2Zz]\s*[.:]?\s+([A-Z][A-Z' -]+)$/);
        const caps = top.filter((l) => /^[^a-z]*$/.test(l)).map((l) => l.replace(/[^A-Z' -]/g, " ").replace(/\s+/g, " ").trim()).filter((l) => l.replace(/ /g, "").length > 2 && ok(l)); // no numbers seen: the two lines above the street
        let guess = false; if ((!last || !first) && caps.length >= 2) { const two = caps.slice(-2); guess = !last && !first; last = last || clean(two[0]); first = first || clean(two[1]); }
        if (last) out.last = { value: last, unsure: guess }; if (first) out.first = { value: first, unsure: guess };
        return out;
      },
    },
    "Decision letter": {
      wants: ["says"],
      // A letter about an application: yes, no, or they need something. The person always has the last word.
      find(t) {
        const one = lines(t).join(" "), out = {};
        if (!/appl(?:y|ied|ication)|benefit|coverage|eligib/i.test(one)) return out;
        const no = /\b(?:has been|have been|was|were|is|are) (?:denied|closed|terminated)|\bwe (?:have )?denied|\bnot eligible|\bdo(?:es)? not qualify|\bineligible|\bnot (?:been )?approved/i.test(one);
        const more = /need (?:more|additional|some) (?:information|proof|documents)|request for (?:information|verification)|(?:send|provide|submit)[^.]{0,40}(?:these items|the following|proof|documents)/i.test(one);
        const yes = /\b(?:has been|have been|was|were|is|are) approved|\bwe (?:have )?approved|\byou (?:now )?qualify\b|\byou are eligible/i.test(one);
        const says = no ? "no" : more ? "more" : yes ? "yes" : null; if (!says) return out;
        out.says = { value: says };
        const M = "January|February|March|April|May|June|July|August|September|October|November|December";
        const by = one.match(new RegExp("(?:\\bby|before|no later than|due(?: date)?)[^0-9A-Za-z]{0,3}(?:on )?(?:(" + M + ")\\s+(\\d{1,2}),?\\s+(20\\d{2})|(\\d{1,2})[/-](\\d{1,2})[/-](20\\d{2}))", "i"));
        if (by) { const mm = by[1] ? M.toLowerCase().split("|").indexOf(by[1].toLowerCase()) + 1 : +by[4], dd = +(by[2] || by[5]), yy = by[3] || by[6]; if (mm && dd <= 31) out.due = { value: String(mm).padStart(2, "0") + "/" + String(dd).padStart(2, "0") + "/" + yy }; }
        return out;
      },
    },
  };
  const read = (kind, text) => READERS[kind].find(text);
  self.Scan = { READERS, read, look, goodMbi, can: (kind) => !!READERS[kind] };
})();
