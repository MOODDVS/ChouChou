/**
 * OGNI COLONNA CHIESTA DAL CODICE ESISTE NELLO SCHEMA.
 *
 * Dal 3/10/2026 al 2/1/2027 nessun cliente ha potuto annullare un ordine dal
 * link dell'email: la lettura chiedeva `numero`, che non c'e' mai stata, e il
 * database rispondeva di no in silenzio. Si legge il codice, senza eseguirlo:
 * si guardano solo gli elenchi scritti per esteso (o in una costante dello
 * stesso file); quelli composti a pezzi li trovano gli altri giri.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
export const nome = "Colonne";

function file(dir, out = []) {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (d.isDirectory()) { if (d.name !== "zz") file(p, out); } else if (/\.(ts|astro)$/.test(d.name)) out.push(p);
  }
  return out;
}

export default async function ({ db, passo }) {
  const col = {};
  for (const r of await db.sql("select table_name t, column_name c from information_schema.columns where table_schema = 'public'")) (col[r.t] ??= new Set()).add(r.c);
  await passo("le colonne lette esistono tutte", async () => {
    const mancano = []; let viste = 0;
    for (const f of file("src")) {
      const t = readFileSync(f, "utf8");
      // Le costanti fatte solo di testo, anche spezzato su piu' righe col «+».
      // Lo stesso nome due volte nel file (due funzioni): non si sa quale, si lascia.
      const cost = new Map();
      for (const m of t.matchAll(/const\s+(\w+)\s*(?::\s*string)?\s*=\s*((?:"[^"]*"|`[^`$]*`)(?:\s*\+\s*(?:"[^"]*"|`[^`$]*`))*)\s*;/g)) cost.set(m[1], cost.has(m[1]) ? "" : [...m[2].matchAll(/["`]([^"`]*)["`]/g)].map((x) => x[1]).join(""));
      const guarda = (tab, arg, pos) => {
        const testo = /^["`]/.test(arg) ? arg.slice(1, -1) : cost.get(arg);
        if (!col[tab] || !testo || testo.includes("$") || testo.includes("(")) return;
        viste++;
        for (const pezzo of testo.split(",")) {
          const c = pezzo.trim().split(":").pop().split(/::|->/)[0].trim();
          if (c && c !== "*" && !col[tab].has(c)) mancano.push(`${f}:${t.slice(0, pos).split("\n").length} ${tab}.${c}`);
        }
      };
      const ARG = String.raw`("[^"]*"|\`[^\`]*\`|\w+)`;
      for (const m of t.matchAll(new RegExp(String.raw`\b(?:leggi|leggiTab)\(\s*"(\w+)"\s*,\s*[\w.()]+\s*,\s*${ARG}`, "g"))) guarda(m[1], m[2], m.index);
      for (const m of t.matchAll(new RegExp(String.raw`\.from\(\s*"(\w+)"\s*\)\s*\.select\(\s*${ARG}`, "g"))) guarda(m[1], m[2], m.index);
    }
    assert.ok(viste > 100, `ho riconosciuto solo ${viste} letture: il controllo non vede piu' niente`);
    assert.deepEqual(mancano, [], mancano.join("\n"));
  });
}
