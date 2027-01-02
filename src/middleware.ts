import { defineMiddleware, sequence } from "astro:middleware";
import { colpisci, ipClient, corpoTroppoGrande, corpoAPezzi, leggiConTetto, CORPO_PUBBLICO_MAX } from "./lib/rateLimit";
import { sessioneRiconosciuta } from "./lib/admin/adminAuth";
import { contestoDaToken } from "./lib/admin/permessi";
import { chiavePagina, puoVederePagina, chiaveApi, puoChiamareApi, arrivoDi, palmareApreLaPagina } from "./lib/admin/permessiRegole";
import { adminLangSubito } from "./lib/admin/adminLang";
import { adminT } from "./i18n/admin";
import { segretoUguale } from "./lib/cronAuth";
import { segnaGiro } from "./lib/giriCron";
import { licenzaFresca } from "./lib/licenza";
import { decisioneSospeso, paginaSospesa, testiLicenza, linguaDaHeader } from "./lib/licenzaRegole";
import { CLIENT } from "./config/client";
import { eUnaPaginaBuono } from "./lib/buoniPaginaRegole";
import { eUnaPaginaOrdine } from "./lib/ordiniPaginaRegole";
import { ordiniOnlineSulSito } from "./lib/ordiniPagina";
import { statoPaginaBuono } from "./lib/buoniPagina";

/**
 * Host canonico: forza il www.
 * Se PUBLIC_SITE_URL = https://www.dominiocliente.be, ogni richiesta GET/HEAD
 * arrivata su dominiocliente.be (apex, senza www) riceve un 301 verso lo
 * stesso percorso su www. Engine-safe:
 * - si attiva SOLO se l'host di PUBLIC_SITE_URL inizia con "www."
 *   (altrimenti il middleware non fa nulla);
 * - non tocca il dominio temporaneo Hostinger né localhost;
 * - non tocca i POST (webhook Stripe, API): un redirect perderebbe
 *   corpo e firma della richiesta.
 */
const SITE = process.env.PUBLIC_SITE_URL ?? import.meta.env.PUBLIC_SITE_URL ?? "";

let hostWww = "";
try {
  hostWww = new URL(SITE).hostname;
} catch {
  // PUBLIC_SITE_URL assente o non valido: middleware inattivo
}
const hostApex = hostWww.startsWith("www.") ? hostWww.slice(4) : "";

/**
 * IL NOME CON CUI E' ARRIVATA LA RICHIESTA (26/11/2026, Regina).
 * ⚠️ NON `new URL(request.url).hostname`: dall'aggiornamento di Astro (7.4)
 * l'adattatore Node usa l'header Host per `request.url` solo se il nome e'
 * in `security.allowedDomains`; altrimenti `request.url` dice `localhost`.
 * Il 301 dal nudo al www e l'HSTS guardavano quello, e non scattavano piu'
 * su nessun sito (trovato mettendo online restaurantregina.be: il nudo
 * rispondeva 200). L'header Host arriva intatto da Caddy. Qui serve solo a
 * CONFRONTARE con nomi nostri (il 301 va sempre a `hostWww`, mai a un nome
 * preso dalla richiesta), quindi fidarsene non apre redirect verso altrove.
 */
function hostDellaRichiesta(request: Request): string {
  const h = (request.headers.get("host") ?? "").trim().toLowerCase();
  if (h) return h.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  try { return new URL(request.url).hostname; } catch { return ""; }
}

const redirectWww = defineMiddleware((context, next) => {
  if (!hostApex) return next();
  const metodo = context.request.method;
  if (metodo !== "GET" && metodo !== "HEAD") return next();
  if (hostDellaRichiesta(context.request) !== hostApex) return next();
  const url = new URL(context.request.url);
  // Sempre https: dietro Caddy la richiesta arriva in http, e un 301 verso
  // http://www… costerebbe un secondo salto.
  return context.redirect(`https://${hostWww}${url.pathname}${url.search}`, 301);
});

/**
 * Method override: il WAF di Hostinger BLOCCA il metodo HTTP DELETE quando
 * arriva dai browser mobili (403 prima di arrivare all'app). I client admin
 * e il widget pubblico inviano quindi POST con header X-Method-Override:
 * DELETE, e qui la richiesta viene ricostruita come DELETE vero prima del
 * dispatch — gli endpoint restano INVARIATI. Solo percorsi /api/.
 */
const metodoOverride = defineMiddleware(async (context, next) => {
  const req = context.request;
  if (
    req.method === "POST" &&
    (req.headers.get("x-method-override") ?? "").toUpperCase() === "DELETE" &&
    new URL(req.url).pathname.startsWith("/api/")
  ) {
    const corpo = await req.arrayBuffer();
    const h = new Headers(req.headers);
    h.delete("x-method-override");
    context.request = new Request(req.url, {
      method: "DELETE",
      headers: h,
      body: corpo.byteLength ? corpo : undefined,
    });
  }
  return next();
});

/**
 * RATE LIMITING (anti-abuso / DoS) — solo su /api/*.
 * Limiti per IP + gruppo di endpoint. Gli endpoint che mandano email o
 * costano soldi hanno limiti stretti; le letture pubbliche un limite più
 * ampio; l'admin (autenticato) un tetto anti-runaway generoso.
 * Esclusi: webhook Stripe (firma) e cron (segreto), che si proteggono da soli.
 */
const M = 60_000;
interface Regola { bucket: string; max: number; finestra: number }

function regolaPer(path: string, metodo: string): Regola | null {
  if (!path.startsWith("/api/")) return null;
  if (path === "/api/stripe-webhook" || path.startsWith("/api/cron/")) return null;

  // Endpoint che INVIANO EMAIL → i più stretti
  if (path === "/api/contact" || path === "/api/feedback") return { bucket: "email", max: 5, finestra: M };
  /* ⚠️ SOLO LE SCRITTURE (2/1/2027). Il limite stretto contava anche le
     letture, e il widget ne fa tre all'apertura e una per ogni data: chi
     guardava quattro o cinque giorni in un minuto non riusciva piu' a
     confermare. Cosi' dal 31/08/2026, senza un errore da nessuna parte. */
  if (path === "/api/reservation") {
    return metodo === "GET" || metodo === "HEAD"
      ? { bucket: "resa-leggi", max: 120, finestra: M }
      : { bucket: "resa", max: 8, finestra: M };
  }
  // Costano soldi / scrivono ordini
  if (path === "/api/checkout") return { bucket: "checkout", max: 10, finestra: M };
  // La vendita dei buoni sul sito (17/12/2026): apre una sessione Stripe.
  if (path === "/api/bon-cadeau") return { bucket: "checkout", max: 10, finestra: M };
  if (path === "/api/coupon") return { bucket: "coupon", max: 20, finestra: M };
  if (path === "/api/order-cancel" || path === "/api/newsletter-unsubscribe")
    return { bucket: "token", max: 15, finestra: M };
  if (path === "/api/track") return { bucket: "track", max: 40, finestra: M };
  // Admin autenticato: tetto anti-runaway ampio (evita falsi positivi)
  if (path.startsWith("/api/admin/")) return { bucket: "admin", max: 1200, finestra: M };
  // Fallback: tutte le altre letture pubbliche (menu, orari, slots, popup…)
  return { bucket: "pub", max: 60, finestra: M };
}

const rateLimit = defineMiddleware(async (context, next) => {
  const path = new URL(context.request.url).pathname;
  if (corpoTroppoGrande(path, context.request.method, context.request.headers.get("content-length"))) {
    return new Response(JSON.stringify({ error: "Requête trop volumineuse." }), {
      status: 413,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  // Senza Content-Length (a pezzi): si legge qui, col tetto, e la rotta
  // riceve la stessa richiesta col corpo gia' misurato (vedi `corpoAPezzi`).
  let misurata: Request | undefined;
  if (corpoAPezzi(path, context.request.method, context.request.headers.get("content-length"))) {
    const corpo = await leggiConTetto(context.request, CORPO_PUBBLICO_MAX);
    if (corpo === null) {
      return new Response(JSON.stringify({ error: "Requête trop volumineuse." }), {
        status: 413,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }
    misurata = new Request(context.request.url, { method: context.request.method, headers: context.request.headers, body: corpo });
  }
  const avanti = () => (misurata ? next(misurata) : next());
  const r = regolaPer(path, context.request.method);
  if (!r) return avanti();

  const ip = ipClient(context.request, context.clientAddress);
  const esito = colpisci(`${r.bucket}:${ip}`, r.max, r.finestra);
  if (!esito.ok) {
    return new Response(
      // L'admin nella sua lingua; il sito pubblico resta in francese (la
      // lingua del visitatore qui non si sa ancora).
      JSON.stringify({ error: r.bucket === "admin" ? adminT(adminLangSubito())("err.tooMany") : "Trop de requêtes. Réessayez dans un instant." }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": String(esito.retryAfter),
          "Cache-Control": "no-store",
        },
      },
    );
  }
  return avanti();
});

/**
 * Header di sicurezza HTTP, applicati a OGNI risposta.
 * - nosniff: niente MIME sniffing;
 * - frame-options: niente clickjacking (DENY sull'admin, SAMEORIGIN altrove);
 * - referrer-policy / permissions-policy: privacy e riduzione superficie;
 * - HSTS: forza HTTPS (solo in produzione, mai su localhost).
 * NB: la CSP non è impostata qui: l'admin usa script inline (anti-flash) e va
 * introdotta con test dedicati (prima in report-only) per non rompere nulla.
 */
const securityHeaders = defineMiddleware(async (context, next) => {
  // Nonce CSP per-richiesta: disponibile alle pagine via Astro.locals.cspNonce
  // (marcato sugli <script> inline dell'admin) e usato nell'header qui sotto.
  const nonce = crypto.randomUUID().replace(/-/g, "");
  context.locals.cspNonce = nonce;
  const res = await next();
  const path = new URL(context.request.url).pathname;
  let h: Headers;
  try {
    h = res.headers;
    h.set("X-Content-Type-Options", "nosniff");
  } catch {
    return res; // header immutabili (risposta speciale): non tocco nulla
  }
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  /* ⚠️ L'admin non si mette in una cornice, TRANNE la sala del palmare
     (/admin/salle e le sue pagine): la pagina «Sala» del banco (/admin/sala,
     15/12/2026) la apre dentro di se', dallo stesso sito e da nessun altro.
     E la pagina Prenotazioni: la sua lista di oggi (`?colonna=1`) e' la
     colonna «Résa.» della Sala e del palmare, sempre dallo stesso sito. */
  const salaInCornice = path === "/admin/salle" || path.startsWith("/admin/salle/") || path === "/admin/reservations";
  h.set("X-Frame-Options", path.startsWith("/admin") && !salaInCornice ? "DENY" : "SAMEORIGIN");
  /* La fotocamera SOLO all'admin, dallo stesso sito: il bottone «Scanner» dei
     buoni regalo (17/12/2026) legge il QR del buono. Il sito pubblico no. */
  h.set("Permissions-Policy", `geolocation=(), camera=${path.startsWith("/admin") ? "(self)" : "()"}, microphone=(), payment=(self)`);
  h.set("X-XSS-Protection", "0"); // deprecato: disattivato esplicitamente (best practice)

  // CSP — base ovunque (niente plugin, niente base-tag injection, form solo
  // verso il proprio dominio, no framing dell'admin) + script-src ENFORCED
  // sull'admin (vedi sotto).
  const admin = path.startsWith("/admin");
  const frameAnc = admin && !salaInCornice ? "frame-ancestors 'none'" : "frame-ancestors 'self'";
  // CSP ENFORCED. script-src ('self' + nonce per-richiesta) SOLO sull'admin:
  // lì tutti gli <script> inline sono del motore e portano nonce={cspNonce},
  // i <script> processati da Astro diventano bundle serviti da 'self', e i
  // blocchi type="application/json" non sono eseguiti. Il PUBBLICO ha script
  // inline PER-CLIENTE (non nonce-abili dal motore) → niente script-src lì.
  // Verificato in dev (report-only pulito) prima di attivarlo. 04/09/2026.
  const base = `object-src 'none'; base-uri 'self'; form-action 'self'; ${frameAnc}`;
  h.set("Content-Security-Policy", admin ? `${base}; script-src 'self' 'nonce-${nonce}'` : base);
  // Pagine e API admin: MAI in cache (contenuto autenticato; e il nonce CSP è
  // per-richiesta: una pagina cachata riproporrebbe un nonce vecchio).
  if (admin || path.startsWith("/api/admin")) h.set("Cache-Control", "no-store");

  // ⚠️ L'header Host, non `request.url` (che dietro Caddy dice `localhost`:
  // vedi `hostDellaRichiesta`). Con `request.url` l'HSTS non partiva mai.
  const host = hostDellaRichiesta(context.request);
  const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local");
  const proto = context.request.headers.get("x-forwarded-proto") ?? new URL(context.request.url).protocol.replace(":", "");
  if (!isLocal && proto === "https") {
    h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  return res;
});

/**
 * GUARD delle pagine /admin — PRIMA del render.
 * Senza questo, la pagina admin veniva renderizzata intera (nav compresa) per
 * chiunque, e solo il JS lato browser rimandava al login: da qui il «lampo»
 * della nav visto dai non loggati. Ora: cookie di sessione `mdd_at` assente o
 * con firma non valida → redirect al login prima di renderizzare qualsiasi cosa.
 * La firma è verificata in locale (JWKS in cache), scadenza ignorata (vedi
 * sessioneRiconosciuta). Solo pagine (GET/HEAD) e mai login/reset-password.
 */
const PUBBLICHE_ADMIN = new Set(["/admin/login", "/admin/reset-password"]);

/** Cosa serve per decidere: ruolo, pagine dell'utente, pagine spente. */
// ⚠️ Il contesto si costruisce in `lib/admin/permessi.ts`, non qui. Ne
// esisteva una copia in questo file e una nell'SSR della home: due copie
// della stessa domanda, e la risposta sbagliata non da' nessun errore — da'
// dati che chi guarda non doveva vedere.
const contestoPermessi = contestoDaToken;

const authGuardAdmin = defineMiddleware(async (context, next) => {
  const { pathname } = new URL(context.request.url);
  const m = context.request.method;

  // ---- LE API ----------------------------------------------------------
  // Chiudere le pagine non bastava: /admin/stats era sbarrata e
  // /api/admin/stats rispondeva lo stesso a chiunque avesse fatto il login.
  // Qui si risponde 403 e non si redirige: chi chiama e' del codice, non un
  // browser che naviga, e un 302 verso una pagina HTML lo farebbe impazzire.
  // L'autenticazione resta di `verificaStaff` dentro ogni API: qui si decide
  // solo SE quell'utente puo' chiedere questa cosa.
  if (pathname.startsWith("/api/admin/")) {
    const chiave = chiaveApi(pathname);
    if (chiave) {
      // ⚠️ Il token delle API e' nell'header Authorization: il cookie `mdd_at`
      // e' scritto con `Path=/admin` e qui non arriva (3/11/2026). La stessa
      // regola la ridecide `verificaStaff` dentro ogni API, che ha il ruolo
      // anche quando qui la firma non si puo' leggere in locale.
      const auth = context.request.headers.get("Authorization") ?? "";
      const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
      const ctx = await contestoPermessi(bearer || (context.cookies.get("mdd_at")?.value ?? ""));
      // Nessun contesto leggibile: non si blocca. Il 401 lo dara' l'API.
      if (ctx && !puoChiamareApi(chiave, ctx, m)) {
        return new Response(JSON.stringify({ error: adminT(adminLangSubito())("err.forbidden") }), {
          status: 403,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
      }
    }
    return next();
  }

  if ((m === "GET" || m === "HEAD") && (pathname === "/admin" || pathname.startsWith("/admin/")) && !PUBBLICHE_ADMIN.has(pathname.replace(/\/$/, ""))) {
    const token = context.cookies.get("mdd_at")?.value ?? "";
    if (!(await sessioneRiconosciuta(token))) {
      return context.redirect("/admin/login", 302);
    }

    // ---- PERMESSI: qui, non nel browser ----------------------------------
    // Prima il ruolo era un suggerimento: la nav nascondeva i link e
    // `settings`/`super` si difendevano dentro uno <script>, cioe' DOPO aver
    // mandato la pagina. Chi scriveva /admin/stats riceveva il fatturato del
    // giorno gia' calcolato dal server e incollato nell'HTML.
    //
    // Questo e' l'unico punto da cui passano tutte le pagine admin: la
    // decisione sta qui, e la regola che la prende e' pura e provata.
    //
    // ⚠️ Se i dati della sessione non sono leggibili (JWKS irraggiungibile,
    // token strano) NON si blocca: `sessioneRiconosciuta` e' gia' passata, e
    // trasformare un problema di rete in «non hai il permesso» chiuderebbe
    // fuori il proprietario dal suo admin. Chiudere la porta e' meglio che
    // lasciarla aperta, ma non se la chiave e' il meteo.
    const chiave = chiavePagina(pathname);
    if (chiave) {
      const ctx = await contestoPermessi(token);
      if (ctx) {
        // Il palmare apre Prenotazioni SOLO come colonna (1/1/2027).
        const ok = puoVederePagina(chiave, ctx)
          || (ctx.ruolo === "palmare" && palmareApreLaPagina(chiave, context.url.searchParams));
        // Rimandato alla home, non al login: e' loggato, semplicemente quella
        // pagina non e' sua. Un redirect al login sembrerebbe una sessione
        // scaduta e lo farebbe riaccedere all'infinito.
        // ⚠️ Il palmare va alla sua sala, non alla home: la home non e' sua,
        // e rimandarcelo girerebbe in tondo (arrivoDi, permessiRegole).
        if (!ok) return context.redirect(arrivoDi(ctx.ruolo), 302);
      }
    }
  }
  return next();
});

/**
 * IL REGISTRO DEI JOB (#99, 19/11/2026). Dopo ogni `/api/cron/*` chiamato con
 * la chiave giusta si scrive in `restohub_giri` quando e' passato, con che
 * risposta e in quanto tempo: e' quello che la scheda del cliente in
 * admin.restohub.cloud mostra. Qui e non nei cinque file, cosi' un job nuovo
 * e' registrato senza ricordarselo.
 *
 * ⚠️ Solo con la chiave giusta: senza, chiunque riempirebbe il registro di
 * 401. La scrittura non si aspetta e non puo' rompere la risposta del job.
 */
const registroCron = defineMiddleware(async (context, next) => {
  const { pathname } = new URL(context.request.url);
  if (!pathname.startsWith("/api/cron/")) return next();
  const segreto = process.env.CRON_SECRET ?? import.meta.env.CRON_SECRET ?? "";
  if (!segretoUguale(context.request.headers.get("x-cron-key") ?? "", segreto)) return next();
  const inizio = Date.now();
  const res = await next();
  void segnaGiro(pathname, res.status, Date.now() - inizio);
  return res;
});

/**
 * L'ABBONAMENTO (20/11/2026). Da «sospeso» (lo decide MOODD in
 * admin.restohub.cloud, vedi `lib/licenza.ts`): il sito resta su, ordini e
 * prenotazioni online si fermano, l'admin del ristorante mostra solo «Accès
 * suspendu». Il super admin passa sempre. Dopo authGuardAdmin: chi non ha
 * fatto il login va al login come sempre.
 */
const licenzaGuard = defineMiddleware(async (context, next) => {
  const { pathname } = new URL(context.request.url);
  const decisione = decisioneSospeso(pathname, context.request.method);
  if (decisione === "passa") return next();
  const lic = await licenzaFresca();
  if (lic.stato !== "sospeso") return next();
  if (decisione === "ordini") {
    const t = testiLicenza(linguaDaHeader(context.request.headers.get("accept-language")));
    return new Response(JSON.stringify({ error: t.ordini }), {
      status: 503,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  const auth = context.request.headers.get("Authorization") ?? "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const ctx = await contestoPermessi(bearer || (context.cookies.get("mdd_at")?.value ?? ""));
  if (ctx?.ruolo === "super") return next();
  const lingua = adminLangSubito();
  if (decisione === "admin-api") {
    return new Response(JSON.stringify({ error: testiLicenza(lingua).titolo }), {
      status: 403,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  return new Response(paginaSospesa(CLIENT.nome, lingua, lic.link), {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "3600" },
  });
});

/**
 * LA PAGINA DEL BUONO REGALO CHE SPARISCE (23/12/2026, Enzo). Con la vendita
 * online spenta e nessun buono valido ne' emesso nell'ultimo anno,
 * `/bon-cadeau` (`/gift-card`, `/en/bon-cadeau`…) e `/bon` rispondono 404,
 * con la pagina 404 del sito. Le regole: `lib/buoniPaginaRegole.ts`.
 */
const paginaBuonoGuard = defineMiddleware(async (context, next) => {
  const m = context.request.method;
  if (m !== "GET" && m !== "HEAD") return next();
  const { pathname } = new URL(context.request.url);
  // LA PAGINA DEGLI ORDINI (30/12/2026): con «Commander en ligne» spento in
  // Réglages → Commandes non esiste, come il buono senza vendita. Solo la
  // pagina per ordinare: conferma e annullamento degli ordini fatti restano.
  if (eUnaPaginaOrdine(pathname)) {
    if (await ordiniOnlineSulSito(context.request)) return next();
    return pagina404(context);
  }
  if (!eUnaPaginaBuono(pathname)) return next();
  if ((await statoPaginaBuono(context.request)) !== "sparita") return next();
  return pagina404(context);
});

/** La pagina 404 DEL SITO (col suo header e footer): una risposta vuota con
 *  404 da qui non la fa comparire (provato). Senza 404.astro, quella di Astro. */
async function pagina404(context: Parameters<Parameters<typeof defineMiddleware>[0]>[0]): Promise<Response> {
  try {
    const r = await context.rewrite("/404");
    const h = new Headers(r.headers);
    h.set("Cache-Control", "no-store");
    return new Response(r.body, { status: 404, headers: h });
  } catch {
    return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
}

export const onRequest = sequence(securityHeaders, authGuardAdmin, licenzaGuard, paginaBuonoGuard, rateLimit, metodoOverride, redirectWww, registroCron);
