import type { APIRoute } from "astro";
import { datiRistorante } from "../../lib/ristorante";
import { temaEmail } from "../../lib/temaBrand";
import { adminLang } from "../../lib/admin/adminLang";
import { inviaPushContatto } from "../../lib/push";
import { ambitoPubblicoChiesto, leggiConfig, type Ambito } from "../../lib/admin/sede";
import { CLIENT } from "../../config/client";
import { resendCliente, mittenteResend, contaEmail } from "../../lib/emailResend";
import { esc } from "../../lib/esc"; // l'escape HTML di tutto il progetto (audit 12/11/2026)
import { valutaContatto, disinnesca, copiaPermessa } from "../../lib/contattoAntispam";

const TO_FALLBACK = CLIENT.email;

/** Destinatari del form: admin Réglages → Général → "Emails du formulaire
 *  de contact" (fallback sull'indirizzo storico se non impostato). */
async function destinatariContact(ambito: Ambito): Promise<string[]> {
  try {
    // ⚠️ Con l'ambito, non grezzo: il form del sito di Schaerbeek deve
    // arrivare a Schaerbeek. Letto a livello marchio, il messaggio di un
    // cliente finiva nella casella di un'altra societa' — e chi l'aspettava
    // non riceveva niente, senza nessun errore da nessuna parte.
    const cfg = await leggiConfig(ambito, ["contact_emails", "public_email"]);
    const m = new Map([...cfg.valori].map(([k, v]) => [k, String(v ?? "").trim()]));
    const lista = (m.get("contact_emails") ?? "").split(",").map((e) => e.trim()).filter(Boolean);
    if (lista.length > 0) return lista;
    const pub = m.get("public_email") ?? "";
    if (pub) return [pub];
  } catch {
    // DB irraggiungibile: fallback
  }
  return [TO_FALLBACK];
}
/** Mittente delle email del form: "Nome mittente <email verificata>", con nome
 *  ed email dai Reglages (email_from_name + newsletter_from_email). Fallback su
 *  mittente della casella Resend / RESEND_FROM, poi sul config del cliente. */
async function mittenteForm(ambito: Ambito): Promise<string> {
  try {
    const cfg = await leggiConfig(ambito, ["contact_from_name", "contact_from_email", "email_from_name", "public_email", "newsletter_from_email", "restaurant_name"]);
    const m = new Map([...cfg.valori].map(([k, v]) => [k, String(v ?? "").trim()]));
    const nome = m.get("contact_from_name") || m.get("email_from_name") || m.get("restaurant_name") || CLIENT.nome;
    const email = m.get("contact_from_email") || m.get("public_email") || m.get("newsletter_from_email") || "";
    if (email) return `${nome} <${email}>`;
  } catch {
    // fallback
  }
  return (await mittenteResend()) || `${CLIENT.nome} <${CLIENT.email}>`;
}
const BCC = "enquiries@moodd.online";

// URL pubblico del sito (per il logo nell'email). In locale: http://localhost:4321
const SITE_URL = process.env.PUBLIC_SITE_URL ?? import.meta.env.PUBLIC_SITE_URL ?? "http://localhost:4321";
const LOGO_URL = `${SITE_URL.replace(/\/$/, "")}/icon-512.png`;

type Lang = "fr" | "en" | "it" | "nl" | "es";

// Testi dell'email al cliente, nelle due lingue.
const T = {
  fr: {
    subject: (n: string) => `Merci pour votre message — ${n}`,
    title: "Merci !",
    intro: (p: string) =>
      `Bonjour ${p},<br>nous avons bien reçu votre message et nous vous répondrons dans les plus brefs délais.`,
    yourMessage: "Votre message",
    urgent: "Pour toute demande urgente, n'hésitez pas à nous appeler directement.",
    callBtn: "Nous appeler",
  },
  en: {
    subject: (n: string) => `Thank you for your message — ${n}`,
    title: "Thank you!",
    intro: (p: string) =>
      `Hello ${p},<br>we have received your message and will get back to you as soon as possible.`,
    yourMessage: "Your message",
    urgent: "For any urgent request, feel free to call us directly.",
    callBtn: "Call us",
  },
  it: {
    subject: (n: string) => `Grazie per il tuo messaggio — ${n}`,
    title: "Grazie !",
    intro: (p: string) =>
      `Ciao ${p},<br>abbiamo ricevuto il tuo messaggio e ti risponderemo il prima possibile.`,
    yourMessage: "Il tuo messaggio",
    urgent: "Per richieste urgenti, non esitare a chiamarci direttamente.",
    callBtn: "Chiamaci",
  },
  nl: {
    subject: (n: string) => `Bedankt voor je bericht — ${n}`,
    title: "Bedankt !",
    intro: (p: string) =>
      `Hallo ${p},<br>we hebben je bericht goed ontvangen en nemen zo snel mogelijk contact met je op.`,
    yourMessage: "Je bericht",
    urgent: "Voor dringende vragen kun je ons gerust rechtstreeks bellen.",
    callBtn: "Bel ons",
  },
  es: {
    subject: (n: string) => `Gracias por tu mensaje — ${n}`,
    title: "¡Gracias !",
    intro: (p: string) =>
      `Hola ${p},<br>hemos recibido tu mensaje y te responderemos lo antes posible.`,
    yourMessage: "Tu mensaje",
    urgent: "Para cualquier solicitud urgente, no dudes en llamarnos directamente.",
    callBtn: "Llámanos",
  },
} as const;

// Etichette dell'email di NOTIFICA al ristoratore: nella lingua dell'ADMIN
// (app_config "admin_lang"), non in quella del cliente.
const R_TXT: Record<string, {
  /** Riga di prova del consenso, con data e ora. */
  consenso: (quando: string) => string;
  nuovoMsg: string; subject: string; email: string; phone: string;
  clientLang: string; message: string; footer: string;
  reply: (n: string) => string;
  subjectLine: (o: string) => string;
  subjectFallback: (b: string) => string;
}> = {
  fr: { consenso: (q: string) => `Conditions acceptées le ${q}`, nuovoMsg: "Nouveau message", subject: "Objet", email: "Email", phone: "Téléphone", clientLang: "Langue client", message: "Message", footer: "Reçu via le formulaire de contact du site.", reply: (n) => `Répondre à ${n}`, subjectLine: (o) => `Contact site : ${o}`, subjectFallback: (b) => `Nouveau message — site ${b}` },
  en: { consenso: (q: string) => `Terms accepted on ${q}`, nuovoMsg: "New message", subject: "Subject", email: "Email", phone: "Phone", clientLang: "Customer language", message: "Message", footer: "Received via the website contact form.", reply: (n) => `Reply to ${n}`, subjectLine: (o) => `Website contact: ${o}`, subjectFallback: (b) => `New message — ${b} website` },
  it: { consenso: (q: string) => `Condizioni accettate il ${q}`, nuovoMsg: "Nuovo messaggio", subject: "Oggetto", email: "Email", phone: "Telefono", clientLang: "Lingua cliente", message: "Messaggio", footer: "Ricevuto tramite il modulo di contatto del sito.", reply: (n) => `Rispondi a ${n}`, subjectLine: (o) => `Contatto sito: ${o}`, subjectFallback: (b) => `Nuovo messaggio — sito ${b}` },
  nl: { consenso: (q: string) => `Voorwaarden aanvaard op ${q}`, nuovoMsg: "Nieuw bericht", subject: "Onderwerp", email: "E-mail", phone: "Telefoon", clientLang: "Taal klant", message: "Bericht", footer: "Ontvangen via het contactformulier van de site.", reply: (n) => `Beantwoorden aan ${n}`, subjectLine: (o) => `Contact site: ${o}`, subjectFallback: (b) => `Nieuw bericht — site ${b}` },
  es: { consenso: (q: string) => `Condiciones aceptadas el ${q}`, nuovoMsg: "Nuevo mensaje", subject: "Asunto", email: "Email", phone: "Teléfono", clientLang: "Idioma del cliente", message: "Mensaje", footer: "Recibido a través del formulario de contacto del sitio.", reply: (n) => `Responder a ${n}`, subjectLine: (o) => `Contacto sitio: ${o}`, subjectFallback: (b) => `Nuevo mensaje — sitio ${b}` },
};

// L'avviso in cima all'email al ristorante quando il messaggio contiene un
// link (28/12/2026, `lib/contattoAntispam.ts`): nella lingua dell'admin.
const AVVISO_SPAM: Record<string, { banda: string; oggetto: string }> = {
  fr: { banda: "Message avec un lien : probablement du spam. N'ouvrez pas le lien et ne répondez pas si vous ne connaissez pas l'expéditeur.", oggetto: "[Spam ?]" },
  en: { banda: "Message with a link: probably spam. Do not open the link or reply unless you know the sender.", oggetto: "[Spam?]" },
  it: { banda: "Messaggio con un link: probabilmente spam. Non aprire il link e non rispondere se non conosci il mittente.", oggetto: "[Spam?]" },
  nl: { banda: "Bericht met een link: waarschijnlijk spam. Open de link niet en antwoord niet als je de afzender niet kent.", oggetto: "[Spam?]" },
  es: { banda: "Mensaje con un enlace: probablemente spam. No abras el enlace ni respondas si no conoces al remitente.", oggetto: "[¿Spam?]" },
};


export const POST: APIRoute = async ({ request }) => {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Requête invalide" }), { status: 400 });
  }

  const nome = String(body.nome ?? "").trim();
  const email = String(body.email ?? "").trim();
  const telefono = String(body.telefono ?? "").trim();
  const oggetto = String(body.oggetto ?? "").trim();
  const messaggio = String(body.messaggio ?? "").trim();
  // ⚠️ IL TRANELLO. Il modulo del sito ha un campo invisibile che una persona
  // non vede e non compila mai, e che un programma automatico riempie perche'
  // riempie tutto. Il campo c'era, la riga che lo spedisce c'era, e qui non
  // lo guardava nessuno: una trappola senza nessuno che controlla la gabbia.
  // ⚠️ Il NOME DEL CAMPO nel modulo e la CHIAVE qui sono due cose diverse: nel
  // modulo si chiama `website`, perche' quando si chiamava `societe` Chrome lo
  // riempiva da solo con l'organizzazione dell'utente e mangiava i messaggi
  // veri (11/10/2026). La chiave spedita resta `societe`.
  const tranello = String(body.societe ?? "").trim();

  // ⚠️ IL CONSENSO. Finora era una spunta che viveva solo nel browser: chi
  // manda la richiesta scavalcando la pagina — cioe' esattamente un robot —
  // la saltava, e non restava traccia da nessuna parte di chi avesse
  // acconsentito. Qui si legge, e piu' sotto finisce nell'email al ristorante
  // con data e ora: la casella di posta fa da archivio, senza inventare una
  // tabella e senza conservare l'indirizzo IP di nessuno.
  // ⚠️ MANCANTE NON VUOL DIRE RIFIUTATO: oggi solo alcuni moduli lo spediscono,
  // e un controllo rigido qui spegnerebbe il contatto dei clienti che non lo
  // mandano ancora. Si rifiuta solo chi lo manda DICENDO DI NO — cioe' chi ha
  // tolto la spunta a mano. Il giorno che tutti e sette lo spediscono, questa
  // riga diventa un `if (!consenso) return 400` e lo diciamo in CLIENTS.md.
  const consensoDato = "cgu" in body ? body.cgu === true || String(body.cgu) === "true" : null;

  const langIn = String(body.lang ?? "");
  const lang: Lang = (["fr", "en", "it", "nl", "es"] as Lang[]).includes(langIn as Lang)
    ? (langIn as Lang)
    : "fr";
  const t = T[lang];

  if (!nome || !email || !messaggio) {
    return new Response(JSON.stringify({ error: "Champs requis manquants" }), { status: 400 });
  }
  // Limiti di lunghezza (endpoint pubblico): evita email/push abnormi e abusi.
  if (nome.length > 120 || email.length > 200 || oggetto.length > 200 || messaggio.length > 5000) {
    return new Response(JSON.stringify({ error: "Message trop long" }), { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return new Response(JSON.stringify({ error: "Email invalide" }), { status: 400 });
  }
  // ⚠️ SI RISPONDE «OK» E NON PARTE NIENTE, e il 200 non e' una svista.
  // Un robot a cui si risponde «errore» capisce di essere stato scoperto e
  // riprova da un'altra parte, magari indovinando quale campo lo ha tradito.
  // A uno che riceve «grazie, ricevuto» non resta niente da capire.
  // ⚠️ E' QUI CHE SI FERMA LA SPESA: ogni invio buono manda DUE email, una al
  // ristorante e una all'indirizzo scritto nel modulo. E' la seconda che
  // conta — senza questo controllo, chiunque puo' far spedire al dominio
  // verificato del ristorante un'email vestita col suo logo a un indirizzo
  // qualunque, scelto da lui.
  if (tranello) {
    console.warn("Contact: invio scartato dal tranello antispam.");
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }
  if (consensoDato === false) {
    return new Response(JSON.stringify({ error: "Consentement requis" }), { status: 400 });
  }
  // ⚠️ IL MODULO COME RIPETITORE DI SPAM (28/12/2026, L'Arte della Pizza):
  // link nel nome/oggetto o messaggio fatto di un link → come il tranello,
  // «ok» e niente parte. Link in un messaggio vero → al ristorante con un
  // avviso, link non cliccabili, nessuna copia e nessuna push.
  const esito = valutaContatto({ nome, oggetto, messaggio });
  if (esito === "scarta") {
    console.warn("Contact: invio scartato (link: spam a ripetitore).");
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }
  const sospetto = esito === "sospetto";

  // Prénom per il saluto (prima parola del nome).
  const prenom = nome.split(/\s+/)[0] || nome;
  // La sede la dice la RICHIESTA (header `x-sede` o `?sede=`), non piu' un
  // ripiego sulla prima. Chi non la dice ricade su `ambitoPubblico()`.
  const ambitoPub = await ambitoPubblicoChiesto(request);
  const dati = await datiRistorante(ambitoPub);
  const from = await mittenteForm(ambitoPub);
  const tema = await temaEmail();
  const logoEmail =
    (tema.isDark ? dati.logoNeg || dati.logoPos : dati.logoPos || dati.logoNeg) ||
    dati.logo ||
    LOGO_URL;
  const adminL = await adminLang();
  const R = R_TXT[adminL] ?? R_TXT.fr;
  const AVVISO = AVVISO_SPAM[adminL] ?? AVVISO_SPAM.fr;
  // ⚠️ La prova del consenso sta nell'email che il ristoratore riceve e
  // conserva: e' la casella di posta a fare da archivio. Niente IP — sarebbe
  // un dato personale in piu' da custodire per rispettarne un altro.
  const rigaConsenso = consensoDato === true
    ? ` &middot; ${R.consenso(new Date().toLocaleString("fr-BE", { timeZone: "Europe/Brussels" }))}`
    : "";

  // --- Email al ristorante (theme-driven, lingua admin) ---
  const htmlRistorante = `<!doctype html>
<html lang="${adminL}">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="color-scheme" content="light dark" /></head>
<body style="margin:0;padding:0;background:${tema.bg};font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${tema.bg};border-collapse:collapse;margin:0;padding:0;width:100%;">
    <tr><td align="center" style="padding:34px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;margin:0 auto;background:${tema.card};border:1px solid ${tema.border};border-radius:14px;overflow:hidden;">
        <tr><td style="height:4px;background:${tema.accent};font-size:0;line-height:0;">&nbsp;</td></tr>
        ${sospetto ? `<tr><td style="padding:14px 40px;background:#fdecea;color:#8a1c12;font-size:14px;line-height:1.5;font-weight:bold;">&#9888; ${esc(AVVISO.banda)}</td></tr>` : ""}
        <tr>
          <td style="padding:32px 40px 6px;">
            <p style="margin:0;color:${tema.accent};font-size:11px;letter-spacing:0.18em;text-transform:uppercase;font-weight:bold;">${R.nuovoMsg} &middot; ${esc(dati.nome)}</p>
            <h1 style="margin:12px 0 0;color:${tema.title};font-size:26px;font-weight:bold;letter-spacing:0.3px;">${esc(nome)}</h1>
            ${oggetto ? `<p style="margin:22px 0 0;color:${tema.muted};font-size:11px;letter-spacing:0.1em;text-transform:uppercase;">${R.subject}</p><p style="margin:5px 0 0;color:${tema.title};font-size:19px;font-weight:600;line-height:1.35;">${esc(oggetto)}</p>` : ""}
          </td>
        </tr>
        <tr>
          <td style="padding:22px 40px 6px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${tema.border};">
              <tr>
                <td style="padding:14px 0;border-bottom:1px solid ${tema.border};color:${tema.muted};font-size:11px;letter-spacing:0.1em;text-transform:uppercase;vertical-align:middle;">${R.email}</td>
                <td style="padding:14px 0;border-bottom:1px solid ${tema.border};text-align:right;"><a href="mailto:${esc(email)}" style="color:${tema.accent};text-decoration:none;font-size:15px;">${esc(email)}</a></td>
              </tr>
              ${telefono ? `<tr>
                <td style="padding:14px 0;border-bottom:1px solid ${tema.border};color:${tema.muted};font-size:11px;letter-spacing:0.1em;text-transform:uppercase;vertical-align:middle;">${R.phone}</td>
                <td style="padding:14px 0;border-bottom:1px solid ${tema.border};text-align:right;"><a href="tel:${esc(telefono).replace(/[^+\d]/g, "")}" style="color:${tema.accent};text-decoration:none;font-size:15px;">${esc(telefono)}</a></td>
              </tr>` : ""}
              <tr>
                <td style="padding:14px 0;color:${tema.muted};font-size:11px;letter-spacing:0.1em;text-transform:uppercase;vertical-align:middle;">${R.clientLang}</td>
                <td style="padding:14px 0;text-align:right;color:${tema.text};font-size:15px;">${lang.toUpperCase()}</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 40px 6px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${tema.tintBorder};border-radius:12px;background:${tema.tint};">
              <tr><td style="padding:20px 24px;">
                <p style="margin:0 0 10px;color:${tema.accent};font-size:11px;letter-spacing:0.14em;text-transform:uppercase;font-weight:bold;">${R.message}</p>
                <p style="margin:0;color:${tema.title};font-size:15px;line-height:1.7;">${esc(sospetto ? disinnesca(messaggio) : messaggio).replace(/\n/g, "<br>")}</p>
              </td></tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:22px 40px 34px;text-align:center;">
            <a href="mailto:${esc(email)}" style="display:inline-block;background:${tema.accent};color:${tema.onAccent};text-decoration:none;padding:14px 40px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;font-weight:bold;border-radius:999px;">${R.reply(esc(prenom))}</a>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 40px 26px;border-top:1px solid ${tema.border};text-align:center;">
            <p style="margin:0 0 12px;color:${tema.muted};font-size:12px;">${R.footer}${rigaConsenso}</p>
            <img src="${SITE_URL.replace(/\/$/, "")}/restohub/wordmark${tema.isDark ? "-negative" : ""}.png" alt="RestoHub" width="100" style="display:inline-block;width:100px;max-width:40%;height:auto;opacity:0.7;border:0;" />
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  // --- Email di ringraziamento al cliente (template brand, bilingue) ---
  const htmlCliente = `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
</head>
<body style="margin:0;padding:0;background:${tema.bg};font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${tema.bg};border-collapse:collapse;margin:0;padding:0;width:100%;">
    <tr>
      <td align="center" style="padding:34px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;background:${tema.card};border:1px solid ${tema.border};border-radius:14px;overflow:hidden;">
          <tr><td style="height:4px;background:${tema.accent};font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:44px 44px 24px;text-align:center;">
              <img src="${logoEmail}" alt="${esc(dati.nome)}" width="220" style="display:inline-block;width:220px;max-width:74%;height:auto;border:0;" />
              <p style="margin:24px 0 0;color:${tema.muted};font-size:11px;letter-spacing:4px;">${esc(dati.nome.toUpperCase())}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:6px 44px 0;text-align:center;">
              <h1 style="margin:0;color:${tema.title};font-size:34px;letter-spacing:1px;text-transform:uppercase;font-weight:bold;">${t.title}</h1>
              <p style="margin:18px 0 0;color:${tema.text};font-size:15px;line-height:1.66;">${t.intro(esc(prenom))}</p>
            </td>
          </tr>
          <!-- ⚠️ Il messaggio NON si ripete qui (28/12/2026): con il testo
               dentro, il modulo diventava un ripetitore di spam verso
               l'indirizzo scritto nel modulo, dal dominio del ristorante. -->
          <tr>
            <td style="padding:22px 44px 4px;text-align:center;">
              <p style="margin:0;color:${tema.muted};font-size:14px;line-height:1.7;">${t.urgent}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 44px 40px;text-align:center;">
              <a href="tel:${dati.telLink}" style="display:inline-block;background:${tema.accent};color:${tema.onAccent};text-decoration:none;padding:15px 42px;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;border-radius:999px;">${t.callBtn}</a>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 44px 30px;border-top:1px solid ${tema.border};text-align:center;">
              <p style="margin:0;color:${tema.muted};font-size:12px;line-height:1.9;">${esc(dati.indirizzo)}<br>${esc(dati.tel)} &middot; ${esc(dati.email)}</p>
              <p style="margin:18px 0 0;"><img src="${SITE_URL.replace(/\/$/, "")}/restohub/wordmark${tema.isDark ? "-negative" : ""}.png" alt="RestoHub" width="108" style="display:inline-block;width:108px;max-width:42%;height:auto;opacity:0.72;border:0;" /></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  /**
   * ⚠️ LA COPIA AL CLIENTE PUO' FALLIRE DA SOLA, e il sito lo deve sapere.
   * Il ringraziamento (2) e' best-effort: se non parte, l'operazione resta
   * buona — il messaggio al ristorante e' arrivato, che e' la cosa che
   * conta. Ma la pagina scriveva comunque «vous avez aussi recu une copie
   * par email», e quando quel secondo invio falliva era una frase falsa
   * detta a schermo mentre l'errore finiva solo in console. Adesso
   * l'esito viaggia nella risposta e la pagina dice la copia solo se c'e'
   * stata davvero.
   */
  let copia = false;

  try {
    const resend = await resendCliente();
    if (!resend) {
      console.error("[contact] Resend non configuré (Intégrations → Resend)");
      return new Response(JSON.stringify({ error: "Envoi impossible" }), { status: 502 });
    }
    // 1) Messaggio al ristorante
    const { error: errR } = await resend.emails.send({
      from,
      to: await destinatariContact(ambitoPub),
      bcc: BCC,
      replyTo: email,
      subject: `${sospetto ? AVVISO.oggetto + " " : ""}${oggetto ? R.subjectLine(oggetto) : R.subjectFallback(dati.nome)}`,
      html: htmlRistorante,
    });
    if (errR) {
      return new Response(JSON.stringify({ error: "Envoi impossible" }), { status: 502 });
    }
    contaEmail(1);

    // Notifica push all'admin: qualcuno ha contattato il ristorante dal form.
    // Best-effort (come le altre notifiche): non blocca la risposta.
    if (!sospetto) void inviaPushContatto({ nome, oggetto, messaggio }, ambitoPub);

    // 2) Ringraziamento al cliente (se fallisce, l'operazione resta ok).
    // ⚠️ Niente copia ai messaggi sospetti, e al massimo 2 al giorno verso
    // lo stesso indirizzo: e' la copia che fa gola a chi usa il modulo per
    // scrivere ad altri col nome del ristorante.
    if (sospetto || !copiaPermessa(email)) {
      return new Response(JSON.stringify({ ok: true, copia: false }), { status: 200 });
    }
    const { error: errC } = await resend.emails.send({
      from,
      to: email,
      bcc: BCC,
      subject: t.subject(dati.nome),
      html: htmlCliente,
    });
    if (errC) console.error("Contact: invio ringraziamento cliente fallito:", errC);
    copia = !errC;
    if (copia) contaEmail(1);
  } catch {
    return new Response(JSON.stringify({ error: "Envoi impossible" }), { status: 502 });
  }

  return new Response(JSON.stringify({ ok: true, copia }), { status: 200 });
};
