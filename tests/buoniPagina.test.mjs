// La pagina del buono regalo: modulo, «chiuso» o sparita (23/12/2026).
import { describe, it, expect } from "vitest";
import { decidiPaginaBuono, eUnaPaginaBuono, unAnnoPrima } from "../src/lib/buoniPaginaRegole.ts";

describe("decidiPaginaBuono", () => {
  it("vendita aperta: il modulo, sempre", () => {
    expect(decidiPaginaBuono({ aperta: true, attivi: false, recenti: false })).toBe("modulo");
  });
  it("chiusa con buoni validi o recenti: resta e dice di chiedere", () => {
    expect(decidiPaginaBuono({ aperta: false, attivi: true, recenti: false })).toBe("chiuso");
    expect(decidiPaginaBuono({ aperta: false, attivi: false, recenti: true })).toBe("chiuso");
  });
  it("chiusa senza buoni, o vecchi di piu' di un anno: sparisce", () => {
    expect(decidiPaginaBuono({ aperta: false, attivi: false, recenti: false })).toBe("sparita");
  });
});

describe("eUnaPaginaBuono", () => {
  it("le pagine del buono in ogni lingua", () => {
    for (const p of ["/bon-cadeau", "/bon-cadeau/", "/gift-card", "/en/bon-cadeau", "/nl/bon-cadeau", "/bon", "/bon/", "/en/bon"]) {
      expect(eUnaPaginaBuono(p)).toBe(true);
    }
  });
  it("non tocca le altre", () => {
    for (const p of ["/", "/bonjour", "/print/bon-cadeau", "/api/bon-cadeau", "/admin/bon", "/bon-cadeau/x", "/order", "/menu"]) {
      expect(eUnaPaginaBuono(p)).toBe(false);
    }
  });
});

describe("unAnnoPrima", () => {
  it("stesso istante, un anno prima", () => {
    expect(unAnnoPrima(new Date("2026-12-23T10:00:00Z"))).toBe("2025-12-23T10:00:00.000Z");
  });
});
