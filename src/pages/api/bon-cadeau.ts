import type { APIRoute } from "astro";
import { json } from "../../lib/rispostaJson";
import { supabaseAdmin } from "../../lib/db";
import { ambitoPubblicoChiesto, pagamentoOnlineAttivo } from "../../lib/admin/sede";
import { sedeDiVendita, giornoLocale } from "../../lib/buoniRegole";
import { validaAcquisto } from "../../lib/buoniVendita";
import { leggiVendita } from "../../lib/buoniOnline";
import { prefissoCodice, generaCodice } from "../../lib/codiceBuono";
import { normalizzaCodice } from "../../lib/coupons";
import { creaCheckoutBon } from "../../lib/stripe";
import { fusoDi } from "../../lib/fuso";
import { nomeDelMarchio } from "../../lib/marchioBuono";

export const prerender = false;

/**
 * POST /api/bon-cadeau — il cliente compra un buono sul sito (17/12/2026).
 *
 * La pagina (components/BonCadeau.astro) manda l'importo, i nomi, il modo di
 * consegna e la sua email; qui si controlla tutto contro la configurazione
 * dell'admin (`buoniVendita.ts`), si scrive il buono NON PAGATO e si rende
 * l'indirizzo di Stripe. Il buono diventa vero solo quando il webhook dice
 * che e' pagato (`stripe-webhook.ts` → `dopoPagamentoBuono`): prima e' un
 * carrello, e l'admin non lo mostra.
 *
 * Risposte: `{ url }` oppure `{ error: <codice> }` — la pagina traduce.
 * Il limite di richieste e' quello del checkout (middleware.ts).
 */

const LINGUE = ["fr", "en", "it", "nl", "es"];
// Colonne arrivate dopo il primo rilascio: su un cliente non migrato non
// esistono. Si toglie solo quella che l'errore nomina, un giro alla volta.
const GIOVANI = ["send_at", "sender_lang", "recipient_lang", "sold_at_location"] as const;

/** Il percorso di ritorno da Stripe: solo un percorso di QUESTO sito. */
function ritornoSicuro(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!/^\/(?!\/)[^\s\\]{0,200}$/.test(s)) return "/bon-cadeau";
  return s;
}

export const POST: APIRoute = async ({ request }) => {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: "body" }, 400);
  }

  const cfg = await leggiVendita();
  const ambito = await ambitoPubblicoChiesto(request);
  if (!(await pagamentoOnlineAttivo(ambito))) return json({ error: "closed" }, 409);

  const fuso = await fusoDi(ambito);
  const oggi = giornoLocale(new Date().toISOString(), fuso);
  const esito = validaAcquisto(cfg, body, oggi);
  if (!esito.ok) return json({ error: esito.errore }, 400);
  const d = esito.dati;

  const lang = LINGUE.includes(String(body.lang)) ? String(body.lang) : null;
  const riga: Record<string, unknown> = {
    initial_cents: d.initial_cents,
    balance_cents: d.initial_cents,
    active: true,
    expires_at: d.expires_at,
    source: "purchase",
    recipient_name: d.recipient_name,
    recipient_email: d.recipient_email,
    sender_name: d.sender_name,
    sender_email: d.sender_email,
    sender_phone: d.sender_phone,
    buyer_email: d.sender_email,
    message: d.message,
    ship: d.ship,
    ship_address: d.ship_address,
    ship_zip: d.ship_zip,
    ship_city: d.ship_city,
    ship_country: d.ship_country,
    shipping_cents: d.shipping_cents,
    payment_method: "link",
    paid: false,
    paid_at: null,
    created_by: "site",
    send_at: d.send_at,
    sender_lang: lang,
    recipient_lang: lang,
    sold_at_location: sedeDiVendita(ambito),
  };

  const pfx = await prefissoCodice(ambito);
  for (let tentativo = 0; tentativo < 3; tentativo++) {
    const code = generaCodice(pfx);
    const code_norm = normalizzaCodice(code);
    const dati: Record<string, unknown> = { ...riga };
    let { data, error } = await supabaseAdmin
      .from("gift_cards")
      .insert({ ...dati, code, code_norm })
      .select("id, code")
      .single();
    for (let giro = 0; giro < GIOVANI.length && error; giro++) {
      const mancante = GIOVANI.find((c) => (error?.message || "").includes(c) && c in dati);
      if (!mancante) break;
      delete dati[mancante];
      ({ data, error } = await supabaseAdmin
        .from("gift_cards")
        .insert({ ...dati, code, code_norm })
        .select("id, code")
        .single());
    }
    if (error?.code === "23505") continue; // codice gia' preso: un altro
    if (error || !data) {
      console.error("[bon-cadeau] insert:", error?.message);
      return json({ error: "save" }, 500);
    }

    const site = String(import.meta.env.PUBLIC_SITE_URL ?? process.env.PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
    const pagina = ritornoSicuro(body.retour);
    try {
      const nome = await nomeDelMarchio(); // del marchio: si spende in ogni punto
      const url = await creaCheckoutBon({
        ambito,
        giftCardId: data.id,
        code: data.code,
        valueCents: d.initial_cents,
        shippingCents: d.shipping_cents,
        siteUrl: site,
        nomeRistorante: nome,
        lang: lang ?? undefined,
        email: d.sender_email,
        returnBase: pagina,
      });
      await supabaseAdmin.from("gift_cards").update({ stripe_session_id: url }).eq("id", data.id);
      return json({ url });
    } catch (e) {
      console.error("[bon-cadeau] stripe:", e instanceof Error ? e.message : e);
      // Il buono non pagato resta nella tabella, invisibile: e' un carrello.
      return json({ error: "stripe" }, 502);
    }
  }
  return json({ error: "save" }, 500);
};
