/* Help with everyday bills: what each program is, who it may fit, and the answers its application asks for.
   Nothing here is sent anywhere. Figures were read from each agency's own page on the date in CHECKED. */
(function () {
  "use strict";
  const CHECKED = "December 29, 2026";
  const get = (o, p) => p.split(".").reduce((c, k) => (c && typeof c === "object" ? c[k] : undefined), o);
  const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const yes = (v) => v === true || v === "yes";

  // Most monthly income PSE allows, by county, for 1 to 8 people (after taxes). pse.com income guidelines.
  const PSE = { island: [4763, 5442, 6121, 6800, 7346, 7892, 8433, 8979], king: [6475, 7400, 8325, 9246, 9988, 10729, 11467, 12208],
    kitsap: [5588, 6383, 7183, 7979, 8621, 9258, 9896, 10533], kittitas: [4617, 5279, 5938, 6600, 7129, 7658, 8183, 8787],
    lewis: [4200, 4800, 5400, 6000, 6483, 6993, 7890, 8787], pierce: [5408, 6179, 6950, 7721, 8342, 8958, 9575, 10192],
    skagit: [4679, 5346, 6013, 6679, 7217, 7750, 8283, 8817], snohomish: [6475, 7400, 8325, 9246, 9988, 10729, 11467, 12208],
    thurston: [5258, 6013, 6763, 7513, 8117, 8717, 9317, 9917], whatcom: [4929, 5629, 6338, 7038, 7600, 8167, 8729, 9292] };
  // Property tax exemption: yearly income limit by county, taxes due 2027 to 2029. dor.wa.gov/incomethresholds.
  const TAX = { adams: 56000, asotin: 61000, benton: 77000, chelan: 68000, clallam: 63000, clark: 85000, columbia: 57000, cowlitz: 65000, douglas: 64000, ferry: 51000,
    franklin: 67000, garfield: 57000, grant: 61000, "grays harbor": 53000, island: 75000, jefferson: 71000, king: 101000, kitsap: 93000, kittitas: 67000, klickitat: 62000,
    lewis: 67000, lincoln: 51000, mason: 70000, okanogan: 49000, pacific: 58000, "pend oreille": 58000, pierce: 85000, "san juan": 72000, skagit: 78000, skamania: 76000,
    snohomish: 91000, spokane: 74000, stevens: 58000, thurston: 83000, wahkiakum: 66000, "walla walla": 61000, whatcom: 72000, whitman: 50000, yakima: 62000 };
  const poverty = (n, pct) => ((15960 + 5680 * (n - 1)) * pct) / 100 / 12; // 2026 guidelines, a month
  const BANDS = { under_1000: [0, 1000], "1000_2000": [1000, 2000], under_2000: [0, 2000], "2000_3000": [2000, 3000], "3000_4000": [3000, 4000], over_4000: [4000, Infinity] };

  /** Property tax help goes by a whole calendar year of income: this year's once December comes, last year's until then. */
  const incomeYear = () => { const n = new Date(); return n.getMonth() === 11 ? n.getFullYear() : n.getFullYear() - 1; };
  const YEAR = incomeYear();

  /** The facts these programs turn on, from answers already given. have: programs the person ticked "I already get this". */
  function facts(doc, age) {
    const app = doc._app || {}, have = app.have || {}, st = doc.start || {}, checks = [].concat(st.disability_checks || []);
    const married = st.marital === "married" || (!st.marital && ["married_together", "domestic_partner"].includes(doc.marital_status));
    const apart = yes(st.living_apart) || doc.marital_status === "married_apart", withSpouse = married && !apart;
    const others = doc.household || [], known = others.length > 0 || (app.gates || {}).household !== undefined;
    const typed = parseInt(get(doc, "bills.people"), 10);
    const people = typed > 0 ? typed : known ? 1 + (withSpouse ? 1 : 0) + others.length : null;
    const rows = (doc.income || []).filter((r) => r.monthly_gross !== undefined && r.monthly_gross !== "" && !isNaN(+r.monthly_gross));
    const total = rows.length ? rows.reduce((t, r) => t + +r.monthly_gross, 0) : (app.gates || {}).income === false ? 0 : null;
    const range = total !== null ? [total, total] : BANDS[st.income_band] || null;
    const home = get(doc, "housing.situation"), owns = home ? home === "own" : get(doc, "home.owns") === undefined ? null : yes(get(doc, "home.owns"));
    const programs = [];
    if (yes(get(doc, "food.has_basic_food")) || have.basic_food) programs.push("SNAP (Basic Food)");
    if (yes(st.apple_health) || have.apple_health_abd || have.magi_adult) programs.push("Medicaid (Apple Health)");
    if (checks.includes("ssi") || have.ssi) programs.push("Supplemental Security Income (SSI)");
    if (home === "subsidized" && yes(get(doc, "bills.fed_housing"))) programs.push("Federal Public Housing Assistance");
    if (have.va_pension) programs.push("Veterans Pension");
    const county = String(get(doc, "contact.county") || "").trim().replace(/\s+county$/i, "");
    const born = parseInt(String(get(doc, "applicant.dob") || "").slice(-4), 10), over61 = born ? born + 61 <= YEAR : age >= 61, near61 = born ? born + 61 <= new Date().getFullYear() : over61;
    const veteran = ["me", "both"].includes(st.military) || yes(get(doc, "military.served")), widowed = st.marital === "widowed" || doc.marital_status === "widowed";
    return { over61, near61, veteran, widowed, alone: people !== null && people <= 1 + (withSpouse ? 1 : 0), age, minor: age !== null && age !== undefined && age < 18, withSpouse, people, size: people || (withSpouse ? 2 : 1), rows, total, range, home, owns, programs, county,
      cdi: worksheet(doc, { withSpouse }).cdi, disabled: ["physical", "developmental", "both"].includes(st.disability), medicare: ["ab", "a"].includes(st.medicare), utility: get(doc, "bills.utility") };
  }
  /** likely, maybe or over: a range of income against a limit. */
  const fit = (range, limit) => (!range || !limit ? "maybe" : range[1] <= limit ? "likely" : range[0] > limit ? "over" : "maybe");

  // Income worksheet, DOR Form 63 0036 (12/7/26): line number -> how we ask about it.
  const NO_RETURN = { 10: "Social Security did you get", 7: "pension or retirement money did you get", 5: "did you earn in wages", 6: "interest and dividends did you get", 9: "VA money did you get", 8: "military pay did you get", 11: "did you make from rent, a business or a farm", 2: "did you gain from selling things", 12: "other money did you get" };
  const EXTRA = { 3: ["were your losses", "Use the amount that actually lowered your income."], 4: ["depreciation did you take off", "It's on your Schedule C, E or F. If the business still lost money without it, enter 0."], 8: ["untaxed military pay did you get", "Don't count CRSC, or pay for attendant care or medical aid."], 9: ["untaxed VA money did you get", "Don't count disability compensation, DIC, or pay for attendant care or medical aid."],
    2: ["did you gain that isn't on your return", "Don't subtract losses."], 5: ["untaxed pay did you get", ""], 11: ["rent or business income isn't on your return", "After ordinary expenses, but not depreciation."], 12: ["other money did you get", "Include what people who live with you paid toward the bills."] };
  const COSTS = { 18: ["Care at home", "did you pay for care at home", "Nursing-type care, light housekeeping, meal delivery and medical alert services count."], 17: ["A nursing home, assisted living or adult family home", "did you pay for a care home", ""], 19: ["Medicare, supplement or long-term care insurance", "did you pay for Medicare and long-term care insurance", "Medicare Parts A, B, C and D, supplement plans and long-term care insurance."],
    21: ["Prescription medicines", "did you pay for prescriptions", "Insulin counts too."], 20: ["Medical equipment and supplies", "did you pay for medical equipment", "Wheelchairs, oxygen, prosthetics, ostomy and dialysis supplies count."], 22: ["Deductibles and copays", "did you pay in deductibles and copays", ""], 23: ["I rented out part of my property", "rent did you collect from living space on your property", "Rentals of 30 days or more. Up to $6,000 comes off."] };
  const lineOf = (type) => { const t = String(type || "").toLowerCase();
    if (/no income|\bssi\b|supplemental security/.test(t)) return null;
    return /social security|ssdi|railroad/.test(t) ? "10" : /pension|annuit|retire|\bira\b|401/.test(t) && !/\bva\b|veteran/.test(t) ? "7" : /pay ?check|wage|salary|\bjob\b/.test(t) ? "5" : /interest|dividend/.test(t) ? "6" : /\bva\b|veteran/.test(t) ? "9" : /military/.test(t) ? "8" : /rent|business|farm|self/.test(t) ? "11" : "12"; };
  /** A starting answer the person can confirm or change, worked out from what they told us before. */
  function suggest(id, d) {
    const rows = (d.income || []).filter((x) => +x.monthly_gross > 0 && lineOf(x.type));
    if (id === "bills.got") return rows.length ? [...new Set(rows.map((x) => lineOf(x.type)))] : undefined;
    const m = /^bills\.n(\d+)$/.exec(id);
    // VA money may be disability pay, which doesn't count, so we don't guess that one.
    if (m && m[1] !== "9") { const t = rows.filter((x) => lineOf(x.type) === m[1]).reduce((a, x) => a + +x.monthly_gross * 12, 0); return t ? Math.round(t * 100) / 100 : undefined; }
    const prem = +get(d, "medical.premiums_monthly"); if (id === "bills.c19" && prem) return Math.round(prem * 1200) / 100;
    return undefined;
  }
  const picked = (d, k) => { const v = get(d, "bills." + k); return Array.isArray(v) ? v.filter((x) => x !== "none") : []; };
  function incomeQs(d, f) {
    const files = get(d, "bills.files_tax"), out = ["bills.files_tax"];
    if (files === undefined) return out;
    if (yes(files)) out.push("bills.f1040", "bills.extra", ...picked(d, "extra").map((n) => "bills.y" + n)); else out.push("bills.got", ...picked(d, "got").map((n) => "bills.n" + n));
    out.push(f.withSpouse ? "bills.costs2" : "bills.costs");
    if (yes(get(d, "bills.costs"))) out.push("bills.cost_kinds", ...picked(d, "cost_kinds").map((n) => "bills.c" + n));
    return out;
  }
  /** The worksheet's 27 lines. need: the first question still open, or null when the total is ready. */
  function worksheet(d, f) {
    const n = (k) => { const v = get(d, "bills." + k); return typeof v === "number" ? v : undefined; }, L = {}, files = get(d, "bills.files_tax"), w = { L, files, need: null };
    const want = (q) => { if (!w.need) w.need = q; };
    if (files === undefined) { want("bills.files_tax"); return w; }
    const filer = yes(files), kinds = filer ? "extra" : "got", pre = filer ? "y" : "n";
    for (let i = 1; i <= 12; i++) L[i] = 0;
    if (filer) {
      const agi = n("agi"); if (agi === undefined) want("bills.f1040"); L[1] = agi;
      const part = (a, b) => Math.max(0, (n(a) || 0) - (n(b) || 0)); L[7] = part("l5a", "l5b"); L[10] = part("l6a", "l6b"); L[6] = n("l2a") || 0;
      if (agi === undefined) for (const i of [6, 7, 10]) L[i] = undefined; // no return yet, so nothing to go on
    }
    if (get(d, "bills." + kinds) === undefined) { want("bills." + kinds); for (let i = 1; i <= 12; i++) if (!L[i]) L[i] = undefined; }
    for (const k of picked(d, kinds)) { const v = n(pre + k); if (v === undefined) { want("bills." + pre + k); L[k] = undefined; } else L[k] = v; }
    const std = f.withSpouse ? 15000 : 7500; let own = 0; const C = {};
    if (yes(get(d, "bills.costs"))) for (const k of picked(d, "cost_kinds")) { let v = n("c" + k); if (v === undefined) want("bills.c" + k); else { if (k === "23") v = Math.min(v, 6000); C[k] = v; own += v; } }
    w.itemized = own > std;
    if (w.itemized) { Object.assign(L, C); L[25] = own; } else { L[14] = 7500; if (f.withSpouse) L[15] = 7500; L[16] = std; }
    L[26] = w.itemized ? own : std;
    if (!w.need) { let t = 0; for (let i = 1; i <= 12; i++) t += L[i]; L[13] = t; L[27] = w.cdi = Math.max(0, t - L[26]); }
    return w;
  }
  const WS_BOX = { 1: 39, 2: 38, 3: 37, 4: 36, 5: 35, 6: 34, 7: 33, 8: 32, 9: 31, 10: 30, 11: 29, 12: 28, 13: 27, 14: 26, 15: 25, 16: 24, 17: 23, 18: 22, 19: 21, 20: 20, 21: 19, 22: 18, 23: 17, 25: 15, 26: 14, 27: 45 };
  const cents = (x) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function worksheetValues(d, f) {
    const w = worksheet(d, f), v = { "Text Field 43": String(YEAR).slice(-2) };
    if (w.files !== undefined) v[yes(w.files) ? "Check Box 46" : "Check Box 45"] = true;
    for (const k in w.L) if (w.L[k] !== undefined && WS_BOX[k]) v["Text Field " + WS_BOX[k]] = { v: String(Math.round(w.L[k] * 100) / 100), show: cents(w.L[k]) };
    return v;
  }

  const YN = [["yes", "Yes"], ["no", "No"]];
  const QUESTIONS = [
    { id: "bills.utility", kind: "choice", text: "Who do you pay for electricity or gas?", help: "The name is at the top of your bill.", fields: ["bills.utility"],
      options: [["pse", "Puget Sound Energy (PSE)"], ["scl", "Seattle City Light"], ["other", "Another company"], ["none", "It's part of my rent, or not in my name"]] },
    { id: "bills.people", kind: "number", text: "How many people live in your home?", help: "Count yourself and any children. Don't count someone who lives there only to care for you.", fields: ["bills.people"] },
    { id: "bills.home_type", kind: "choice", text: "What kind of home is it?", help: "", fields: ["bills.home_type"],
      options: [["house", "A house, duplex or triplex"], ["apartment", "An apartment or condo building"], ["highrise", "A high-rise building"], ["mobile", "A mobile home"], ["rv", "An RV"]] },
    { id: "bills.ssn4", kind: "text", text: "What are the last 4 numbers of your Social Security number?", help: "Lifeline uses them to check who you are. We don't need the rest.", fields: ["bills.ssn4"] },
    { id: "bills.tribal", kind: "yesno", text: "Do you live on Tribal lands?", help: "The discount is bigger there.", fields: ["bills.tribal"], options: YN },
    { id: "bills.fed_housing", kind: "yesno", text: "Is your rent help from Section 8 or public housing?", help: "Those are federal programs, so they count for Lifeline. Pick No if you're not sure.", fields: ["bills.fed_housing"], options: YN },
    { id: "bills.temp_address", kind: "yesno", text: "Is your address temporary?", help: "For example, you're staying with someone for now.", fields: ["bills.temp_address"], options: YN },
    { id: "bills.best_way", kind: "choice", text: "How should Lifeline reach you?", help: "If you pick phone or text, you agree that Lifeline may call or text you with reminders.", fields: ["bills.best_way"],
      options: [["mail", "Mail"], ["phone", "Phone call"], ["text", "Text message"], ["email", "Email"]] },
    { id: "bills.tax_reason", kind: "choice", text: "Which of these is true for you?", help: "You need one of these if you're younger than 61.", fields: ["bills.tax_reason"],
      options: [["disability", "I'm retired because of a disability"], ["veteran", "I'm a veteran with a VA rating of 40% or more, or paid at the 100% rate"], ["survivor", "My late husband, wife or partner had this exemption, and I was at least 57 the year they died"], ["none", "None of these"]] },
    { id: "bills.residence", kind: "choice", text: "Which kind of home do you own?", help: "", fields: ["bills.residence"],
      options: [["single", "A single-family home"], ["unit", "A condo, or one unit of a duplex"], ["coop", "A unit in a housing co-op"], ["mobile", "A mobile home"]] },
    { id: "bills.mobile", kind: "text", text: "About your mobile home", help: "The title or a tag on the home shows these. Skip any you don't know.", fields: ["bills.mobile_year", "bills.mobile_make", "bills.mobile_model"], labels: ["Year", "Make", "Model"] },
    { id: "bills.mobile_land", kind: "yesno", text: "Do you own the land it sits on?", help: "", fields: ["bills.mobile_land"], options: YN },
    { id: "bills.adu", kind: "choice", text: "Is there a second, smaller home on your property?", help: "For example, a backyard cottage or a separate basement apartment. Including it can lower your taxes more.", fields: ["bills.adu"],
      options: [["none", "No"], ["include", "Yes, include it"], ["exclude", "Yes, but leave it out"]] },
    { id: "bills.adu_what", kind: "text", text: "Describe the smaller home", help: "Example: one-bedroom cottage behind the house.", fields: ["bills.adu_what"] },
    { id: "bills.acre", kind: "choice", text: "How much land comes with it?", help: "", fields: ["bills.acre"], options: [["one", "One acre or less"], ["more", "More than one acre"]] },
    { id: "bills.before", kind: "text", text: "When and where did you have it before?", help: "", fields: ["bills.before_when", "bills.before_where"], labels: ["Year", "Address and county"] },
    { id: "bills.sold", kind: "yesno", text: "Did you sell the home you lived in before this one?", help: "", fields: ["bills.sold"], options: YN },
    { id: "bills.sold_when", kind: "text", text: "When did you sell it, and where was it?", help: "", fields: ["bills.sold_year", "bills.sold_where"], labels: ["Year", "Address"] },
    { id: "bills.files_tax", kind: "yesno", text: `Do you have to file a federal tax return for ${YEAR}?`, help: "Say Yes even if you haven't sent it in yet. If you're married, count your spouse.", fields: ["bills.files_tax"], options: YN },
    { id: "bills.f1040", kind: "money", text: `Copy these from your ${YEAR} tax return`, help: "It's IRS Form 1040. Leave a box blank if the line is empty. No return yet? Tap Next and come back later.",
      fields: ["bills.agi", "bills.l5a", "bills.l5b", "bills.l6a", "bills.l6b", "bills.l2a"], labels: ["Line 11, adjusted gross income", "Line 5a, pensions", "Line 5b, taxable part", "Line 6a, Social Security", "Line 6b, taxable part", "Line 2a, tax-exempt interest"] },
    { id: "bills.extra", kind: "checklist", text: `Did you have any of these in ${YEAR}?`, help: "Count you, your spouse, and any co-owner who lives with you. These can change your income for this program.", fields: ["bills.extra"],
      options: [["3", "A loss that lowered my taxable income"], ["4", "Depreciation on a business or rental"], ["8", "Military pay that wasn't taxed"], ["9", "VA pension or other VA money (not disability pay)"], ["2", "Gains from a sale that aren't on my tax return"], ["5", "Wages that weren't taxed"], ["11", "Rent or business income that isn't on my tax return"], ["12", "Other money, or help with the bills from people who live with me"], ["none", "None of these"]] },
    { id: "bills.got", kind: "checklist", text: `What money came in during ${YEAR}?`, help: "Count you, your spouse, and any co-owner who lives with you. Pick all that apply.", fields: ["bills.got"],
      options: [["10", "Social Security or railroad retirement"], ["7", "Pension, annuity or retirement account"], ["5", "Wages from a job"], ["6", "Interest or dividends"], ["9", "VA pension or other VA money (not disability pay)"], ["8", "Military pay"], ["11", "Rent, a business or a farm"], ["2", "Gains from selling stocks, land or a home"], ["12", "Other money, or help with the bills from people who live with me"], ["none", "None of these"]] },
    ...Object.entries(NO_RETURN).map(([n, t]) => ({ id: "bills.n" + n, kind: "money", text: `How much ${t} in all of ${YEAR}?`, help: "Before taxes, for the whole year. If we filled in a number, it's 12 times your monthly amount. Fix it if your year-end form says something different.", fields: ["bills.n" + n] })),
    ...Object.entries(EXTRA).map(([n, [t, hint]]) => ({ id: "bills.y" + n, kind: "money", text: `How much ${t} in ${YEAR}?`, help: hint, fields: ["bills.y" + n] })),
    { id: "bills.costs", kind: "yesno", text: `Did you pay more than $7,500 for care and medical costs in ${YEAR}?`, help: "Count care at home or in a care home, health insurance, medicines and equipment that nobody paid you back for. If not, you get a standard $7,500 off your income.", fields: ["bills.costs"], options: YN },
    { id: "bills.costs2", kind: "yesno", text: `Did you two pay more than $15,000 for care and medical costs in ${YEAR}?`, help: "Count care at home or in a care home, health insurance, medicines and equipment that nobody paid you back for. If not, you get a standard $15,000 off your income.", fields: ["bills.costs"], options: YN },
    { id: "bills.cost_kinds", kind: "checklist", text: "What did you pay for?", help: "Only costs that nobody paid you back for. Keep the receipts: the county will ask.", fields: ["bills.cost_kinds"], options: Object.entries(COSTS).map(([n, [l]]) => [n, l]) },
    ...Object.entries(COSTS).map(([n, [, t, hint]]) => ({ id: "bills.c" + n, kind: "money", text: `How much ${t} in ${YEAR}?`, help: hint, fields: ["bills.c" + n] })),
    { id: "bills.bought", kind: "date", text: "When did you buy your home?", help: "Your deed shows this. Skip it if you don't know.", fields: ["bills.bought"] },
    { id: "bills.moved_in", kind: "date", text: "When did you move in?", help: "It can be the same day you bought it.", fields: ["bills.moved_in"] },
    { id: "bills.six_months", kind: "yesno", text: "Do you live there more than 6 months of the year?", help: "", fields: ["bills.six_months"], options: YN },
    { id: "bills.had_before", kind: "yesno", text: "Have you had this property tax exemption before?", help: "For any home in Washington.", fields: ["bills.had_before"], options: YN },
  ];

  const word = (id, v) => { const q = QUESTIONS.find((x) => x.id === id), o = q && q.options.find((x) => x[0] === String(v === true ? "yes" : v === false ? "no" : v)); return o ? o[1] : ""; };
  const name = (d, who) => [get(d, who + ".first"), get(d, who + ".middle"), get(d, who + ".last"), get(d, who + ".suffix")].filter(Boolean).join(" ");
  const street = (d) => [get(d, "contact.street"), get(d, "contact.apt")].filter(Boolean).join(", ");
  const place = (d) => { const c = d.contact || {}; return [c.city, [c.state || "WA", c.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "); };
  const mail = (d) => { const c = d.contact || {}; return c.mail_street ? [c.mail_street, c.mail_city, [c.mail_state, c.mail_zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") : ""; };
  const incomeRows = (f) => f.rows.length ? f.rows.map((r) => ["Monthly income: " + (r.type || "other"), money(+r.monthly_gross), "income[]"]) : [["Monthly income, before taxes", f.total === 0 ? "$0" : "", "income[]"]];
  const peopleQ = (f, d) => (f.people && !get(d, "bills.people") ? [] : ["bills.people"]);

  /* Each item: group, title, one line, status(f) -> [likely|maybe|over|hide, why], and either
     sheet (questions to ask, the answers in the application's order, where to send them) or info (what to do). */
  // ---- Lifeline, FCC Form 5629 (February 2026): one letter to a box, in capitals.
  const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const box = (n) => "Text Field " + n, tick = (n) => "Check Box " + n;
  const L = { first: span(1, 23), middle: span(24, 41), suffix: span(42, 45), last: span(46, 68), phone: span(69, 78), dob: span(79, 86), email: span(87, 132), ssn4: span(133, 136),
    street: span(161, 183), apt: span(184, 189), city: span(190, 205), state: [206, 207], zip: span(208, 212),
    mstreet: span(216, 238), mcity: [247, 248, 249, 250, 251, 252, 253, 254, 256, 257, 258, 259, 260, 261, 262, 263], mstate: [264, 265], mzip: span(266, 270) };
  const digits = (v) => String(v || "").replace(/\D/g, "");
  const SHORT = [["STREET", "ST"], ["AVENUE", "AVE"], ["ROAD", "RD"], ["DRIVE", "DR"], ["LANE", "LN"], ["COURT", "CT"], ["PLACE", "PL"], ["BOULEVARD", "BLVD"], ["HIGHWAY", "HWY"], ["PARKWAY", "PKWY"], ["CIRCLE", "CIR"], ["TERRACE", "TER"],
    ["NORTHEAST", "NE"], ["NORTHWEST", "NW"], ["SOUTHEAST", "SE"], ["SOUTHWEST", "SW"], ["NORTH", "N"], ["SOUTH", "S"], ["EAST", "E"], ["WEST", "W"]];
  const shorten = (v, n) => { let t = v; for (const [a, b] of SHORT) { if (t.length <= n) break; t = t.replace(new RegExp("\\b" + a + "\\b\\.?", "g"), b); } return t; };
  function lifelineText(d) {
    const c = d.contact || {}, up = (v) => String(v || "").trim().toUpperCase(), ten = (v) => { const x = digits(v); return x.length === 11 && x[0] === "1" ? x.slice(1) : x.slice(0, 10); };
    const dob = digits(get(d, "applicant.dob"));
    return { first: up(get(d, "applicant.first")), middle: up(get(d, "applicant.middle")), last: up(get(d, "applicant.last")), suffix: up(get(d, "applicant.suffix")).replace(/\./g, ""),
      phone: ten(c.phone || c.cell), dob: dob.length === 8 ? dob : "", email: up(c.email), ssn4: get(d, "applicant.ssn") ? digits(get(d, "applicant.ssn")).slice(-4) : digits(get(d, "bills.ssn4")),
      street: shorten(up(c.street), 23), apt: up(c.apt).replace(/^(APARTMENT|APT|UNIT|SUITE|STE|#)\.?\s*#?\s*/, ""), city: up(c.city), state: up(c.state || "WA").slice(0, 2), zip: digits(c.zip).slice(0, 5),
      ...(c.mail_street ? { mstreet: shorten(up(c.mail_street), 23), mcity: up(c.mail_city), mstate: up(c.mail_state).slice(0, 2), mzip: digits(c.mail_zip).slice(0, 5) } : {}) };
  }
  const NAMES = { first: "first name", middle: "middle name", last: "last name", suffix: "suffix", email: "email", street: "street address", apt: "apartment", city: "city", mstreet: "mailing street", mcity: "mailing city" };
  function lifelineValues(d, f) {
    const v = {}, t = lifelineText(d), on = (n) => { v[tick(n)] = true; };
    // An answer too long for its boxes stays blank for the person to write in, never cut short.
    for (const k in L) if (t[k] && t[k].length <= L[k].length) [...t[k]].forEach((ch, i) => { if (ch !== " ") v[box(L[k][i])] = ch; });
    const way = { email: 157, phone: 158, text: 159, mail: 160 }[get(d, "bills.best_way")]; if (way) on(way);
    const tmp = get(d, "bills.temp_address"); if (tmp !== undefined) on(yes(tmp) ? 213 : 214);
    if (yes(get(d, "bills.tribal"))) on(215);
    const P = { SNAP: 372, Supplemental: 373, Medicaid: 374, Federal: 375, Veterans: 376 };
    for (const p of f.programs) on(P[p.split(" ")[0]]);
    if (!f.programs.length && f.people) {
      const n = Math.min(f.people, 9), row = 382 + (n - 1) * 3; on(row);
      // Yes only when we know everyone's income: this part is signed under penalty of perjury.
      if (n <= 8 && f.total !== null && f.alone && f.total * 12 <= LIFELINE_MAX[n - 1]) on(row + 1);
    }
    return v;
  }
  const LIFELINE_MAX = [21546, 29214, 36882, 44550, 52218, 59886, 67554, 75222]; // printed on the form, page 5
  function lifelineLeft(d, f) {
    const t = lifelineText(d), long = Object.keys(L).filter((k) => t[k] && t[k].length > L[k].length).map((k) => NAMES[k]).filter(Boolean), out = [];
    if (long.length) out.push([`Write in by hand: your ${long.join(" and ")}. It's too long for the boxes.`]);
    if (!f.programs.length && !(f.people && f.people <= 8 && f.total !== null && f.alone && f.total * 12 <= LIFELINE_MAX[f.people - 1])) out.push(["On page 5, add up a year of income for everyone in your household. Check Yes only if it's at or under the amount on your line."]);
    return out;
  }
  // ---- Property tax exemption, DOR Form 64 0002 (12/3/26).
  function taxValues(d, f) {
    const v = {}, c = d.contact || {}, put = (n, x) => { if (x !== undefined && x !== null && x !== "") v[box(n)] = String(x); }, on = (n) => { v[tick(n)] = true; }, b = (k) => get(d, "bills." + k), yn = (k, y, n) => { if (b(k) !== undefined) on(yes(b(k)) ? y : n); };
    put(30, name(d, "applicant")); put(1020, get(d, "applicant.dob"));
    if (f.withSpouse) { put(29, name(d, "spouse")); put(1021, get(d, "spouse.dob")); }
    put(28, street(d)); put(27, c.city); put(26, c.state || "WA"); put(25, c.zip);
    if (c.mail_street) { put(24, c.mail_street); put(23, c.mail_city); put(22, c.mail_state); put(21, c.mail_zip); }
    put(103, c.phone); put(104, c.cell); put(105, c.email);
    if (f.over61) on(54); else { const why = { disability: 53, veteran: 52, survivor: 51 }[b("tax_reason")]; if (why) on(why); }
    put(19, b("bought")); put(18, b("moved_in")); yn("six_months", 50, 49);
    yn("had_before", 48, 47); if (yes(b("had_before"))) { put(17, b("before_when")); put(16, b("before_where")); }
    yn("sold", 46, 45); if (yes(b("sold"))) { put(15, b("sold_year")); put(14, b("sold_where")); }
    const kind = { single: 44, unit: 43, coop: 42, mobile: 41 }[b("residence")]; if (kind) on(kind);
    if (kind === 41) { put(13, b("mobile_year")); put(12, b("mobile_make")); put(11, b("mobile_model")); yn("mobile_land", 38, 37); }
    const adu = { none: 105, include: 106, exclude: 107 }[b("adu")]; if (adu) on(adu); if (adu === 106) put(10, b("adu_what"));
    const acre = { one: 36, more: 35 }[b("acre")]; if (acre) on(acre);
    const w = worksheet(d, f); if (w.cdi !== undefined) { v.TextField76 = String(YEAR); v.TextField77 = cents(w.cdi); }
    return v;
  }

  const have = (f, w) => f.programs.some((p) => p.includes(w));
  const ITEMS = {
    food_bank: { group: "food", title: "Food banks near you", line: "Free groceries, often the same day.",
      status: () => ["open", "Food banks are there for anyone who is short on food."],
      info: { do: ["Call 211 or look at the state's food finder. Ask about hours, and whether they deliver to people who can't get out.", "Ask about home-delivered meals too, if cooking is hard."],
        call: ["Call 211", "211"], web: ["Open the food finder", "https://agr.wa.gov/foodnearyou"] } },
    food_box: { group: "food", title: "Monthly food box for people 60 and older", line: "A free box of groceries each month (CSFP).",
      status: (f) => (f.age !== null && f.age < 60 ? ["hide"] : [fit(f.range, poverty(f.size, 150)), `For people 60 and older with income up to about ${money(poverty(f.size, 150))} a month for ${f.size === 1 ? "one person" : f.size + " people"}. Not every county has it.`]),
      info: { do: ["Local food banks hand out the box and sign you up. Call 211 and ask for “the senior food box, also called CSFP.”", "In spring, ask about the Senior Farmers Market card too. It paid $80 for fresh food in 2026."],
        call: ["Call 211", "211"], web: ["Find a local food program", "https://agr.wa.gov/foodnearyou"] } },
    arrayrx: { group: "medicine", title: "Free drug discount card", line: "ArrayRx, the state's card. No income limit.",
      status: () => ["open", "Any Washington resident can get the card, at any age or income."],
      sheet: { where: "ArrayRx", anyAge: true, ask: () => ["contact.email"],
        rows: (d) => [["First name", get(d, "applicant.first"), "start.name"], ["Last name", get(d, "applicant.last"), "start.name"], ["Email", get(d, "contact.email"), "contact.email"], ["Date of birth", get(d, "applicant.dob"), "applicant.dob"]],
        before: "Use the name and birthday on your prescriptions. No email? Call and they'll help. Each person needs their own card.",
        web: ["Sign up at ArrayRxCard.com", "https://www.arrayrxcard.com"], call: ["Call 800-913-4146", "800-913-4146"],
        after: "At the pharmacy, ask for the price with the card and the price with your insurance. You can't use both at once, so pick the lower one. What you pay with the card doesn't count toward your insurance deductible." } },
    utility: { group: "home", title: "Lower electric and gas bills", line: "A monthly discount from your utility.",
      status: (f) => {
        if (f.utility === "none") return ["hide"];
        if (f.utility && f.utility !== "pse") return ["maybe", "Most Washington utilities have a discount for people with lower incomes."];
        const row = PSE[f.county.toLowerCase()], lim = row && row[Math.min(f.size, 8) - 1], s = fit(f.range, lim);
        if (!lim) return ["maybe", "PSE takes 5% to 45% off each month if your income is under its limit. It also gives grants of $250 to $1,000 toward the bill."];
        return [s === "over" ? "maybe" : s, `PSE's limit in ${f.county} County is ${money(lim)} a month after taxes for ${f.size === 1 ? "one person" : f.size + " people"}. It takes 5% to 45% off each month, and gives grants of $250 to $1,000.`]; },
      sheet: { where: "PSE", ask: (f, d) => (f.utility && f.utility !== "pse" ? ["bills.utility"] : ["bills.utility", ...peopleQ(f, d), "housing.situation", "bills.home_type", "income[]", "start.address", "start.phones", "contact.email"]),
        rows: (d, f) => [["Name", name(d, "applicant"), "start.fullname"], ["Address", street(d), "start.address"], ["City, state, ZIP", place(d), "start.address"], ["County", f.county, "start.address"],
          ["Phone", get(d, "contact.phone") || get(d, "contact.cell"), "start.phones"], ["Email", get(d, "contact.email"), "contact.email"], ["PSE account number", get(d, "bills.account")], ["People in the home", f.people, "bills.people"],
          ["Own or rent", { own: "Own", rent: "Rent", subsidized: "Subsidized" }[f.home] || (f.home ? "Pick what matches the lease or deed" : ""), "housing.situation"], ["Type of home", { house: "1-3 family", apartment: "4+ family", highrise: "Hi-rise", mobile: "Mobile", rv: "RV" }[get(d, "bills.home_type")], "bills.home_type"], ...incomeRows(f)],
        before: "Have your PSE bill handy for the account number. The name on the bill must be yours.",
        web: ["Open PSE's application", "https://www.pse.com/account-and-billing/assistance-programs/bill-discount-rate"], call: ["Call PSE at 888-225-5773", "888-225-5773"],
        after: "One application covers both the discount and the grant. PSE says to allow 30 days for the discount and 60 for the grant. They may ask you for proof of income later." } },
    heating: { group: "home", title: "Help paying for heat", line: "A yearly grant toward your heating bill (LIHEAP).",
      status: (f) => { const s = fit(f.range, poverty(f.size, 150)); return [s === "over" ? "maybe" : s, `The federal limit is about ${money(poverty(f.size, 150))} a month after taxes for ${f.size === 1 ? "one person" : f.size + " people"}. The state has a second fund that can go higher.`]; },
      info: { do: ["You apply by appointment with the agency for your county. Find it on the state's list.", "Bring your ID, something with your address on it, a heating bill, and proof of income.", "Ask about weatherization too: free insulation and heating repairs."],
        web: ["Find my local agency", "https://www.commerce.wa.gov/liheap"], call: ["Or call 211", "211"] } },
    property_tax: { group: "home", title: "Lower property taxes", line: "For homeowners 61 and older or with a disability.",
      status: (f) => {
        if (f.minor || f.owns === false || (f.age !== null && !f.near61 && !f.disabled && !f.veteran && !(f.widowed && f.age >= 57))) return ["hide"];
        const lim = TAX[f.county.toLowerCase()], off = f.withSpouse ? 15000 : 7500, s = fit(f.cdi !== undefined ? [f.cdi, f.cdi] : f.range && f.range.map((x) => Math.max(0, x * 12 - off)), lim);
        const why = f.cdi !== undefined && lim ? `Your income for this program is ${money(f.cdi)}. ${f.county} County's limit is ${money(lim)}.` : lim ? `${f.county} County's limit is ${money(lim)} a year. You can take at least ${money(off)} off your income first.` : "Each county has its own income limit.";
        return [s === "over" ? "maybe" : f.owns ? s : "maybe", "You must own your home and live in it. " + why]; },
      form: { more: (d) => (get(d, "bills.files_tax") === undefined ? 4 : 0), grows: true, docs: [{ code: "DOR-64-0002", file: "Property-tax-exemption.pdf", title: "Application", values: (d, f) => taxValues(d, f) }, { code: "DOR-63-0036", file: "Income-worksheet.pdf", title: "Income worksheet", values: (d, f) => worksheetValues(d, f) }],
        sign: "Sign and date page 2 of the application. The worksheet doesn't need a signature.",
        note: (d, f) => { const w = worksheet(d, f), lim = TAX[f.county.toLowerCase()]; if (w.cdi === undefined) return "";
          return `Your ${YEAR} income for this program comes to ${money(w.cdi)}.` + (lim ? ` ${f.county} County's limit is ${money(lim)}.` : "") + (w.itemized ? " We listed your care and medical costs, because they beat the standard deduction." : ""); },
        left: (d, f) => [...(yes(get(d, "bills.files_tax")) && get(d, "bills.agi") === undefined ? [[`Your ${YEAR} tax return comes first. When it's done, add its numbers here and we'll finish the worksheet.`]] : []),
          ...(have(f, "SSI") ? [["Ask your county assessor whether your SSI counts as income. We left it out."]] : []),
          ...(!f.over61 && get(d, "bills.tax_reason") === "disability" ? [["On page 1, add the date your disability was decided. It's on your award letter."]] : []),
          ...(!f.over61 && get(d, "bills.tax_reason") === "none" ? [["You may not qualify yet. People under 61 need a disability, a VA rating, or a late spouse who had it."]] : []),
          ...(get(d, "bills.residence") === "mobile" ? [["On page 2, answer whether the mobile home's title was eliminated. Your county assessor can tell you."]] : [])],
        turnin: "Send both forms to your county assessor with copies of your ID, your deed, and your income papers (tax return, W-2s, 1099s). If you qualify by disability, add your award letter.",
        web: ["Find my county assessor", "https://dor.wa.gov/countycontacts"] },
      sheet: { where: "your county assessor", ask: (f, d) => ["housing.situation", ...(f.over61 ? [] : ["bills.tax_reason"]), ...(f.withSpouse ? ["start.spouse_name", "spouse.dob"] : []), "start.address", "start.mailing", "start.phones", "contact.email",
          "bills.bought", "bills.moved_in", "bills.six_months", "bills.residence", ...(get(d, "bills.residence") === "mobile" ? ["bills.mobile", "bills.mobile_land"] : []), "bills.acre", "bills.adu", ...(get(d, "bills.adu") === "include" ? ["bills.adu_what"] : []),
          "bills.had_before", ...(yes(get(d, "bills.had_before")) ? ["bills.before"] : []), "bills.sold", ...(yes(get(d, "bills.sold")) ? ["bills.sold_when"] : []), ...incomeQs(d, f)],
        rows: (d, f) => [["Name", name(d, "applicant"), "start.fullname"], ["Date of birth", get(d, "applicant.dob"), "applicant.dob"],
          ...(f.over61 ? [] : [["Reason you qualify", word("bills.tax_reason", get(d, "bills.tax_reason")), "bills.tax_reason"]]),
          ...(f.withSpouse ? [["Spouse's name", name(d, "spouse"), "start.spouse_name"], ["Spouse's date of birth", get(d, "spouse.dob"), "spouse.dob"]] : []),
          ["Home address", street(d), "start.address"], ["City, state, ZIP", place(d), "start.address"], ...(mail(d) ? [["Mailing address", mail(d), "start.mailing"]] : []),
          ["Phone", get(d, "contact.phone") || get(d, "contact.cell"), "start.phones"], ["Email", get(d, "contact.email"), "contact.email"],
          ["Date bought", get(d, "bills.bought"), "bills.bought"], ["Date moved in", get(d, "bills.moved_in"), "bills.moved_in"],
          ["Lives there more than 6 months a year", word("bills.six_months", get(d, "bills.six_months")), "bills.six_months"], ["Kind of home", word("bills.residence", get(d, "bills.residence")), "bills.residence"],
          ["Land", word("bills.acre", get(d, "bills.acre")), "bills.acre"], ["Second, smaller home", word("bills.adu", get(d, "bills.adu")), "bills.adu"],
          ["Had this exemption before", word("bills.had_before", get(d, "bills.had_before")), "bills.had_before"], ["Sold the home before this one", word("bills.sold", get(d, "bills.sold")), "bills.sold"], ...((w) => [[`Income for ${YEAR}, after deductions`, w.cdi === undefined ? "" : "$" + cents(w.cdi), w.need || "bills.files_tax"]])(worksheet(d, f))],
        before: "You'll need proof of your age or disability, your deed, and last year's income papers.",
        onlineIf: (f) => f.county.toLowerCase() === "king",
        web: ["Open King County's tax relief page", "https://kingcounty.gov/en/dept/assessor/buildings-and-property/property-taxes/tax-relief"], web2: ["Find my county assessor", "https://dor.wa.gov/countycontacts"],
        after: "Some counties ask you to wait until your tax return is filed." } },
    lifeline: { group: "phone", title: "Phone or internet discount", line: "Lifeline: up to $9.25 off each month.",
      status: (f) => {
        const lim = poverty(f.size, 135), s = fit(f.range, lim);
        if (f.programs.length) return ["likely", `You may qualify through ${f.programs[0]}. One discount for each household.`];
        return [s === "over" ? "maybe" : s, `Your income can be up to ${money(lim)} a month for ${f.size === 1 ? "one person" : f.size + " people"}, or you can qualify through SNAP, Apple Health or SSI. A Social Security retirement check alone doesn't count.`]; },
      form: { docs: [{ code: "FCC-5629", file: "Lifeline-application.pdf", title: "Application", values: (d, f) => lifelineValues(d, f) }],
        sign: "On page 6, write your initials in all 9 boxes, then sign and date it. Missing initials will hold it up.",
        left: (d, f) => lifelineLeft(d, f),
        turnin: "Mail it to USAC, Lifeline Support Center, PO Box 1000, Horseheads, NY 14845. Add a copy of your proof: a letter for the program you're in, or your income papers. Skip page 7 unless you're a survivor of domestic violence leaving a shared phone plan." },
      sheet: { where: "Lifeline", ask: (f, d) => ["food.has_basic_food", ...(f.home === "subsidized" && (!f.programs.length || get(d, "bills.fed_housing") !== undefined) ? ["bills.fed_housing"] : []), ...(f.programs.length ? [] : [...peopleQ(f, d), "income[]"]), "start.address", "bills.temp_address", "bills.tribal", "start.mailing", "start.phones", "contact.email", "bills.best_way", ...(get(d, "applicant.ssn") ? [] : ["bills.ssn4"])],
        rows: (d, f) => [["First name", get(d, "applicant.first"), "start.name"], ["Middle name", get(d, "applicant.middle"), null], ["Last name", get(d, "applicant.last"), "start.name"], ["Date of birth", get(d, "applicant.dob"), "applicant.dob"],
          ["Last 4 of Social Security number", get(d, "applicant.ssn") ? String(get(d, "applicant.ssn")).replace(/\D/g, "").slice(-4) : get(d, "bills.ssn4"), "bills.ssn4"],
          ["Phone", get(d, "contact.phone") || get(d, "contact.cell"), "start.phones"], ["Email", get(d, "contact.email"), "contact.email"], ["Home address", street(d), "start.address"], ["City, state, ZIP", place(d), "start.address"],
          ...(mail(d) ? [["Mailing address", mail(d), "start.mailing"]] : []), ["Temporary address", word("bills.temp_address", get(d, "bills.temp_address")), "bills.temp_address"], ["Lives on Tribal lands", word("bills.tribal", get(d, "bills.tribal")), "bills.tribal"], ["Best way to reach you", word("bills.best_way", get(d, "bills.best_way")), "bills.best_way"],
          ...(f.programs.length ? [["Qualifies through", f.programs.join("; "), "food.has_basic_food"]] : [["People in the home", f.people, "bills.people"], ["Household income a month", f.total === null ? "" : money(f.total), "income[]"]])],
        before: "Have proof ready: a benefit letter for the program you're in, or your income papers.",
        web: ["Open Lifeline's website", "https://www.lifelinesupport.org"], call: ["Call 800-234-9473", "800-234-9473"],
        after: "Once you're approved, call your phone or internet company and ask them to add Lifeline. Not every company takes part." } },
    internet: { group: "phone", title: "Low-cost home internet", line: "Internet Essentials from Xfinity, $14.95 a month.",
      status: (f) => (f.programs.length ? ["likely", `It's for people in programs like Apple Health, SNAP or SSI. You told us you have ${f.programs[0]}.`] : [fit(f.range, poverty(f.size, 200)) === "likely" ? "likely" : "maybe", `Your income can be up to about ${money(poverty(f.size, 200))} a month for ${f.size === 1 ? "one person" : f.size + " people"}, or you can qualify through programs like Apple Health, SNAP or SSI.`]),
      info: { do: ["This works only where Xfinity has service, and only if you haven't had Xfinity internet in the last 90 days and don't owe Comcast money.", "If another company serves you, call them and ask for their low-income plan."],
        web: ["See if I qualify", "https://www.xfinity.com/getIE"] } },
  };
  const GROUPS = [["food", "Food", "Groceries, meals and SNAP", ["basic_food"]], ["medicine", "Medicine", "Pay less at the pharmacy", ["extra_help"]],
    ["home", "Power, heat and property tax", "Discounts and grants", []], ["phone", "Phone and internet", "Monthly discounts", []]];
  /** Which of these to show for this person, best fits first. */
  function list(group, f) {
    const o = { likely: 0, open: 0, maybe: 1, over: 2 };
    return Object.keys(ITEMS).filter((k) => ITEMS[k].group === group && ITEMS[k].status(f)[0] !== "hide").sort((a, b) => o[ITEMS[a].status(f)[0]] - o[ITEMS[b].status(f)[0]]);
  }
  self.Bills = { CHECKED, GROUPS, ITEMS, QUESTIONS, facts, list, suggest, worksheet, YEAR };
})();
