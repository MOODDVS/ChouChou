// I colori della pagina del buono dal bon.json del sito (28/12/2026).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { accentiBuono } from "../src/lib/bonAccento.ts";

describe("accentiBuono", () => {
  it("carta dal tagliando, scritte dall'accento", () => {
    expect(accentiBuono({ accento: "#6a934f", tagliando: "#435d32" }, "#000000")).toEqual({ carta: "#435d32", testo: "#6a934f" });
  });
  it("senza tagliando tutto dall'accento del buono", () => {
    expect(accentiBuono({ accento: "#cda157" }, "#000000")).toEqual({ carta: "#cda157", testo: "#cda157" });
  });
  it("senza bon.json o con colori non validi: l'accento del pannello", () => {
    expect(accentiBuono(undefined, "#b8862b")).toEqual({ carta: "#b8862b", testo: "#b8862b" });
    expect(accentiBuono({ accento: "rosso", tagliando: "#12" }, "#b8862b")).toEqual({ carta: "#b8862b", testo: "#b8862b" });
  });
});

describe("BonNelSito", () => {
  it("legge il bon.json del sito in modo neutro", () => {
    const src = readFileSync("src/components/BonNelSito.astro", "utf8");
    expect(src).toMatch(/accentiBuono\(coloriBon, coloreTema\(brand\.tema, "accent"\)\)/);
    expect(src).toContain("`--sc-accento-testo:${accTesto}`");
  });
});
