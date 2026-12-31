# Benefits Helper V2: for everyone

Same goal as V1: help people find the benefits they've earned and get the forms filled in. V2 is for everyone, Masons included. V1 is only for Masons and their families, and sends everyone else here.

**Stage:** working test version for Washington (December 30, 2026). Use made-up information only. Arizona is a "not ready yet" page until its forms are in.

**Address:** https://broadmeadowaspects.github.io/benefits-helper-demo/v2/

## The idea

1. A friendly guide, the state bird, takes the person on a short trip through their state.
2. Each picture they take (ID, Medicare card, Social Security letter) fills in part of a real form right away.
3. Only what the papers didn't answer gets asked, one tap at a time.
4. Near the end, the guide shares something they may not know about, such as a national parks pass.
5. They look the forms over, sign, and send them. The app never sends anything.

Every state works the same way. The bird, places, colors, forms and rules change. Washington and Arizona come first.

## Rules to keep

- Simple first. Never overwhelm.
- A question nobody answered stays blank on the form. It is never filled in as "No."
- Nothing read from a picture is used until the person says it's right.
- Say "may fit," never "you qualify."
- Every amount, limit and phone number comes from the official source, with the date it was checked.
- Answers stay on the person's phone.

See [SCOPE.md](SCOPE.md) for what V2 covers.

## What works

- Reads an ID, a Medicare card and a Social Security letter on the phone, and asks "Did I read that right?" before using anything.
- Fills in four official forms: phone discount (FCC 5629), Medicare costs (HCA 18-005), food help (DSHS 14-001) and property tax (DOR 64 0002).
- Nine tap questions, then what may fit, using V1's program limits.
- Follow-up for each mailed form: a date to check, what to say on the phone, and what to do after a yes, a no or "we need more."
- More help for you: 21 Washington services, with the ones that fit listed first.
- A travel passport with 12 stamps. Stamps are for what the person does, never for what an office decides. They show only after a step is done, on a resting screen, never as a pop-up. The first one comes with a short intro.
- Reminders by calendar file. Willa's own pop-ups only show while the app is open.

## Before real people use it

- Lock the saved answers and pictures. They stay on the phone, but they aren't locked yet the way V1's are.
- Test the reader on real cards and letters. So far it has only seen made-up ones.
- Pop-ups that arrive when the app is closed need a small server. That means deciding what, if anything, leaves the phone.
- Have someone who knows the programs check the wording and every number.

## For whoever builds it

- `app.js` is the app, `services.js` is the More help list, `scan.js` reads papers, and `art.js` holds the drawings (made by a script).
- `bills.js`, `typing.js` and `worker.js` started as V1's copies. The form filler, reader files and blank forms are read from V1's folders above.
- After any change, give `VERSION` in `sw.js` a new value so installed copies update.
- The Tools link at the top jumps ahead in time, loads a made-up person, or starts over.

- Keep all V2 files in this folder. Don't change V1's files in the folder above.
- V1 and V2 share one web address, so they share browser storage. Give V2 its own names for its database and saved settings.
- V1 deletes any offline cache whose name starts with `benefits-helper-`. Start V2's cache names with something else, such as `bh2-`.

The lettering is National Park (OFL, see `fonts/LICENSE.txt`).
