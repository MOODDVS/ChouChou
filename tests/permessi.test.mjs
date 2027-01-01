/**
 * PERMESSI — la porta, non il cartello.
 *
 * Prima di oggi il ruolo era un suggerimento: la nav nascondeva i link nel
 * browser, e `settings` e `super` si difendevano dentro uno <script>, cioe'
 * dopo che la pagina era gia' stata mandata. Un «utente» che scriveva
 * /admin/stats riceveva il fatturato del giorno gia' calcolato dal server e
 * incollato nell'HTML.
 *
 * Queste prove guardano due cose: la regola (pura) e il fatto che qualcuno la
 * applichi davvero PRIMA di rendere la pagina.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import {
  chiavePagina,
  pagineConsentite,
  puoVederePagina,
  pagineDiDefault,
  pulisciPagine,
  PAGINE_SOLO_ADMIN,
  PAGINE_SOLO_SUPER,
  API_PAGINA,
  PAGINA_APERTA,
  chiaveApi,
  puoChiamareApi,
  funzioneAccesa,
  PAGINE_PALMARE,
  API_PALMARE,
  palmarePuoChiamare,
  palmareApreLaPagina,
  arrivoDi,
} from "../src/lib/admin/permessiRegole.ts";

const TUTTE = ["orders", "reservations", "clients", "menu", "stats", "marketing", "assets", "print", "agenda", "settings"];

test("dal percorso alla pagina", () => {
  assert.equal(chiavePagina("/admin"), "home");
  assert.equal(chiavePagina("/admin/"), "home");
  assert.equal(chiavePagina("/admin/stats"), "stats");
  assert.equal(chiavePagina("/admin/stats/"), "stats");
  assert.equal(chiavePagina("/admin/super"), "super");
  assert.equal(chiavePagina("/admin/menu?tab=food"), "menu");
  assert.equal(chiavePagina("/"), "");
  assert.equal(chiavePagina("/reservation"), "");
});

test("il super vede tutto, anche cio' che l'installazione ha spento", () => {
  const p = pagineConsentite({ ruolo: "super", nascoste: ["stats", "marketing"], tutte: TUTTE });
  for (const k of TUTTE) assert.ok(p.includes(k), k);
  assert.ok(p.includes("super"));
});

test("l'admin vede tutto TRANNE cio' che l'installazione ha spento", () => {
  const p = pagineConsentite({ ruolo: "admin", nascoste: ["marketing"], tutte: TUTTE });
  assert.ok(p.includes("stats"), "le statistiche sono sue");
  assert.ok(p.includes("settings"));
  assert.ok(!p.includes("marketing"), "spenta per l'installazione");
  assert.ok(!p.includes("super"), "la pagina MOODD non e' dell'admin");
});

test("l'utente senza caselle si comporta come prima", () => {
  // Nessuno ha ancora deciso per lui: e' il comportamento storico, e nessun
  // utente gia' creato deve cambiare comportamento con questa modifica.
  const p = pagineConsentite({ ruolo: "user", pagineUtente: null, nascoste: [], tutte: TUTTE });
  for (const k of PAGINE_SOLO_ADMIN) assert.ok(!p.includes(k), k);
  assert.ok(p.includes("orders"));
  assert.ok(p.includes("reservations"));
});

test("le caselle comandano: se spuntate, valgono loro", () => {
  const p = pagineConsentite({ ruolo: "user", pagineUtente: ["orders", "reservations"], nascoste: [], tutte: TUTTE });
  assert.deepEqual(p, ["orders", "reservations"]);
  // Anche piu' del default storico, se il proprietario lo vuole.
  const q = pagineConsentite({ ruolo: "user", pagineUtente: ["stats"], nascoste: [], tutte: TUTTE });
  assert.deepEqual(q, ["stats"]);
});

test("un elenco VUOTO non vuol dire «tutto»", () => {
  // La distinzione che conta: [] = «niente», null = «mai deciso». Se fossero
  // la stessa cosa, togliere l'ultima casella darebbe accesso a tutto.
  assert.deepEqual(pagineConsentite({ ruolo: "user", pagineUtente: [], nascoste: [], tutte: TUTTE }), []);
  assert.ok(pagineConsentite({ ruolo: "user", pagineUtente: null, nascoste: [], tutte: TUTTE }).length > 0);
});

test("l'installazione vince sulle caselle", () => {
  // Spuntare una pagina che il cliente ha spento non la riaccende.
  const p = pagineConsentite({ ruolo: "user", pagineUtente: ["orders", "marketing"], nascoste: ["marketing"], tutte: TUTTE });
  assert.deepEqual(p, ["orders"]);
});

test("/admin/super e' solo del super, e la home e' di tutti", () => {
  for (const ruolo of ["admin", "user"]) {
    assert.equal(puoVederePagina("super", { ruolo, pagineUtente: null, nascoste: [], tutte: TUTTE }), false, ruolo);
    assert.equal(puoVederePagina("home", { ruolo, pagineUtente: [], nascoste: [], tutte: TUTTE }), true, ruolo);
  }
  assert.equal(puoVederePagina("super", { ruolo: "super", nascoste: [], tutte: TUTTE }), true);
  for (const k of PAGINE_SOLO_SUPER) assert.ok(!TUTTE.includes(k), `${k} non deve essere spuntabile`);
});

test("una pagina sconosciuta non viene bloccata", () => {
  // Login, reset-password e la prossima pagina che qualcuno aggiunge non
  // passano da PAGINE_ADMIN: negare cio' che non si conosce le spegnerebbe
  // senza che nessuno capisca perche'.
  assert.equal(puoVederePagina("qualcosa-di-nuovo", { ruolo: "user", pagineUtente: [], nascoste: [], tutte: TUTTE }), true);
});

test("cio' che arriva dal modale viene ripulito", () => {
  assert.deepEqual(pulisciPagine(["orders", "orders", "ORDERS"], TUTTE), ["orders"]);
  assert.deepEqual(pulisciPagine(["orders", "pippo", "<script>"], TUTTE), ["orders"]);
  assert.deepEqual(pulisciPagine([], TUTTE), []);
  assert.equal(pulisciPagine(null, TUTTE), null, "null resta null: «mai deciso»");
  assert.equal(pulisciPagine(undefined, TUTTE), null);
  assert.equal(pulisciPagine("orders", TUTTE), null, "una stringa non e' un elenco");
});

test("il default del modale e' quello che l'utente vede davvero", () => {
  assert.deepEqual(
    pagineDiDefault(TUTTE),
    pagineConsentite({ ruolo: "user", pagineUtente: null, nascoste: [], tutte: TUTTE }),
    "le caselle spuntate all'apertura devono combaciare col comportamento senza caselle",
  );
});

// ---------- che qualcuno la applichi ----------
test("il middleware chiude la porta PRIMA di rendere la pagina", () => {
  const mw = readFileSync("src/middleware.ts", "utf8");
  assert.ok(mw.includes("puoVederePagina"), "il middleware non controlla i permessi");
  assert.ok(mw.includes("chiavePagina"), "il middleware non ricava la pagina dal percorso");
  assert.ok(
    /puoVederePagina[\s\S]{0,700}context\.redirect\(arrivoDi\(/.test(mw),
    "il controllo non porta a un redirect: sarebbe un calcolo senza conseguenze",
  );
});

test("la sessione porta le pagine firmate, non il browser", () => {
  const auth = readFileSync("src/lib/admin/adminAuth.ts", "utf8");
  assert.ok(/pages\??:\s*string\[\]/.test(auth), "StaffUser non porta le pagine");
  assert.ok(
    /payload\.app_metadata\?\.pages/.test(auth),
    "le pagine non vengono lette da app_metadata del JWT: se arrivassero dal corpo della richiesta, un utente potrebbe darsele da solo",
  );
});

// ============================================================
// LE API (20/09/2026)
// Chiudere le pagine non bastava: /admin/stats era sbarrata e
// /api/admin/stats rispondeva lo stesso. Una serratura sulla porta e la
// finestra aperta.
// ============================================================
test("ogni API admin e' nella mappa", () => {
  // Il rischio di una mappa e' che resti indietro: un file nuovo non elencato
  // nascerebbe APERTO, in silenzio. Qui la dimenticanza costa un test rosso.
  const radice = "src/pages/api/admin";
  const trovate = [];
  (function scorri(dir, prefisso) {
    for (const n of readdirSync(dir)) {
      const p = `${dir}/${n}`;
      if (statSync(p).isDirectory()) scorri(p, `${prefisso}${n}/`);
      else if (n.endsWith(".ts")) trovate.push(prefisso + n.replace(/\.ts$/, ""));
    }
  })(radice, "");

  const mancanti = trovate.filter((k) => !(k in API_PAGINA)).sort();
  assert.deepEqual(
    mancanti,
    [],
    `API non classificate: resterebbero aperte a chiunque senza che nessuno lo decida.\n  ${mancanti.join("\n  ")}`,
  );

  const fantasmi = Object.keys(API_PAGINA).filter((k) => !trovate.includes(k)).sort();
  assert.deepEqual(fantasmi, [], "la mappa elenca API che non esistono piu'");
});

test("il fatturato non si legge senza la pagina Statistiche", () => {
  const ctx = { ruolo: "user", pagineUtente: ["orders", "reservations"], nascoste: [], tutte: TUTTE };
  for (const api of ["stats", "stats-reservations", "traffic"]) {
    assert.equal(puoChiamareApi(api, ctx), false, api);
  }
  assert.equal(puoChiamareApi("orders", ctx), true, "le sue pagine restano sue");
});

test("le API di MOODD sono solo di MOODD", () => {
  for (const ruolo of ["admin", "user"]) {
    for (const api of ["users", "locations", "integrations"]) {
      assert.equal(puoChiamareApi(api, { ruolo, pagineUtente: null, nascoste: [], tutte: TUTTE }), false, `${ruolo}/${api}`);
    }
  }
  assert.equal(puoChiamareApi("users", { ruolo: "super", nascoste: [], tutte: TUTTE }), true);
});

test("cio' che serve alla home resta aperto a chiunque", () => {
  // Una tile legata a una pagina sparisce da sola (data-admin-page), quindi
  // non chiama niente. Ma queste non hanno una pagina: bloccarle romperebbe
  // la dashboard di un utente che ha tutto il diritto di vederla.
  const ctx = { ruolo: "user", pagineUtente: [], nascoste: [], tutte: TUTTE };
  for (const api of ["today", "notes", "pages", "home-layout", "search-console", "events", "push", "upload"]) {
    assert.equal(puoChiamareApi(api, ctx), true, api);
  }
});

test("dal percorso al nome dell'API, anche nelle sottocartelle", () => {
  assert.equal(chiaveApi("/api/admin/stats"), "stats");
  assert.equal(chiaveApi("/api/admin/google/reviews"), "google/reviews");
  assert.equal(chiaveApi("/api/admin/stats/"), "stats");
  assert.equal(chiaveApi("/api/reservation"), "");
  assert.equal(chiaveApi("/admin/stats"), "");
});

test("il middleware chiude anche la finestra, e con un 403", () => {
  const mw = readFileSync("src/middleware.ts", "utf8");
  assert.ok(mw.includes("puoChiamareApi"), "le API non vengono controllate");
  assert.ok(
    /puoChiamareApi[\s\S]{0,300}status:\s*403/.test(mw),
    "il controllo non porta a un 403: a un'API si risponde, non si redirige — un 302 verso una pagina HTML manderebbe in confusione chi chiama",
  );
});

/* ============================================================
   L'SSR DELLA HOME — la porta chiusa e la finestra aperta (21/09/2026)
   ============================================================

   Le API sotto /api/admin/ rispondono 403 a chi non ha quella pagina. Ma la
   home PRE-CARICA cinque isole lato server e le incolla nell'HTML, e quel
   percorso non passava dal middleware: la porta era chiusa e la finestra
   aperta.

   ⚠️ Il dato non era generico. `ORDERS_SELECT` porta `customer_name`,
   `customer_email`, `customer_phone`: un utente senza la pagina «Commandes»
   trovava nel sorgente della pagina i clienti del giorno con nome, email e
   telefono. Nessun errore, nessun log: bastava guardare il sorgente.

   ⚠️ E qui avevo scritto «tanto la tile non la vedeva nemmeno». Era FALSO:
   `/api/admin/pages` non guardava le caselle del singolo utente, quindi la
   tile restava li' a prometterla. Vedi la prova qui sotto.

   La home e' l'unica pagina con questo problema, ed e' per costruzione: e'
   sempre permessa (PAGINA_HOME) e mette insieme dati di pagine che chi
   guarda puo' non avere. Le altre (orders, clients, menu, stats) pre-caricano
   i dati della LORO pagina, e il middleware ci arriva prima. */

const HOME_DATA = readFileSync("src/lib/admin/caricaHomeData.ts", "utf8");
const HOME_PAGINA = readFileSync("src/pages/admin/index.astro", "utf8");

test("l'SSR della home chiede i permessi di chi guarda", () => {
  assert.match(HOME_DATA, /caricaHomeData\(ambito: Ambito, ctx: ContestoPermessi\)/,
    "caricaHomeData non riceve piu' il contesto: l'SSR torna a servire tutto a tutti");
  assert.match(HOME_PAGINA, /await contestoDiStaff\(staff\)/,
    "la home non passa piu' il contesto a caricaHomeData");
});

test("un'isola vietata non si legge NEMMENO dal database", () => {
  // ⚠️ Toglierla solo dalla risposta chiuderebbe la falla lo stesso, ma
  // lascerebbe il server a interrogare il database per righe che butta via —
  // e chi tocca il file dopo non avrebbe modo di accorgersi che quel `.data`
  // non doveva uscire di li'.
  // ⚠️ Il nome della guardia si LEGGE dal file, non si scrive qui: questa
  // prova e' nata controllando `vedeOrdini ? ...` e si e' rotta il giorno in
  // cui quella variabile si e' chiamata `mostraOrdini` — mentre la falla che
  // doveva sorvegliare non era tornata. Cio' che conta e' che esista una
  // guardia costruita con `mostra(ctx, pagina)` e che TUTTO quello che
  // riguarda quell'isola — le letture e la risposta — passi da lei.
  const guardiaDi = (pagina) => {
    const m = HOME_DATA.match(new RegExp(`const (\\w+) = mostra\\(ctx, "${pagina}"\\)`));
    assert.ok(m, `l'isola «${pagina}» non ha piu' una guardia costruita con mostra(ctx, ...)`);
    return m[1];
  };
  const letture = [
    ["orders", 'caricaOrdiniHome('],
    ["reservations", 'caricaResaGiorno('],
    ["menu", 'caricaMenuHome('],
    ["menu", 'leggi("menu_categories"'],
    ["menu", 'leggi("menu_items"'],
  ];
  const lett = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [pagina, query] of letture) {
    const g = guardiaDi(pagina);
    assert.match(HOME_DATA, new RegExp(`${g}\\s*\\n?\\s*\\?\\s*${lett(query)}`),
      `la lettura ${query} non e' piu' condizionata alla guardia dell'isola «${pagina}»`);
  }
  // E non finisce nemmeno nella risposta.
  for (const [pagina, campo] of [["orders", "{ orders:"], ["reservations", "{ resa }"], ["menu", "{ menu:"]]) {
    assert.match(HOME_DATA, new RegExp(`\\.\\.\\.\\(${guardiaDi(pagina)} \\? ${lett(campo)}`),
      `l'isola «${pagina}» finisce nella risposta senza guardia`);
  }
});

test("le isole della home e le API rispondono alla STESSA pagina", () => {
  // ⚠️ La rete che conta. Se un giorno `/api/admin/orders` passasse sotto
  // un'altra pagina e l'SSR restasse su «orders», la home servirebbe dati
  // che l'API rifiuta — e il guasto sarebbe di nuovo invisibile.
  const ISOLE = [
    ["orders", "orders"],
    ["reservations", "reservations"],
    ["menu", "menu"],
    ["categories", "menu"],
  ];
  for (const [api, pagina] of ISOLE) {
    assert.equal(API_PAGINA[api], pagina, `l'API ${api} non e' piu' sotto la pagina «${pagina}»`);
    assert.match(HOME_DATA, new RegExp(`mostra\\(ctx, "${pagina}"\\)`),
      `l'SSR della home non guarda piu' la pagina «${pagina}»`);
  }
  // `today` resta aperta: e' lo stato della cucina, la home ne ha sempre bisogno.
  assert.equal(API_PAGINA["today"], PAGINA_APERTA);
  assert.match(HOME_DATA, /caricaToday\(ambito\),/, "today dev'essere incondizionata");
});

test("un'isola assente vale come un 403, non come un'isola vuota", () => {
  // I due rami della home — con SSR e senza — devono dire la stessa cosa
  // anche quando rifiutano. `fakeRes(undefined)` che rendesse `ok: true`
  // farebbe esplodere `(await res.json()).orders` su `undefined`.
  assert.match(HOME_PAGINA, /obj === undefined \|\| obj === null\s*\n?\s*\?\s*\{ ok: false/,
    "fakeRes tratta di nuovo un'isola assente come un'isola vuota");
});

test("il contesto dei permessi si costruisce in UN posto solo", () => {
  // ⚠️ Ce n'erano due: una nel middleware, una che stava per nascere
  // nell'SSR. Due copie della stessa domanda, e la risposta sbagliata qui
  // non da' nessun errore: da' dati che chi guarda non doveva vedere.
  const MID = readFileSync("src/middleware.ts", "utf8");
  assert.doesNotMatch(MID, /async function contestoPermessi\(/,
    "il middleware si e' ricostruito il contesto per conto suo");
  assert.match(MID, /import \{ contestoDaToken \} from ".\/lib\/admin\/permessi"/);
  const PERMESSI = readFileSync("src/lib/admin/permessi.ts", "utf8");
  assert.match(PERMESSI, /export async function contestoDiStaff\(/);
  assert.match(PERMESSI, /export async function contestoDaToken\(/);
});

test("le statistiche si chiedono SOLO da chi puo' vederle", () => {
  // LA STORIA, perche' questa prova ha gia' cambiato forma due volte.
  // Prima la home chiedeva le statistiche tre volte a ogni caricamento, anche
  // a chi non ha la pagina: tre 403 in console e l'aria di qualcosa di rotto.
  // Si era risolto mandando al client l'elenco delle sue pagine. Poi la tile
  // del fatturato e' sparita dalla Accueil e la regola e' diventata la piu'
  // semplice possibile: NON chiedere affatto.
  // Dall'08/10/2026 la Accueil ha di nuovo una colonna del fatturato
  // («Recettes»), quindi chiede — e la regola torna a essere quella vera, che
  // non e' «non chiedere» ma CHIEDERE SOLO SE SI PUO'. Le tre righe qui sotto
  // sono i tre pezzi che lo garantiscono: toglierne uno riapre la porta.
  //
  // 1. Il server decide, col contesto dei permessi che usa il middleware.
  assert.match(HOME_PAGINA, /puoVederePagina\("stats", ctx\)/,
    "la Accueil non chiede piu' al server se chi guarda puo' vedere il fatturato");
  assert.match(HOME_PAGINA, /<Giornata recettes=\{vedeRecettes\} \/>/,
    "la fascia non riceve piu' la decisione: la colonna del fatturato si disegna a tutti");
  // 2. Il client non chiede se la colonna non c'e'. Senza questa riga la
  //    colonna sparisce dallo schermo ma il `fetch` parte lo stesso.
  assert.match(HOME_PAGINA, /if \(!document\.getElementById\("j-rec"\)\) return;[\s\S]{0,400}?api\/admin\/stats/,
    "il fetch delle statistiche non e' piu' protetto dalla presenza della colonna");
  // 3. Nessun ALTRO punto della Accueil chiede le statistiche: una seconda
  //    chiamata, fuori da quella funzione, non avrebbe nessuna di queste due
  //    protezioni.
  // ⚠️ Si contano le CHIAMATE, non le volte che l'indirizzo compare: i
  // commenti qui intorno lo nominano apposta, ed e' giusto che lo facciano.
  assert.equal((HOME_PAGINA.match(/fetch\([`"']\/api\/admin\/stats/g) ?? []).length, 1,
    "la Accueil chiede le statistiche da piu' di un posto: solo quello dentro `caricaRec` e' protetto");
  // E l'SSR non manda l'elenco delle pagine: non lo legge nessuno, e un dato
  // che nessuno legge e' un dato che nessuno aggiorna.
  assert.ok(!/pagine:/.test(HOME_DATA), "l'SSR manda ancora `pagine`, che ormai non serve a nessuno");
});

test("cio' che si NASCONDE e' cio' che non si puo' vedere, non solo cio' che il super ha spento", () => {
  // ⚠️ IL BUCO TROVATO SU 450 GRADI (21/09/2026). `/api/admin/pages` rende
  // `hidden`, e AdminNav ci toglie le voci della nav e le tile della home.
  // Quel `hidden` era `admin_pages_hidden` piu' — solo per il ruolo «user» —
  // settings e stats. Le caselle del modale utente non entravano MAI in quel
  // calcolo: chi aveva spuntato solo «Menu» vedeva lo stesso Commandes e
  // Réservations, e cliccandole tornava in home senza capire perche'.
  //
  // La porta era chiusa e il cartello diceva ancora «aperto».
  const API = readFileSync("src/pages/api/admin/pages.ts", "utf8");
  assert.match(API, /pagineConsentite\(await contestoDiStaff\(staff\)\)/,
    "hidden non si calcola piu' dai permessi veri di chi chiede");
  assert.doesNotMatch(API, /ruolo === "user" \? \[\.\.\.new Set\(\[\.\.\.hidden, \.\.\.PAGINE_SOLO_ADMIN\]\)\]/,
    "e' tornato il calcolo che ignora le caselle del singolo utente");
  // Al super la lista grezza: la sua pagina Réglages mostra e RISALVA quegli
  // interruttori, e non deve risalvare scelte che non ha fatto lui.
  assert.match(API, /isSuperUser\(staff\)\s*\n?\s*\?\s*hidden/,
    "il super deve ricevere admin_pages_hidden com'e', o Réglages si riscrive da solo");
});

test("nascosto e vietato dicono la stessa cosa, per ogni pagina", () => {
  // La nav si fida di `hidden`, il middleware di `puoVederePagina`. Se i due
  // divergono, l'interfaccia mostra una porta che non si apre — o peggio,
  // nasconde una pagina che invece funziona.
  const TUTTE = ["orders", "reservations", "clients", "menu", "stats", "marketing", "assets", "print", "agenda", "settings"];
  const ctx = { ruolo: "user", pagineUtente: ["menu"], nascoste: [], tutte: TUTTE };
  const consentite = new Set(pagineConsentite(ctx));
  const nascoste = TUTTE.filter((k) => !consentite.has(k));
  assert.deepEqual(nascoste.sort(), ["agenda", "assets", "clients", "marketing", "orders", "print", "reservations", "settings", "stats"]);
  for (const k of nascoste) {
    assert.equal(puoVederePagina(k, ctx), false, `${k}: nascosta ma apribile`);
  }
  for (const k of consentite) {
    assert.equal(puoVederePagina(k, ctx), true, `${k}: visibile ma vietata`);
  }
});

test("un pannello aperto da un'ora salva ancora: il token si rinnova", () => {
  // Il token Supabase scade dopo un'ora. Un header costruito una volta sola
  // al caricamento continua a mandare quello vecchio: ogni salvataggio torna
  // «Non autorisé» e in certi punti il campo sparisce senza spiegazione. Il
  // guasto non e' teorico: e' stato corretto in otto pagine una alla volta,
  // e restava in super, marketing, print e nel SECONDO script della home.
  //
  // ⚠️ Si guarda BLOCCO per BLOCCO, non file per file: una pagina con due
  // <script> ha due scope, e il primo che ascolta non salva il secondo —
  // e' esattamente cosi' che il difetto era sopravvissuto nella home.
  const dir = "src/pages/admin";
  const sordi = [];
  for (const nome of readdirSync(dir).filter((n) => n.endsWith(".astro"))) {
    const testo = readFileSync(`${dir}/${nome}`, "utf8");
    // Si divide sui tag VERI (a inizio riga), non sulla parola: in questo
    // repo i commenti la nominano, e dividere anche li' spezzerebbe un
    // blocco in due meta' di cui una senza il suo ascolto.
    testo.split(/^[ \t]*<script/m).slice(1).forEach((blocco, i) => {
      if (!/Bearer \$\{/.test(blocco)) return;
      if (/onAuthStateChange|authFresh\(\)/.test(blocco)) return;
      sordi.push(`${nome} (script ${i + 1})`);
    });
  }
  assert.deepEqual(sordi, [], `header dell'autorizzazione costruito e mai piu' aggiornato:\n  ${sordi.join("\n  ")}`);
});

test("spegnere una funzione non e' negare un permesso", () => {
  // Due domande diverse, e per il super hanno risposte diverse: puo' APRIRE
  // Commandes (deve: e' da li' che la riaccende) ma il locale NON prende
  // ordini, quindi la Accueil non deve mostrarne niente. Finche' era una sola
  // domanda, il super spegneva Commandes in Pages visibles e si ritrovava la
  // colonna degli ordini a dire «0 aujourd'hui» — un numero vero su una cosa
  // che non esiste.
  const ctx = { ruolo: "super", nascoste: ["orders"], tutte: TUTTE };
  assert.equal(puoVederePagina("orders", ctx), true);
  assert.equal(funzioneAccesa("orders", ctx), false);
  assert.equal(funzioneAccesa("reservations", ctx), true);
  // Una chiave sconosciuta resta accesa: cio' che si spegne si dichiara.
  assert.equal(funzioneAccesa("notes", ctx), true);
  assert.equal(funzioneAccesa("orders", { ruolo: "admin", tutte: TUTTE }), true);
});

test("la Accueil chiede «lo mostriamo?», non «puo' aprirlo?»", () => {
  // ⚠️ Prova sulla SOSTANZA: il pre-caricamento della home non deve decidere
  // con `puo`, che al super dice sempre si'. Se qualcuno lo rimette, la falla
  // non da' nessun errore — da' una colonna in piu' a chi l'aveva spenta.
  const home = readFileSync("src/lib/admin/caricaHomeData.ts", "utf8");
  for (const k of ["orders", "reservations", "menu"]) {
    assert.ok(home.includes(`mostra(ctx, "${k}")`), `l'isola ${k} non passa da mostra()`);
  }
  assert.ok(!/\bpuo\(ctx/.test(home), "caricaHomeData decide ancora con puo(ctx, ...)");
});

test("cio' che e' spento sparisce prima del primo paint", () => {
  // La regola sta nel <head> stampato dal server: nessun cookie, nessun
  // token, nessun fetch. Toglierla di qui per rimetterla dopo un fetch
  // significa un lampo di tile e una griglia che tiene il posto a una
  // colonna che spariva un istante dopo.
  const head = readFileSync("src/components/admin/AdminHead.astro", "utf8");
  assert.ok(/boot\.hiddenPages/.test(head), "AdminHead non legge le funzioni spente");
  assert.ok(/\[data-admin-page="\$\{k\}"\]\{display:none!important\}/.test(head),
    "AdminHead non nasconde cio' che e' marcato data-admin-page");
  assert.ok(/SPENTE_CSS/.test(head) && /\+ SPENTE_CSS/.test(head), "la regola non finisce nel CSS stampato");

  // ⚠️ Qui si pretendeva anche che la fascia CONTASSE le colonne vive con
  // `getComputedStyle`, per non lasciare mezzo schermo vuoto quando una
  // funzione e' spenta. Quel conto non c'e' piu' e non serve: la fascia era
  // fatta di caselle di misura fissa, adesso e' una griglia di sezioni e una
  // sezione spenta esce dal flusso — le altre scorrono al suo posto da sole.
  // La prova e' passata al difetto che resta possibile: che qualcuno rimetta
  // un involucro attorno a due sezioni «per tenerle insieme», e il buco
  // torni. La guarda `tests/giornata.test.mjs`.
  //
  // Cio' che conta QUI e' solo che la regola arrivi prima del primo paint, ed
  // e' quello che si e' appena provato.
});

// ============================================================
// IL PALMARE (22/10/2026) — il telefono del cameriere.
// Al rovescio degli altri ruoli: niente e' aperto se non e' scritto.
// ============================================================

const PALMARE = { ruolo: "palmare", nascoste: [], tutte: TUTTE };

test("il palmare vede SOLO la sala: niente home, niente pagine sconosciute", () => {
  assert.deepEqual(PAGINE_PALMARE, ["salle"]);
  assert.equal(puoVederePagina("salle", PALMARE), true);
  // La scheda del tavolo e' una figlia della sala: stessa chiave.
  assert.equal(chiavePagina("/admin/salle/table"), "salle");
  assert.equal(puoVederePagina(chiavePagina("/admin/salle/table"), PALMARE), true);
  // La home ha il fatturato del giorno.
  assert.equal(puoVederePagina("home", PALMARE), false);
  for (const k of TUTTE) assert.equal(puoVederePagina(k, PALMARE), false, k);
  assert.equal(puoVederePagina("super", PALMARE), false);
  // Una pagina che nessuno ha ancora dichiarato: aperta agli altri, non a lui.
  assert.equal(puoVederePagina("pagina-nuova", PALMARE), false);
  assert.equal(puoVederePagina("pagina-nuova", { ruolo: "admin", nascoste: [], tutte: TUTTE }), true);
  assert.deepEqual(pagineConsentite(PALMARE), []);
  // Le caselle di un «utente» non gli aprono niente.
  assert.equal(puoVederePagina("orders", { ...PALMARE, pagineUtente: ["orders"] }), false);
});

test("il palmare non chiama nessuna API che non sia nella sua lista", () => {
  // `salle-asporto` (28/11/2026): un ordine da portare via, preso dal palmare.
  assert.deepEqual(API_PALMARE, ["salle-seat", "salle-tab", "salle-order", "salle-asporto"]);
  // ⚠️ Non l'API del tablet: quella incassa, chiude e legge tutti i conti.
  assert.equal(puoChiamareApi("table-tabs", PALMARE), false);
  // La sua: installare dei clienti a un tavolo.
  assert.equal(puoChiamareApi("salle-seat", PALMARE), true);
  assert.equal(palmarePuoChiamare("salle-seat"), true);
  // Anche quelle «aperte a chi ha fatto il login».
  for (const k of ["today", "notes", "pages", "table-calls", "orders", "users", "api-nuova"]) {
    assert.equal(puoChiamareApi(k, PALMARE), false, k);
    assert.equal(palmarePuoChiamare(k), false, k);
  }
  assert.equal(palmarePuoChiamare(""), false, "fuori da /api/admin e' negato lo stesso");
});

test("il palmare e le prenotazioni di oggi (1/1/2027): la colonna e i modali, niente di piu'", () => {
  assert.equal(palmarePuoChiamare("reservations", "GET"), true);
  assert.equal(palmarePuoChiamare("reservations", "PATCH"), true);
  assert.equal(palmarePuoChiamare("reservations", "DELETE"), true);
  assert.equal(palmarePuoChiamare("tables", "PUT"), true);
  assert.equal(palmarePuoChiamare("service-closures", "GET"), true);
  assert.equal(palmarePuoChiamare("service-closures", "POST"), false, "chiudere un servizio non e' del palmare");
  assert.equal(palmarePuoChiamare("zone-closures", "POST"), false);
  assert.equal(puoChiamareApi("reservations", PALMARE, "POST"), true);
  assert.equal(puoChiamareApi("settings", PALMARE, "GET"), false);
  const q = (s) => new URLSearchParams(s);
  assert.equal(palmareApreLaPagina("reservations", q("colonna=1")), true);
  assert.equal(palmareApreLaPagina("reservations", q("solo=1&resa=x")), false, "i modali non sono piu' una pagina (1/1/2027)");
  assert.equal(palmareApreLaPagina("reservations", q("")), false, "la pagina intera resta chiusa");
  assert.equal(palmareApreLaPagina("stats", q("colonna=1")), false);
  const mw = readFileSync("src/middleware.ts", "utf8");
  assert.match(mw, /ctx\.ruolo === "palmare" && palmareApreLaPagina\(chiave, context\.url\.searchParams\)/);
});

test("il palmare negato va alla sua sala, gli altri alla home", () => {
  assert.equal(arrivoDi("palmare"), "/admin/salle");
  for (const r of ["super", "admin", "user"]) assert.equal(arrivoDi(r), "/admin");
  // ⚠️ La sala non dev'essere negata a lui, o il rimando girerebbe in tondo.
  assert.equal(puoVederePagina(chiavePagina(arrivoDi("palmare")), PALMARE), true);
  const mw = readFileSync("src/middleware.ts", "utf8");
  assert.match(mw, /context\.redirect\(arrivoDi\(ctx\.ruolo\), 302\)/, "il middleware non usa arrivoDi");
});

test("il ruolo palmare e' conosciuto prima di essere scritto", () => {
  // Un ruolo sconosciuto vale "admin": se ruoloDi non lo riconoscesse, un
  // palmare entrerebbe nell'admin intero.
  const sa = readFileSync("src/lib/admin/superAdmin.ts", "utf8");
  assert.match(sa, /r === "palmare"\) return r/, "ruoloDi non riconosce palmare");
  const auth = readFileSync("src/lib/admin/adminAuth.ts", "utf8");
  assert.match(auth, /u\.role === "palmare"\) return true/, "staffAutorizzato rifiuta il palmare");
  // La porta che tiene anche quando il middleware non legge le claims.
  assert.match(auth, /if \(ePalmare\(user\)\) return palmarePuoChiamare\(chiave, metodo\)/, "verificaStaff non ferma il palmare");
  assert.match(auth, /if \(ePalmare\(user\)\) return null;/, "verificaTokenLocale rende i dati al palmare");
  const users = readFileSync("src/pages/api/admin/users.ts", "utf8");
  assert.match(users, /const RUOLI = \["super", "admin", "user", "palmare"\]/);
});

test("le API chiamate da una pagina si aprono a chi vede quella pagina (3/11/2026)", () => {
  // Il controllo delle API ora scatta davvero (adminAuth.ts, `puoChiamare`):
  // una pagina che chiama un'API «di un'altra pagina» deve trovarla in
  // API_ANCHE col suo metodo, se no un utente con solo quella pagina perde un
  // pezzo. La home e' esclusa: le sue tile esistono solo per chi ha la pagina.
  const PAGINE = { orders: "orders", reservations: "reservations", clients: "clients", menu: "menu", marketing: "marketing", assets: "assets", agenda: "agenda", settings: "settings", google: "google" };
  const mancanti = [];
  for (const [file, pagina] of Object.entries(PAGINE)) {
    const t = readFileSync(`src/pages/admin/${file}.astro`, "utf8");
    const ctx = { ruolo: "user", pagineUtente: [pagina], nascoste: [], tutte: [...TUTTE, "google"] };
    for (const m of t.matchAll(/\/api\/admin\/([a-z0-9\-/]+)/g)) {
      const api = m[1].replace(/\/+$/, "");
      if (!(api in API_PAGINA)) continue;
      const metodo = t.slice(m.index, m.index + 400).match(/method:\s*["'`]([A-Z]+)/)?.[1] ?? "GET";
      if (!puoChiamareApi(api, ctx, metodo)) mancanti.push(`${file} → ${metodo} ${api}`);
    }
  }
  assert.deepEqual([...new Set(mancanti)], []);
});

test("le pagine in piu' leggono, non scrivono, se non e' detto", () => {
  const solo = (p) => ({ ruolo: "user", pagineUtente: [p], nascoste: [], tutte: TUTTE });
  // la rubrica delle note si legge dalla home, ma gli accessi non si creano
  assert.equal(puoChiamareApi("team", solo("orders"), "GET"), true);
  assert.equal(puoChiamareApi("team", solo("orders"), "POST"), false);
  assert.equal(puoChiamareApi("team", solo("orders"), "DELETE"), false);
  // Commandes chiude gli ordini (PATCH), ma non salva tutte le impostazioni (PUT)
  assert.equal(puoChiamareApi("settings", solo("orders"), "PATCH"), true);
  assert.equal(puoChiamareApi("settings", solo("orders"), "PUT"), false);
  // nessun metodo detto = nessuna pagina in piu' «a meta'»
  assert.equal(puoChiamareApi("settings", solo("orders")), false);
  assert.equal(puoChiamareApi("site-images", solo("assets"), "PUT"), true);
});

test("verificaStaff decide l'autorizzazione a ogni chiamata, anche col token in cache", () => {
  const A = readFileSync("src/lib/admin/adminAuth.ts", "utf8");
  // il ritorno dalla cache passa da puoChiamare, mai l'utente nudo
  assert.match(A, /return \(await puoChiamare\(inCache\.user, chiave, metodo\)\) \? inCache\.user : null/);
  assert.doesNotMatch(A, /return inCache\.user;/);
  assert.match(A, /return \(await puoChiamare\(user, chiave, metodo\)\) \? user : null/);
  // e il middleware legge il token delle API dall'header, non solo dal cookie /admin
  const mw = readFileSync("src/middleware.ts", "utf8");
  assert.match(mw, /headers\.get\("Authorization"\)/);
});

test("un account senza ruolo non riceve i permessi di un admin (3/11/2026)", () => {
  const P = readFileSync("src/lib/admin/permessi.ts", "utf8");
  const corpo = P.slice(P.indexOf("export async function contestoDaToken"));
  assert.match(corpo, /if \(!staffAutorizzato\(staff\)\)/);
  assert.match(corpo, /pagineUtente: \[\]/);
  const A = readFileSync("src/lib/admin/adminAuth.ts", "utf8");
  assert.match(A, /export function staffAutorizzato/);
  // e con un contesto cosi' non si apre niente oltre la home
  const sterile = { ruolo: "user", pagineUtente: [], nascoste: [], tutte: [...TUTTE, "google", ...PAGINE_PALMARE] };
  assert.match(corpo, /\.\.\.PAGINE_PALMARE\]/, "senza, la sala (pagina sconosciuta) resta aperta");
  assert.equal(puoVederePagina("salle", sterile), false);
  for (const p of TUTTE) assert.equal(puoVederePagina(p, sterile), false, p);
  for (const k of Object.keys(API_PAGINA)) {
    if (API_PAGINA[k] === PAGINA_APERTA) continue;
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal(puoChiamareApi(k, sterile, m), false, `${m} ${k}`);
  }
});

test("un percorso codificato non scavalca il controllo (3/11/2026)", () => {
  // Astro decodifica il percorso prima di scegliere la route.
  assert.equal(chiaveApi("/api/admin/st%61ts"), "stats");
  assert.equal(chiaveApi("/api/admin/st%2561ts"), "stats");
  assert.equal(chiavePagina("/admin/st%61ts"), "stats");
  const soloMenu = { ruolo: "user", pagineUtente: ["menu"], nascoste: [], tutte: TUTTE };
  assert.equal(puoChiamareApi(chiaveApi("/api/admin/st%61ts"), soloMenu, "GET"), false);
  assert.equal(puoChiamareApi("st%zz", soloMenu, "GET"), false, "una chiave strana non e' un'API nuova");
  assert.equal(puoChiamareApi("api-nuova", soloMenu, "GET"), true, "un'API nuova davvero resta aperta");
});
