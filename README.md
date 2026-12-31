# Benefits Helper

One goal, two versions: help people find the benefits they've earned and get the forms filled in.

| | V1 | V2 |
| --- | --- | --- |
| Who it's for | Masons | Everyone |
| Stage | Working test version, kept as is | Design only |
| Files | This folder | [`v2/`](v2/) |
| Address | https://broadmeadowaspects.github.io/benefits-helper-demo/ | https://broadmeadowaspects.github.io/benefits-helper-demo/v2/ |

New design work goes in V2. The rest of this file is about V1.

# V1 (test version)

An installable web app demo: plain questions, what may fit, and official forms filled in and ready to sign.
Answers stay locked on the person's own phone; nothing is sent anywhere. Only made-up sample people are included.

This repository holds the built app (served by GitHub Pages). These files are the source for the
"Porch light" design (December 28, 2026). Do not rebuild over them with the older `masonic-app/build.py`.

To change the helper's name, the Mason contact details, the plain program names or the test label, edit `plain.js`.
Everyday bills (food, medicine, utilities, property tax, phone) live in `bills.js`. Its income limits and prices change every
year: check each one against the agency's page, then update `CHECKED` at the top. `typing.js` adds slashes and dashes as people type.
After any change, give `VERSION` in `sw.js` a new value so installed copies update.

Third-party pieces: Pyodide 0.27.7 (MPL-2.0), pypdf (BSD), reportlab (BSD), scrypt-js (MIT, see vendor/),
Red Hat Display (OFL, see fonts/), and the BIP-39 English word list (MIT), adapted.

## Reading a paper

`scan.js` reads a picture of a Medicare card, a Social Security letter or a power bill, on the phone, with no internet. Pictures and what is
read from them are never sent anywhere. Each paper is looked at more than once: a fact that two looks don't agree on is marked "Hard to read",
and nothing is used until the person taps "Yes, that's right". The text reader is Tesseract.js 7.0.0 (Apache 2.0, `ocr/LICENSE.txt`) with its
English data. Tested only with made-up papers; real layouts may differ.
