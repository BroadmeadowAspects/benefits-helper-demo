/* Typing help: people press only number keys, and the app adds the slashes and dashes.
   Dates 03/14/1951, months 07/2027, phones 425-555-0100, Social Security 900-55-0001, ZIP 98027. */
(function () {
  "use strict";
  const KINDS = {
    date: { mode: "numeric", hint: "MM/DD/YYYY" }, month: { mode: "numeric", hint: "MM/YYYY" },
    // Hints say how many numbers, so an empty box never looks already filled in.
    phone: { mode: "tel", hint: "10 numbers" }, ssn: { mode: "numeric", hint: "9 numbers" },
    zip: { mode: "numeric", hint: "5 numbers" }, digits: { mode: "numeric", hint: "" },
  };

  /** Which kind of number a field holds, from its question kind and its name in the record. */
  function kindOf(field, qkind) {
    const f = String(field);
    if (qkind === "date" || qkind === "month") return qkind;
    if (/(^|[._])(dob|marriage_date|married_date|ended_date|spouse_date_of_death|date)$/.test(f)) return "date";
    if (/(^|\.)(began|ended|last_seen)$/.test(f)) return "month";
    if (/(^|\.)(phone|cell)$/.test(f)) return "phone";
    if (/(^|\.)ssn4$/.test(f)) return "digits";
    if (/(^|[._])ssn$/.test(f)) return "ssn";
    if (/(^|[._])zip$/.test(f)) return "zip";
    if (/(^|\.)(routing|account)$/.test(f)) return "digits";
    return null;
  }

  /** Dates: 5 9 1947 becomes 05/09/1947. A digit that can't start a two-digit month or day gets its zero. */
  function dateText(raw, month, done) {
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw.trim());
    if (iso) raw = month ? iso[2] + "/" + iso[1] : iso[2] + "/" + iso[3] + "/" + iso[1];
    const caps = month ? [2, 4] : [2, 2, 4], tops = month ? [12] : [12, 31], last = caps.length - 1;
    const g = [""];
    const put = (ch) => {
      let i = g.length - 1;
      if (g[i].length === caps[i]) { if (i === last) return; g.push(""); i++; }
      g[i] += ch;
      if (i === last) return;
      const topDigit = Math.floor(tops[i] / 10);
      if (g[i].length === 1 && +ch > topDigit) g[i] = "0" + ch;
      else if (g[i].length === 2 && +g[i] > tops[i]) { g[i] = "0" + g[i][0]; g.push(""); put(ch); }
    };
    for (const ch of raw) {
      if (/\d/.test(ch)) put(ch);
      else if (g[g.length - 1].length && g.length - 1 < last) { if (g[g.length - 1].length === 1) g[g.length - 1] = "0" + g[g.length - 1]; g.push(""); }
    }
    let out = g.join("/");
    if (!done && g.length - 1 < last && g[g.length - 1].length === caps[g.length - 1]) out += "/";
    return done ? out.replace(/\/$/, "") : out;
  }

  const groups = (d, sizes) => { const o = []; let i = 0; for (const n of sizes) { if (i >= d.length) break; o.push(d.slice(i, i + n)); i += n; } return o.join("-"); };

  function format(kind, raw, done) {
    if (kind === "date" || kind === "month") return dateText(raw, kind === "month", done);
    let d = raw.replace(/\D/g, "");
    if (kind === "phone") {
      if (/^\s*\+(?!1)/.test(raw)) return raw;               // a number from another country: leave it alone
      if (d[0] === "1") d = d.slice(1);
      return groups(d.slice(0, 10), [3, 3, 4]) + (d.length > 10 ? " x" + d.slice(10, 16) : "");
    }
    if (kind === "ssn") return groups(d.slice(0, 9), [3, 2, 4]);
    if (kind === "zip") return groups(d.slice(0, 9), [5, 4]);
    return kind === "digits" ? d : raw;
  }

  function realDate(v) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
    if (!m) return false;
    const d = new Date(+m[3], +m[1] - 1, +m[2]);
    return d.getMonth() === +m[1] - 1 && d.getDate() === +m[2] && +m[3] >= 1900 && +m[3] <= 2100;
  }
  function realMonth(v) { const m = /^(\d{2})\/(\d{4})$/.exec(v); return !!m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1900 && +m[2] <= 2100; }

  /** What's wrong, in plain words, or "". */
  function check(kind, v) {
    v = String(v === undefined || v === null ? "" : v);
    if (!v) return "";
    const n = v.replace(/\D/g, "").length;
    if (kind === "date" && !realDate(v)) return "That date doesn't look right. Type the month, day and all 4 numbers of the year, like 03/14/1951.";
    if (kind === "month" && !realMonth(v)) return "That month doesn't look right. Type the month and all 4 numbers of the year, like 07/2027.";
    if (kind === "phone" && n < 10) return "A phone number needs 10 numbers, starting with the area code.";
    if (kind === "ssn" && n !== 9) return "A Social Security number has 9 numbers.";
    if (kind === "zip" && n !== 5 && n !== 9) return "A ZIP code has 5 numbers, like 98027.";
    return "";
  }

  /** Make a text box format itself. Deleting is left alone, so Backspace always works. */
  function attach(inp, kind) {
    const k = KINDS[kind];
    inp.setAttribute("inputmode", k.mode);
    if (k.hint) inp.placeholder = k.hint;
    inp.dataset.kind = kind;
    let prev = inp.value;
    inp.addEventListener("input", () => {
      const v = inp.value;
      if (v.length > prev.length) {
        const at = inp.selectionStart === null ? v.length : inp.selectionStart, right = v.slice(at).replace(/\D/g, "").length;
        const out = format(kind, v, false);
        if (out !== v) {
          inp.value = out;
          let p = out.length;
          for (let left = right; left > 0 && p > 0; p--) if (/\d/.test(out[p - 1])) left--;
          try { inp.setSelectionRange(p, p); } catch (e) { /* not focused */ }
        }
      }
      prev = inp.value;
    }, true);
    inp.addEventListener("blur", () => {
      const out = format(kind, inp.value, true);
      if (out !== inp.value) { inp.value = out; prev = out; inp.dispatchEvent(new Event("input")); }
    });
  }

  self.Typing = { kindOf, format, check, attach };
})();
