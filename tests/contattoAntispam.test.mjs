// Il modulo di contatto come ripetitore di spam (28/12/2026, L'Arte della Pizza).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { contieneLink, valutaContatto, disinnesca, copiaPermessa } from "../src/lib/contattoAntispam.ts";

const VERO = "-> https://share.google/wduPZFOvgAZaWpuNi << Access an unexpected option. We have prepared this chance with you in mind. Check the details";

describe("contieneLink", () => {
  it("riconosce i link", () => {
    for (const s of ["https://x.y", "http://a.b/c", "www.truffa.com", "share.google/abc", "bit.ly/x", "sito.ru/pagina", "ftp://a"]) expect(contieneLink(s)).toBe(true);
  });
  it("non scambia per link testo normale", () => {
    for (const s of ["Bonjour, une table pour 4 samedi ?", "Prix 12.50 €", "info@lartedellapizza.be", "Je suis pizzaiolo depuis 5 ans.", "M. Dupont"]) expect(contieneLink(s)).toBe(false);
  });
});

describe("valutaContatto", () => {
  it("il messaggio della campagna viene scartato", () => {
    expect(valutaContatto({ nome: "susan king", oggetto: "Travailler avec nous", messaggio: VERO })).toBe("scarta");
  });
  it("link nel nome o nell'oggetto: scartato", () => {
    expect(valutaContatto({ nome: "https://x.y", oggetto: "", messaggio: "Bonjour" })).toBe("scarta");
    expect(valutaContatto({ nome: "Ana", oggetto: "www.promo.com", messaggio: "Bonjour" })).toBe("scarta");
  });
  it("un messaggio normale passa", () => {
    expect(valutaContatto({ nome: "Marie", oggetto: "Réservation", messaggio: "Bonjour, avez-vous une table pour 6 samedi soir ? Merci !" })).toBe("ok");
  });
  it("un messaggio vero con un link in mezzo arriva come sospetto", () => {
    const m = "Bonjour, nous organisons un anniversaire pour trente personnes le 14 février et nous aimerions réserver toute la salle du fond. Voici le programme de la soirée que nous avons préparé avec le traiteur et le DJ: https://docs.example.com/programme merci de nous dire si c'est possible et à quel prix.";
    expect(valutaContatto({ nome: "Paul", oggetto: "Privatisation", messaggio: m })).toBe("sospetto");
  });
});

describe("disinnesca", () => {
  it("rende i link non cliccabili", () => {
    const d = disinnesca(VERO);
    expect(d).not.toMatch(/https:\/\//);
    expect(d).toContain("hxxps[:]//share[.]google/");
  });
});

describe("copiaPermessa", () => {
  it("al massimo 2 copie al giorno verso lo stesso indirizzo", () => {
    const t = 1_000_000_000_000;
    expect(copiaPermessa("Vittima@Example.com", t)).toBe(true);
    expect(copiaPermessa("vittima@example.com", t + 1000)).toBe(true);
    expect(copiaPermessa("vittima@example.com", t + 2000)).toBe(false);
    expect(copiaPermessa("vittima@example.com", t + 25 * 3600 * 1000)).toBe(true);
  });
});

describe("contact.ts", () => {
  const src = readFileSync("src/pages/api/contact.ts", "utf8");
  it("la copia al cliente non ripete il messaggio", () => {
    const i = src.indexOf("const htmlCliente");
    const j = src.indexOf("</html>`;", i);
    expect(src.slice(i, j)).not.toMatch(/esc\(messaggio\)/);
  });
  it("usa le regole antispam", () => {
    expect(src).toMatch(/valutaContatto\(\{ nome, oggetto, messaggio \}\)/);
    expect(src).toMatch(/if \(sospetto \|\| !copiaPermessa\(email\)\)/);
  });
});
