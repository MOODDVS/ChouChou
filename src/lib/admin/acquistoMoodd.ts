import type Stripe from "stripe";
import { CLIENT } from "../../config/client";
import { resendCliente, mittenteResend, contaEmail } from "../emailResend";
import { motivoInvio } from "../esitoEmail";
import { leggiConfig, type Ambito } from "./sede";
import { EMAIL_ACQUISTI, componiAvvisoAcquisto, type TipoAcquisto } from "./acquistoMooddRegole";

/**
 * AVVISA MOODD DI UN ACQUISTO PAGATO (Print, crediti newsletter, buoni
 * stampati) — Enzo, 01/12/2026. La composizione sta in
 * `acquistoMooddRegole.ts`; qui si raccolgono i dati (scheda «Général» della
 * sede, sessione Stripe) e si spedisce a `EMAIL_ACQUISTI`.
 *
 * Best-effort: un'email che non parte non deve far fallire l'accredito dei
 * crediti o la conferma dell'ordine. Ma l'esito SI GUARDA e si scrive nei log
 * (il client di Resend non lancia quando l'API rifiuta, `lib/esitoEmail.ts`):
 * e' la fattura che MOODD deve fare.
 *
 * ⚠️ Chiamarla SOLO quando l'ordine passa davvero da «pending» a «paid»: la
 * conferma arriva sia dal ritorno da Stripe sia dalla «guarigione» del GET,
 * e due email per un pagamento sono due fatture.
 */
const SITE_URL = (process.env.PUBLIC_SITE_URL ?? import.meta.env.PUBLIC_SITE_URL ?? "").replace(/\/$/, "");

export async function avvisaAcquistoMoodd(a: {
  tipo: TipoAcquisto;
  prodotto: string;
  quantita: number;
  importoCents: number;
  acquirente: string | null;
  session: Stripe.Checkout.Session;
  ambito: Ambito;
}): Promise<void> {
  try {
    const resend = await resendCliente();
    const mittente = await mittenteResend();
    if (!resend || !mittente) {
      console.error(`[acquisti RestoHub] ${a.tipo}: nessun Resend configurato, avviso non inviato (sessione ${a.session.id})`);
      return;
    }

    let societa = { nome: "", via: "", cap: "", citta: "", paese: "", iva: "" };
    let ristorante = CLIENT.nome;
    try {
      const cfg = await leggiConfig(a.ambito, [
        "company_name", "company_street", "company_zip", "company_city", "company_country", "company_vat", "restaurant_name",
      ]);
      const v = (k: string) => (cfg.valori.get(k) ?? "").trim();
      societa = { nome: v("company_name"), via: v("company_street"), cap: v("company_zip"), citta: v("company_city"), paese: v("company_country"), iva: v("company_vat") };
      ristorante = v("restaurant_name") || CLIENT.nome;
    } catch { /* scheda illeggibile: l'email parte lo stesso, con «non renseigné» */ }

    const s = a.session;
    const cd = s.customer_details;
    const sped = s.collected_information?.shipping_details ?? null;
    const pagamento = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null;
    const { oggetto, html, testo } = componiAvvisoAcquisto({
      tipo: a.tipo,
      ristorante,
      sito: SITE_URL,
      societa,
      prodotto: a.prodotto,
      quantita: a.quantita,
      importoCents: s.amount_total ?? a.importoCents,
      acquirente: a.acquirente,
      pagatore: {
        nome: cd?.name ?? null,
        azienda: cd?.business_name ?? null,
        email: cd?.email ?? null,
        telefono: cd?.phone ?? null,
        indirizzo: cd?.address ?? null,
        iva: (cd?.tax_ids ?? []).map((t) => String(t.value ?? "")).filter(Boolean),
      },
      consegna: sped ? { nome: sped.name ?? null, indirizzo: sped.address ?? null } : null,
      stripe: {
        sessione: s.id,
        pagamento,
        quando: new Date((s.created ?? Date.now() / 1000) * 1000).toLocaleString("fr-BE", { timeZone: "Europe/Brussels", dateStyle: "short", timeStyle: "short" }),
      },
    });

    const risposta = a.acquirente || cd?.email || undefined;
    const esito = await resend.emails.send({ from: mittente, to: EMAIL_ACQUISTI, subject: oggetto, html, text: testo, replyTo: risposta });
    const motivo = motivoInvio(esito);
    if (motivo) console.error(`[acquisti RestoHub] ${a.tipo}: avviso rifiutato da Resend (sessione ${s.id}):`, motivo);
    else contaEmail(1);
  } catch (e) {
    console.error(`[acquisti RestoHub] ${a.tipo}: avviso fallito (sessione ${a.session.id}):`, e);
  }
}
