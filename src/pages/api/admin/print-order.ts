import type { APIRoute } from "astro";
import { msg } from "../../../lib/admin/msgApi";
import { json } from "../../../lib/rispostaJson";
import { ambitoDiRichiesta, leggi, inserisci, aggiorna, type Ambito } from "../../../lib/admin/sede";
import Stripe from "stripe";
import { supabaseAdmin } from "../../../lib/db";
import { verificaStaff, nonAutorizzato } from "../../../lib/admin/adminAuth";
import { CLIENT } from "../../../config/client";
import { K_PRINT_CATALOG, PRINT_DEFAULTS, normalizzaCatalogo, type PrintProduct } from "../../../config/printCatalog";
import { avvisaAcquistoMoodd } from "../../../lib/admin/acquistoMoodd";

export const prerender = false;



// Ordine di prodotti STAMPATI acquistati dal ristoratore presso MOODD.
// Pagato sullo Stripe di MOODD (MOODD_STRIPE_SECRET_KEY), come i buoni fisici.
// POST { slug, qty }  → crea la sessione Stripe Checkout, ritorna l'URL
// PUT  { session_id } → verifica il pagamento (idempotente) + avvisa MOODD
//                       (contact@restohub.cloud, `lib/admin/acquistoMoodd.ts`)
// GET                 → "guarigione" dei pending recenti + storico ordini

const MOODD_STRIPE_SECRET_KEY = import.meta.env.MOODD_STRIPE_SECRET_KEY;
const SITE_URL = process.env.PUBLIC_SITE_URL ?? import.meta.env.PUBLIC_SITE_URL ?? "http://localhost:4321";

const moodd = MOODD_STRIPE_SECRET_KEY ? new Stripe(MOODD_STRIPE_SECRET_KEY) : null;


/** Legge il catalogo del cliente da app_config (o i default se assente). */
async function leggiCatalogo(): Promise<PrintProduct[]> {
  try {
    const { data } = await supabaseAdmin
      .from("app_config")
      .select("value")
      .eq("key", K_PRINT_CATALOG)
      .maybeSingle();
    const grezzo = data?.value ?? "";
    if (grezzo && String(grezzo).trim()) return normalizzaCatalogo(String(grezzo));
  } catch {
    /* default */
  }
  return PRINT_DEFAULTS;
}


/** Verifica una sessione su Stripe e, se pagata, conferma l'ordine. */
async function verificaEConferma(sessionId: string, ambito: Ambito): Promise<{ ok: boolean; label?: string; qty?: number; errore?: string }> {
  if (!moodd) return { ok: false, errore: "err.stripeMoodd" };

  const { data: riga } = await leggi("print_orders", ambito, "id, product_label, qty, amount_cents, buyer_email, status")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  if (!riga) return { ok: false, errore: "err.orderNotFound" };
  if (riga.status === "paid") return { ok: true, label: riga.product_label, qty: riga.qty };

  let session: Stripe.Checkout.Session;
  try {
    session = await moodd.checkout.sessions.retrieve(sessionId);
  } catch {
    return { ok: false, errore: "err.stripeSessionNotFound" };
  }
  if (session.payment_status !== "paid") return { ok: false, errore: "err.paymentUnconfirmed" };

  const { data: passate, error } = await aggiorna("print_orders", ambito, { status: "paid", paid_at: new Date().toISOString() })
    .eq("id", riga.id)
    .eq("status", "pending")
    .select("id");
  if (error) return { ok: false, errore: "err.save" };

  // Solo chi ha fatto passare l'ordine a «paid» avvisa: ritorno e guarigione
  // possono arrivare insieme, e due email sarebbero due fatture.
  if (passate?.length) {
    await avvisaAcquistoMoodd({
      tipo: "print", prodotto: riga.product_label, quantita: riga.qty, importoCents: riga.amount_cents,
      acquirente: riga.buyer_email, session, ambito,
    });
  }
  return { ok: true, label: riga.product_label, qty: riga.qty };
}

export const POST: APIRoute = async ({ request }) => {
  const staff = await verificaStaff(request);
  if (!staff) return nonAutorizzato();
  const ambito = await ambitoDiRichiesta(request, staff);
  if (!moodd) return json({ error: await msg("err.stripeKeyMissing") }, 500);

  let body: { slug?: string; qty?: number };
  try {
    body = await request.json();
  } catch {
    return json({ error: await msg("err.body") }, 400);
  }

  const slug = String(body.slug ?? "").trim();
  const qty = Math.floor(Number(body.qty));
  if (!slug || !Number.isFinite(qty) || qty <= 0) return json({ error: await msg("err.request") }, 400);

  const catalogo = await leggiCatalogo();
  const prodotto = catalogo.find((p) => p.slug === slug && p.visible);
  if (!prodotto) return json({ error: await msg("err.productGone") }, 404);
  const tier = prodotto.tiers.find((t) => t.qty === qty);
  if (!tier) return json({ error: await msg("err.qtyGone") }, 400);

  const base = SITE_URL.replace(/\/$/, "");
  let session: Stripe.Checkout.Session;
  try {
    session = await moodd.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "eur",
            product_data: {
              name: `${prodotto.label} — ${qty} ex. (${CLIENT.nome})`,
              description: "Impression commandée à RestoHub, livrée par RestoHub",
            },
            unit_amount: tier.price_cents,
          },
          quantity: 1,
        },
      ],
      shipping_address_collection: { allowed_countries: ["BE", "FR", "LU", "NL", "DE", "IT", "ES"] },
      customer_email: staff.email ?? undefined,
      success_url: `${base}/admin/print?print_order={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/admin/print?print_cancel=1`,
    });
  } catch (e) {
    console.error("[print-order] Stripe RestoHub error:", e);
    return json({ error: await msg("err.paymentCreate") }, 502);
  }
  if (!session.url) return json({ error: await msg("err.stripeNoUrl") }, 502);

  const { error } = await inserisci("print_orders", ambito, {
    product_slug: prodotto.slug,
    product_label: prodotto.label,
    qty,
    amount_cents: tier.price_cents,
    meta: prodotto.meta ?? {},
    stripe_session_id: session.id,
    buyer_email: staff.email ?? null,
    status: "pending",
  });
  if (error) {
    console.error("[print-order] insert print_orders FALLITO:", error.message ?? error, error.details ?? "", error.hint ?? "", error.code ?? "");
    return json({ error: await msg("err.save") }, 500);
  }

  return json({ ok: true, url: session.url });
};

export const PUT: APIRoute = async ({ request }) => {
  const staff = await verificaStaff(request);
  if (!staff) return nonAutorizzato();
  const ambito = await ambitoDiRichiesta(request, staff);

  let body: { session_id?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: await msg("err.body") }, 400);
  }
  if (!body.session_id) return json({ error: await msg("err.sessionId") }, 400);

  const esito = await verificaEConferma(body.session_id, ambito);
  if (!esito.ok) return json({ error: await msg(esito.errore ?? "err.save") }, 409);
  return json({ ok: true, label: esito.label, qty: esito.qty });
};

export const GET: APIRoute = async ({ request }) => {
  const staff = await verificaStaff(request);
  if (!staff) return nonAutorizzato();
  const ambito = await ambitoDiRichiesta(request, staff);

  // Guarigione: pagamenti completati ma mai verificati (browser chiuso).
  const dalle = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const { data: pendenti } = await leggi("print_orders", ambito, "stripe_session_id")
    .eq("status", "pending")
    .gte("created_at", dalle);
  for (const r of pendenti ?? []) {
    if (r.stripe_session_id) await verificaEConferma(r.stripe_session_id, ambito);
  }

  const { data: ordini } = await leggi("print_orders", ambito, "product_label, qty, amount_cents, status, paid_at, shipped_at, created_at")
    .eq("status", "paid")
    .order("created_at", { ascending: false })
    .limit(20);

  return json({ ok: true, orders: ordini ?? [] });
};
