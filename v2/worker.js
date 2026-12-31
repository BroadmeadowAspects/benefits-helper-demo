/* V2: the engine, blank forms and PDF tools are shared with Version 1, in the folder above (../). */
/* The forms engine, running beside the screens so they never freeze.
 * It starts Python (Pyodide) from the app's own files, loads the forms tool, and answers four requests:
 * catalog, state, fill and ping. Nothing here talks to the internet: every file comes from the app itself.
 */
importScripts("../pyodide/pyodide.js");

let py = null;
let booting = null;

function post(msg) { self.postMessage(msg); }
function progress(step, pct) { post({ type: "progress", step, pct }); }

async function getBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
  return new Uint8Array(await r.arrayBuffer());
}

async function boot() {
  progress("Starting the forms engine", 5);
  py = await loadPyodide({ indexURL: new URL("../pyodide/", self.location.href).href, fullStdLib: false });
  progress("Loading the PDF tools", 45);
  for (const w of ["../py/pypdf.whl", "../py/reportlab.whl"]) {
    py.unpackArchive(await getBytes(w), "wheel");
  }
  progress("Loading the questions and forms tool", 70);
  py.FS.mkdirTree("/app");
  py.unpackArchive(await getBytes("../py/tool.zip"), "zip", { extractDir: "/app" });
  py.FS.mkdirTree("/work");
  await py.runPythonAsync(`
import sys, os
os.environ["MRS_TOOL"] = "/app/tool"
sys.path[:0] = ["/app", "/app/stubs"]
import app_engine
`);
  progress("Ready", 100);
}

async function ensure() {
  if (!booting) booting = boot();
  return booting;
}

function call(fn, ...args) {
  const f = py.globals.get("app_engine")[fn];
  const out = f(...args);
  return typeof out === "string" ? JSON.parse(out) : out;
}

async function fill(recJson, sample, key) {
  const need = call("forms_needed", recJson, key || null);
  let i = 0;
  for (const path of need) {
    i++;
    progress(`Loading blank form ${i} of ${need.length}`, Math.round((i / (need.length + 2)) * 100));
    const name = path.split("/").pop();
    const target = "/app/tool/" + path;
    try { py.FS.stat(target); continue; } catch (e) { /* not loaded yet */ }
    try {
      py.FS.writeFile(target, await getBytes("../forms/" + name));
    } catch (e) { /* reported as skipped by the engine */ }
  }
  progress("Filling in your forms", 90);
  const res = call("fill", recJson, !!sample, key || null);
  const files = [];
  for (const f of res.files) {
    const bytes = py.FS.readFile(res.dir + "/" + f);
    files.push({ name: f, bytes });
    py.FS.unlink(res.dir + "/" + f);
  }
  try { py.FS.unlink(res.dir + "/reviews.json"); py.FS.rmdir(res.dir); } catch (e) { /* already gone */ }
  res.files = files;
  return res;
}

async function billForm(valuesJson, code) {
  const target = `/app/tool/forms/official/${code}.pdf`;
  try { py.FS.stat(target); } catch (e) { py.FS.mkdirTree("/app/tool/forms/official"); py.FS.writeFile(target, await getBytes(`../forms/${code}.pdf`)); }
  const res = call("bill_fill", valuesJson, code);
  const bytes = py.FS.readFile(res.path);
  py.FS.unlink(res.path);
  if (res.no_match.length) throw new Error("This form has changed: " + res.no_match.slice(0, 3).join(", "));
  return { bytes, filled: res.filled };
}

self.onmessage = async (ev) => {
  const { id, fn, args } = ev.data;
  try {
    await ensure();
    let result;
    if (fn === "ping") result = true;
    else if (fn === "fill") result = await fill(args[0], args[1], args[2]);
    else if (fn === "billForm") result = await billForm(args[0], args[1]);
    else result = call(fn, ...(args || []));
    const transfer = fn === "fill" ? result.files.map((f) => f.bytes.buffer) : [];
    self.postMessage({ id, result }, transfer);
  } catch (e) {
    post({ id, error: String((e && e.message) || e).slice(-3000) });
  }
};
