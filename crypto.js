/* Locking, the same way as the laptop tool (masonic-forms/mrs/crypto.py).
 *
 * A locked copy (.mrs) is: "MRS1" + 16-byte salt + 12-byte nonce + AES-256-GCM ciphertext,
 * with the key from scrypt(passphrase, salt, N=2^15, r=8, p=1) and "MRS1" as the extra checked data.
 * The laptop tool opens a copy made here, and this app opens one made there.
 *
 * Inside the app, the person's file is locked with a random file key. Each way in (passphrase,
 * recovery card, supporter key) is that file key, locked in the same MRS1 format with its own secret.
 * Adding or removing one way in never changes the others.
 */
(function (root) {
  const MAGIC = new Uint8Array([77, 82, 83, 49]); // "MRS1"
  const N = 1 << 15, R = 8, P = 1;
  const te = new TextEncoder(), td = new TextDecoder();
  const subtle = (root.crypto || globalThis.crypto).subtle;
  const rand = (n) => (root.crypto || globalThis.crypto).getRandomValues(new Uint8Array(n));

  function scryptLib() {
    return root.scrypt || globalThis.scrypt;
  }

  async function keyFrom(secret, salt, onProgress) {
    const raw = await scryptLib().scrypt(te.encode(secret), salt, N, R, P, 32, (p) => { if (onProgress) onProgress(p); });
    return subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  }

  function join(...parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let i = 0;
    for (const p of parts) { out.set(p, i); i += p.length; }
    return out;
  }

  /** Lock bytes with a secret (passphrase or recovery code). Same format as the laptop tool. */
  async function lockBytes(bytes, secret, onProgress) {
    const salt = rand(16), nonce = rand(12);
    const key = await keyFrom(secret, salt, onProgress);
    const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: MAGIC }, key, bytes));
    return join(MAGIC, salt, nonce, ct);
  }

  async function unlockBytes(blob, secret, onProgress) {
    blob = new Uint8Array(blob);
    for (let i = 0; i < 4; i++) if (blob[i] !== MAGIC[i]) throw new Error("not-a-locked-file");
    const salt = blob.slice(4, 20), nonce = blob.slice(20, 32), ct = blob.slice(32);
    const key = await keyFrom(secret, salt, onProgress);
    try {
      return new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: nonce, additionalData: MAGIC }, key, ct));
    } catch (e) {
      throw new Error("wrong-secret");
    }
  }

  /** A locked copy (.mrs) of the person's answers, for "Export my file". */
  async function lockRecord(record, passphrase, onProgress) {
    return lockBytes(te.encode(JSON.stringify(record, null, 1)), passphrase, onProgress);
  }

  async function unlockRecord(blob, passphrase, onProgress) {
    return JSON.parse(td.decode(await unlockBytes(blob, passphrase, onProgress)));
  }

  // ---- inside the app: a random file key, locked once per way in
  function newFileKey() { return rand(32); }

  async function importFileKey(raw) {
    return subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  }

  async function seal(obj, fileKey) {
    const nonce = rand(12);
    const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: MAGIC }, fileKey, te.encode(JSON.stringify(obj))));
    return join(nonce, ct);
  }

  async function open(sealed, fileKey) {
    sealed = new Uint8Array(sealed);
    const pt = await subtle.decrypt({ name: "AES-GCM", iv: sealed.slice(0, 12), additionalData: MAGIC }, fileKey, sealed.slice(12));
    return JSON.parse(td.decode(new Uint8Array(pt)));
  }

  async function sealBytes(bytes, fileKey) {
    const nonce = rand(12);
    const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: MAGIC }, fileKey, bytes));
    return join(nonce, ct);
  }

  async function openBytes(sealed, fileKey) {
    sealed = new Uint8Array(sealed);
    return new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: sealed.slice(0, 12), additionalData: MAGIC }, fileKey, sealed.slice(12)));
  }

  /** A recovery code for the printed card: 20 letters and digits in groups of 4 (about 100 bits). */
  function recoveryCode() {
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I, so it reads aloud cleanly
    const b = rand(20);
    let s = "";
    for (let i = 0; i < 20; i++) s += A[b[i] % 32] + (i % 4 === 3 && i < 19 ? "-" : "");
    return s;
  }

  function cleanRecovery(s) {
    const t = String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return t.match(/.{1,4}/g) ? t.match(/.{1,4}/g).join("-") : t;
  }

  /** Four plain words, picked at random from the app's word list. */
  function passphrase(words) {
    const out = [];
    const b = new Uint32Array(4);
    (root.crypto || globalThis.crypto).getRandomValues(b);
    for (const x of b) out.push(words[x % words.length]);
    return out.join(" ");
  }

  root.MRSCrypto = { lockBytes, unlockBytes, lockRecord, unlockRecord, newFileKey, importFileKey, seal, open, sealBytes, openBytes, recoveryCode, cleanRecovery, passphrase };
})(typeof self !== "undefined" ? self : globalThis);
