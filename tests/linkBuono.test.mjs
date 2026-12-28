// Il link «Bon cadeau» nei siti (28/12/2026).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { percorsoBuonoPer, testoLinkBuono } from "../src/lib/linkBuonoRegole.ts";

describe("percorsoBuonoPer", () => {
  it("la pagina nella lingua se il sito ce l'ha", () => {
    expect(percorsoBuonoPer("en", ["en", "nl", "es"], "/bon-cadeau")).toBe("/en/bon-cadeau");
  });
  it("se no la pagina base con ?lang=", () => {
    expect(percorsoBuonoPer("it", [], "/bon-cadeau")).toBe("/bon-cadeau?lang=it");
    expect(percorsoBuonoPer("fr", [], "/gift-card")).toBe("/gift-card?lang=fr");
  });
  it("senza lingua o con una lingua strana: la pagina base", () => {
    expect(percorsoBuonoPer(undefined, ["en"], "/bon-cadeau")).toBe("/bon-cadeau");
    expect(percorsoBuonoPer("x\"><", [], "/bon-cadeau")).toBe("/bon-cadeau");
  });
});

describe("testoLinkBuono", () => {
  it("nelle lingue dei siti, francese di riserva", () => {
    expect(testoLinkBuono("fr")).toBe("Bon cadeau");
    expect(testoLinkBuono("en")).toBe("Gift card");
    expect(testoLinkBuono("nl")).toBe("Cadeaubon");
    expect(testoLinkBuono("de")).toBe("Bon cadeau");
  });
});

describe("linkBuono", () => {
  it("compare solo con la vendita aperta (stato «modulo» della pagina del buono)", () => {
    const src = readFileSync("src/lib/linkBuono.ts", "utf8");
    expect(src).toMatch(/statoPaginaBuono\(request\)\) !== "modulo"\) return null/);
    expect(src).toMatch(/query: "\?raw"/);
  });
  it("il componente non stampa niente senza link", () => {
    const src = readFileSync("src/components/LinkBuono.astro", "utf8");
    expect(src).toMatch(/\{l && <a href=\{l\.href\}/);
  });
});
