// I servizi seguono l'orario della giornata (Enzo 31/12/2026): il pranzo
// prima della cena, nel widget e nel modale «Nouvelle réservation», qualunque
// sia l'ordine in cui sono stati creati nei Réglages.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/pages/api/reservation.ts", import.meta.url), "utf8");
const pagina = readFileSync(new URL("../src/pages/admin/reservations.astro", import.meta.url), "utf8");

describe("servizi nell'ordine della giornata", () => {
  it("la configurazione del widget li ordina per ora d'inizio", () => {
    expect(api).toMatch(/services\.sort\(\(x, y\) => x\.from\.localeCompare\(y\.from\)\)/);
  });
  it("il modale li ordina per ora d'inizio prima di scegliere il primo", () => {
    const corpo = pagina.slice(pagina.indexOf("function nmServizi()"), pagina.indexOf("function nmServeGiorno"));
    expect(corpo).toMatch(/\.sort\(\(x, y\) => x\.da - y\.da\)/);
  });
});
