import type { APIRoute } from "astro";
import { msg } from "../../../../lib/admin/msgApi";
import { json } from "../../../../lib/rispostaJson";
import { verificaStaff, nonAutorizzato } from "../../../../lib/admin/adminAuth";
import { ambitoDiRichiesta, leggi, aggiorna } from "../../../../lib/admin/sede";
import { AZIONI_CONTESTA, motivoValido, prossimoStato, type AzioneContesta } from "../../../../lib/admin/contestaRegole";

export const prerender = false;

// POST /api/admin/google/report  body { reviewId, azione, motivo? }
//
// IL FILO DI UNA CONTESTAZIONE (Enzo, 30/11/2026). Non segnala niente a
// Google — l'API non lo permette, lo fa il ristoratore dallo strumento di
// Google che la pagina apre. Qui si ricorda soltanto: motivo, stato, data.
//   segnala   (motivo)  → segnalata
//   rifiutata           → rifiutata  (Google: «nessuna violazione»)
//   ricorso             → ricorso    (uno solo, per Google)
//   annulla             → niente
// «tolta» non e' un'azione: la scrive il sync (`googleBusiness.ts`).

export const POST: APIRoute = async ({ request }) => {
  const staff = await verificaStaff(request);
  if (!staff) return nonAutorizzato();

  let body: { reviewId?: unknown; azione?: unknown; motivo?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: await msg("err.body") }, 400);
  }
  const reviewId = String(body.reviewId ?? "").trim();
  const azione = String(body.azione ?? "") as AzioneContesta;
  if (!reviewId) return json({ error: await msg("err.reviewId") }, 400);
  if (!(AZIONI_CONTESTA as readonly string[]).includes(azione)) return json({ error: await msg("err.request") }, 400);
  if (azione === "segnala" && !motivoValido(body.motivo)) return json({ error: await msg("err.reportReason") }, 400);

  const ambito = await ambitoDiRichiesta(request, staff);
  const { data, error } = await leggi("google_reviews", ambito, "review_id, report_state")
    .eq("review_id", reviewId)
    .maybeSingle();
  // Senza la #104 la colonna non c'e': lo si dice, invece di un «errore» muto.
  if (error) return json({ error: await msg(/report_state/.test(error.message) ? "err.reportMigration" : "err.save") }, 500);
  if (!data) return json({ error: await msg("err.reviewNotFound") }, 404);

  const stato = prossimoStato((data as { report_state?: string | null }).report_state, azione);
  if (stato === "vietato") return json({ error: await msg("err.reportState") }, 409);

  const adesso = new Date().toISOString();
  const campi = stato === null
    ? { report_state: null, report_reason: null, report_at: null }
    : azione === "segnala"
      ? { report_state: stato, report_reason: String(body.motivo), report_at: adesso }
      : { report_state: stato, report_at: adesso };
  const { error: errSalva } = await aggiorna("google_reviews", ambito, campi).eq("review_id", reviewId);
  if (errSalva) return json({ error: await msg("err.save") }, 500);

  return json({ ok: true, report_state: stato, report_at: stato === null ? null : adesso });
};
