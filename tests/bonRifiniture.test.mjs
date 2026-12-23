// Rifiniture del buono (23/12/2026): corsivo del sito in Print, importo scelto leggibile.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("buono, rifiniture", () => {
  it("/print/bon-cadeau carica il corsivo del bon.json come «BonCorsivo»", () => {
    const src = readFileSync("src/pages/print/bon-cadeau.astro", "utf8");
    expect(src).toMatch(/F\.corsivo && `@font-face \{ font-family: "BonCorsivo"/);
  });
  it("in modo neutro l'importo scelto non eredita il colore del testo", () => {
    const src = readFileSync("src/components/BonNelSito.astro", "utf8");
    expect(src).toContain('.bc-sito--neutro .bc-chip:not([aria-pressed="true"]) { color: inherit; }');
    expect(src).not.toMatch(/\.bc-sito--neutro \.bc-chip \{ color: inherit; \}/);
  });
});
