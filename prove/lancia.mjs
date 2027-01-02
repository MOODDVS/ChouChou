/**
 * LE PROVE NEL BROWSER — `npm run prova` (1/1/2027).
 *
 *     npm run prova                   tutti i giri
 *     npm run prova -- commandes      solo i giri col nome che contiene «commandes»
 *     npm run prova -- --veloce       senza rifare la build (l'ultima va bene)
 *     npm run prova -- --guarda       col browser visibile, piano
 *     npm run prova -- --se-serve     niente, se questo codice e' gia' passato
 *                                     (lo usa `sync-clienti.sh`)
 *
 * Costruisce il motore, lo accende contro un Postgres in memoria e fa quello
 * che fa un ristoratore: clicca. I test di `npm test` leggono il codice e le
 * regole; questi si accorgono di un pulsante che non si accende. Sono nati
 * perche' dal 16/12/2026 «+ Commande» non si poteva confermare, e 1.650 test
 * erano verdi.
 *
 * ⚠️ Non tocca NESSUN database vero: le chiavi del tuo .env si coprono una per
 * una, e `senza-rete.mjs` chiude la rete al server sotto prova.
 */
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const RADICE = resolve(import.meta.dirname, "..");
const CASA = join(RADICE, "node_modules/.cache/prova");
const FOTO = join(CASA, "foto");
const PORTA_DB = 54399, PORTA = 54400;
const ATTREZZI = { "playwright-core": "1.66.1", "@electric-sql/pglite": "0.6.4" };
const arg = process.argv.slice(2);
const filtri = arg.filter((a) => !a.startsWith("--"));
const veloce = arg.includes("--veloce"), guarda = arg.includes("--guarda");
mkdirSync(FOTO, { recursive: true });
/* Il fuso del ristorante finto. Cambiarlo prova un'altra ora del giorno senza
   aspettarla: PROVA_FUSO=Asia/Tokyo npm run prova */
const FUSO = (process.env.PROVA_FUSO ||= "Europe/Brussels");
process.chdir(RADICE);
// Il messaggio e basta: PGlite, a lasciarlo fare, stampa tutto il suo codice.
process.on("uncaughtException", (e) => { console.log(`\n✗ ${e.message}\n${String(e.stack).split("\n").filter((r) => r.includes("/prove/")).slice(0, 4).join("\n")}`); process.exit(1); });

/* ---------- gia' provato? ----------
   L'impronta di tutto quello che decide l'esito. Non il commit: si prova
   anche PRIMA di committare, e il codice e' lo stesso. */
const PASSATO = join(CASA, "passato");
const impronta = (() => {
  const h = createHash("sha256");
  const giu = (p) => {
    if (!existsSync(p)) return;
    if (!statSync(p).isDirectory()) { h.update(p).update(readFileSync(p)); return; }
    for (const n of readdirSync(p).sort()) if (n !== ".DS_Store") giu(join(p, n));
  };
  for (const p of ["src", "supabase/TUTTO.sql", "prove", "astro.config.mjs", "package-lock.json"]) giu(p);
  return h.digest("hex");
})();
if (arg.includes("--se-serve") && existsSync(PASSATO) && readFileSync(PASSATO, "utf8") === impronta) {
  console.log("✓ prove nel browser: questo codice e' gia' passato.");
  process.exit(0);
}

/* ---------- gli attrezzi ----------
   ⚠️ NON in package.json: quello arriva ai tredici clienti e al server, che
   scaricherebbero 40 MB per niente a ogni `npm ci`. Si mettono da parte alla
   prima volta, nella cartella di cache. */
const casaAttrezzi = join(CASA, "attrezzi");
const lista = JSON.stringify({ private: true, dependencies: ATTREZZI });
if (!existsSync(join(casaAttrezzi, "node_modules")) || readFileSync(join(casaAttrezzi, "package.json"), "utf8") !== lista) {
  console.log("• Prima volta: scarico gli attrezzi delle prove (40 MB, una volta sola)…");
  mkdirSync(casaAttrezzi, { recursive: true });
  writeFileSync(join(casaAttrezzi, "package.json"), lista);
  execFileSync("npm", ["install", "--silent", "--no-audit", "--no-fund"], { cwd: casaAttrezzi, stdio: "inherit" });
}
const chiede = createRequire(join(casaAttrezzi, "package.json"));
const { chromium } = chiede("playwright-core");
process.env.PROVA_PGLITE = pathToFileURL(join(casaAttrezzi, "node_modules/@electric-sql/pglite/dist/index.js")).href;

/* ---------- l'ambiente: solo valori finti ---------- */
const finti = {
  SUPABASE_URL: `http://127.0.0.1:${PORTA_DB}`, PUBLIC_SUPABASE_URL: `http://127.0.0.1:${PORTA_DB}`,
  SUPABASE_SERVICE_KEY: "prova-servizio", SUPABASE_ANON_KEY: "prova-anon", PUBLIC_SUPABASE_ANON_KEY: "prova-anon",
  PUBLIC_SITE_URL: `http://127.0.0.1:${PORTA}`, CRON_SECRET: "prova",
  STRIPE_SECRET_KEY: "sk_test_prova", STRIPE_WEBHOOK_SECRET: "whsec_prova",
  RESEND_API_KEY: "re_prova", RESEND_FROM: "Prova <prova@example.com>",
};
const ambiente = { ...process.env, ...finti, PROVA_PORTA: String(PORTA_DB), HOST: "127.0.0.1", PORT: String(PORTA), ASTRO_TELEMETRY_DISABLED: "1" };
// Ogni nome che il codice legge, o che sta nel .env, e non e' finto: vuoto.
const nomi = new Set();
for (const f of [".env", ".env.local", ".env.production"]) {
  if (existsSync(f)) for (const m of readFileSync(f, "utf8").matchAll(/^\s*(?:export\s+)?([A-Za-z_][\w]*)\s*=/gm)) nomi.add(m[1]);
}
(function cerca(dir) {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (d.isDirectory()) cerca(p);
    else if (/\.(ts|tsx|astro|mjs)$/.test(d.name)) for (const m of readFileSync(p, "utf8").matchAll(/\benv\.([A-Z][A-Z0-9_]+)/g)) nomi.add(m[1]);
  }
})("src");
for (const n of ["NODE_ENV", "PROD", "DEV", "MODE", "SITE", "BASE_URL", "SSR"]) nomi.delete(n);
for (const n of nomi) if (!(n in finti)) ambiente[n] = "";

/* A un quarto a mezzanotte il ristorante non ha piu' orari per oggi, e le
   prove su «oggi» non avrebbero dove cliccare. */
if (new Date().toLocaleTimeString("en-GB", { timeZone: FUSO }) >= "23:25:00") {
  console.log("✗ Troppo vicino a mezzanotte per provare gli ordini di «oggi»: rilancia dopo le 00:00.");
  process.exit(1);
}

/* ---------- build ---------- */
const BUILD = join(CASA, "build");
if (!veloce || !existsSync(join(BUILD, "server/entry.mjs"))) {
  process.stdout.write("• Costruisco il motore… ");
  const t0 = Date.now();
  try {
    execFileSync("npx", ["astro", "build", "--config", "prove/astro.config.mjs", "--outDir", BUILD], { env: ambiente, stdio: "pipe", maxBuffer: 1 << 28 });
  } catch (e) {
    console.log("✗\n" + String(e.stdout).slice(-3000) + String(e.stderr).slice(-3000));
    process.exit(1);
  }
  console.log(`${Math.round((Date.now() - t0) / 1000)} s`);
}

/* ---------- si accende ---------- */
const { avviaSupabase } = await import("./finto-supabase.mjs");
const { semina } = await import("./semina.mjs");
const db = await avviaSupabase({ porta: PORTA_DB, schema: join(RADICE, "supabase/TUTTO.sql") });
await semina(db);

let registro = "";
const server = spawn(process.execPath, ["--import", pathToFileURL(join(RADICE, "prove/senza-rete.mjs")).href, join(BUILD, "server/entry.mjs")], { env: { ...ambiente, NODE_ENV: "production" }, cwd: RADICE });
server.stdout.on("data", (d) => (registro += d));
server.stderr.on("data", (d) => (registro += d));
const spegni = () => { server.kill(); };
process.on("exit", spegni);
process.on("SIGINT", () => process.exit(130));
const B = `http://127.0.0.1:${PORTA}`;
for (let i = 0; ; i++) {
  try { await fetch(`${B}/admin/login`); break; } catch { /* non ancora */ }
  if (i > 60 || server.exitCode !== null) { console.log("✗ il motore non si accende:\n" + registro.slice(-3000)); process.exit(1); }
  await new Promise((r) => setTimeout(r, 250));
}

/* ---------- il browser ---------- */
const opz = { headless: !guarda, slowMo: guarda ? 250 : 0 };
let browser;
try {
  browser = await chromium.launch(process.env.PROVA_CHROME ? { ...opz, executablePath: process.env.PROVA_CHROME } : { ...opz, channel: "chrome" });
} catch (e) {
  console.log("✗ Non trovo Google Chrome su questo computer. Installalo, oppure indica il percorso con PROVA_CHROME=…\n" + String(e.message).split("\n")[0]);
  process.exit(1);
}

/* ---------- i giri ---------- */
const MISURE = { pc: { width: 1280, height: 850 }, ipad: { width: 1133, height: 744 }, telefono: { width: 390, height: 844 } };
let fatti = 0; const rotti = [];

/** Una finestra nuova, gia' dentro come `chi` (o fuori, con `null`). */
async function finestra({ misura = "pc", chi = "capo@prova.test" } = {}) {
  const ctx = await browser.newContext({ viewport: MISURE[misura], hasTouch: misura !== "pc", isMobile: misura === "telefono", locale: "fr-BE", timezoneId: FUSO });
  ctx.setDefaultTimeout(8000);
  if (chi) {
    const s = db.sessione(chi);
    await ctx.addCookies([{ name: "mdd_at", value: s.access_token, domain: "127.0.0.1", path: "/admin" }]);
    await ctx.addInitScript((v) => { try { localStorage.setItem("sb-127-auth-token", v); } catch { /* cornice */ } }, JSON.stringify(s));
  }
  const p = await ctx.newPage();
  p.errori = [];
  p.rifiuti = []; // le API che hanno detto no: si leggono solo se un passo fallisce
  p.on("pageerror", (e) => p.tollera?.test(e.message) || p.errori.push(`errore JS: ${e.message.slice(0, 200)}`));
  p.on("console", (m) => { if (m.type() === "error" && /Content Security Policy|Refused to/.test(m.text())) p.errori.push(m.text().slice(0, 200)); });
  p.on("response", (r) => { if (r.url().startsWith(B) && r.status() >= 500) p.errori.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  p.on("response", async (r) => {
    const u = new URL(r.url());
    if (r.url().startsWith(B) && u.pathname.startsWith("/api/") && r.status() >= 400) p.rifiuti.push(`${r.status()} ${r.request().method()} ${u.pathname}: ${(await r.text().catch(() => "")).slice(0, 160)}`);
  });
  return p;
}

const giri = readdirSync(join(RADICE, "prove/giri")).filter((f) => f.endsWith(".mjs") && (!filtri.length || filtri.some((x) => f.includes(x)))).sort();
for (const f of giri) {
  const { default: giro, nome = f } = await import(`./giri/${f}`);
  console.log(`\n▶ ${nome}`);
  let p = null;
  const passo = async (cosa, fn) => {
    fatti++;
    const prima = db.uscite.length;
    if (p) p.rifiuti.length = 0;
    try {
      await fn();
      if (p?.errori.length) throw new Error(p.errori.splice(0).join(" · "));
      const buchi = db.uscite.slice(prima).filter((x) => x.verso === "buco");
      if (buchi.length) throw new Error(buchi[0].via);
      console.log(`  ✓ ${cosa}`);
    } catch (e) {
      const foto = join(FOTO, `${f.replace(".mjs", "")}-${String(fatti).padStart(3, "0")}.png`);
      await p?.screenshot({ path: foto }).catch(() => {});
      if (p) p.errori.length = 0;
      rotti.push({ nome, cosa, foto });
      console.log(`  ✗ ${cosa}\n      ${String(e.message).replace(/\x1b\[\d+m/g, "").split("\n").slice(0, 6).join("\n      ")}${p?.rifiuti.length ? `\n      le API hanno risposto: ${p.rifiuti.join(" · ")}` : ""}\n      foto: ${foto}`);
    }
  };
  await giro({
    B, db, passo,
    apri: async (o) => { await p?.context().close(); p = await finestra(o); return p; },
  }).catch((e) => { rotti.push({ nome, cosa: "il giro si e' fermato" }); console.log(`  ✗ il giro si e' fermato: ${e.message.split("\n")[0]}`); });
  await p?.context().close();
}

await browser.close();
spegni();
await db.chiudi();
writeFileSync(join(CASA, "server.log"), registro);
/* Lo schema e' quello vero: una domanda rifiutata e' un nome di colonna
   sbagliato, o un dato che il database non vuole. Spesso il codice ha un
   ripiego e sullo schermo non si vede: si dice qui. */
if (db.rifiuti.size) {
  console.log("\n⚠ Domande rifiutate dal database (da guardare, non fermano il deploy):");
  for (const [k, n] of db.rifiuti) console.log(`   – ${k}${n > 1 ? ` (×${n})` : ""}`);
}
console.log(`\n${"═".repeat(54)}`);
if (rotti.length) {
  console.log(`✗ ${rotti.length} prove rotte su ${fatti}:`);
  for (const r of rotti) console.log(`   – ${r.nome}: ${r.cosa}`);
  console.log(`Il registro del motore: ${join(CASA, "server.log")}\nNON fare il deploy finche' non e' chiaro il perche'.`);
  process.exit(1);
}
if (!filtri.length && !veloce) writeFileSync(PASSATO, impronta);
console.log(`✓ ${fatti} prove passate. Si puo' fare il deploy.`);
process.exit(0);
