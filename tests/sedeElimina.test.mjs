// Eliminare una sede che ha dati collegati (29/12/2026, migrazione #108).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import {
  GRUPPI, DEL_MARCHIO, TECNICHE, ALTRO, CHIAVI_GRUPPI,
  destinoDi, riepiloga, pianoPer, nomeConfermato, leggiErrore, gruppoDiTabella,
} from "../src/lib/admin/sedeEliminaRegole.ts";
import { crc32, creaZip, versoCsv } from "../src/lib/zipSemplice.ts";
import { adminT, ADMIN_LANG_CODES } from "../src/i18n/admin.ts";
import { CLASSIFICA } from "../src/lib/admin/sedeRegole.ts";

const RIGHE = [
  { tabella: "orders", colonna: "location_id", n: 1248 },
  { tabella: "table_rounds", colonna: "location_id", n: 40 },
  { tabella: "reservations", colonna: "location_id", n: 312 },
  { tabella: "clients", colonna: "location_id", n: 864 },
  { tabella: "gift_cards", colonna: "sold_at_location", n: 14 },
  { tabella: "restaurant_tables", colonna: "location_id", n: 22 },
  { tabella: "push_subscriptions", colonna: "location_id", n: 3 },
  { tabella: "tabella_nuova", colonna: "location_id", n: 5 },
  { tabella: "menu_items", colonna: "location_id", n: 0 },
];

describe("i gruppi", () => {
  it("ogni tabella sta in un posto solo", () => {
    const tutte = [...GRUPPI.flatMap((g) => g.tabelle), ...DEL_MARCHIO, ...TECNICHE];
    expect(new Set(tutte).size).toBe(tutte.length);
  });
  it("ordini, prenotazioni e comande del conto aperto vanno insieme (cascade)", () => {
    const g = GRUPPI.find((x) => x.chiave === "attivita");
    for (const t of ["orders", "reservations", "table_rounds", "table_payments"]) expect(g.tabelle).toContain(t);
  });
  it("clienti, buoni e newsletter sono del marchio: mai cancellati", () => {
    for (const t of ["clients", "gift_cards", "gift_card_redemptions", "newsletter_optout"]) expect(destinoDi(t)).toEqual({ tipo: "marchio" });
  });
  it("ogni tabella con location_id della CLASSIFICA ha un destino deciso (non «Autres»)", () => {
    // Le tabelle con `on delete cascade` non arrivano mai qui: si possono saltare.
    const cascata = ["location_config", "location_settings", "location_secrets", "menu_sold_out", "locations", "app_config", "settings", "brand_secrets", "email_counter", "restohub_migrazioni", "restohub_giri"];
    const senza = Object.keys(CLASSIFICA).filter((t) => !cascata.includes(t) && destinoDi(t).tipo === "gruppo" && destinoDi(t).chiave === ALTRO);
    expect(senza).toEqual([]);
  });
});

describe("riepiloga", () => {
  it("somma per gruppo e mette da parte marchio e tecniche", () => {
    const r = riepiloga(RIGHE);
    expect(r.gruppi.map((g) => g.chiave)).toEqual(["attivita", "sala", ALTRO]);
    expect(r.gruppi[0].n).toBe(1248 + 40 + 312);
    expect(r.marchio).toBe(864 + 14);
    expect(r.tecniche).toBe(3);
    expect(r.totale).toBe(1248 + 40 + 312 + 864 + 14 + 22 + 3 + 5);
  });
});

describe("pianoPer", () => {
  it("sposta: le scelte, poi la base; il marchio va alla sede di arrivo", () => {
    const p = pianoPer(RIGHE, "sposta", { sala: "sposta" });
    expect(p["orders.location_id"]).toBe("sposta");
    expect(p["restaurant_tables.location_id"]).toBe("sposta");
    expect(p["clients.location_id"]).toBe("sposta");
    expect(p["gift_cards.sold_at_location"]).toBe("sposta");
    expect(p["push_subscriptions.location_id"]).toBe("cancella");
    expect(p["tabella_nuova.location_id"]).toBe("sposta");
    expect(p["menu_items.location_id"]).toBeUndefined();
  });
  it("sposta: senza scelta vale la proposta di partenza (tavoli cancellati)", () => {
    expect(pianoPer(RIGHE, "sposta", {})["restaurant_tables.location_id"]).toBe("cancella");
    expect(pianoPer(RIGHE, "sposta", { sala: "boh" })["restaurant_tables.location_id"]).toBe("cancella");
  });
  it("tutto: i gruppi si cancellano, il marchio si stacca", () => {
    const p = pianoPer(RIGHE, "tutto", { attivita: "sposta" });
    expect(p["orders.location_id"]).toBe("cancella");
    expect(p["clients.location_id"]).toBe("stacca");
    expect(p["gift_cards.sold_at_location"]).toBe("stacca");
    expect(p["push_subscriptions.location_id"]).toBe("cancella");
  });
});

describe("conferma ed errori", () => {
  it("il nome si confronta senza maiuscole, accenti e spazi doppi", () => {
    expect(nomeConfermato("arion  ixelles ", "Arion Ixelles")).toBe(true);
    expect(nomeConfermato("Cafe", "Café")).toBe(true);
    expect(nomeConfermato("Arion Ixel", "Arion Ixelles")).toBe(false);
    expect(nomeConfermato("", "")).toBe(false);
  });
  it("legge gli errori della funzione SQL", () => {
    expect(leggiErrore("P0001 elimina_sede:conflitto:restaurant_tables")).toEqual({ tipo: "conflitto", tabella: "restaurant_tables" });
    expect(leggiErrore("elimina_sede:bloccata:restaurant_tables.location_id")).toEqual({ tipo: "bloccata", tabella: "restaurant_tables.location_id" });
    expect(leggiErrore("PGRST202 Could not find the function public.elimina_sede").tipo).toBe("migrazione");
    expect(gruppoDiTabella("restaurant_tables.location_id")).toBe("sala");
    expect(gruppoDiTabella("chissà")).toBe(ALTRO);
  });
});

describe("i testi", () => {
  it("ogni gruppo ha il suo nome in tutte le lingue", () => {
    for (const lang of ADMIN_LANG_CODES) {
      for (const k of CHIAVI_GRUPPI) {
        const s = adminT(lang)(`loc.es.cat.${k}`);
        expect(s, `${lang} ${k}`).not.toBe(`loc.es.cat.${k}`);
        expect(s.trim()).not.toBe("");
      }
    }
  });
  it("i segnaposto ci sono in ogni lingua", () => {
    for (const lang of ADMIN_LANG_CODES) {
      const t = adminT(lang);
      expect(t("loc.es.title")).toContain("{nome}");
      expect(t("loc.es.err.conflitto")).toContain("{gruppo}");
      expect(t("loc.es.fatto")).toContain("{s}");
    }
  });
});

describe("lo zip e il csv", () => {
  it("crc32 del vettore classico", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("lo zip si rilegge: intestazioni, nomi e contenuti", () => {
    const z = creaZip([{ nome: "orders.csv", dati: "a;b\r\n1;2\r\n" }, { nome: "élan.csv", dati: "x" }]);
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    const fine = z.length - 22;
    expect(v.getUint32(fine, true)).toBe(0x06054b50);
    expect(v.getUint16(fine + 10, true)).toBe(2);
    const lungNome = v.getUint16(26, true);
    const lungDati = v.getUint32(18, true);
    expect(new TextDecoder().decode(z.slice(30, 30 + lungNome))).toBe("orders.csv");
    expect(new TextDecoder().decode(z.slice(30 + lungNome, 30 + lungNome + lungDati))).toBe("a;b\r\n1;2\r\n");
    expect(typeof inflateRawSync).toBe("function"); // stored: nessuna compressione da sciogliere
  });
  it("il csv: BOM, punto e virgola, virgolette, oggetti in JSON", () => {
    const s = versoCsv([{ id: 1, nota: 'dice "ciao"; poi va', items: [{ a: 1 }] }, { id: 2, extra: null }]);
    expect(s.startsWith("\uFEFF")).toBe(true);
    const [testa, r1, r2] = s.slice(1).split("\r\n");
    expect(testa).toBe("id;nota;items;extra");
    expect(r1).toBe('1;"dice ""ciao""; poi va";"[{""a"":1}]";');
    expect(r2).toBe("2;;;");
  });
});

describe("la migrazione #108 e l'API", () => {
  const sql = readFileSync("supabase/108_elimina_sede.sql", "utf8");
  const api = readFileSync("src/pages/api/admin/locations.ts", "utf8");
  const sup = readFileSync("src/pages/admin/super.astro", "utf8");
  it("le funzioni sono del solo service_role", () => {
    for (const f of ["colonne_di_sede()", "dati_di_sede(uuid)", "elimina_sede(uuid, uuid, jsonb)"]) {
      expect(sql).toContain(`revoke all on function public.${f} from public, anon, authenticated;`);
      expect(sql).toContain(`grant execute on function public.${f} to service_role;`);
    }
  });
  it("prende sia 23001 (restrict) sia 23503 (no action)", () => {
    expect(sql).toMatch(/foreign_key_violation or restrict_violation/);
    expect(api).toMatch(/"23503", "23001"/);
  });
  it("la cancellazione semplice dice `collegata` e il pannello apre il modale", () => {
    expect(api).toMatch(/collegata \},/);
    expect(sup).toMatch(/res\.status === 409 && j\.collegata/);
  });
  it("«Tout supprimer» controlla il nome anche sul server", () => {
    expect(api).toMatch(/nomeConfermato\(body\.conferma/);
  });
});
