// Gli ordini online sì/no (30/12/2026, `orders_online`).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { eUnaPaginaOrdine, percorsoOrdinePer, testoLinkOrdine } from "../src/lib/ordiniPaginaRegole.ts";
import { RIPIEGO_ORDINI, CHIAVI_ORDINI, acceso } from "../src/lib/ordiniRegole.ts";
import { adminT, ADMIN_LANG_CODES } from "../src/i18n/admin.ts";

describe("quali pagine spariscono", () => {
  it("la pagina per ordinare, in ogni lingua, e /commander", () => {
    for (const p of ["/order", "/order/", "/en/order", "/it/order/", "/commander", "/nl/commander"]) expect(eUnaPaginaOrdine(p), p).toBe(true);
  });
  it("NON conferma e annullamento degli ordini gia' fatti, ne' il tavolo", () => {
    for (const p of ["/order-confirm", "/en/order-confirm", "/order/cancel", "/order-cancel", "/en/order-cancel", "/table", "/admin/orders", "/api/checkout", "/orders"]) {
      expect(eUnaPaginaOrdine(p), p).toBe(false);
    }
  });
});

describe("l'interruttore", () => {
  it("acceso di ripiego: i siti online non perdono la pagina il giorno del deploy", () => {
    expect(RIPIEGO_ORDINI.orders_online).toBe("1");
    expect(acceso(undefined, "orders_online")).toBe(true);
    expect(acceso("0", "orders_online")).toBe(false);
    expect(CHIAVI_ORDINI).toContain("orders_online");
  });
});

describe("il link «Commander»", () => {
  it("la pagina nella lingua se c'e', se no ?lang=", () => {
    expect(percorsoOrdinePer("en", ["en", "nl"])).toBe("/en/order");
    expect(percorsoOrdinePer("it", ["en"])).toBe("/order?lang=it");
    expect(percorsoOrdinePer(undefined, ["en"])).toBe("/order");
    expect(percorsoOrdinePer('x"><', [])).toBe("/order");
  });
  it("il testo in cinque lingue, francese di ripiego", () => {
    expect(testoLinkOrdine("nl")).toBe("Bestellen");
    expect(testoLinkOrdine("de")).toBe("Commander");
  });
});

describe("dove e' collegato", () => {
  const mw = readFileSync("src/middleware.ts", "utf8");
  const co = readFileSync("src/pages/api/checkout.ts", "utf8");
  const se = readFileSync("src/pages/admin/settings.astro", "utf8");
  it("il middleware risponde 404 con la pagina del sito", () => {
    expect(mw).toMatch(/eUnaPaginaOrdine\(pathname\)[\s\S]{0,200}ordiniOnlineSulSito[\s\S]{0,120}pagina404\(context\)/);
  });
  it("il checkout rifiuta l'asporto ma non il tavolo, prima di incassare", () => {
    const i = co.indexOf("ordiniOnlineDi(ambitoPub)");
    expect(i).toBeGreaterThan(0);
    expect(co.slice(i - 40, i)).toMatch(/!aTavolo/);
    expect(i).toBeLessThan(co.indexOf("creaCheckoutSession(", i));
  });
  it("Réglages: l'interruttore si legge, si salva e nasconde le opzioni", () => {
    expect(se).toMatch(/met\("o-online", "orders_online"\)/);
    expect(se).toMatch(/orders_online: \(document\.getElementById\("o-online"\)/);
    expect(se).toMatch(/id="o-online-opts"/);
  });
  it("i testi ci sono in tutte le lingue", () => {
    for (const lang of ADMIN_LANG_CODES) for (const k of ["set.ord.online", "set.ord.onlineHint", "set.ord.onlineOff"]) {
      expect(adminT(lang)(k), `${lang} ${k}`).not.toBe(k);
    }
  });
});
