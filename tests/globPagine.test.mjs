/**
 * `import.meta.glob` SULLE PAGINE SOLO CON `?raw` (22/12/2026).
 *
 * Un glob senza `?raw` aggancia le pagine trovate al grafo di chi lo chiama,
 * e Astro porta il loro CSS dentro le pagine che importano quel file: su 450
 * Gradi il layout della Vetrina (via `lib/marchioBuono.ts`) finiva nel buono
 * da stampare e nel pannello, coi testi in Times. Al motore servono solo i
 * NOMI dei file: `{ query: "?raw", import: "default" }`.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const file = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? file(p) : /\.(ts|astro|mjs)$/.test(n) ? [p] : [];
});

test("ogni glob sulle pagine del sito porta ?raw", () => {
  const storti = [];
  for (const f of file("src")) {
    const s = readFileSync(f, "utf8");
    for (const m of s.matchAll(/import\.meta\.glob\(([^)]*)\)/g)) {
      if (/pages\//.test(m[1]) && !/query:\s*"\?raw"/.test(m[1])) storti.push(`${f}: ${m[0].slice(0, 90)}`);
    }
  }
  assert.deepEqual(storti, []);
});
