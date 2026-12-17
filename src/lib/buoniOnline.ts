/**
 * I BUONI VENDUTI SUL SITO — la parte che parla col database (17/12/2026).
 *
 * Le regole pure stanno in `buoniVendita.ts`. Qui:
 *   - `leggiVendita()`        la configurazione dell'admin (`app_config.gift_shop`);
 *   - `dopoPagamentoBuono()`  il webhook Stripe ha confermato: email a chi
 *                             offre (col PDF), al destinatario se e' il suo
 *                             giorno, al ristoratore;
 *   - `inviaBuoniProgrammati()` il giro orario (`/api/cron/daily-brief`)
 *                             manda i buoni il cui giorno e' arrivato.
 *
 * ⚠️ L'EMAIL AL DESTINATARIO PARTE UNA VOLTA SOLA. Prima si prende la riga
 * (`recipient_sent_at` da NULL a adesso, con `.is(null)`), poi si spedisce:
 * due giri del cron sovrapposti, o il webhook e il cron nello stesso minuto,
 * non mandano lo stesso regalo due volte. Se la spedizione fallisce il buono
 * resta segnato come inviato — un'email persa si rimanda dall'admin, un
 * regalo arrivato tre volte no.
 */
import { supabaseAdmin } from "./db";
import { ambitoDiRiga, leggiConfig, SEDE_UNICA } from "./admin/sede";
import { leggiConfigVendita, daInviareOra, type ConfigVendita } from "./buoniVendita";
import { giornoLocale } from "./buoniRegole";
import { fusoDi } from "./fuso";
import { emailBonCadeau, emailBonRistoratore, type BonEmail } from "./notifications";

const COLONNE =
  "id, code, initial_cents, expires_at, recipient_name, recipient_email, sender_name, sender_email, message, " +
  "ship, ship_address, ship_zip, ship_city, ship_country, shipping_cents, payment_method, paid, pay_token, " +
  "sender_lang, recipient_lang, source, sold_at_location, send_at, recipient_sent_at";

type Riga = BonEmail & {
  id: string;
  pay_token?: string | null;
  sold_at_location?: string | null;
  recipient_sent_at?: string | null;
};

export async function leggiVendita(): Promise<ConfigVendita> {
  try {
    // `gift_shop` e' del MARCHIO: si legge da `app_config`, senza sede —
    // anche dal giro del cron, che una sede non ce l'ha.
    const { valori } = await leggiConfig(SEDE_UNICA, ["gift_shop"]);
    return leggiConfigVendita(valori.get("gift_shop") ?? "");
  } catch {
    return leggiConfigVendita("");
  }
}

function sitoPubblico(): string {
  return String(import.meta.env.PUBLIC_SITE_URL ?? process.env.PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
}

/** Il giorno e l'ora del ristorante adesso. */
async function adessoLocale(fuso: string): Promise<{ oggi: string; ora: number }> {
  const oggi = giornoLocale(new Date().toISOString(), fuso);
  let ora = new Date().getUTCHours();
  try {
    ora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: fuso, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  } catch { /* fuso ignoto: l'ora UTC */ }
  return { oggi, ora };
}

function perEmail(r: Riga): BonEmail {
  const site = sitoPubblico();
  return {
    ...r,
    paid: true,
    pay_url: null,
    pdf_url: r.pay_token && site ? `${site}/api/bon-pdf?t=${r.pay_token}` : null,
  };
}

/** Prende la riga per l'invio al destinatario: true = tocca a noi spedire. */
async function prendiInvio(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("gift_cards")
    .update({ recipient_sent_at: new Date().toISOString() })
    .eq("id", id)
    .is("recipient_sent_at", null)
    .select("id")
    .maybeSingle();
  return !error && !!data;
}

/**
 * Il buono comprato sul sito e' stato pagato. Chiamata dal webhook SOLO
 * quando la riga e' appena passata a `paid` (mai due volte per lo stesso).
 */
export async function dopoPagamentoBuono(id: string): Promise<void> {
  let { data, error } = await supabaseAdmin.from("gift_cards").select(COLONNE).eq("id", id).maybeSingle();
  // Migrazione #106 non lanciata: si legge senza le due colonne nuove, e il
  // regalo parte subito (meglio in anticipo che mai).
  const senza106 = !!error && /send_at|recipient_sent_at/.test(error.message || "");
  if (senza106) {
    ({ data, error } = await supabaseAdmin
      .from("gift_cards")
      .select(COLONNE.replace(", send_at, recipient_sent_at", ""))
      .eq("id", id)
      .maybeSingle());
  }
  if (error || !data) {
    console.error("[buoni online] buono pagato non trovato:", id, error?.message ?? "");
    return;
  }
  const r = data as unknown as Riga;
  if (r.source !== "purchase") return; // il link di pagamento dell'admin: come prima
  const ambito = ambitoDiRiga(r.sold_at_location);
  const bon = perEmail(r);

  // Chi offre: il riepilogo col PDF, e il giorno in cui partira' il regalo.
  if (r.sender_email) await emailBonCadeau({ ...bon, pdf_offrant: true }, "offrant", r.sender_email, ambito);

  // Il destinatario: adesso, se il suo giorno e' oggi o non c'e' un giorno.
  const { oggi, ora } = await adessoLocale(await fusoDi(ambito));
  if (r.recipient_email && daInviareOra(r, oggi, ora) && (senza106 || (await prendiInvio(r.id)))) {
    await emailBonCadeau(bon, "destinataire", r.recipient_email, ambito);
  }

  // Il ristoratore: ogni vendita (e l'indirizzo, se va per posta).
  await emailBonRistoratore(bon, ambito);
}

/**
 * I buoni il cui giorno e' arrivato. Dal giro orario di `/api/cron/daily-brief`:
 * il giorno e' una data, l'ora non serve piu' precisa di cosi'.
 */
export async function inviaBuoniProgrammati(): Promise<{ inviati: number }> {
  let inviati = 0;
  const { data, error } = await supabaseAdmin
    .from("gift_cards")
    .select(COLONNE)
    .eq("paid", true)
    .is("recipient_sent_at", null)
    .not("send_at", "is", null)
    .not("recipient_email", "is", null)
    .lte("send_at", new Date(Date.now() + 86400000).toISOString().slice(0, 10))
    .limit(200);
  // Migrazione #106 non lanciata: le colonne non esistono, niente da fare.
  if (error || !data) return { inviati };
  for (const r of data as unknown as Riga[]) {
    const ambito = ambitoDiRiga(r.sold_at_location);
    const { oggi, ora } = await adessoLocale(await fusoDi(ambito));
    if (!daInviareOra(r, oggi, ora) || !r.recipient_email) continue;
    if (!(await prendiInvio(r.id))) continue;
    await emailBonCadeau(perEmail(r), "destinataire", r.recipient_email, ambito);
    inviati++;
  }
  return { inviati };
}
