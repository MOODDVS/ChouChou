/**
 * PERMESSI — chi puo' vedere che cosa. Modulo puro: non importa niente.
 *
 * ⚠️ COSA C'ERA PRIMA (e perche' questo file esiste).
 * Il ruolo era un SUGGERIMENTO, non una barriera. `AdminNav` chiedeva
 * `/api/admin/pages` e nascondeva i link NEL BROWSER; `settings` e `super`
 * facevano il loro controllo dentro uno <script>, cioe' dopo che la pagina
 * era gia' stata mandata. Un «utente» che scriveva /admin/stats riceveva la
 * pagina con il fatturato del giorno gia' calcolato sul server e incollato
 * dentro l'HTML. Nascondere un link non e' un permesso.
 *
 * Adesso la decisione sta qui, in una funzione pura, e la porta la chiude il
 * middleware — un posto solo, non cinquantotto.
 *
 * ⚠️ TRE LIVELLI, IN QUEST'ORDINE. Una pagina si vede solo se passa tutti e
 * tre, e ognuno risponde a una domanda diversa:
 *   1. l'INSTALLAZIONE la offre?   (`nascoste`, deciso dal super admin)
 *   2. il RUOLO ci arriva?         (super / admin / user)
 *   3. QUESTO utente ce l'ha?      (`pagineUtente`, le caselle del modale)
 * Il primo e' del cliente, il terzo e' della persona. Confonderli vorrebbe
 * dire che spegnere Statistiche per il cameriere la spegne al proprietario.
 */

export type Ruolo = "super" | "admin" | "user" | "palmare";

/** La home dell'admin: chiunque abbia fatto il login ci arriva. */
export const PAGINA_HOME = "home";

/** Solo MOODD. Non e' in PAGINE_ADMIN: non si puo' spuntare a nessuno. */
export const PAGINE_SOLO_SUPER = ["super"];

/**
 * Cio' che un «utente» NON vede finche' nessuno ha spuntato niente per lui.
 * E' il comportamento storico, non una regola morale: appena il modale
 * assegna delle pagine a quella persona, comanda quella scelta.
 */
export const PAGINE_SOLO_ADMIN = ["settings", "stats"];

/**
 * IL PALMARE (22/10/2026) — il telefono del cameriere.
 *
 * ⚠️ AL ROVESCIO DEGLI ALTRI RUOLI. Per super, admin e user una pagina o
 * un'API sconosciuta passa («nel dubbio si lascia aperto», vedi sotto). Per
 * il palmare NIENTE e' aperto se non e' scritto qui: e' un telefono che gira
 * in sala, a volte passato di mano in mano, e una pagina nuova dell'admin non
 * deve comparirci sopra perche' qualcuno ha dimenticato di negargliela.
 * ⚠️ Nemmeno la home: la Accueil ha il fatturato del giorno.
 * ⚠️ La stessa lista la applica `verificaStaff` dentro ogni API (adminAuth):
 * il middleware legge le claims in locale e, se non ci riesce, lascia
 * passare. Per il palmare quella porta non basta.
 */
export const PAGINE_PALMARE = ["salle"];

/**
 * Le API che il palmare puo' chiamare, una per una.
 * - `salle-seat`: installare dei clienti a un tavolo libero (23/10/2026);
 * - `salle-tab`: validare o rifiutare il conto del QR di un tavolo;
 * - `salle-order`: l'ordine del cameriere per un tavolo occupato;
 * - `salle-asporto`: un ordine da portare via, preso dal palmare (28/11/2026).
 */
export const API_PALMARE: string[] = ["salle-seat", "salle-tab", "salle-order", "salle-asporto"];

/**
 * LE PRENOTAZIONI DI OGGI nel palmare (1/1/2027, Enzo: «tutto come nella
 * Sala»): la voce «Résa.» apre la pagina Prenotazioni in modo colonna, e i
 * suoi modali sopra. Per questo il palmare chiama queste API, coi metodi che
 * quella pagina usa — come chi ha la pagina Réservations (`API_ANCHE`), ma
 * le chiusure di servizio e di sala solo in lettura. Niente altro.
 */
export const API_PALMARE_PRENOTAZIONI: Record<string, string[]> = {
  "reservations": ["GET", "POST", "PATCH", "DELETE"],
  "clients": ["GET", "PATCH"],
  "tables": ["GET", "PUT"],
  "service-closures": ["GET"],
  "zone-closures": ["GET"],
  "zone-closure-impact": ["GET"],
};

/** Puo' il palmare chiamare questa API? `chiave` = `chiaveApi(percorso)`. */
export function palmarePuoChiamare(chiave: string, metodo = "GET"): boolean {
  const k = String(chiave || "");
  if (API_PALMARE.includes(k)) return true;
  const m = String(metodo || "GET").toUpperCase();
  return (API_PALMARE_PRENOTAZIONI[k] ?? []).includes(m === "HEAD" ? "GET" : m);
}

/**
 * La pagina Prenotazioni per il palmare: SOLO in modo colonna (la lista di
 * oggi, `?colonna=1`) o «solo modale» (`?solo=1`). La pagina intera (altri
 * giorni, settimana, mese) resta chiusa.
 */
export function palmareApreLaPagina(chiave: string, parametri: URLSearchParams): boolean {
  return chiave === "reservations" && (parametri.get("colonna") === "1" || parametri.get("solo") === "1");
}

/**
 * Dove arriva chi apre /admin, o una pagina che non e' sua.
 * ⚠️ Per il palmare NON la home: la home non e' sua, e il rimando alla home
 * di una pagina negata girerebbe in tondo.
 */
export function arrivoDi(ruolo: string): string {
  return ruolo === "palmare" ? "/admin/salle" : "/admin";
}

/** Dal percorso alla chiave di pagina. "" se non e' una pagina admin. */
export function chiavePagina(pathname: string): string {
  const p = percorsoDecodificato(pathname).replace(/\/+$/, "");
  if (p === "/admin") return PAGINA_HOME;
  const m = p.match(/^\/admin\/([a-z0-9-]+)/i);
  if (!m) return "";
  return m[1].toLowerCase();
}

/** Le pagine che questo utente puo' aprire, in ordine di `tutte`. */
export function pagineConsentite(ctx: {
  ruolo: Ruolo;
  /** Le caselle spuntate per QUESTA persona. null/undefined = mai deciso. */
  pagineUtente?: string[] | null;
  /** Spente per tutta l'installazione (super admin → Réglages). */
  nascoste?: string[] | null;
  /** L'elenco completo delle pagine dell'admin. */
  tutte: string[];
}): string[] {
  const tutte = ctx.tutte ?? [];
  if (ctx.ruolo === "super") return [...tutte, ...PAGINE_SOLO_SUPER];
  // Il palmare non ha nessuna delle pagine dell'elenco: la sua sala non ci sta.
  if (ctx.ruolo === "palmare") return [];

  const spente = new Set(ctx.nascoste ?? []);
  const disponibili = tutte.filter((k) => !spente.has(k));
  if (ctx.ruolo === "admin") return disponibili;

  // "user": o le sue caselle, o il default storico.
  const scelte = ctx.pagineUtente;
  if (Array.isArray(scelte)) {
    const volute = new Set(scelte);
    return disponibili.filter((k) => volute.has(k));
  }
  return disponibili.filter((k) => !PAGINE_SOLO_ADMIN.includes(k));
}

/**
 * Puo' aprire questa pagina?
 *
 * ⚠️ Una chiave SCONOSCIUTA e' permessa. Non e' una svista: le pagine admin
 * nascono senza passare da PAGINE_ADMIN (login, reset-password, e la
 * prossima che qualcuno aggiunge), e un «nego cio' che non conosco»
 * spegnerebbe una pagina nuova senza che nessuno capisca perche'. Cio' che
 * va protetto si dichiara — ed e' dichiarato qui sopra.
 */
export function puoVederePagina(
  chiave: string,
  ctx: Parameters<typeof pagineConsentite>[0],
): boolean {
  if (!chiave) return true;
  // ⚠️ Prima della home e delle chiavi sconosciute: per il palmare non valgono.
  if (ctx.ruolo === "palmare") return PAGINE_PALMARE.includes(chiave);
  if (chiave === PAGINA_HOME) return true;
  if (PAGINE_SOLO_SUPER.includes(chiave)) return ctx.ruolo === "super";
  if (!(ctx.tutte ?? []).includes(chiave)) return true;
  return pagineConsentite(ctx).includes(chiave);
}

/**
 * LA FUNZIONE E' ACCESA PER QUESTO LOCALE?
 *
 * ⚠️ Non e' un permesso, e' un'ESISTENZA — e sono due domande diverse.
 * `puoVederePagina` risponde «questa persona puo' aprire la pagina», e per il
 * super e' sempre si': deve poter entrare in Commandes anche per riaccenderla.
 * Qui si chiede un'altra cosa: questo ristorante prende ordini? Se il super ha
 * spento «Commandes» in Pages visibles, in questa installazione gli ordini NON
 * ESISTONO, e la Accueil non deve mostrarne la colonna NEMMENO AL SUPER: una
 * colonna «0 commandes aujourd'hui» per un locale che non prende ordini non e'
 * un dato, e' un errore che si legge come un dato.
 *
 * Una chiave sconosciuta e' accesa, per la stessa ragione di `puoVederePagina`:
 * cio' che si spegne si dichiara in PAGINE_ADMIN.
 */
export function funzioneAccesa(
  chiave: string,
  ctx: { nascoste?: string[] | null },
): boolean {
  return !(ctx.nascoste ?? []).includes(String(chiave || ""));
}

/** Le caselle da spuntare per difetto quando si crea un «utente». */
export function pagineDiDefault(tutte: string[]): string[] {
  return (tutte ?? []).filter((k) => !PAGINE_SOLO_ADMIN.includes(k));
}

/** Ripulisce quello che arriva dal modale: solo chiavi note, senza doppioni. */
export function pulisciPagine(grezzo: unknown, tutte: string[]): string[] | null {
  if (grezzo === null || grezzo === undefined) return null;
  if (!Array.isArray(grezzo)) return null;
  const note = new Set(tutte ?? []);
  const out: string[] = [];
  for (const v of grezzo) {
    const k = String(v ?? "").trim().toLowerCase();
    if (note.has(k) && !out.includes(k)) out.push(k);
  }
  return out;
}

// ============================================================
// LE API (20/09/2026)
//
// Chiudere le pagine non basta: /admin/stats era sbarrata e
// /api/admin/stats rispondeva lo stesso a chiunque avesse fatto il login.
// Una serratura sulla porta e la finestra aperta.
//
// ⚠️ NEL DUBBIO SI LASCIA APERTO. Bloccare per sbaglio un'API che serve a
// una pagina permessa rompe l'admin per tutti, subito; lasciarla aperta e'
// il comportamento di oggi. Percio' ogni voce qui sotto e' una DECISIONE, e
// `PAGINA_APERTA` non e' una svista ma una riga scritta apposta.
//
// ⚠️ Le API che la HOME chiama restano aperte anche quando i dati sono di
// un'altra pagina: le tile sono legate alla loro pagina con
// `data-admin-page` e spariscono da sole: se la tile non c'e', la chiamata
// non parte. Quelle di cui non ho potuto verificare il chiamante sono
// aperte per prudenza, ed e' segnato.
// ============================================================

/** L'API e' di chiunque abbia fatto il login. */
export const PAGINA_APERTA = PAGINA_HOME;

export const API_PAGINA: Record<string, string> = {
  // --- Ordini -----------------------------------------------------------
  "orders": "orders",
  "refund": "orders",
  "orders-recupero": "orders",   // la guarigione dei pagamenti non registrati
  // ⚠️ La ristampa del ticket di cucina appartiene a ORDERS, non alla pagina
  //    «print» dei buoni fisici: il bottone sta sulla card dell'ordine, e il
  //    permesso che conta e' «puo' vedere gli ordini». Il nome del file dice
  //    `print-ticket` apposta: `print` da solo si confondeva con quella pagina.
  "print-ticket": "orders",
  // I conti aperti della sala (conto-aperto.md): la scheda sta in Commandes.
  "table-tabs": "orders",
  "order-delay": "orders",       // spostare l'ora di ritiro e avvisare il cliente
  "qr-incasso": "orders",        // il QR per far pagare il tavolo online (26/10/2026)
  // --- Prenotazioni -----------------------------------------------------
  "reservations": "reservations",
  "service-closures": "reservations",
  // Installare dei clienti a un tavolo (il palmare, e chi vede le prenotazioni).
  "salle-seat": "reservations",
  // Il conto e l'ordine dal palmare: per gli altri ruoli, chi vede Commandes.
  "salle-tab": "orders",
  "salle-order": "orders",
  "salle-asporto": "orders",
  "zone-closures": "reservations",
  "zone-closure-impact": "reservations",
  // --- Clienti ----------------------------------------------------------
  "clients": "clients",
  // --- Menu -------------------------------------------------------------
  "menu": "menu",
  "categories": "menu",
  "lunch": "menu",
  "set-menus": "menu",
  // --- Statistiche (il fatturato: la ragione per cui esiste questa mappa)
  "stats": "stats",
  "stats-reservations": "stats",
  "traffic": "stats",
  // --- Marketing --------------------------------------------------------
  "coupons": "marketing",
  "popups": "marketing",
  "newsletter": "marketing",
  "newsletter-schedule": "marketing",
  "credits": "marketing",
  "gift-cards": "marketing",
  "gift-cards-pdf": "marketing",
  "gift-cards-shop": "marketing",
  "gift-shop": "marketing", // la vendita dei buoni sul sito (17/12/2026)
  // --- Assets -----------------------------------------------------------
  "images": "assets",
  // --- Stampa -----------------------------------------------------------
  "print-catalog": "print",
  "print-order": "print",
  // --- Agenda -----------------------------------------------------------
  "agenda": "agenda",
  // --- Réglages ---------------------------------------------------------
  "settings": "settings",
  "stripe-conto": "settings",   // Réglages → «Encaisser sur»: lo switch del conto Stripe (solo admin)
  "docs": "settings",
  "team": "settings",
  "tables": "settings",
  "qr": "assets",                // i cartoncini QR: la scheda «QR codes» di Assets
  "site-images": "settings",
  // --- Solo MOODD -------------------------------------------------------
  "users": "super",
  "locations": "super",
  // ⚠️ `printers` (le stampanti dei ticket), non `print`: `print` e' gia' il
  // catalogo degli stampati ordinabili a MOODD, ed e' un'altra cosa. Due
  // nomi uguali in due posti diversi si pagano la prima volta che qualcuno
  // cerca il file sbagliato con una stampante ferma in cucina.
  "printers": "super",
  "integrations": "super",
  "supabase-stato": "super",   // Intégrations → casella Supabase (solo super)
  "resend": "super",           // Intégrations → casella Resend (solo super)
  "stripe": "super",           // Intégrations → casella Stripe (solo super)
  "google-casella": "super",   // Intégrations → casella Google Business (solo super)
  "newsletter-casella": "super", // Intégrations → casella Newsletter (solo super)
  "bizprint-chiavi": "super",  // Intégrations → Imprimantes: le chiavi BizPrint (solo super)
  "google-place": "super",
  // --- Scheda Google ----------------------------------------------------
  // "google" NON e' in PAGINE_ADMIN: oggi quella pagina non si puo' spegnere
  // e queste restano aperte (una chiave sconosciuta non blocca). Il giorno
  // che la si aggiunge all'elenco, si chiudono da sole senza toccare nulla.
  "google/attributes": "google",
  "google/azioni": "google",
  "google/data": "google",
  "google/locations": "google",
  "google/media": "google",
  "google/menu": "google",
  "google/posts": "google",
  "google/profile": "google",
  "google/reply": "google",
  "google/report": "google",
  "google/reviews": "google",
  "google/rh-hours": "google",
  "google/sync": "google",
  "google-info": "google",
  // --- Aperte, e ognuna per una ragione ---------------------------------
  "today": PAGINA_APERTA,          // la home ne ha bisogno sempre
  "notes": PAGINA_APERTA,          // tile Notes: nessun data-admin-page
  "home-layout": PAGINA_APERTA,    // layout PERSONALE di chi guarda
  "pages": PAGINA_APERTA,          // e' AdminNav a chiederla, per sapere cosa mostrare
  // «Appeler le serveur»: la chiede AdminNav su OGNI pagina. ⚠️ Aperta a chi
  // ha fatto il login, qualunque pagina veda: il cameriere che ha solo la
  // home e' proprio quello che deve sentire la campanella. Dentro ci sono
  // solo un numero di tavolo e un'ora — niente nomi, niente importi.
  "table-calls": PAGINA_APERTA,
  "search-console": PAGINA_APERTA, // tile Visibilite': nessun data-admin-page
  "events": PAGINA_APERTA,         // eventi del locale, tile «Prossimi eventi»
  // L'abitudine oraria della Accueil: la fascia della giornata la chiede
  // sempre, e dentro conta solo cio' che chi guarda ha il diritto di vedere
  // (vedi caricaAffluenza). Chiuderla qui spegnerebbe il grafico a chi ha la
  // home ma non le prenotazioni — e la home ce l'hanno tutti.
  "affluence": PAGINA_APERTA,
  "special-days": PAGINA_APERTA,   // orari: li legge anche la home
  "special-days-impact": PAGINA_APERTA,
  "slots": PAGINA_APERTA,
  "push": PAGINA_APERTA,           // notifiche del dispositivo di chi guarda
  "upload": PAGINA_APERTA,         // caricamento immagini, usato da piu' pagine
  "documents": PAGINA_APERTA,      // chiamata dalla home: chiamante non verificato
  // La libreria in modo «link» (ImagePicker): la apre chiunque abbia un
  // campo «lien» (pop-up, eventi, newsletter). Dentro solo indirizzi del
  // sito pubblico, che sono pubblici per definizione.
  "site-links": PAGINA_APERTA,
};

/**
 * LE ALTRE PAGINE CHE USANO UN'API (3/11/2026).
 *
 * Una pagina chiama anche API «di altre pagine»: Commandes legge il menu e
 * chiude gli ordini (settings), Réservations propone i tavoli (tables) e
 * aggiorna i clienti, la home e' fatta di tile che leggono e scrivono un po'
 * di tutto. Finche' il controllo delle API non scattava (vedi
 * `adminAuth.ts`, `puoChiamare`) nessuno se n'era accorto; acceso, un utente
 * con solo Commandes non avrebbe piu' chiuso gli ordini.
 *
 * Qui, per ogni API, le pagine IN PIU' che la possono chiamare. Ricavate dalle
 * chiamate vere delle pagine (prova in tests/permessi.test.mjs). Le
 * statistiche restano solo di `stats`: il fatturato e' la ragione di tutto.
 *
 * `"pagina:GET"` = solo quel metodo; `"pagina"` = tutti. ⚠️ Preferire SEMPRE
 * il metodo: `team` in scrittura crea gli accessi, e la home e' di tutti.
 * ⚠️ La home NON c'e' per le sue tile: ogni tile esiste solo per chi ha la
 * pagina di cui parla (e se non c'e', un 403 si legge come «niente»).
 */
export const API_ANCHE: Record<string, string[]> = {
  "reservations": ["clients:GET", "settings:GET"],
  "orders": ["clients:GET"],
  "settings": ["orders:GET", "orders:PATCH", "home:GET"],
  "tables": ["reservations:GET", "reservations:PUT"],
  "clients": ["reservations:GET", "reservations:PATCH"],
  "menu": ["orders:GET"],
  "categories": ["marketing:GET"],
  "images": ["menu:GET", "marketing:GET", "settings:GET", "agenda:GET", "clients:GET", "google:GET"],
  "team": ["home:GET"],
  "site-images": ["assets"],
  "qr": ["settings"],
  // La sala del palmare la usa anche chi non e' un palmare (un admin, un
  // responsabile): le sue tre API seguono la pagina `salle`.
  "salle-order": ["salle"],
  "salle-asporto": ["salle"],
  "salle-tab": ["salle"],
  "salle-seat": ["salle"],
};

/** Dal percorso al nome dell'API. "" se non e' un'API admin. */
export function chiaveApi(pathname: string): string {
  const m = percorsoDecodificato(pathname).replace(/\/+$/, "").match(/^\/api\/admin\/(.+)$/);
  return m ? m[1].toLowerCase() : "";
}

/**
 * Il percorso COME LO LEGGE ASTRO per scegliere la pagina (audit 3/11/2026).
 *
 * ⚠️ Astro decodifica il percorso prima di scegliere la route: `/api/admin/st%61ts`
 * serve `stats.ts`. Leggendo il percorso grezzo, la chiave era «st%61ts»,
 * sconosciuta, e quindi permessa — il fatturato a chiunque. Si decodifica
 * qui allo stesso modo; un percorso che non si decodifica resta com'e'
 * (Astro fa lo stesso) e non corrisponde a nessuna chiave.
 */
export function percorsoDecodificato(pathname: string): string {
  // Come Astro (`validateAndDecodePathname`): si decodifica finche' cambia,
  // anche `%2573` → `%73` → `s`. Decodificare DI PIU' di Astro non apre
  // niente: al massimo chiude una richiesta che lui manderebbe al 404.
  let p = String(pathname || "");
  for (let i = 0; i < 10; i++) {
    let d: string;
    try { d = decodeURI(p); } catch { break; }
    if (d === p) break;
    p = d;
  }
  return p;
}

/**
 * Puo' chiamare questa API?
 *
 * ⚠️ Un'API SCONOSCIUTA e' permessa, come per le pagine: una nuova non deve
 * nascere bloccata. Una rete in tests/permessi.test.mjs fallisce se un file
 * sotto pages/api/admin non e' in `API_PAGINA`, cosi' la dimenticanza si
 * paga subito e non in produzione.
 */
export function puoChiamareApi(
  chiave: string,
  ctx: Parameters<typeof pagineConsentite>[0],
  metodo = "",
): boolean {
  if (!chiave) return true;
  if (ctx.ruolo === "palmare") return palmarePuoChiamare(chiave, metodo || "GET");
  const pagina = API_PAGINA[chiave];
  // Una chiave con caratteri che nessuna API ha (`%`, spazi…) non e' «nuova»:
  // e' un percorso manipolato. Chiusa.
  if (!pagina) return /^[a-z0-9][a-z0-9\-/]*$/.test(chiave);
  if (puoVederePagina(pagina, ctx)) return true;
  const m = metodo.toUpperCase() === "HEAD" ? "GET" : metodo.toUpperCase();
  return (API_ANCHE[chiave] ?? []).some((voce) => {
    const [p, solo] = voce.split(":");
    return (!solo || solo === m) && puoVederePagina(p, ctx);
  });
}
