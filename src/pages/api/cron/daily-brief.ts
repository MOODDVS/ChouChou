import type { APIRoute } from "astro";
import { json } from "../../../lib/rispostaJson";
import { segretoUguale } from "../../../lib/cronAuth";
import { eseguiDailyBrief } from "../../../lib/admin/dailyBrief";
import { inviaBuoniProgrammati } from "../../../lib/buoniOnline";

export const prerender = false;

// GET /api/cron/daily-brief — chiamato OGNI ORA da uno scheduler esterno
// (es. cron-job.org, fuso Europe/Brussels). Protetto da CRON_SECRET (.env).
// È la lib a decidere se inviare davvero (toggle, ora configurata, una
// sola volta al giorno) → chiamarlo più spesso non fa danni.
// ?force=1 = invio immediato di test (ignora ora e "già inviata oggi",
// ma NON il toggle: l'email parte solo se attivata nei Réglages).

const CRON_SECRET = import.meta.env.CRON_SECRET;


export const GET: APIRoute = async ({ request, url }) => {
  if (!CRON_SECRET) return json({ error: "CRON_SECRET non configurato" }, 503);
  // Audit 3/11/2026: la chiave SOLO nell'header. Nell'indirizzo finiva nei log
  // di Caddy, di Hostinger e dello scheduler (controllato: nessun cron la usava).
  const chiave = request.headers.get("x-cron-key") ?? "";
  if (!segretoUguale(chiave, CRON_SECRET)) return json({ error: "Non autorisé" }, 401);

  const force = url.searchParams.get("force") === "1";
  // I buoni comprati sul sito con un giorno d'invio (17/12/2026): passano
  // di qui, che gira ogni ora su ogni cliente — un job in piu' da
  // programmare a mano sarebbe un regalo che non parte. Non blocca il brief.
  let buoni = 0;
  try { buoni = (await inviaBuoniProgrammati()).inviati; } catch (e) { console.error("[daily-brief] buoni programmati:", e); }
  try {
    const esito = await eseguiDailyBrief(force);
    return json(buoni ? { ...esito, buoni } : esito);
  } catch {
    return json({ sent: false, reason: "errore interno" }, 500);
  }
};
