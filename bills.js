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
    if (home === "subsidized") programs.push("Federal housing assistance (only if yours is federal, like Section 8)");
    if (have.va_pension) programs.push("Veterans Pension");
    const county = String(get(doc, "contact.county") || "").trim().replace(/\s+county$/i, "");
    return { age, minor: age !== null && age !== undefined && age < 18, withSpouse, people, size: people || (withSpouse ? 2 : 1), rows, total, range, home, owns, programs, county,
      disabled: ["physical", "developmental", "both"].includes(st.disability), medicare: ["ab", "a"].includes(st.medicare), utility: get(doc, "bills.utility") };
  }
  /** likely, maybe or over: a range of income against a limit. */
  const fit = (range, limit) => (!range || !limit ? "maybe" : range[1] <= limit ? "likely" : range[0] > limit ? "over" : "maybe");

  const YN = [["yes", "Yes"], ["no", "No"]];
  const QUESTIONS = [
    { id: "bills.utility", kind: "choice", text: "Who do you pay for electricity or gas?", help: "The name is at the top of your bill.", fields: ["bills.utility"],
      options: [["pse", "Puget Sound Energy (PSE)"], ["scl", "Seattle City Light"], ["other", "Another company"], ["none", "It's part of my rent, or not in my name"]] },
    { id: "bills.people", kind: "number", text: "How many people live in your home?", help: "Count yourself and any children. Don't count someone who lives there only to care for you.", fields: ["bills.people"] },
    { id: "bills.home_type", kind: "choice", text: "What kind of home is it?", help: "", fields: ["bills.home_type"],
      options: [["house", "A house, duplex or triplex"], ["apartment", "An apartment or condo building"], ["highrise", "A high-rise building"], ["mobile", "A mobile home"], ["rv", "An RV"]] },
    { id: "bills.ssn4", kind: "text", text: "What are the last 4 numbers of your Social Security number?", help: "Lifeline uses them to check who you are. We don't need the rest.", fields: ["bills.ssn4"] },
    { id: "bills.tribal", kind: "yesno", text: "Do you live on Tribal lands?", help: "The discount is bigger there.", fields: ["bills.tribal"], options: YN },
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
          ["Phone", get(d, "contact.phone") || get(d, "contact.cell"), "start.phones"], ["Email", get(d, "contact.email"), "contact.email"], ["People in the home", f.people, "bills.people"],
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
        if (f.minor || f.owns === false || (f.age !== null && f.age < 60 && !f.disabled)) return ["hide"];
        const lim = TAX[f.county.toLowerCase()], y = f.range && f.range.map((x) => x * 12), s = fit(y, lim);
        const why = lim ? `${f.county} County's limit is ${money(lim)} a year, after some medical costs are taken off.` : "Each county has its own income limit.";
        return [s === "over" ? "maybe" : f.owns ? s : "maybe", "You must own your home and live in it. " + why]; },
      sheet: { where: "your county assessor", ask: (f) => ["housing.situation", ...(f.withSpouse ? ["start.spouse_name", "spouse.dob"] : []), "start.address", "start.mailing", "start.phones", "contact.email", "bills.home_type", "bills.bought", "bills.moved_in", "bills.six_months", "bills.had_before", "income[]"],
        rows: (d, f) => [["Name", name(d, "applicant"), "start.fullname"], ["Date of birth", get(d, "applicant.dob"), "applicant.dob"],
          ...(f.withSpouse ? [["Spouse's name", name(d, "spouse"), "start.spouse_name"], ["Spouse's date of birth", get(d, "spouse.dob"), "spouse.dob"]] : []),
          ["Home address", street(d), "start.address"], ["City, state, ZIP", place(d), "start.address"], ...(mail(d) ? [["Mailing address", mail(d), "start.mailing"]] : []),
          ["Phone", get(d, "contact.phone") || get(d, "contact.cell"), "start.phones"], ["Email", get(d, "contact.email"), "contact.email"],
          ["Date bought", get(d, "bills.bought"), "bills.bought"], ["Date moved in", get(d, "bills.moved_in"), "bills.moved_in"],
          ["Lives there more than 6 months a year", word("bills.six_months", get(d, "bills.six_months")), "bills.six_months"], ["Had this exemption before", word("bills.had_before", get(d, "bills.had_before")), "bills.had_before"],
          ["Type of home", { house: "House or duplex", apartment: "Condo or unit in a larger building", highrise: "Condo or unit in a larger building", mobile: "Mobile home", rv: "RV" }[get(d, "bills.home_type")], "bills.home_type"],
          ["Income for a year (a rough total)", f.total === null ? "" : money(f.total * 12), "income[]"]],
        before: "You'll need proof of your age or disability, your deed, and last year's income papers.",
        web: (f) => (f.county.toLowerCase() === "king" ? ["Apply online with King County", "https://taxrelief.kingcounty.gov"] : ["Open the state's form", "https://dor.wa.gov/sites/default/files/2022-02/64-0002.pdf"]),
        web2: ["Find my county assessor", "https://dor.wa.gov/countycontacts"],
        after: "The county works out your exact income from your papers. Some counties have their own form or let you apply online, so check with yours first." } },
    lifeline: { group: "phone", title: "Phone or internet discount", line: "Lifeline: up to $9.25 off each month.",
      status: (f) => {
        const lim = poverty(f.size, 135), s = fit(f.range, lim);
        if (f.programs.length) return ["likely", `You may qualify through ${f.programs[0].replace(/ \(only.*/, "")}. One discount for each household.`];
        return [s === "over" ? "maybe" : s, `Your income can be up to ${money(lim)} a month for ${f.size === 1 ? "one person" : f.size + " people"}, or you can qualify through SNAP, Apple Health or SSI. A Social Security retirement check alone doesn't count.`]; },
      sheet: { where: "Lifeline", ask: (f, d) => ["food.has_basic_food", ...(f.programs.length ? [] : [...peopleQ(f, d), "income[]"]), "start.address", "start.mailing", "bills.tribal", "start.phones", "contact.email", ...(get(d, "applicant.ssn") ? [] : ["bills.ssn4"])],
        rows: (d, f) => [["First name", get(d, "applicant.first"), "start.name"], ["Middle name", get(d, "applicant.middle"), null], ["Last name", get(d, "applicant.last"), "start.name"], ["Date of birth", get(d, "applicant.dob"), "applicant.dob"],
          ["Last 4 of Social Security number", get(d, "applicant.ssn") ? String(get(d, "applicant.ssn")).replace(/\D/g, "").slice(-4) : get(d, "bills.ssn4"), "bills.ssn4"],
          ["Phone", get(d, "contact.phone") || get(d, "contact.cell"), "start.phones"], ["Email", get(d, "contact.email"), "contact.email"], ["Home address", street(d), "start.address"], ["City, state, ZIP", place(d), "start.address"],
          ...(mail(d) ? [["Mailing address", mail(d), "start.mailing"]] : []), ["Lives on Tribal lands", word("bills.tribal", get(d, "bills.tribal")), "bills.tribal"],
          ...(f.programs.length ? [["Qualifies through", f.programs.join("; "), "food.has_basic_food"]] : [["People in the home", f.people, "bills.people"], ["Household income a month", f.total === null ? "" : money(f.total), "income[]"]])],
        before: "Have proof ready: a benefit letter for the program you're in, or your income papers.",
        web: ["Open Lifeline's website", "https://www.lifelinesupport.org"], call: ["Call 800-234-9473", "800-234-9473"],
        after: "Once you're approved, call your phone or internet company and ask them to add Lifeline. Not every company takes part." } },
    internet: { group: "phone", title: "Low-cost home internet", line: "Internet Essentials from Xfinity, $14.95 a month.",
      status: (f) => (f.programs.length ? ["likely", `It's for people in programs like Apple Health, SNAP or SSI. You told us you have ${f.programs[0].replace(/ \(only.*/, "")}.`] : [fit(f.range, poverty(f.size, 200)) === "likely" ? "likely" : "maybe", `Your income can be up to about ${money(poverty(f.size, 200))} a month for ${f.size === 1 ? "one person" : f.size + " people"}, or you can qualify through programs like Apple Health, SNAP or SSI.`]),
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
  self.Bills = { CHECKED, GROUPS, ITEMS, QUESTIONS, facts, list };
})();
