# Benefits Helper (test version)

An installable web app demo: plain questions, what may fit, and official forms filled in and ready to sign.
Answers stay locked on the person's own phone; nothing is sent anywhere. Only made-up sample people are included.

This repository holds the built app (served by GitHub Pages). These files are the source for the
"Porch light" design (December 28, 2026). Do not rebuild over them with the older `masonic-app/build.py`.

To change the helper's name, the Mason contact details, the plain program names or the test label, edit `plain.js`.
After any change, give `VERSION` in `sw.js` a new value so installed copies update.

Third-party pieces: Pyodide 0.27.7 (MPL-2.0), pypdf (BSD), reportlab (BSD), scrypt-js (MIT, see vendor/),
Red Hat Display (OFL, see fonts/), and the BIP-39 English word list (MIT), adapted.
