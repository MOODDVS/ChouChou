/**
 * GLI ACQUISTI DEL RISTORATORE PRESSO MOODD — l'email che li annuncia
 * (Enzo, 01/12/2026).
 *
 * Print, crediti newsletter e buoni regalo stampati si pagano sullo Stripe di
 * MOODD. A ogni pagamento confermato parte UNA email a `EMAIL_ACQUISTI` con
 * tutto quello che serve per fare la fattura a mano: il ristorante e la sua
 * societa' (ragione sociale, indirizzo, IVA dalla scheda «Général»), chi ha
 * comprato, cosa, quanto, i dati di pagamento raccolti da Stripe e, per gli
 * oggetti da spedire, l'indirizzo di consegna.
 *
 * Prima solo Print avvisava, e a `enquiries@moodd.online`; crediti e buoni
 * non avvisavano nessuno.
 *
 * Il destinatario e' MOODD, non il ristoratore: l'email resta in francese.
 * Qui solo la composizione, pura e provata; l'invio sta in `acquistoMoodd.ts`.
 */
import { esc } from "../esc";

export const EMAIL_ACQUISTI = "contact@restohub.cloud";

export type TipoAcquisto = "print" | "crediti" | "bons";

export const TITOLI_ACQUISTO: Record<TipoAcquisto, string> = {
  print: "Commande Print",
  crediti: "Crédits newsletter",
  bons: "Bons cadeaux imprimés",
};

export interface Indirizzo {
  line1?: string | null;
  line2?: string | null;
  postal_code?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

export interface DatiAcquisto {
  tipo: TipoAcquisto;
  ristorante: string;
  sito: string;
  societa: { nome: string; via: string; cap: string; citta: string; paese: string; iva: string };
  prodotto: string;
  quantita: number;
  importoCents: number;
  /** L'email dell'account staff che ha cliccato «Acheter». */
  acquirente: string | null;
  /** Quello che Stripe ha raccolto al pagamento. */
  pagatore: {
    nome: string | null;
    azienda: string | null;
    email: string | null;
    telefono: string | null;
    indirizzo: Indirizzo | null;
    iva: string[];
  };
  consegna: { nome: string | null; indirizzo: Indirizzo | null } | null;
  stripe: { sessione: string; pagamento: string | null; quando: string };
}

export const euroAcquisto = (c: number) => (Math.round(c) / 100).toFixed(2).replace(".", ",") + " €";

/** Un indirizzo su una riga: «Rue X 1, 1000 Bruxelles, BE». Vuoto se non c'e' niente. */
export function indirizzoInRiga(a: Indirizzo | null | undefined): string {
  if (!a) return "";
  const citta = [a.postal_code, a.city].map((x) => (x ?? "").trim()).filter(Boolean).join(" ");
  return [a.line1, a.line2, citta, a.state, a.country].map((x) => (x ?? "").trim()).filter(Boolean).join(", ");
}

/** Le righe «etichetta / valore» di una sezione, senza quelle vuote. */
function righe(r: [string, string | null | undefined][]): [string, string][] {
  return r.map(([k, v]) => [k, String(v ?? "").trim()] as [string, string]).filter(([, v]) => v !== "");
}

export function sezioniAcquisto(d: DatiAcquisto): { titolo: string; righe: [string, string][] }[] {
  const s = d.societa;
  const out = [
    {
      titolo: "Commande",
      righe: righe([
        ["Produit", d.prodotto],
        ["Quantité", String(d.quantita)],
        ["Montant payé (TTC)", euroAcquisto(d.importoCents)],
        ["Payé le", d.stripe.quando],
      ]),
    },
    {
      titolo: "Restaurant",
      righe: righe([
        ["Restaurant", d.ristorante],
        ["Site", d.sito],
        ["Commandé par", d.acquirente],
      ]),
    },
    {
      titolo: "Société (fiche Général)",
      righe: righe([
        ["Raison sociale", s.nome],
        ["Adresse", [s.via, [s.cap, s.citta].filter(Boolean).join(" "), s.paese].filter(Boolean).join(", ")],
        ["TVA", s.iva],
      ]),
    },
    {
      titolo: "Paiement (saisi dans Stripe)",
      righe: righe([
        ["Nom", d.pagatore.nome],
        ["Entreprise", d.pagatore.azienda],
        ["E-mail", d.pagatore.email],
        ["Téléphone", d.pagatore.telefono],
        ["Adresse de facturation", indirizzoInRiga(d.pagatore.indirizzo)],
        ["N° TVA", d.pagatore.iva.join(", ")],
      ]),
    },
  ];
  if (d.consegna) {
    out.push({
      titolo: "Livraison",
      righe: righe([
        ["Nom", d.consegna.nome],
        ["Adresse", indirizzoInRiga(d.consegna.indirizzo)],
      ]),
    });
  }
  out.push({
    titolo: "Stripe (RestoHub)",
    righe: righe([
      ["Session", d.stripe.sessione],
      ["Paiement", d.stripe.pagamento],
    ]),
  });
  // Una sezione senza righe (societa' mai compilata) si dice, non sparisce:
  // e' proprio il dato che manca per fare la fattura.
  return out.map((x) => (x.righe.length ? x : { ...x, righe: [["—", "non renseigné"] as [string, string]] }));
}

export function componiAvvisoAcquisto(d: DatiAcquisto): { oggetto: string; html: string; testo: string } {
  const titolo = TITOLI_ACQUISTO[d.tipo];
  const oggetto = `${titolo} — ${d.ristorante} · ${d.quantita}× ${d.prodotto} · ${euroAcquisto(d.importoCents)}`;
  const sezioni = sezioniAcquisto(d);

  const accent = "#0e7a5f";
  const tabelle = sezioni.map((s) => `
      <tr><td style="padding:18px 30px 4px;color:${accent};font-size:12px;letter-spacing:1.5px;text-transform:uppercase;font-weight:bold;">${esc(s.titolo)}</td></tr>
      <tr><td style="padding:0 30px 6px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          ${s.righe.map(([k, v]) => `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid #e6e6e2;color:#666;font-size:14px;vertical-align:top;white-space:nowrap;">${esc(k)}</td><td style="padding:8px 0;border-bottom:1px solid #e6e6e2;color:#111;font-size:14px;text-align:right;font-weight:bold;">${esc(v)}</td></tr>`).join("")}
        </table>
      </td></tr>`).join("");

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#e8e6e1;padding:30px 14px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;">
      <tr><td style="padding:18px 30px;background:${accent};color:#ffffff;font-size:14px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;">${esc(titolo)}</td></tr>
      <tr><td style="padding:24px 30px 18px;text-align:center;background:#f6f7f5;border-bottom:1px solid #e6e6e2;">
        <p style="margin:0;color:#000;font-size:23px;font-weight:bold;">${esc(d.ristorante)}</p>
        <p style="margin:8px 0 0;color:#555;font-size:15px;">${esc(`${d.quantita}× ${d.prodotto}`)} · <b>${esc(euroAcquisto(d.importoCents))}</b></p>
      </td></tr>
      ${tabelle}
      <tr><td style="padding:16px 30px 22px;color:#9a9a94;font-size:12px;text-align:center;">Facture à établir par RestoHub · paiement reçu sur le Stripe RestoHub</td></tr>
    </table>
  </div>`;

  const testo = [
    `${titolo} — ${d.ristorante}`,
    "",
    ...sezioni.flatMap((s) => [s.titolo.toUpperCase(), ...s.righe.map(([k, v]) => `${k}: ${v}`), ""]),
    "Facture à établir par RestoHub · paiement reçu sur le Stripe RestoHub",
  ].join("\n");

  return { oggetto, html, testo };
}
