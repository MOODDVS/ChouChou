import type { APIRoute } from "astro";
import { json } from "../../../../lib/rispostaJson";
import { verificaStaff, nonAutorizzato } from "../../../../lib/admin/adminAuth";
import { ambitoDiRichiesta, leggi, leggiConfig } from "../../../../lib/admin/sede";

export const prerender = false;

// GET /api/admin/google/reviews — legge la CACHE locale (istantaneo, niente
// chiamate a Google). Ritorna stato collegamento + meta + elenco recensioni.


export const GET: APIRoute = async ({ request }) => {
  const staff = await verificaStaff(request);
  if (!staff) return nonAutorizzato();

  const ambito = await ambitoDiRichiesta(request, staff);
  // Voto, conteggio e ultimo sync sono del PUNTO; il collegamento OAuth e'
  // dell'installazione. `leggiConfig` sovrappone i due piani da solo.
  const cfg = await leggiConfig(ambito, [
    "google_oauth_refresh", "google_location_title", "google_rating",
    "google_review_count", "google_reviews_synced_at", "google_profile",
  ]);
  const m = cfg.valori;

  // ⚠️ A PAGINE DI 1000. PostgREST ne rende al massimo 1000 per richiesta, e
  // senza `range` la lista si fermava li' in silenzio: la scheda diceva 1138
  // recensioni e il filtro «Tutte» ne mostrava 1000 tonde. Non era un limite
  // di Google, era il nostro. Stesso schema di `ordiniPagati` in calcolaStats.
  const PAGINA = 1000;
  const BASE = "review_id,author,photo,rating,comment,create_time,reply_comment,reply_time";
  // La contestazione (#104, 30/11/2026). Senza la migrazione la prima pagina
  // fallisce sulle colonne nuove: si rilegge senza, e «Contesta» non ricorda.
  let colonne = `${BASE},report_reason,report_state,report_at`;
  let contesta = true;
  const rev: unknown[] = [];
  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await leggi("google_reviews", ambito, colonne)
      .order("create_time", { ascending: false })
      .range(da, da + PAGINA - 1);
    if (error && da === 0 && contesta && /report_/.test(error.message)) {
      colonne = BASE;
      contesta = false;
      da -= PAGINA;
      continue;
    }
    if (error) break; // quello che si e' letto finora vale comunque
    rev.push(...(data ?? []));
    if (!data || data.length < PAGINA) break;
  }

  return json({
    connected: Boolean((m.get("google_oauth_refresh") ?? "").trim()),
    location: m.get("google_location_title") ?? "",
    rating: m.get("google_rating") ?? "",
    count: m.get("google_review_count") ?? "",
    syncedAt: m.get("google_reviews_synced_at") ?? "",
    profile: (() => { try { return JSON.parse(m.get("google_profile") || "null"); } catch { return null; } })(),
    reviews: rev,
    contesta,
  });
};
