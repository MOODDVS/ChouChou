import { createClient } from "@supabase/supabase-js";
import { createPublicKey, verify as cryptoVerify } from "node:crypto";
import { chiaveApi, palmarePuoChiamare, puoChiamareApi } from "./permessiRegole";
import { adminLangSubito } from "./adminLang";
import { adminT } from "../../i18n/admin";

// Helper di autenticazione per gli endpoint admin (/api/admin/*).
// Verifica che la richiesta arrivi da uno staff autenticato, leggendo il
// token Bearer dall'header Authorization.
//
// STRATEGIA (veloce + sicura):
//   1. Cache 60s degli esiti già verificati (evita lavoro ripetuto).
//   2. PERCORSO VELOCE: verifica la firma del JWT IN LOCALE, senza rete,
//      usando le chiavi pubbliche del progetto (JWKS, chiavi asimmetriche
//      ES256/RS256). La firma la controlla il `crypto` nativo di Node:
//      nessuna dipendenza aggiuntiva.
//   3. FALLBACK: se il token non è verificabile in locale (algoritmo
//      simmetrico HS256, chiave sconosciuta, o JWKS irraggiungibile), si
//      ricade sul vecchio metodo `getUser(token)` che interroga il server
//      Auth di Supabase. Così NON si rompe nulla in nessuno scenario.
//
// SICUREZZA: un token con firma NON valida fallisce sia in locale sia nel
// fallback (getUser lo rifiuta comunque). Il fallback non indebolisce mai
// la verifica: serve solo a coprire i casi in cui la firma non si può
// controllare offline.

const SUPABASE_URL = import.meta.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    "Variabili Supabase mancanti per adminAuth: controlla SUPABASE_URL e SUPABASE_ANON_KEY"
  );
}

// Client server-side senza sessione persistente: usato SOLO per il fallback
// di rete (validazione token quando la verifica locale non è possibile).
const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// ============================================================
// AUTORIZZAZIONE (non solo autenticazione)
// ============================================================
// Un JWT valido prova solo che l'utente esiste sul progetto Supabase del
// cliente. Per accedere all'admin serve essere STAFF PROVISIONATO:
//  - super admin MOODD (email fissa), oppure
//  - un ruolo esplicito in app_metadata (scrivibile solo con service key:
//    lo assegna il pannello Réglages → Users), oppure
//  - un'email nella allowlist di bootstrap (env, per account legacy).
// Chi si auto-registrasse (registrazioni Supabase per errore aperte) NON ha
// ruolo → viene RIFIUTATO. Difesa in profondità: anche se le registrazioni
// fossero aperte, non si ottiene accesso all'admin.
const SUPER_EMAIL_AUTH = "admin@moodd.online";
const BOOTSTRAP_EMAILS = new Set(
  String(import.meta.env.ADMIN_BOOTSTRAP_EMAILS ?? process.env.ADMIN_BOOTSTRAP_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

export function staffAutorizzato(u: StaffUser): boolean {
  const email = (u.email ?? "").trim().toLowerCase();
  if (email === SUPER_EMAIL_AUTH) return true; // super MOODD: sempre
  if (u.role === "super" || u.role === "admin" || u.role === "user" || u.role === "palmare") return true; // ruolo esplicito
  if (u.is_super === true) return true; // vecchio flag booleano
  if (email && BOOTSTRAP_EMAILS.has(email)) return true; // valvola legacy (env)
  return false; // nessun ruolo → probabile auto-registrato → rifiutato
}

// Forma minima dell'utente usata dagli endpoint admin: bastano id ed email.
export interface StaffUser {
  id: string;
  email: string | null;
  /** Ruolo (app_metadata, scrivibile solo con service key): super | admin | user | palmare. */
  role?: string;
  /** Palmare: il dipendente del Team a cui e' assegnato (app_metadata,
   *  service key). null = palmare del locale, di nessuno in particolare. */
  employee_id?: string | null;
  /** Vecchio flag booleano, tenuto per retrocompatibilità. */
  is_super?: boolean;
  /** Multi-sede: la sede a cui questo utente è legato (app_metadata,
   *  scrivibile solo con la service key). NULL = le vede tutte.
   *  Viaggia FIRMATA dentro il JWT: il browser non può cambiarla. */
  location_id?: string | null;
  /** Nome e cognome della persona, se qualcuno li ha scritti (user_metadata,
   *  modificabile dall'utente stesso). Vuoto = non c'e'. ⚠️ A differenza di
   *  `role` e `location_id`, questo NON e' un permesso: vive in
   *  `user_metadata`, che il browser puo' cambiare. Va bene per firmare una
   *  nota, mai per decidere cosa qualcuno puo' fare. */
  nome?: string;
  /** Pagine admin permesse a QUESTA persona (app_metadata, service key).
   *  `undefined`/`null` = nessuno ha ancora deciso → vale il default del
   *  ruolo. Viaggia firmata nel JWT come `location_id`: il browser non può
   *  aggiungersi una pagina. */
  pages?: string[] | null;
}

// ============================================================
// Verifica LOCALE del JWT (percorso veloce, zero rete per richiesta)
// ============================================================

const JWKS_URL = `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`;
const JWKS_TTL_MS = 10 * 60_000; // le chiavi pubbliche cambiano di rado

interface Jwk {
  kid?: string;
  kty?: string;
  alg?: string;
  [k: string]: unknown;
}

let jwksCache: { keys: Jwk[]; scade: number } | null = null;

async function leggiJwks(forza = false): Promise<Jwk[]> {
  if (!forza && jwksCache && Date.now() < jwksCache.scade) return jwksCache.keys;
  const res = await fetch(JWKS_URL, { headers: { apikey: SUPABASE_ANON_KEY } });
  if (!res.ok) throw new Error(`JWKS HTTP ${res.status}`);
  const body: any = await res.json();
  const keys: Jwk[] = Array.isArray(body?.keys) ? body.keys : [];
  jwksCache = { keys, scade: Date.now() + JWKS_TTL_MS };
  return keys;
}

function b64urlBuf(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}
function b64urlJson(s: string): any {
  return JSON.parse(b64urlBuf(s).toString("utf8"));
}

/**
 * Prova a verificare il token IN LOCALE.
 * Ritorna lo StaffUser se la firma è valida e i claim sono ok.
 * Ritorna `null` se NON verificabile localmente (algoritmo non asimmetrico,
 * chiave sconosciuta, firma non valida, token scaduto, JWKS irraggiungibile):
 * in tutti questi casi il chiamante ricade sul fallback di rete, che è sicuro
 * perché un token davvero invalido fallisce anche lì.
 */
async function verificaLocale(token: string, opts: { ignoraScadenza?: boolean } = {}): Promise<StaffUser | null> {
  const parti = token.split(".");
  if (parti.length !== 3) return null;

  let header: any;
  let payload: any;
  try {
    header = b64urlJson(parti[0]);
    payload = b64urlJson(parti[1]);
  } catch {
    return null;
  }

  const alg = header?.alg;
  // Solo algoritmi asimmetrici sono verificabili con la sola chiave pubblica.
  if (alg !== "ES256" && alg !== "RS256") return null;

  // Trova la chiave giusta (per kid). Se non c'è, ricarica il JWKS una volta
  // (potrebbe essere stata ruotata).
  let jwk: Jwk | undefined;
  try {
    let keys = await leggiJwks();
    jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      keys = await leggiJwks(true);
      jwk = keys.find((k) => k.kid === header.kid);
    }
  } catch (e) {
    if (opts.ignoraScadenza) throw e; // modalità guard: il chiamante fa fail-open
    return null; // JWKS non raggiungibile → fallback di rete
  }
  if (!jwk) return null;

  let ok = false;
  try {
    const pub = createPublicKey({ key: jwk as any, format: "jwk" });
    const input = Buffer.from(parti[0] + "." + parti[1]);
    const sig = b64urlBuf(parti[2]);
    if (alg === "ES256") {
      // Le firme JOSE ES256 sono in formato raw r||s (IEEE P1363).
      ok = cryptoVerify("sha256", input, { key: pub, dsaEncoding: "ieee-p1363" }, sig);
    } else {
      ok = cryptoVerify("RSA-SHA256", input, pub, sig);
    }
  } catch {
    return null;
  }
  if (!ok) return null; // firma non valida → il fallback la rifiuterà comunque

  // Controllo claim essenziali.
  const now = Math.floor(Date.now() / 1000);
  if (!opts.ignoraScadenza && typeof payload.exp === "number" && payload.exp <= now) return null;
  if (typeof payload.nbf === "number" && payload.nbf > now + 5) return null;
  if (payload.iss && !String(payload.iss).startsWith(SUPABASE_URL)) return null;
  if (!payload.sub) return null;

  return {
    id: String(payload.sub),
    email: typeof payload.email === "string" ? payload.email : null,
    role: typeof payload.app_metadata?.role === "string" ? payload.app_metadata.role : undefined,
    is_super: payload.app_metadata?.is_super === true,
    location_id:
      typeof payload.app_metadata?.location_id === "string" ? payload.app_metadata.location_id : null,
    employee_id:
      typeof payload.app_metadata?.employee_id === "string" ? payload.app_metadata.employee_id : null,
    pages: Array.isArray(payload.app_metadata?.pages)
      ? (payload.app_metadata.pages as unknown[]).map((x: unknown) => String(x))
      : null,
    nome: nomeDiStaff(payload.user_metadata),
  };
}

// ============================================================
// Cache degli esiti verificati (60s)
// ============================================================

const CACHE_TOKEN_MS = 60_000;
const tokenVerificati = new Map<string, { scade: number; user: StaffUser }>();

/**
 * Verifica la richiesta: estrae il token Bearer e lo valida.
 * Ritorna lo StaffUser se autenticato, altrimenti null.
 */
/**
 * IL NOME DELLA PERSONA, in un posto solo.
 *
 * ⚠️ Tre campi per una cosa sola: `full_name` e la coppia
 * `first_name`/`last_name`. Il pannello scrive tutti e tre quando si crea un
 * utente, ma un account vecchio — o creato dal lato Supabase — puo' averne
 * solo uno. Ricavarlo a mano dove serve vuol dire che un posto guarda
 * `full_name` e l'altro la coppia, e la stessa persona si chiama in due modi
 * in due schermate.
 */
export function nomeDiStaff(meta: unknown): string {
  const m = (meta ?? {}) as { first_name?: unknown; last_name?: unknown; full_name?: unknown };
  const pieno = String(m.full_name ?? "").trim();
  if (pieno) return pieno;
  return `${String(m.first_name ?? "").trim()} ${String(m.last_name ?? "").trim()}`.trim();
}

export async function verificaStaff(request: Request): Promise<StaffUser | null> {
  const authHeader = request.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : "";

  if (!token) return null;
  const chiave = chiaveApi(new URL(request.url).pathname);
  const metodo = request.method;

  // ⚠️ La cache ricorda solo CHI e' (identita' verificata, 60 s). L'AUTORIZZAZIONE
  // si rifa' a ogni chiamata: prima del 3/11/2026 un token in cache tornava
  // prima del controllo del palmare, e dopo una chiamata lecita a `salle-*` lo
  // stesso token apriva qualunque /api/admin/* per un minuto.
  const inCache = tokenVerificati.get(token);
  if (inCache && Date.now() < inCache.scade) {
    return (await puoChiamare(inCache.user, chiave, metodo)) ? inCache.user : null;
  }

  // 1) Percorso veloce: verifica locale (nessuna rete).
  let user = await verificaLocale(token);

  // 2) Fallback di rete: solo se la verifica locale non è stata possibile.
  if (!user) {
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data.user) return null;
    user = {
      id: data.user.id,
      email: data.user.email ?? null,
      role: (data.user.app_metadata as { role?: string } | undefined)?.role,
      is_super: (data.user.app_metadata as { is_super?: boolean } | undefined)?.is_super === true,
      location_id:
        (data.user.app_metadata as { location_id?: string } | undefined)?.location_id ?? null,
      employee_id:
        (data.user.app_metadata as { employee_id?: string } | undefined)?.employee_id ?? null,
      // ⚠️ Anche le pagine, come nella verifica locale: ora decidono quali API
      // si possono chiamare, e senza un «user» riceverebbe quelle di default.
      pages: Array.isArray((data.user.app_metadata as { pages?: unknown } | undefined)?.pages)
        ? ((data.user.app_metadata as { pages: unknown[] }).pages).map((x) => String(x))
        : null,
      nome: nomeDiStaff(data.user.user_metadata),
    };
  }

  // AUTORIZZAZIONE: token valido ma utente non provisionato → niente accesso.
  if (!staffAutorizzato(user)) return null;

  if (tokenVerificati.size > 200) tokenVerificati.clear();
  tokenVerificati.set(token, { scade: Date.now() + CACHE_TOKEN_MS, user });
  return (await puoChiamare(user, chiave, metodo)) ? user : null;
}

/**
 * PUO' CHIAMARE QUESTA API? (3/11/2026) — la stessa regola del middleware
 * (`puoChiamareApi`: le pagine abilitate del ruolo), decisa QUI perche' qui il
 * ruolo c'e' sempre, anche dal ripiego di rete.
 *
 * ⚠️ Prima la decideva solo il middleware, leggendo il cookie `mdd_at`: ma il
 * cookie e' scritto con `Path=/admin` e non arriva mai a /api/admin, quindi il
 * controllo non scattava e ogni utente dello staff chiamava ogni API.
 *
 * Il palmare: solo le API della sua lista; fuori da /api/admin (chiave vuota)
 * negato anche li'.
 */
async function puoChiamare(user: StaffUser, chiave: string, metodo: string): Promise<boolean> {
  if (ePalmare(user)) return palmarePuoChiamare(chiave, metodo);
  if (!chiave) return true;
  // Import al momento: `permessi.ts` importa questo file.
  const { contestoDiStaff } = await import("./permessi");
  return puoChiamareApi(chiave, await contestoDiStaff(user), metodo);
}

/**
 * Verifica un token IN LOCALE (per il render lato server delle pagine /admin).
 * Ritorna lo StaffUser se la firma è valida, altrimenti null. NON fa fallback
 * di rete: in SSR, se la verifica locale non riesce, la pagina ricade
 * semplicemente sul caricamento lato client.
 */
export async function verificaTokenLocale(token: string): Promise<StaffUser | null> {
  if (!token) return null;
  const user = await verificaLocale(token);
  if (!user || !staffAutorizzato(user)) return null;
  // Serve al render delle pagine admin con i dati dentro: il palmare non ne
  // ha nessuna (la sua sala legge le claims da sola, vedi admin/salle.astro).
  if (ePalmare(user)) return null;
  return user;
}

/** Il ruolo del telefono del cameriere. L'accesso MOODD non lo e' mai. */
export function ePalmare(u: StaffUser | null | undefined): boolean {
  if (!u) return false;
  if ((u.email ?? "").trim().toLowerCase() === SUPER_EMAIL_AUTH) return false;
  return u.role === "palmare";
}

/**
 * «Questo browser si è già loggato qui?» — per il GUARD delle pagine /admin
 * nel middleware: firma valida di uno staff autorizzato, SCADENZA IGNORATA.
 * Decide solo se RENDERIZZARE la pagina (mai i dati: quelli richiedono sempre
 * un token vivo via Bearer/verificaStaff). Un token scaduto ma autentico =
 * utente che torna dopo un'ora → render, e il client rinfresca la sessione.
 */
export async function sessioneRiconosciuta(token: string): Promise<boolean> {
  if (!token) return false;
  try {
    // Solo la FIRMA: non si controlla staffAutorizzato qui, altrimenti un utente
    // loggato ma non provisionato rimbalzerebbe login→admin→login all'infinito
    // (oggi quel caso lo chiude il client col 401 → signOut, e resta così).
    return !!(await verificaLocale(token, { ignoraScadenza: true }));
  } catch {
    return true; // JWKS irraggiungibile: fail-open (render come prima), mai un loop di login
  }
}

/**
 * I dati FIRMATI della sessione (ruolo, sede, pagine) senza toccare la rete.
 *
 * Come `sessioneRiconosciuta`, la SCADENZA si ignora: un token appena scaduto
 * ma in corso di rinnovo e' una situazione normale, e trattarlo come «non ha
 * il permesso» butterebbe fuori dalla pagina qualcuno che ha tutti i diritti.
 * Qui non si decide SE e' autenticato — quello e' gia' deciso — si legge solo
 * CHI e'. Firma non verificabile → null, e chi chiama non blocca niente.
 */
export async function claimsDaToken(token: string): Promise<StaffUser | null> {
  if (!token) return null;
  try {
    return await verificaLocale(token, { ignoraScadenza: true });
  } catch {
    return null;
  }
}

/** Risposta standard 401 per richieste non autenticate, nella lingua dell'admin. */
export function nonAutorizzato(): Response {
  return new Response(JSON.stringify({ error: adminT(adminLangSubito())("err.unauthorized") }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });
}
