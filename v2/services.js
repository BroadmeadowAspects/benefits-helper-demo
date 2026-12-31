/* More help for you: what each service is, who it may fit, and what to do. Washington, checked December 30, 2026.
   Amounts, ages and phone numbers came from the agency named in "from". Check them again every year. */
(function () {
  "use strict";
  const old = (f) => f.age === null || f.age === undefined, atLeast = (f, n) => !old(f) && f.age >= n;
  const under = (f, monthly) => (!f.range ? 1 : f.range[1] <= monthly ? 2 : f.range[0] > monthly ? 0 : 1);
  // fit(f): 2 looks like a good fit, 1 may fit, 0 leave it out
  const ITEMS = {
    natpass: { group: "out", title: "National parks Senior Pass", line: "$20 a year, or $80 for life.", surprise: true,
      fit: (f) => (atLeast(f, 62) ? 2 : 0), why: "It's for U.S. citizens and residents 62 and older. Your ID shows your age.",
      steps: ["Bring your ID to a park that hands out passes. Mount Rainier and Olympic are two to ask.", "Call the park first to be sure they have passes that day."], bring: ["Your ID"], web: ["See the pass", "https://www.nps.gov/findapark/passes.htm"], from: "National Park Service" },
    parks62: { group: "out", title: "State parks pass for people 62 and older", line: "Free. Park for free and camp for half price.", wait: "Senior Limited Income Pass application",
      fit: (f) => (atLeast(f, 62) ? under(f, 40000 / 12) : 0), why: "It's for Washington residents 62 and older with a yearly income of $40,000 or less.",
      steps: ["Fill in the one-page application.", "Mail it with copies of your proof to Washington State Parks, PO Box 42650, Olympia, WA 98504. You can also email it to passes@parks.wa.gov."], bring: ["A copy of your Washington ID", "Proof of income, such as your Social Security 1099"], call: ["Call State Parks", "360-902-8844"], web: ["Get the application", "https://parks.wa.gov/passes-permits/get-park-pass/senior-limited-income-pass"], from: "Washington State Parks" },
    parksdis: { group: "out", title: "State parks disability pass", line: "Free. Park for free and camp for half price.", wait: "Disability Pass application", surprise: true,
      fit: (f) => (f.disabled ? 2 : 0), why: "It's for Washington residents who get disability benefits, or have a permanent disabled parking card.",
      steps: ["Fill in the short application.", "Mail it with copies of your proof to Washington State Parks, PO Box 42650, Olympia, WA 98504. You can also email it to passes@parks.wa.gov."], bring: ["A copy of your Washington ID", "Your disability award letter or parking ID card"], call: ["Call State Parks", "360-902-8844"], web: ["Get the application", "https://parks.wa.gov/node/484"], from: "Washington State Parks" },
    talking: { group: "out", title: "Free audiobooks by mail", line: "The Talking Book and Braille Library sends a player too.", wait: "Talking Book Library application",
      fit: (f) => (f.disabled ? 1 : atLeast(f, 60) ? 1 : 0), why: "It's for Washington residents who can't read regular print because of a disability, such as poor eyesight or trouble holding a book.",
      steps: ["Call and ask for an application.", "Someone such as your doctor signs to say print is hard for you."], call: ["Call the library", "800-542-0866"], web: ["See how to apply", "https://www.sos.wa.gov/node/29765"], from: "Washington Talking Book and Braille Library" },
    busfare: { group: "around", title: "Lower bus, train and ferry fares", line: "An ORCA card with the reduced fare. The first one is free.", wait: "Regional Reduced Fare Permit application",
      fit: (f) => (atLeast(f, 65) || f.medicare || f.disabled ? 2 : 0), why: "It's for people 65 and older, people with a Medicare card, and people with a disability. It works around Puget Sound.",
      steps: ["Apply online, by mail, or in person at a transit office.", "Load money on the card and tap it when you ride."], bring: ["Your ID"], call: ["Call ORCA", "888-988-6722"], web: ["See how to apply", "https://info.myorca.com/senior/"], from: "ORCA" },
    parking: { group: "around", title: "Disabled parking placard", line: "Free. Park closer when walking is hard.", wait: "Disabled Parking Application (DOL 420-073)",
      fit: (f) => (f.disabled ? 2 : 0), why: "It's for people who can't walk 200 feet without stopping, and for some other conditions. Your doctor decides.",
      steps: ["Fill in your part of the form.", "Your doctor or nurse practitioner fills in the rest.", "Mail it, or take it to a vehicle licensing office."], call: ["Call the Department of Licensing", "360-902-3770"], web: ["Get the form", "https://dol.wa.gov/forms/view/420073/download"], from: "Washington Department of Licensing" },
    market: { group: "food", title: "Farmers market card", line: "It paid $80 for fresh food in 2026.",
      fit: (f) => (atLeast(f, 60) ? under(f, [2461, 3337][Math.min(f.size, 2) - 1]) : 0), why: "It's for people 60 and older with a lower income. The 2026 limit was $2,461 a month for one person.",
      steps: ["Sign-ups open in spring and close fast. Call in early April.", "I'll put it in your reminders if you save it."], call: ["Call Community Living Connections", "855-567-0252"], season: ["04-01", "Farmers market card sign-ups open around now"], from: "DSHS" },
    meals: { group: "food", title: "Meals, rides and help at home", line: "One free call finds what's near you.",
      fit: (f) => (atLeast(f, 60) || f.disabled ? (f.disabled ? 2 : 1) : 0), why: "Community Living Connections helps older adults, people with disabilities and the people who care for them.",
      steps: ["Call and say what's getting hard. They'll tell you what's nearby.", "Ask about home-delivered meals, rides, and help for family who care for you."], call: ["Call Community Living Connections", "855-567-0252"], web: ["Visit the website", "https://www.waclc.org"], from: "DSHS" },
    shiba: { group: "health", title: "Free help with Medicare", line: "Trained volunteers who don't sell anything.",
      fit: (f) => (f.medicare || atLeast(f, 64) ? 2 : 0), why: "Anyone with Medicare questions can call.",
      steps: ["Call and ask for SHIBA.", "Have your Medicare card and a list of your medicines nearby."], bring: ["Your Medicare card", "A list of your medicines"], call: ["Call SHIBA", "800-562-6900"], web: ["Visit the website", "https://www.insurance.wa.gov/shiba"], from: "Washington Insurance Commissioner" },
    drugs: { group: "health", title: "Extra Help with medicine costs", line: "Lower prices for prescriptions with Medicare.",
      fit: (f) => (f.medicare ? under(f, f.withSpouse ? 2705 : 1995) : 0), why: "It's for people with Medicare and limited income and savings. If the state approves your Medicare costs form, you get Extra Help without asking.",
      steps: ["Did you send the Medicare costs form? Wait for that answer first.", "If not, call Social Security and ask for Extra Help."], call: ["Call Social Security", "800-772-1213"], web: ["Apply online", "https://www.ssa.gov/extrahelp"], from: "Social Security" },
    taxhelp: { group: "money", title: "Free help with your taxes", line: "AARP Tax-Aide. You don't have to be a member.",
      fit: (f) => (atLeast(f, 50) ? 2 : 1), why: "Anyone can use it, at any age or income. Trained volunteers do your return.",
      steps: ["Call in late January to make an appointment. It runs from about February 1 to April 15."], bring: ["Your ID and Social Security card", "Last year's tax return", "Your tax papers, such as your Social Security 1099"], call: ["Call Tax-Aide", "888-227-7669"], web: ["Find a place near you", "https://www.aarp.org/findtaxhelp"], season: ["01-25", "Time to make your free tax help appointment"], from: "AARP Foundation" },
    vapension: { group: "money", title: "Veterans pension", line: "Monthly money for wartime veterans and their widows or widowers.", wait: "VA Form 21P-527EZ",
      fit: (f) => (f.served ? under(f, 3000) : 0), why: "It's for people with wartime service and a lower income. It can pay more if you need help with daily care.",
      steps: ["Call and ask for a veterans service officer. They're free, and they'll do the claim with you.", "Watch out for anyone who charges a fee to file."], bring: ["Discharge papers (DD-214)", "Proof of income"], call: ["Call Washington Veterans Affairs", "800-562-2308"], web: ["See the pension", "https://www.va.gov/pension/"], from: "Washington Veterans Affairs" },
    retire: { group: "money", title: "Social Security retirement", line: "Your monthly check from the years you worked.",
      fit: (f) => (atLeast(f, 62) && f.noSS ? 2 : 0), why: "You can start as early as 62. Waiting makes the check bigger, up to age 70.",
      steps: ["Call and ask what your check would be now, and what it would be later."], call: ["Call Social Security", "800-772-1213"], web: ["Apply online", "https://www.ssa.gov/retirement"], from: "Social Security" },
    disability: { group: "money", title: "Social Security disability", line: "Monthly money if a health problem keeps you from working.",
      fit: (f) => (!atLeast(f, 66) && f.disabled && f.noSS ? 2 : 0), why: "It's for people whose health problem will last a year or more.",
      steps: ["Call to apply. It can take months, so start soon.", "Write down your doctors, medicines and past jobs first."], call: ["Call Social Security", "800-772-1213"], web: ["Apply online", "https://www.ssa.gov/disability"], from: "Social Security" },
  };
  // Seven more come from the everyday bills list, with its own rules and limits.
  const FROM_BILLS = { food_box: "food", food_bank: "food", arrayrx: "health", utility: "home", heating: "home", property_tax: "home", internet: "home" };
  for (const k in FROM_BILLS) {
    const b = Bills.ITEMS[k], src = b.info || b.sheet;
    ITEMS[k] = { group: FROM_BILLS[k], title: b.title, line: b.line, from: "each agency's own page",
      fit: (f) => ({ likely: 2, open: 1, maybe: 1, over: 0, hide: 0 })[b.status(f)[0]], why: (f) => b.status(f)[1],
      steps: b.info ? b.info.do : [src.before, src.after].filter(Boolean), call: src.call && [/^\d/.test(src.call[0]) ? "Call" : src.call[0].replace(/ at [\d-]+$/, "").replace(/^(Call|Or call) [\d-]+$/, "Call"), src.call[1]], web: src.web };
  }
  ITEMS.property_tax.form = "tax";
  ITEMS.property_tax.fit = (f) => (f.owns === true ? { likely: 2, maybe: 1 }[Bills.ITEMS.property_tax.status(f)[0]] || 0 : 0);
  ITEMS.property_tax.steps = ["I can start the application with what you already showed me.", "Your county assessor also needs an income worksheet. They'll help you with it."];
  const GROUPS = [["money", "Money and taxes"], ["food", "Food"], ["health", "Medicare and medicine"], ["home", "Home and bills"], ["around", "Getting around"], ["out", "Parks and fun"]];
  self.Services = { ITEMS, GROUPS, CHECKED: "December 30, 2026" };
})();
