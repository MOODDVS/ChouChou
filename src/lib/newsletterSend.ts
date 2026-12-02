import crypto from "node:crypto";
import { leggi, tutteLeSedi, type Ambito } from "./admin/sede";
import { resendCliente, mittenteResend } from "./emailResend";
import { supabaseAdmin } from "./db";
import { languages, defaultLang } from "../i18n/ui";
import { aPagine } from "./aPagine";
import { datiRistorante, type DatiRistorante } from "./ristorante";
import { SEDE_UNICA } from "./admin/sede";
import { appConfigIn } from "./appConfigCache";
import { CLIENT } from "../config/client";
import { statoQuota } from "./admin/newsletterQuota";
import { linksSocial, type LinkSocial } from "./links";
// I SEGMENTI e il profilo sono regole pure: vivono in `newsletterRegole.ts`
// e hanno i loro test. Qui resta l'invio, che un test non puo' provare.
import {
  filtraRubrica, parseSegment, lingueNewsletter, GRUPPI,
  daInviare, NEWS_GIA_GIORNI,
  type LinguaNews, type GruppoNews, type Profilo,
} from "./newsletterRegole";
import type { Resend } from "resend";
// Il motivo di un rifiuto e' una regola di Resend, non della newsletter:
// vive in `esitoEmail.ts` e la usano anche le email transazionali.
import { motivoInvio } from "./esitoEmail";
import { temaEmail, type TemaEmail } from "./temaBrand";
/* ⚠️ Il messaggio adesso puo' avere del formato (grassetto, paragrafi,
   titoli, liste, link): l'editor del pannello e' lo stesso degli eventi.
   `messaggioEmail` fa due cose che non si possono saltare — ripassa dalla
   lista bianca, ed esce con gli STILI IN LINEA, perche' Gmail butta via i
   blocchi <style> e Outlook ignora quasi tutto il resto. Un `<p>` senza
   margin esplicito, in Outlook, incolla i paragrafi fra loro. */
import { messaggioEmail } from "./htmlRicco";
import { esc } from "./esc"; // l'escape HTML di tutto il progetto (audit 12/11/2026)

// Motore d'invio della newsletter, condiviso tra:
// - /api/admin/newsletter        (invio immediato dall'admin)
// - /api/cron/newsletter         (invii programmati e ricorrenti, #39)
// Contiene rubrica + SEGMENTI, template HTML e invio a lotti con quota.

const SITE_URL = process.env.PUBLIC_SITE_URL ?? import.meta.env.PUBLIC_SITE_URL ?? "http://localhost:4321";
const SECRET = import.meta.env.SUPABASE_SERVICE_KEY ?? "lm-newsletter";

// La chiave e il mittente di ripiego arrivano da `emailResend.ts` (casella
// Resend del super admin, poi `.env`), letti al momento dell'invio.

// Riesportati: /api/admin/newsletter e il cron li importano da qui da sempre.
export { parseSegment, GRUPPI };

/** Le lingue del SITO di questo cliente (i18n/ui.ts, «merge=ours»). */
const SITO_LINGUE = { langs: Object.keys(languages), def: defaultLang as string };
export type { LinguaNews, GruppoNews };

export async function resendPronto(): Promise<boolean> {
  return Boolean((await resendCliente()) && (await mittenteResend()));
}


/** Mittente della newsletter: admin → "Email expéditeur newsletter"
 *  (fallback sul mittente della casella Resend / RESEND_FROM). Deve appartenere al dominio verificato su
 *  Resend, altrimenti l'invio viene rifiutato da Resend. */
export async function mittenteNewsletter(): Promise<string> {
  try {
    // ⚠️ SEDE_UNICA, cioe' i valori dell'installazione, e non e' una
    // scorciatoia: la newsletter e' del MARCHIO. Va a tutta la rubrica del
    // gruppo, e un cliente che ordina a Schaerbeek e prenota a Stockel e' una
    // persona sola che ne riceve una copia sola — quindi il mittente non puo'
    // essere quello di un punto scelto a caso fra i tre.
    const { data } = await appConfigIn(
      ["newsletter_from_email", "newsletter_from_name", "email_from_name", "restaurant_name"],
      SEDE_UNICA,
    );
    const m = new Map((data ?? []).map((r) => [r.key as string, String(r.value ?? "").trim()]));
    const v = m.get("newsletter_from_email") ?? "";
    const nome = m.get("newsletter_from_name") || m.get("email_from_name") || m.get("restaurant_name") || CLIENT.nome;
    if (v) return `${nome} <${v}>`;
  } catch {
    // fallback
  }
  return await mittenteResend();
}

/** Logo per l'email: brand_logo dei Réglages (fallback: versione negativa,
 *  poi l'icona del sito). URL salvati dall'admin nel bucket "brand". */
async function logoNewsletter(isDark: boolean): Promise<string> {
  try {
    // Il logo e' del marchio per definizione: vedi la nota qui sopra.
    const { data } = await appConfigIn(["brand_logo", "brand_logo_negative"], SEDE_UNICA);
    const map = new Map((data ?? []).map((r) => [r.key, String(r.value ?? "").trim()]));
    const pos = map.get("brand_logo") || "";
    const neg = map.get("brand_logo_negative") || "";
    const scelto = isDark ? (neg || pos) : (pos || neg);
    return scelto || `${SITE_URL.replace(/\/$/, "")}/icon-512.png`;
  } catch {
    return `${SITE_URL.replace(/\/$/, "")}/icon-512.png`;
  }
}

/** Token anti-abuso del link di disiscrizione (HMAC dell'email). */
export function tokenDisiscrizione(email: string): string {
  return crypto.createHmac("sha256", SECRET).update(email.toLowerCase()).digest("hex").slice(0, 24);
}

/** Il link di disiscrizione di questo indirizzo. */
export function linkDisiscrizione(email: string): string {
  return `${SITE_URL.replace(/\/$/, "")}/api/newsletter-unsubscribe?e=${encodeURIComponent(email)}&t=${tokenDisiscrizione(email)}`;
}

/**
 * Le intestazioni della disiscrizione «a un clic» (RFC 8058, audit 3/11/2026).
 * Gmail e Yahoo le chiedono a chi manda in quantita': senza, la newsletter
 * finisce piu' facilmente nello spam. Il programma di posta mostra il suo
 * «Se désabonner» e fa un POST al link — il nostro POST disiscrive.
 */
export function intestazioniDisiscrizione(email: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${linkDisiscrizione(email)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

// ---------------------------------------------------------------------------
// Rubrica + SEGMENTI
// ---------------------------------------------------------------------------

/** Rubrica con profilo per email: ordini incassati + prenotazioni + clienti
 *  manuali, meno i nascosti e i disiscritti. */
async function rubrica(ambito: Ambito): Promise<{ profili: Map<string, Profilo>; esclusi: number }> {
  const profili = new Map<string, Profilo>();
  const nascosti = new Set<string>();
  const prendi = (e: string): Profilo => {
    let p = profili.get(e);
    if (!p) {
      p = { first: null, spesa: 0, ordini: false, rese: false, lang: "", langAt: "" };
      profili.set(e, p);
    }
    return p;
  };

  const PAGINA = 1000;
  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await leggi("orders", ambito, "customer_email, total_cents, created_at")
      .in("status", ["paid", "done"])
      .range(da, da + PAGINA - 1);
    if (error) break;
    for (const r of data ?? []) {
      const e = (r.customer_email ?? "").trim().toLowerCase();
      if (!e) continue;
      const p = prendi(e);
      p.ordini = true;
      p.spesa += r.total_cents ?? 0;
      if (r.created_at && (!p.first || r.created_at < p.first)) p.first = r.created_at;
    }
    if (!data || data.length < PAGINA) break;
  }

  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await leggi("reservations", ambito, "email, lang, created_at, spent_cents, status")
      .neq("status", "cancelled")
      .range(da, da + PAGINA - 1);
    if (error) break;
    for (const r of data ?? []) {
      const e = (r.email ?? "").trim().toLowerCase();
      if (!e) continue;
      const p = prendi(e);
      p.rese = true;
      p.spesa += r.spent_cents ?? 0;
      if (r.created_at && (!p.first || r.created_at < p.first)) p.first = r.created_at;
      const l = (r.lang ?? "").trim().toLowerCase();
      if (l && (!p.langAt || (r.created_at ?? "") > p.langAt)) {
        p.lang = l;
        p.langAt = r.created_at ?? "";
      }
    }
    if (!data || data.length < PAGINA) break;
  }

  /* ⚠️ A PAGINE (18/11/2026, Mare e Monti): PostgREST rende al massimo 1000
     righe e tace sul resto. Dopo l'import di 3.490 ospiti Zenchef la pagina
     Clienti ne contava 3.017 opted-in (lei legge a pagine) e la newsletter
     529 — solo i manuali delle prime mille righe. */
  type RigaManuale = { email: string | null; hidden: boolean | null; created_at: string | null; lang?: string | null };
  let { data: manuali, error: errManuali } = await aPagine<RigaManuale>((da, a) =>
    supabaseAdmin.from("clients").select("email, hidden, created_at, lang").order("id").range(da, a));
  // Migrazione #54 (`lang`) non lanciata: si rilegge senza
  if (errManuali) {
    ({ data: manuali } = await aPagine<RigaManuale>((da, a) =>
      supabaseAdmin.from("clients").select("email, hidden, created_at").order("id").range(da, a)));
  }
  for (const r of manuali) {
    const e = (r.email ?? "").trim().toLowerCase();
    if (!e) continue;
    if (r.hidden) {
      nascosti.add(e);
      continue;
    }
    const p = prendi(e);
    if (r.created_at && (!p.first || r.created_at < p.first)) p.first = r.created_at;
    /* La lingua scritta sulla scheda e' il dato CURATO (modale admin, import):
       prevale su quella delle prenotazioni — come nella pagina Clienti. Senza,
       chi non ha mai prenotato dal sito finiva fra i francofoni. */
    const l = (r.lang ?? "").trim().toLowerCase();
    if (l) p.lang = l;
  }
  for (const e of nascosti) profili.delete(e);

  const { data: optout } = await aPagine<{ email: string | null }>((da, a) =>
    supabaseAdmin.from("newsletter_optout").select("email").order("email").range(da, a));
  let esclusi = 0; // contatti della rubrica che si sono disiscritti
  for (const r of optout ?? []) {
    if (profili.delete((r.email ?? "").toLowerCase())) esclusi++;
  }

  return { profili, esclusi };
}

export async function destinatariSegmento(lang: LinguaNews, group: GruppoNews): Promise<{ lista: string[]; esclusi: number }> {
  const { profili, esclusi } = await rubrica(tutteLeSedi());
  return { lista: filtraRubrica(profili, lang, group, Date.now(), SITO_LINGUE), esclusi };
}

/** Conteggi per OGNI combinazione lingua×gruppo (pillole del modale) + opted-out. */
export async function contatoriSegmenti(): Promise<{ counts: Record<string, Record<string, number>>; esclusi: number }> {
  const { profili, esclusi } = await rubrica(tutteLeSedi());
  const counts: Record<string, Record<string, number>> = {};
  const adesso = Date.now();
  for (const l of lingueNewsletter(SITO_LINGUE)) {
    counts[l] = {};
    for (const g of GRUPPI) counts[l][g] = filtraRubrica(profili, l, g, adesso, SITO_LINGUE).length;
  }
  return { counts, esclusi };
}

// ---------------------------------------------------------------------------
// Template + invio
// ---------------------------------------------------------------------------

export interface ContenutoNews {
  subject: string;
  message: string;
  image_url?: string;
  btn_label?: string;
  btn_url?: string;
  btn2_label?: string;
  btn2_url?: string;
}

/**
 * Accode utm_source=newsletter (+ utm_medium=email) ai link che puntano al
 * SITO DEL CLIENTE, così le « Sources de trafic » riconoscono la newsletter.
 * Un clic da email non passa il referrer → senza questo tag finirebbe in
 * « Direct » (o, da Gmail web, per sbaglio in « Google »). I link ESTERNI
 * (Google Maps, réseaux…) restano intatti. Gestisce ? vs & e i path relativi.
 */
function taggaNewsletter(url: string): string {
  try {
    const base = new URL(SITE_URL);
    const u = new URL(url, SITE_URL); // risolve anche i path relativi (/menu)
    if (u.protocol !== "http:" && u.protocol !== "https:") return url;
    if (u.host !== base.host) return url; // link esterno → non si tocca
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "newsletter");
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "email");
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * L'IMMAGINE DELLA NEWSLETTER IN UN FORMATO CHE OGNI POSTA LEGGE (18/11/2026).
 *
 * La libreria del motore e' in WebP: il sito lo mostra, ma una parte dei
 * programmi di posta no (Outlook per Windows, client vecchi) — nel test di
 * Mare e Monti restava lo spazio vuoto. Qui un'immagine che non e' gia'
 * JPG/PNG/GIF si converte in JPEG (larga al massimo 1200 px, trasparenze sul
 * fondo della card) e si salva UNA volta in `popups/newsletter/`, col nome
 * dato dall'indirizzo d'origine: rimandarla non rifa' niente.
 * Se qualcosa non va (sharp assente, rete, permessi) si usa l'originale:
 * un'immagine che forse non si vede e' meglio di una newsletter che non parte.
 */
export const CARTELLA_IMG_NEWS = "newsletter";
async function immagineEmail(url: string | null | undefined, sfondo: string): Promise<string> {
  const u = String(url ?? "").trim();
  if (!u || /\.(jpe?g|png|gif)(?:[?#]|$)/i.test(u)) return u;
  // (audit 26/11/2026) Il server scarica l'indirizzo scritto nel pannello:
  // solo https (niente http://127.0.0.1:… verso le app accanto sul VPS),
  // al massimo 15 s e 15 MB. Fuori da questo si manda l'originale.
  if (!/^https:\/\//i.test(u)) return u;
  try {
    const nome = `${CARTELLA_IMG_NEWS}/${crypto.createHash("sha1").update(u).digest("hex").slice(0, 20)}.jpg`;
    const pronta = supabaseAdmin.storage.from("popups").getPublicUrl(nome).data.publicUrl;
    const c = await fetch(pronta, { method: "HEAD" });
    if (c.ok) return pronta;
    const r = await fetch(u, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return u;
    if (Number(r.headers.get("content-length") ?? 0) > 15 * 1024 * 1024) return u;
    const { default: sharp } = await import("sharp");
    const jpg = await sharp(Buffer.from(await r.arrayBuffer()))
      .rotate()
      .resize({ width: 1200, withoutEnlargement: true })
      .flatten({ background: /^#[0-9a-f]{3,8}$/i.test(sfondo) ? sfondo : "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    const { error } = await supabaseAdmin.storage.from("popups").upload(nome, jpg, { contentType: "image/jpeg", upsert: true });
    return error ? u : pronta;
  } catch (e) {
    console.error("[newsletter] immagine non convertita, uso l'originale:", e);
    return u;
  }
}

/* Il piede della newsletter nella lingua del segmento (18/11/2026): una
   newsletter ai clienti italiani finiva con «Vous recevez cet email…».
   «tous» e le lingue senza traduzione → la lingua predefinita del sito. */
const PIEDE: Record<string, { perche: (n: string) => string; via: string; html: string }> = {
  fr: { perche: (n) => `Vous recevez cet email car vous \u00eates client de ${n}.`, via: "Se d\u00e9sinscrire", html: "fr" },
  en: { perche: (n) => `You are receiving this email because you are a customer of ${n}.`, via: "Unsubscribe", html: "en" },
  it: { perche: (n) => `Ricevi questa email perch\u00e9 sei cliente di ${n}.`, via: "Disiscriviti", html: "it" },
  nl: { perche: (n) => `U ontvangt deze e-mail omdat u klant bent van ${n}.`, via: "Uitschrijven", html: "nl" },
  es: { perche: (n) => `Recibes este correo porque eres cliente de ${n}.`, via: "Darse de baja", html: "es" },
};
function piedeNews(lang: string | undefined) {
  return PIEDE[lang && lang !== "tous" ? lang : defaultLang] ?? PIEDE[defaultLang] ?? PIEDE.fr;
}

export function htmlNewsletter(
  dati: DatiRistorante,
  input: ContenutoNews & { email: string; logoUrl?: string; social?: LinkSocial[] },
  tema: TemaEmail,
  lang?: LinguaNews,
): string {
  const piede = piedeNews(lang);
  const logo = input.logoUrl || `${SITE_URL.replace(/\/$/, "")}/icon-512.png`;
  const unsub = linkDisiscrizione(input.email);
  const img = input.image_url
    ? `<tr><td><img src="${esc(input.image_url)}" alt="" width="600" style="display:block;width:100%;max-height:280px;object-fit:cover;border:0;" /></td></tr>`
    : "";
  const btn = input.btn_label && input.btn_url
    ? `<tr><td style="padding:6px 40px 10px;text-align:center;">
        <a href="${esc(taggaNewsletter(input.btn_url))}" style="display:inline-block;background:${tema.accent};color:${tema.onAccent};text-decoration:none;padding:14px 34px;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;border-radius:10px;">${esc(input.btn_label)}</a>
      </td></tr>`
    : "";
  // Secondo bottone (facoltativo): stile "ghost" oro, sotto il primo
  const btn2 = input.btn2_label && input.btn2_url
    ? `<tr><td style="padding:0 40px 10px;text-align:center;">
        <a href="${esc(taggaNewsletter(input.btn2_url))}" style="display:inline-block;background:transparent;color:${tema.accent};border:1px solid ${tema.accent};text-decoration:none;padding:13px 34px;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;border-radius:10px;">${esc(input.btn2_label)}</a>
      </td></tr>`
    : "";

  return `<!doctype html>
<html lang="${piede.html}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light dark" />
</head>
<body style="margin:0;padding:0;background:${tema.bg};">
  <div style="font-family: Arial, Helvetica, sans-serif; background:${tema.bg}; padding:30px 0; margin:0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:${tema.card};border:1px solid ${tema.border};border-radius:14px;overflow:hidden;">
      <tr><td style="height:4px;background:${tema.accent};font-size:0;line-height:0;">&nbsp;</td></tr>
      <tr>
        <td style="padding:36px 40px 18px;text-align:center;">
          <img src="${logo}" alt="${esc(dati.nome)}" height="64" style="display:inline-block;border:0;height:64px;width:auto;max-width:220px;" />
          <p style="margin:16px 0 0;color:${tema.muted};font-size:11px;letter-spacing:4px;">${esc((dati.nome + " \u2014 " + CLIENT.claim).toUpperCase())}</p>
        </td>
      </tr>
      ${img}
      <tr>
        <td style="padding:24px 40px 0;text-align:center;">
          <h1 style="margin:0;color:${tema.title};font-size:28px;letter-spacing:1px;font-weight:bold;">${esc(input.subject)}</h1>
          ${messaggioEmail(input.message, { testo: tema.text, accento: tema.accent })}
        </td>
      </tr>
      ${btn}
      ${btn2}
      <tr>
        <td style="padding:16px 40px 8px;text-align:center;">
          <div style="height:4px;max-width:180px;margin:0 auto 20px;background:${tema.accent};border-radius:999px;"></div>
        </td>
      </tr>
      ${(input.social ?? []).length ? `<tr>
        <td style="padding:0 40px 18px;text-align:center;">
          ${(input.social ?? []).map((so) => `<a href="${esc(so.url)}" style="display:inline-block;margin:0 8px;"><img src="${SITE_URL.replace(/\/$/, "")}/email/${so.k}.png" alt="${esc(so.label)}" width="26" height="26" style="border:0;display:inline-block;" /></a>`).join("")}
        </td>
      </tr>` : ""}
      <tr>
        <td style="padding:0 40px 28px;border-top:1px solid ${tema.border};">
          <p style="margin:20px 0 0;color:${tema.muted};font-size:12px;line-height:1.8;text-align:center;">
            ${esc(dati.indirizzo)}<br>${esc(dati.tel)} \u00b7 ${esc(dati.email)}<br>
            ${piede.perche(esc(dati.nome))}
            <a href="${unsub}" style="color:${tema.muted};">${piede.via}</a>
          </p>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
}

/** L'esito di un invio: o e' partita, o si sa perche' no. */
export type EsitoTest = { ok: true } | { ok: false; motivo: string };

/**
 * UN SOLO INVIO DI TEST, all'email dello staff che ha premuto il bottone.
 *
 * ⚠️ DIFETTO VERO (13/10/2026): un cliente ha provato a mandarsi il test
 * prima della newsletter e «non funzionava». Non funzionava in silenzio:
 *  1. l'esito di Resend veniva buttato via (vedi `motivoInvio`), per cui il
 *     pannello scriveva «Test envoyé à …» anche quando Resend aveva
 *     rifiutato l'email, e nessuno sapeva ne' che era stata rifiutata ne'
 *     perche';
 *  2. le letture qui sotto (dati del locale, tema, logo, social) stavano
 *     FUORI dal try: se una di loro saltava, l'eccezione uscisse dall'API
 *     come 500 con una pagina HTML, e il pannello mostrava «errore di
 *     connessione» — che manda a cercare il guasto nella rete.
 * Ora chi preme il bottone legge il motivo, ed e' quasi sempre un motivo che
 * puo' sistemare da se' (il mittente fuori dal dominio verificato).
 */
export async function inviaTest(dest: string, contenuto: ContenutoNews): Promise<EsitoTest> {
  const resend = await resendCliente();
  if (!resend || !(await mittenteResend())) {
    return { ok: false, motivo: "Resend non configuré (Intégrations → Resend)" };
  }
  try {
    // ⚠️ SEDE_UNICA di proposito: la newsletter e' del MARCHIO. Si scrive una
    // volta e va a tutta la rubrica del gruppo — un cliente che ha ordinato a
    // Schaerbeek e prenotato a Stockel e' una persona sola e riceve una copia
    // sola. Quindi nome, indirizzo e mittente sono quelli dell'installazione:
    // scegliere un punto vorrebbe dire mandare l'indirizzo di uno a tutti.
    const dati = await datiRistorante(SEDE_UNICA);
    const tema = await temaEmail();
    const [logoUrl, social, image_url] = await Promise.all([
      logoNewsletter(tema.isDark), linksSocial(), immagineEmail(contenuto.image_url, tema.card),
    ]);
    const mittente = await mittenteNewsletter();
    const esito = await resend.emails.send({
      from: mittente,
      to: dest,
      subject: `[TEST] ${contenuto.subject}`,
      html: htmlNewsletter(dati, { ...contenuto, image_url, email: dest, logoUrl, social }, tema),
      headers: intestazioniDisiscrizione(dest),
    });
    const motivo = motivoInvio(esito);
    if (motivo) {
      console.error("[newsletter] test refusé par Resend:", { de: mittente, a: dest, motivo });
      return { ok: false, motivo };
    }
    return { ok: true };
  } catch (e) {
    console.error("[newsletter] test interrompu:", e);
    return { ok: false, motivo: e instanceof Error ? e.message : String(e) };
  }
}

/** Log dell'invio: prova con i dati extra (foto/messaggio/segmento per le
 *  card "Derniers envois"); se le colonne non esistono ancora, log basico. */
async function logInvio(riga: { subject: string; count: number; image_url?: string | null; message?: string | null; segment?: string | null; btn_label?: string | null; btn_url?: string | null; btn2_label?: string | null; btn2_url?: string | null }) {
  const { error } = await supabaseAdmin.from("newsletter_log").insert(riga);
  if (error) {
    await supabaseAdmin.from("newsletter_log").insert({ subject: riga.subject, count: riga.count });
  }
}

export type EsitoInvio =
  | { ok: true; sent: number; gia?: number; nonValidi?: string[] }
  | { ok: false; error: string; status: number };

/**
 * CHI HA GIA' RICEVUTO QUESTA NEWSLETTER (stesso oggetto, ultimi
 * `NEWS_GIA_GIORNI` giorni), letto da Resend stesso: e' l'unico che sa a chi
 * e' partita davvero, anche quando l'invio si e' fermato a meta' (01/12/2026,
 * Regina: 700 su 1690). Rilanciare manda solo a chi manca.
 *
 * `null` = Resend non ha risposto: il chiamante decide se e' prudente
 * continuare.
 */
async function giaRicevuta(resend: Resend, subject: string): Promise<Set<string> | null> {
  const soglia = Date.now() - NEWS_GIA_GIORNI * 86_400_000;
  const oggetto = subject.trim();
  const fatti = new Set<string>();
  let dopo: string | undefined;
  // Tetto: 200 pagine da 100 = 20 000 email degli ultimi giorni.
  for (let pagina = 0; pagina < 200; pagina++) {
    const r = await resend.emails.list(dopo ? { limit: 100, after: dopo } : { limit: 100 });
    if (r.error || !r.data) return null;
    const righe = r.data.data ?? [];
    let vecchie = false;
    for (const m of righe) {
      if (Date.parse(m.created_at) < soglia) { vecchie = true; continue; }
      if ((m.subject ?? "").trim() !== oggetto) continue;
      if (m.last_event === "failed" || m.last_event === "canceled") continue;
      for (const to of m.to ?? []) fatti.add(String(to).trim().toLowerCase());
    }
    if (vecchie || !r.data.has_more || righe.length === 0) break;
    dopo = righe[righe.length - 1].id;
    await new Promise((res) => setTimeout(res, 550)); // il limite di Resend: 2 richieste al secondo
  }
  return fatti;
}

/** C'e' gia' stato un invio con questo oggetto negli ultimi giorni (dal nostro log). */
async function giaTentata(subject: string): Promise<boolean> {
  try {
    const dal = new Date(Date.now() - NEWS_GIA_GIORNI * 86_400_000).toISOString();
    const { data } = await supabaseAdmin.from("newsletter_log").select("id").eq("subject", subject).gte("created_at", dal).limit(1);
    return Boolean(data?.length);
  } catch {
    return false;
  }
}

/** Invio reale al SEGMENTO scelto, nel limite della quota (incluse + crediti).
 *  Batch Resend da 100 con pausa; il log registra sempre quanto è partito. */
export async function inviaNewsletter(contenuto: ContenutoNews, lang: LinguaNews, group: GruppoNews): Promise<EsitoInvio> {
  const resend = await resendCliente();
  if (!resend || !(await mittenteResend())) {
    return { ok: false, error: "Resend non configuré (Intégrations → Resend)", status: 500 };
  }
  // ⚠️ SEDE_UNICA di proposito: la newsletter e' del MARCHIO. Si scrive una
  // volta e va a tutta la rubrica del gruppo — un cliente che ha ordinato a
  // Schaerbeek e prenotato a Stockel e' una persona sola e riceve una copia
  // sola. Quindi nome, indirizzo e mittente sono quelli dell'installazione:
  // scegliere un punto vorrebbe dire mandare l'indirizzo di uno a tutti.
  const dati = await datiRistorante(SEDE_UNICA);
  const quota = await statoQuota();
  const tema = await temaEmail();
  const [logoUrl, social, image_url] = await Promise.all([
    logoNewsletter(tema.isDark), linksSocial(), immagineEmail(contenuto.image_url, tema.card),
  ]);
  const { lista: tutti } = await destinatariSegmento(lang, group);
  if (tutti.length === 0) return { ok: false, error: "Aucun destinataire dans ce groupe", status: 400 };

  // ⚠️ Chi l'ha gia' ricevuta non la riceve due volte (invio ripreso dopo un
  // arresto). Se Resend non risponde e c'e' gia' stato un invio con questo
  // oggetto, si FERMA: meglio aspettare che mandarla due volte a centinaia
  // di persone.
  let gia = await giaRicevuta(resend, contenuto.subject);
  if (gia === null) {
    if (await giaTentata(contenuto.subject)) {
      return { ok: false, error: "Impossible de vérifier qui a déjà reçu cette newsletter (Resend ne répond pas). Réessayez dans quelques minutes.", status: 503 };
    }
    gia = new Set();
  }
  const { lista: dest, nonValidi, gia: giaN } = daInviare(tutti, gia);
  if (nonValidi.length) console.warn(`[newsletter] ${nonValidi.length} adresse(s) invalide(s) sautée(s):`, nonValidi.join(", "));
  if (dest.length === 0) {
    return { ok: false, error: giaN ? `Déjà envoyée : les ${giaN} destinataires de ce groupe l'ont reçue.` : "Aucune adresse valide dans ce groupe", status: 400 };
  }
  if (dest.length > quota.total_remaining) {
    return {
      ok: false,
      error: `Quota insuffisant : ${dest.length} destinataires, ${quota.total_remaining} envois disponibles (${quota.free_remaining} inclus ce mois-ci + ${quota.purchased_balance} crédits). Achetez des crédits pour continuer.`,
      status: 409,
    };
  }

  let inviateOra = 0;
  try {
    for (let i = 0; i < dest.length; i += 100) {
      const mittente = await mittenteNewsletter();
      const lotto = dest.slice(i, i + 100).map((email) => ({
        from: mittente,
        to: email,
        subject: contenuto.subject,
        html: htmlNewsletter(dati, { ...contenuto, image_url, email, logoUrl, social }, tema, lang),
        headers: intestazioniDisiscrizione(email),
      }));
      const esito = await resend.batch.send(lotto);
      // ⚠️ Lo stesso motivo del test: il client di Resend non lancia niente,
      // rende `{ data, error }`. Senza questo controllo un lotto rifiutato
      // contava come partito, scalava la quota e non arrivava a nessuno.
      const motivo = motivoInvio(esito);
      if (motivo && /invalid|validation/i.test(motivo)) {
        // Resend rifiuta il LOTTO intero per un indirizzo che non gli va
        // (anche se il nostro controllo lo lascia passare): si rimanda il
        // lotto una email alla volta, e si salta solo quella rifiutata.
        for (const m of lotto) {
          const uno = await resend.emails.send(m);
          const perche = motivoInvio(uno);
          if (!perche) inviateOra++;
          else if (/invalid|validation/i.test(perche)) nonValidi.push(m.to);
          else throw new Error(perche);
          await new Promise((r) => setTimeout(r, 550));
        }
        if (i + 100 < dest.length) await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      if (motivo) throw new Error(motivo);
      inviateOra += lotto.length;
      if (i + 100 < dest.length) await new Promise((r) => setTimeout(r, 700));
    }
  } catch (e) {
    console.error("[newsletter] envoi interrompu:", e);
    // Registra comunque quanto è partito, per non sforare la quota
    if (inviateOra > 0) {
      await logInvio({ subject: contenuto.subject, count: inviateOra, image_url: contenuto.image_url || null, message: contenuto.message || null, segment: `${lang}:${group}`, btn_label: contenuto.btn_label || null, btn_url: contenuto.btn_url || null, btn2_label: contenuto.btn2_label || null, btn2_url: contenuto.btn2_url || null });
    }
    return { ok: false, error: `Envoi interrompu après ${inviateOra} emails. Renvoyez la même newsletter plus tard : ceux qui l'ont déjà reçue seront sautés.`, status: 502 };
  }

  await logInvio({ subject: contenuto.subject, count: inviateOra, image_url: contenuto.image_url || null, message: contenuto.message || null, segment: `${lang}:${group}`, btn_label: contenuto.btn_label || null, btn_url: contenuto.btn_url || null, btn2_label: contenuto.btn2_label || null, btn2_url: contenuto.btn2_url || null });
  return { ok: true, sent: inviateOra, gia: giaN, nonValidi };
}
