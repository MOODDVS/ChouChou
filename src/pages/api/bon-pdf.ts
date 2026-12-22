import type { APIRoute } from "astro";
import { supabaseAdmin } from "../../lib/db";
import { datiRistorante } from "../../lib/ristorante";
import { ambitoDiRiga, leggiConfig, leggiOrari } from "../../lib/admin/sede";
import { caricaBootAdmin } from "../../lib/admin/adminBoot";
import { adminLang } from "../../lib/admin/adminLang";
import { coloreTema, CHIAVI_BRAND } from "../../lib/brandRegole";
import { leggibile } from "../../lib/vetrinaStile";
import { leggiVendita } from "../../lib/buoniOnline";
import { disegnaBuono, vestitoDelSito, type ColoriBon } from "../../lib/bonPdf";
import { linguaBon, orariCompatti, indirizzoSaldo } from "../../lib/bonPdfRegole";
import { nomeDelMarchio } from "../../lib/marchioBuono";
import { pdfDalServizio } from "../../lib/pdfServizio";

export const prerender = false;

/**
 * IL PDF DI UN BUONO REGALO — `/api/bon-pdf?t=<pay_token>` (link nelle email).
 *
 * Fronte e retro dal 17/12/2026 (`lib/bonPdf.ts`): fronte coi colori e il
 * logo del ristorante nella lingua di chi riceve, retro bianco con le
 * condizioni nella lingua dell'admin. Il token e' un uuid casuale: chi non
 * ce l'ha non vede il buono. Un buono non pagato non ha PDF.
 *
 * ⚠️ L'indirizzo e gli orari sono quelli della sede che l'ha VENDUTO
 * (`sold_at_location`): e' li' che il cliente va a spenderlo. Vecchio o a
 * punto unico: `ambitoDiRiga(null)` rende SEDE_UNICA, come sempre.
 */
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GET: APIRoute = async ({ url }) => {
  const t = url.searchParams.get("t") ?? "";
  if (!RE_UUID.test(t)) return new Response("Lien invalide", { status: 404 });

  const { data, error } = await supabaseAdmin
    .from("gift_cards")
    .select("code, initial_cents, balance_cents, expires_at, recipient_name, sender_name, message, paid, recipient_lang, sold_at_location")
    .eq("pay_token", t)
    .maybeSingle();
  if (error || !data) return new Response("Bon introuvable", { status: 404 });
  if (data.paid === false) return new Response("Bon non encore payé", { status: 402 });

  // IL PDF NUOVO (22/12/2026): lo fa il servizio del VPS dalla pagina del
  // buono, stesso disegno della carta. Se non risponde, si va avanti col PDF
  // di prima (pdf-lib), qui sotto.
  const sitoPubblico = String(import.meta.env.PUBLIC_SITE_URL ?? process.env.PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  if (sitoPubblico) {
    const nuovo = await pdfDalServizio(`${sitoPubblico}/print/bon-cadeau?t=${t.toLowerCase()}`);
    if (nuovo) {
      return new Response(nuovo as unknown as BodyInit, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="bon-cadeau-${data.code}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }
  }

  const ambito = ambitoDiRiga((data as { sold_at_location?: string | null }).sold_at_location ?? null);
  const dati = await datiRistorante(ambito);

  // Le lingue: il fronte in quella di chi riceve, il retro in quella dell'admin.
  let lang = linguaBon((data as { recipient_lang?: unknown }).recipient_lang);
  if (!lang) { try { lang = linguaBon((await caricaBootAdmin()).publicLangDefault); } catch { /* fr */ } }
  let langAdmin = linguaBon(await adminLang().catch(() => "fr"));

  // I colori: quelli del sito (`public/bon/bon.json`), se no il tema dell'admin.
  const vestito = await vestitoDelSito();
  let tema: Record<string, string> = {};
  try {
    const { valori } = await leggiConfig(ambito, CHIAVI_BRAND);
    tema = JSON.parse(valori.get("admin_theme") ?? "{}") ?? {};
  } catch { tema = {}; }
  const fondo = vestito.colori?.fondo ?? coloreTema(tema, "bg");
  const colori: ColoriBon = {
    fondo,
    pannello: vestito.colori?.pannello ?? coloreTema(tema, "header"),
    accento: vestito.colori?.accento ?? coloreTema(tema, "accent"),
    testo: vestito.colori?.testo ?? leggibile(fondo, coloreTema(tema, "text")),
    muto: vestito.colori?.muto ?? coloreTema(tema, "muted"),
  };

  let orari: string[] = [];
  try { orari = orariCompatti(await leggiOrari(ambito), langAdmin || "fr"); } catch { /* senza orari */ }
  const sito = String(import.meta.env.PUBLIC_SITE_URL ?? process.env.PUBLIC_SITE_URL ?? url.origin).replace(/\/$/, "");
  const cfg = await leggiVendita();

  const bytes = await disegnaBuono({
    buono: {
      code: String(data.code ?? ""),
      initial_cents: Number(data.initial_cents ?? 0),
      balance_cents: Number(data.balance_cents ?? 0),
      expires_at: (data.expires_at as string | null) ?? null,
      recipient_name: data.recipient_name as string | null,
      sender_name: data.sender_name as string | null,
      message: data.message as string | null,
    },
    lang: lang || "fr",
    langAdmin: langAdmin || "fr",
    condizioni: cfg.conditions,
    risto: {
      // Il nome del MARCHIO (il buono vale ovunque), l'indirizzo del punto che l'ha venduto.
      nome: await nomeDelMarchio(), via: dati.via, cap: dati.cap, citta: dati.citta, indirizzo: dati.indirizzo,
      tel: dati.tel, email: dati.email, sito, orari,
    },
    colori,
    logoFronte: vestito.logo ?? (dati.logoNeg || dati.logo || dati.logoPos),
    logoRetro: vestito.logoRetro ?? vestito.logo ?? (dati.logoPos || dati.logo || dati.logoNeg),
    font: vestito.font ?? {},
    qr: indirizzoSaldo(sito, String(data.code ?? "")),
  });
  return new Response(bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="bon-cadeau-${data.code}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
};
