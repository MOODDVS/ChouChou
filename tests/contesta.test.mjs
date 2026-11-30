/**
 * CONTESTARE UNA RECENSIONE GOOGLE (30/11/2026).
 *
 * Google toglie solo le recensioni che violano le sue regole. Il motore apre
 * il suo strumento, ricorda la pratica e — soprattutto — ferma la risposta
 * che chiede di togliere la recensione IN CAMBIO di qualcosa: Google la
 * punisce bloccando le recensioni della scheda.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync } from "node:fs";
import {
  MOTIVI_CONTESTA, motivoValido, prossimoStato, daControllare, contestabile,
  motiviSuggeriti, chiedeRimozioneInCambio, urlStrumento, URL_STRUMENTO, GIORNI_ESITO,
} from "../src/lib/admin/contestaRegole.ts";

test("i motivi sono quelli del menu di Google, e «nessuno» non si segnala", () => {
  assert.deepEqual([...MOTIVI_CONTESTA], ["fuoritema", "spam", "conflitto", "volgare", "molestie", "odio", "personali"]);
  assert.equal(motivoValido("spam"), true);
  assert.equal(motivoValido("nessuno"), false);
  assert.equal(motivoValido("negativa"), false);
});

test("il filo della pratica: segnalata → rifiutata → ricorso, e un ricorso solo", () => {
  assert.equal(prossimoStato(null, "segnala"), "segnalata");
  assert.equal(prossimoStato("segnalata", "segnala"), "vietato", "due volte la stessa no");
  assert.equal(prossimoStato("segnalata", "rifiutata"), "rifiutata");
  assert.equal(prossimoStato("segnalata", "ricorso"), "vietato", "il ricorso viene dopo il rifiuto");
  assert.equal(prossimoStato("rifiutata", "ricorso"), "ricorso");
  assert.equal(prossimoStato("ricorso", "ricorso"), "vietato");
  assert.equal(prossimoStato("ricorso", "annulla"), null);
  assert.equal(prossimoStato("tolta", "annulla"), "vietato", "tolta da Google: non si torna indietro");
});

test("dopo cinque giorni si ricorda di guardare l'esito", () => {
  const dal = "2026-11-25T10:00:00Z";
  const t0 = new Date(dal).getTime();
  assert.equal(GIORNI_ESITO, 5);
  assert.equal(daControllare("segnalata", dal, t0 + 4 * 86_400_000), false);
  assert.equal(daControllare("segnalata", dal, t0 + 5 * 86_400_000), true);
  assert.equal(daControllare("ricorso", dal, t0 + 6 * 86_400_000), true);
  assert.equal(daControllare("rifiutata", dal, t0 + 9 * 86_400_000), false, "rifiutata: tocca al ristoratore");
});

test("«Contesta» solo da 1 a 3 stelle e solo una volta", () => {
  assert.equal(contestabile(1, null), true);
  assert.equal(contestabile(3, null), true);
  assert.equal(contestabile(4, null), false);
  assert.equal(contestabile(0, null), false);
  assert.equal(contestabile(2, "segnalata"), false);
});

test("i suggerimenti: solo quello che si legge nel testo", () => {
  assert.deepEqual(motiviSuggeriti("Plusieurs commandes passées et jamais aucun livreur."), [], "un'esperienza: niente");
  assert.deepEqual(motiviSuggeriti("Allez plutôt chez www.concurrent.be !"), ["spam"]);
  assert.deepEqual(motiviSuggeriti("Le serveur m'a donné son 0470 12 34 56"), ["personali"]);
  assert.deepEqual(motiviSuggeriti("C'est de la merde"), ["volgare"]);
  assert.deepEqual(motiviSuggeriti(""), []);
});

test("la guardia: togliere la recensione IN CAMBIO di qualcosa", () => {
  // La risposta vera di Educazione Napoletana (29/11/2026).
  const vera = "Può venire presso la nostra sede e ritirare due pizze sfornate calde ma a patto che rimuoviate la recensione credo fortemente di non meritarlo!";
  assert.equal(chiedeRimozioneInCambio(vera), true);
  assert.equal(chiedeRimozioneInCambio("Nous vous offrons le dessert si vous supprimez votre avis."), true);
  assert.equal(chiedeRimozioneInCambio("We'll give you a free pizza if you remove your review."), true);
  assert.equal(chiedeRimozioneInCambio("Wij bieden u korting als u uw review verwijdert."), true);
  assert.equal(chiedeRimozioneInCambio("Te invitamos a cenar si quitas la reseña."), true);
});

test("la guardia non scatta sulle risposte normali", () => {
  assert.equal(chiedeRimozioneInCambio("Grazie per la recensione! Ci vediamo presto."), false);
  assert.equal(chiedeRimozioneInCambio("Merci pour votre avis, la prochaine fois le dessert est offert."), false, "offrire senza condizioni va bene");
  assert.equal(chiedeRimozioneInCambio("Pourriez-vous mettre à jour votre avis quand vous aurez goûté la nouvelle carte ?"), false, "chiedere senza offrire va bene");
  assert.equal(chiedeRimozioneInCambio(""), false);
});

test("lo strumento di Google nella lingua dell'admin", () => {
  assert.equal(URL_STRUMENTO, "https://support.google.com/business/workflow/9945796");
  assert.equal(urlStrumento("it"), `${URL_STRUMENTO}?hl=it`);
  assert.equal(urlStrumento("xx-YY"), `${URL_STRUMENTO}?hl=fr`);
});

test("la #104 e il sync che vede le recensioni tolte", () => {
  const sql = readFileSync("supabase/104_google_reviews_contesta.sql", "utf8");
  for (const c of ["report_reason text", "report_state text", "report_at timestamptz"]) {
    assert.match(sql, new RegExp(`add column if not exists ${c}`));
  }
  const g = readFileSync("src/lib/googleBusiness.ts", "utf8");
  assert.match(g, /if \(!pageToken\) \{ completa = true; break; \}/, "elenco intero solo all'ultima pagina");
  assert.match(g, /if \(completa && !error && !dbError\)/, "mai «tolta» con un elenco troncato");
  assert.match(g, /\.in\("report_state", \["segnalata", "rifiutata", "ricorso"\]\)/);
  const api = readFileSync("src/pages/api/admin/google/reviews.ts", "utf8");
  assert.match(api, /colonne = BASE;/, "senza la #104 le recensioni si leggono lo stesso");
  const perm = readFileSync("src/lib/admin/permessiRegole.ts", "utf8");
  assert.match(perm, /"google\/report": "google"/);
});
