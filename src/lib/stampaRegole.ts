/**
 * IL TICKET DI CUCINA — le regole pure, nessun import.
 *
 * ⚠️ Perche' questo file non importa niente: `admin/sede.ts` arriva a `db.ts`,
 * che LANCIA all'import se mancano le variabili di Supabase — e in vitest
 * mancano. Un file di prova che ci arrivi, anche per tre livelli di import,
 * non parte affatto, e vitest lo conta come «0 test»: verde a colpo d'occhio,
 * nessuna prova eseguita. E' gia' successo due volte (ENGINE.md). Qui ci sono
 * solo regole; chi legge il database sta altrove.
 *
 * ⚠️ IL TICKET DI CUCINA NON E' UNO SCONTRINO. Non porta prezzi, non porta il
 * totale, non porta l'email del cliente. Chi lo legge ha trenta secondi, le
 * mani sporche e il forno acceso: deve vedere l'ORA DI RITIRO, cosa fare, e
 * un nome per chiamare se qualcosa non va. Ogni riga in piu' e' una riga che
 * copre quelle tre.
 */

import { inCassa, alTavolo, aConsegna, servizioDi } from "./ordiniRegole";
import { indirizzoDaRiga, rigaIndirizzo } from "./consegnaRegole";
import { piattiVeri, notaCliente } from "./admin/ordiniConti";
// Solo dati, nessun import a sua volta: non porta il database qui dentro.
import { LOGO_RESTOHUB } from "./logoTicket";

/** Chiavi di STAMPA, per sede. Un gruppo puo' avere la stampante in un punto
 *  e non nell'altro, e il punto senza stampante non deve vedere errori. */
export const RIPIEGO_STAMPA: Record<string, string> = {
  /** La stampa automatica e' SPENTA di ripiego: un cliente che non ha
   *  comprato la stampante non deve trovarsi una coda che accumula errori. */
  print_auto: "0",
  /** Numero della stampante nel servizio di stampa. Vuoto = nessuna. */
  print_printer_id: "",
};

export const CHIAVI_STAMPA = Object.keys(RIPIEGO_STAMPA);

/** Un interruttore spento/acceso letto da una chiave di testo. */
export function accesoStampa(valore: unknown): boolean {
  return String(valore ?? "") === "1";
}

/**
 * Si puo' stampare in questa sede, ADESSO?
 *
 * ⚠️ Volere non e' potere, come per i pagamenti: l'interruttore dice che il
 * ristoratore la vuole, il numero della stampante dice che esiste davvero.
 * Senza il secondo, mettere in coda vuol dire accumulare righe che nessuno
 * stampera' mai.
 */
export function stampaAttiva(auto: unknown, printerId: unknown): boolean {
  return accesoStampa(auto) && String(printerId ?? "").trim() !== "";
}

/**
 * Questo ordine merita un ticket di cucina?
 *
 * ⚠️ `paid` e basta non va bene. Un ordine «da incassare» preso dal sito e'
 * `pending` ma la cucina lo deve preparare lo stesso — e' esattamente la
 * distinzione che la pagina Ordini fa gia' per decidere cosa mostrare. Qui si
 * ripete una volta sola, e le due parti del motore non possono litigare.
 */
export function daStampare(stato: unknown, metodo: unknown): boolean {
  const s = String(stato ?? "");
  if (s === "paid") return true;
  return s === "pending" && String(metodo ?? "") === "onsite";
}

/* ==========================================================================
   PIU' STAMPANTI: CHI STAMPA COSA
   ==========================================================================
   Un cliente puo' volere le pizze dal forno, le bibite dal bar, i freddi dai
   freddi. La configurazione e' una riga per destinazione — nome, categorie,
   stampante — e vive in `print_destinazioni`, una chiave per SEDE con il
   ripiego sul marchio: nessuna tabella nuova, nessuna migrazione dello
   schema del menu.

   ⚠️ LA PRINCIPALE NON HA CATEGORIE, e prende tutto quello che nessuna riga
   ha chiesto. E' lei che impedisce a un piatto nuovo — o a una categoria
   rinominata, o a un piatto cancellato dal menu — di finire nel nulla: un
   ticket sulla stampante sbagliata si vede, uno che non esce no.

   ⚠️ UNA CATEGORIA IN DUE RIGHE VUOL DIRE DUE COMANDE, cioe' due pizze. Qui
   si fa rispettare: la PRIMA riga che la nomina se la prende, e
   `categorieDoppie` dice al pannello quali impedire prima di salvare.
   ========================================================================== */

export interface Destinazione {
  /** Nome corto: finisce sul ticket, nella riga «1/3 — altre 2 al Bar». */
  nome: string;
  /** Nomi delle categorie del menu. Vuoto = e' la principale. */
  cat: string[];
  /** Il numero della stampante, come stringa: viene da una tendina. */
  printer: string;
}

export const CHIAVE_DESTINAZIONI = "print_destinazioni";

/**
 * IL NUMERO DI UNA STAMPANTE — cifre, niente altro.
 *
 * ⚠️ La regola c'era gia', ma solo per la stampante PRINCIPALE: quelle
 * dentro le destinazioni passavano come stringhe qualunque. Lo stesso dato
 * con due regole diverse a seconda della casella in cui e' stato scritto.
 * Il numero arriva da una tendina: qualunque altra cosa vuol dire che
 * qualcuno ha incollato a mano quello che non doveva, e un ticket mandato a
 * una stampante che non esiste non esce e non lo dice.
 *
 * Torna il numero ripulito, oppure stringa vuota se non e' un numero.
 */
export function idStampante(v: unknown): string {
  const s = String(v ?? "").trim();
  return /^[0-9]{1,12}$/.test(s) ? s : "";
}

/** Quante righe di destinazione hanno senso. Un ristorante ne usa tre o
 *  quattro; il tetto serve solo a impedire che un corpo malformato riempia
 *  la configurazione di roba che nessuno rileggera' mai. */
export const MAX_DESTINAZIONI = 20;

/** Un nome di categoria non e' un tema: nel menu e' corto, qui lo si taglia
 *  alla stessa misura invece di conservare un romanzo. */
const MAX_CAT = 60;

/** Legge la configurazione senza mai lanciare: una riga storta nel database
 *  non deve impedire a un ordine di stamparsi dalla principale. */
export function leggiDestinazioni(grezzo: unknown): Destinazione[] {
  let righe: unknown;
  try {
    righe = typeof grezzo === "string" ? JSON.parse(grezzo || "[]") : grezzo;
  } catch { return []; }
  if (!Array.isArray(righe)) return [];
  return righe
    .slice(0, MAX_DESTINAZIONI)
    .map((r) => {
      const o = (r ?? {}) as { nome?: unknown; cat?: unknown; printer?: unknown };
      return {
        nome: String(o.nome ?? "").trim().slice(0, 24),
        // ⚠️ Senza il `Set`, la stessa categoria due volte nella stessa riga
        // faceva scattare «categoria doppia» — un errore che parla di DUE
        // righe, davanti a chi ne ha una sola. Dentro una riga, ripetere una
        // categoria non vuol dire niente: si tiene la prima e basta.
        cat: Array.isArray(o.cat)
          ? [...new Set(o.cat.map((c) => String(c ?? "").trim().slice(0, MAX_CAT)).filter(Boolean))]
          : [],
        printer: idStampante(o.printer),
      };
    })
    // Una riga senza stampante non e' una destinazione: e' una buona
    // intenzione, e manderebbe i suoi piatti da nessuna parte. Vale anche
    // per una stampante scritta male: `idStampante` l'ha gia' resa vuota.
    .filter((d) => d.printer !== "" && d.cat.length > 0);
}

/** Le categorie nominate da piu' di una riga. Il pannello le impedisce PRIMA
 *  di salvare: scoprirlo in cucina vuol dire due comande uguali. */
export function categorieDoppie(righe: { cat?: string[] }[]): string[] {
  const viste = new Set<string>();
  const doppie = new Set<string>();
  for (const r of righe ?? []) {
    for (const c of r?.cat ?? []) {
      if (viste.has(c)) doppie.add(c); else viste.add(c);
    }
  }
  return [...doppie];
}

export interface PiattoDaDividere {
  qty: number;
  nome: string;
  variante?: string | null;
  nota?: string | null;
  /** La categoria del menu, se la si conosce. */
  categoria?: string | null;
}

export interface GruppoStampa {
  /** `""` per la principale, altrimenti il nome della destinazione. Finisce
   *  nella colonna `dest` della coda, ed e' cio' che rende il ticket UNICO
   *  per ordine e stampante: l'indice del database ci si appoggia. */
  chiave: string;
  nome: string;
  printer: string;
  piatti: PiattoDaDividere[];
}

/**
 * Divide i piatti di un ordine fra le stampanti.
 *
 * ⚠️ L'ordine dei gruppi e' quello della configurazione, con la principale
 * sempre PRIMA: cosi' il numero di parte (`1/3`) non cambia da un ordine
 * all'altro, e chi in cucina vede «2/3» sa sempre quale manca.
 *
 * Un gruppo senza piatti non esiste: niente ticket vuoto, e niente stampa
 * pagata per un foglio con solo l'intestazione.
 */
export function dividiTicket(
  piatti: PiattoDaDividere[],
  destinazioni: Destinazione[],
  stampantePrincipale: string,
  nomePrincipale = "",
): GruppoStampa[] {
  const dove = new Map<string, Destinazione>();
  for (const d of destinazioni) {
    for (const c of d.cat) if (!dove.has(c)) dove.set(c, d); // la prima vince
  }
  const gruppi = new Map<string, GruppoStampa>();
  const chiaveDi = (d: Destinazione | undefined) => (d ? d.nome : "");
  for (const p of piatti) {
    const d = p.categoria ? dove.get(p.categoria) : undefined;
    // ⚠️ Una destinazione senza stampante configurata ricade sulla
    // principale invece di perdere il piatto.
    const printer = d?.printer || stampantePrincipale;
    if (!printer) continue;
    const k = d?.printer ? chiaveDi(d) : "";
    const g = gruppi.get(k) ?? { chiave: k, nome: k || nomePrincipale, printer, piatti: [] };
    g.piatti.push(p);
    gruppi.set(k, g);
  }
  const ordinati: GruppoStampa[] = [];
  if (gruppi.has("")) ordinati.push(gruppi.get("")!);
  for (const d of destinazioni) {
    const g = gruppi.get(d.nome);
    if (g && !ordinati.includes(g)) ordinati.push(g);
  }
  return ordinati;
}

/** Quanti tentativi prima di arrendersi. Oltre, la riga diventa `failed` e
 *  nel pannello compare l'avviso: meglio dirlo che riprovare per ore. */
export const MAX_TENTATIVI = 5;

/**
 * Quanti secondi aspettare prima del tentativo numero `n` (1 = il primo
 * rilancio dopo un errore).
 *
 * ⚠️ Non a intervallo fisso. La causa piu' comune e' la stampante spenta o la
 * carta finita: sono guasti che durano minuti, non secondi. Riprovare ogni
 * cinque secondi per mezz'ora vuol dire trecento chiamate inutili al servizio
 * di stampa, e l'ordine stampato comunque tardi. Si allarga: 10s, 30s, 2min,
 * 5min, 15min — l'ultimo tentativo cade mezz'ora dopo, che e' il tempo in cui
 * qualcuno si accorge e rimette la carta.
 */
const ATTESE = [10, 30, 120, 300, 900];

export function attesaTentativo(n: number): number {
  if (!Number.isFinite(n) || n < 1) return ATTESE[0];
  return ATTESE[Math.min(Math.floor(n), ATTESE.length) - 1];
}

/** Una riga del ticket. Il disegno del cliente restituisce queste, e il
 *  motore le trasforma nella pagina che il servizio di stampa legge. */
export interface RigaTicket {
  testo: string;
  /**
   * ⚠️ UNA TAGLIA GRANDE COSTA COLONNE, e le colonne sono dichiarate in
   * `escpos.ts` una volta sola: 48 in `normale` e `grande`, 24 in `gigante` e
   * `largo`, 64 in `piccolo`. Scrivere grosso vuol dire andare a capo prima —
   * `aCapo` spezza sulle parole e rientra le continuazioni, quindi un nome
   * lungo esce su due righe, non sparisce.
   *
   * ⚠️ `grande` e' doppia ALTEZZA SOLA: tiene le 48 colonne, ma le lettere
   * restano larghe come le normali e quindi sembrano STRETTE. E' il difetto
   * che 450 Gradi ha visto per primo («piu' grandi e meno strette»): per
   * scrivere davvero grande servono `gigante` (alto e largo) o `largo` (largo
   * e alto normale), e si paga in colonne. `piccolo` e' il Font B, il
   * carattere condensato: va bene per una riga di servizio, mai per un dato
   * che qualcuno deve leggere in piedi a due metri.
   */
  taglia?: "gigante" | "largo" | "grande" | "normale" | "piccolo";
  grassetto?: boolean;
  centrato?: boolean;
  /** Bianco su nero, a tutta larghezza. Per le DUE righe che, se non si
   *  vedono, fanno sbagliare l'ordine: il giorno quando non e' oggi, e i soldi
   *  da incassare. Alla terza non e' piu' un allarme, e' decorazione. */
  inverso?: boolean;
  /** Una linea di separazione sotto questa riga. */
  linea?: boolean;
  /**
   * Questa riga non e' testo: e' IL LOGO CARICATO DENTRO LA STAMPANTE.
   *
   * ⚠️ Non e' un'immagine che parte da qui — quella non ci passa (vedi
   * `escpos.ts`, `C.logo`). E' un comando che dice alla stampante «stampa il
   * marchio che hai in memoria». Su una stampante che non ce l'ha non stampa
   * niente e non sbaglia niente: resta una riga vuota.
   */
  logo?: boolean;
  /**
   * COMANDI GIA' PRONTI, che passano tali e quali.
   *
   * ⚠️ E' una porta di servizio, e si vede: tutto il resto di questo file
   * descrive il ticket A PAROLE — «grande», «centrato», «inverso» — proprio
   * perche' un disegno sbagliato non possa rompere la stampa, al massimo
   * uscire brutto. Qui invece si scrivono comandi a mano, e chi sbaglia manda
   * alla testina quello che vuole.
   *
   * ⚠️ Esiste per UNA cosa: un'immagine. E' l'unico pezzo che non si puo'
   * descrivere a parole, perche' i suoi byte vanno sopra il 128 e il
   * trasporto e' testo — quindi vanno scritti come i CARATTERI che l'app
   * riconvertira' in quei byte. Oggi la usa solo il logo RestoHub in testa
   * (`RIGA_RESTOHUB`, dati in `logoTicket.ts`, solo byte sotto il 128).
   */
  grezzo?: string;
  /**
   * IL PREZZO A DESTRA, sulla stessa riga del testo (13/11/2026). Chi impagina
   * (`impagina`, in `escpos.ts`) la compone larga quanto la carta per QUELLA
   * taglia: testo a sinistra, importo in colonna a destra, e cede il testo,
   * mai l'importo.
   * ⚠️ Non si allinea a mano con gli spazi dentro `testo`: `impagina` va a
   * capo sulle parole e riduce gli spazi a uno. L'addizione stampata usciva
   * «1x Margherita 12,00 EUR», coi prezzi attaccati ai piatti e fuori colonna.
   */
  destra?: string;
}

export interface OrdineDaStampare {
  numero: string;
  ora: string;
  /** L'insegna, scritta grossa in testa. ⚠️ Non e' decorazione: in una cucina
   *  che prepara per due marchi (o per due punti) il primo sguardo deve dire
   *  DI CHI e' questo ordine, prima di dire che cosa contiene. Vuota = nessuna
   *  testa, e il ticket comincia dalla riga di servizio. */
  insegna?: string | null;
  cliente: string;
  telefono?: string | null;
  note?: string | null;
  piatti: { qty: number; nome: string; variante?: string | null; nota?: string | null }[];
  daIncassare?: boolean;
  /** QUANTO incassare (centesimi), stampato sotto «DA INCASSARE» (13/11/2026,
   *  Enzo). ⚠️ Senza la cifra il fattorino esce sapendo CHE deve farsi
   *  pagare ma non QUANTO, e al telefono col banco ci perde la consegna. */
  daIncassareCents?: number | null;
  /** Ordine GIA' PAGATO (contanti, carta, online, QR): in alto «PAGATO» col
   *  totale (Enzo, 15/12/2026). ⚠️ Prima un ticket pagato non diceva niente:
   *  il runner di Educazione Napoletana vedeva un sacchetto senza fascia nera
   *  e senza cifra, e doveva fidarsi che l'assenza volesse dire «pagato». */
  pagato?: boolean;
  /** Quando l'ordine esce da piu' stampanti. ⚠️ Senza questo, chi prepara
   *  legge un ticket che SEMBRA tutto l'ordine ed e' un terzo: peggio di
   *  nessun ticket, perche' non sa che manca qualcosa. */
  parte?: { n: number; su: number; altri: { nome: string; righe: number }[] } | null;
  /**
   * IL SERVIZIO: 'table' se il cliente e’ nel locale, 'pickup' se viene a
   * ritirare.
   *
   * ⚠️ ESISTE PERCHE’ «IN SALA» E «HA UN TAVOLO» NON SONO LA STESSA COSA.
   * Un bistrot senza numeri sui tavoli e uno snack al banco sono in sala e
   * non hanno nessun tavolo da stampare: col solo `tavolo` il ticket
   * ricadrebbe su quello da asporto e uscirebbe «RITIRO 20:14» — l’ora in
   * cui quella persona si e’ SEDUTA. Qualcuno aspetterebbe al banco un
   * cliente che e’ in sala.
   */
  servizio?: string | null;
  /**
   * IL TAVOLO, quando ce n’e’ uno. Assente = da asporto, oppure in sala senza
   * tavoli — e la differenza la dice `servizio`.
   *
   * ⚠️ E’ UN CAMPO A PARTE, non `ora` riempita col numero del tavolo. Il
   * ticket lo disegna il cliente nel suo `config/ticket.ts`: infilare «7»
   * dentro `ora` farebbe stampare «RITIRO 7» a chiunque abbia un disegno
   * proprio, e nessuno capirebbe da dove viene quel sette.
   */
  tavolo?: string | null;
  /**
   * Stampare il logo in testa? ⚠️ SPENTO di ripiego, e non per timidezza: il
   * logo deve stare nella FLASH DI OGNI STAMPANTE, caricato a mano con
   * l'utility del costruttore. Accenderlo per tutti vorrebbe dire mandare un
   * comando nuovo a sei ristoranti che non l'hanno chiesto, su stampanti in
   * servizio, per guadagnarci una riga vuota. L'accende il cliente che il
   * logo l'ha caricato davvero, nel suo `config/ticket.ts`.
   */
  logo?: boolean;
  /**
   * IL GIORNO DEL RITIRO, solo quando NON e' oggi («SAB 24/10»). Assente =
   * oggi, come tutti gli ordini prima della finestra dei giorni (Réglages →
   * Commandes → giorni seguenti).
   * ⚠️ Il ticket esce quando arriva l'ordine, non quando va preparato: un
   * ordine per sabato si stampa venerdi'. Senza il giorno, «RITIRO 19:30» su
   * quel foglio vuol dire stasera, e la cucina lo prepara stasera.
   */
  giorno?: string | null;
  /**
   * DOVE PORTARLA, quando e' una consegna (`servizio = 'delivery'`, #84): la
   * riga composta («Rue de la Loi 16/3, 1000 Bruxelles»). Assente = ritiro o
   * tavolo. ⚠️ In fondo al foglio, accanto a nome e telefono: e' il pezzo che
   * il fattorino strappa e si porta via.
   */
  indirizzo?: string | null;
  /** Lo stesso indirizzo in DUE righe intere: via e numero, CAP e comune
   *  (13/11/2026, Enzo). Il ticket le stampa una per riga invece di lasciare
   *  che la riga composta si spezzi dove capita. */
  indirizzoRighe?: [string, string] | null;
  /** Per il fattorino: piano, campanello, codice. */
  notaConsegna?: string | null;
  /**
   * IL CONTO APERTO (conto-aperto.md): il ticket e' di un INVIO del tavolo, non
   * di un ordine. `invio` = il suo numero («INVIO 2»: la cucina sa che e' un
   * seguito); i piatti sono gia' SOMMATI fra tutti quelli del tavolo, e
   * `perPersona` dice chi ha preso cosa, per chi porta i piatti.
   */
  invio?: number | null;
  perPersona?: { nome: string; piatti: string[] }[] | null;
}

/** Una riga di `orders` per quel poco che serve a stampare. Scritta qui e non
 *  presa dalla pagina Ordini: quel tipo vive dentro uno `<script>` e non si
 *  puo' importare, e copiarlo tutto vorrebbe dire tenerne allineati due. */
export interface RigaOrdine {
  id: string;
  status?: string | null;
  payment_method?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  /** #82 — 'table' quando il cliente e’ in sala. Assente = da asporto. */
  service?: string | null;
  /** Il nome del tavolo. ⚠️ Si stampa QUESTO e non si va a cercarlo in
   *  `restaurant_tables`: il ticket deve dire dov’era seduto il cliente quel
   *  giorno, non come si chiama quel tavolo adesso. */
  table_label?: string | null;
  /** #84 — l'indirizzo della consegna (jsonb). Assente = non e' una consegna. */
  delivery_address?: unknown;
  /** Il totale dell'ordine (centesimi), consegna compresa: la cifra di «DA INCASSARE». */
  total_cents?: number | null;
  items?: { id?: string; name?: string; base_name?: string; variant_label?: string; qty?: number; notes?: string }[];
}

/**
 * Dalla riga del database all'ordine da stampare. Pura: l'ora arriva gia'
 * formattata nel fuso del ristorante, perche' il fuso e' una domanda al
 * database e qui dentro non si fanno domande.
 *
 * ⚠️ IL NUMERO non esiste nel database: `orders` ha solo un id lungo. Si
 * prendono le PRIME quattro cifre (13/11/2026, Enzo): telefono, email e
 * Commandes mostrano le prime OTTO («3F2A9C1B»), e il ticket deve esserne
 * l'inizio («#3F2A») — chi legge il numero al banco lo ritrova a colpo
 * d'occhio. Fino al 13/11 erano le ultime quattro («#4F2A»): due numeri senza
 * niente in comune per lo stesso ordine. Il giorno che si vorra' «ordine 7»
 * servira' una colonna vera, scritta ovunque: due numeri diversi per lo stesso
 * ordine sono peggio di nessun numero.
 */
export function ordineDaRiga(o: RigaOrdine, ora: string): OrdineDaStampare {
  const items = Array.isArray(o.items) ? o.items : [];

  return {
    numero: String(o.id ?? "").replace(/-/g, "").slice(0, 4).toUpperCase(),
    ora,
    /* ⚠️ DUE CAMPI, non uno. Il primo dice SE il cliente e’ nel locale, il
       secondo QUALE tavolo — e il secondo manca in tutti i locali senza
       mappa della sala. Tenuti insieme servirebbe un valore finto (un «?»)
       per non far ricadere il ticket su quello da asporto; separati, l’assenza
       del tavolo e’ semplicemente l’assenza del tavolo, e chi disegna il
       ticket sa ancora che la persona e’ in sala. */
    servizio: servizioDi(o.service),
    tavolo: alTavolo(o.service) ? String(o.table_label ?? "").trim() || null : null,
    ...(() => {
      const ind = aConsegna(o.service) ? indirizzoDaRiga(o.delivery_address) : null;
      if (!ind) return {};
      const civico = ind.box ? `${ind.numero}/${ind.box}` : ind.numero;
      return {
        indirizzo: rigaIndirizzo(ind),
        indirizzoRighe: [`${ind.via} ${civico}`.trim(), `${ind.cap} ${ind.comune}`.trim()] as [string, string],
        notaConsegna: ind.note || null,
      };
    })(),
    cliente: String(o.customer_name ?? "").trim(),
    telefono: String(o.customer_phone ?? "").trim() || null,
    // La nota del cliente sta in una riga finta di `items`: la trova
    // `ordiniConti.ts`, come per la card della pagina Commandes.
    note: notaCliente(items),
    piatti: piattiVeri(items)
      .map((i) => ({
        qty: Math.max(1, Math.floor(Number(i.qty) || 1)),
        // `base_name` c'e' solo sugli ordini dal 10/09/2026; `name` c'e'
        // sempre, ma porta dentro anche il formato. Il piu' preciso vince.
        nome: String(i.base_name ?? i.name ?? "").trim(),
        variante: String(i.variant_label ?? "").trim() || null,
        nota: String(i.notes ?? "").trim() || null,
      })),
    // ⚠️ «Da incassare» e' una domanda sui SOLDI, non sullo stato: un ordine
    // preso al telefono e pagato al ritiro resta `pending` fino al banco, e
    // quella fascia nera e' l'unica cosa che impedisce di consegnare senza
    // farsi pagare.
    daIncassare: String(o.status ?? "") === "pending" && inCassa(o.payment_method),
    daIncassareCents: Number(o.total_cents) > 0 ? Number(o.total_cents) : null,
    pagato: String(o.status ?? "") === "paid" || String(o.status ?? "") === "done",
  };
}

/**
 * LA FIRMA IN TESTA: il LOGO RestoHub, la prima riga di ogni ticket, con una
 * linea sotto che la separa dal nome del locale (13/11/2026, Enzo).
 *
 * Fino al 13/11 era «RESTOhUB» in lettere: un'immagine sembrava non poter
 * passare dal trasporto, che e' testo. Il biglietto di prova ha detto di si',
 * a una condizione — solo byte sotto il 128 (`logoTicket.ts`).
 * ⚠️ E' LA LINEA a dire che sono due cose diverse — la firma sopra, di chi
 * e' l'ordine sotto.
 * Esportata perche' un cliente col disegno suo (`config/ticket.ts`) la
 * metta in testa con una riga, senza riscriverla.
 */
export const RIGA_RESTOHUB: RigaTicket = { testo: "", grezzo: LOGO_RESTOHUB, linea: true };

/**
 * DOVE VA QUESTO ORDINE — tre risposte, non due:
 *   · ha un tavolo       → «TAVOLO 7»
 *   · in sala, senza     → il NOME, che e' l'unica cosa che permette di
 *                          consegnare: il cameriere cerca Marc, o lo snack lo
 *                          chiama al banco;
 *   · da asporto         → l'ora di ritiro, come e' sempre stato.
 * `breve` va nella riga di servizio in cima («RITIRO 19:45» / «TAVOLO 7» /
 * «JULIE»), `grande` nella riga grossa in fondo («19:45» / «TAVOLO 7» /
 * «JULIE»).
 * ⚠️ Esportata per i disegni dei clienti: stampare «RITIRO» su un ordine in
 * sala e' il difetto peggiore che un ticket possa avere — il sacchetto
 * finisce sul banco e ci resta, mentre quattro persone aspettano ai tavoli —
 * e ogni disegno proprio lo rifarebbe, se dovesse ricordarselo da solo.
 */
export function doveVa(o: Pick<OrdineDaStampare, "tavolo" | "servizio" | "cliente" | "ora">): {
  breve: string; grande: string; inSala: boolean;
} {
  const inSala = alTavolo(o.servizio);
  const nome = String(o.cliente ?? "").trim().toUpperCase() || "IN SALA";
  if (o.tavolo) return { breve: `TAVOLO ${o.tavolo}`, grande: `TAVOLO ${o.tavolo}`, inSala: true };
  if (inSala) return { breve: nome, grande: nome, inSala: true };
  // ⚠️ «CONSEGNA», non «RITIRO»: e' il sacchetto che esce dalla porta, e chi
  // lo prepara deve saperlo dalla prima riga — non scoprirlo in fondo.
  if (aConsegna(o.servizio)) return { breve: `CONSEGNA ${o.ora}`, grande: o.ora, inSala: false };
  return { breve: `RITIRO ${o.ora}`, grande: o.ora, inSala: false };
}

/**
 * IL TICKET DI RIPIEGO del motore: quello che esce se il cliente non ha un
 * disegno suo. Ogni cliente puo' sostituirlo con il proprio file; questo deve
 * restare leggibile da solo, perche' e' quello che vedranno i primi giorni.
 */
export function ticketCucina(o: OrdineDaStampare): RigaTicket[] {
  const righe: RigaTicket[] = [];

  // ---- La testa: di chi e' questo ordine ----
  righe.push(RIGA_RESTOHUB);
  if (o.logo) righe.push({ testo: "", logo: true });
  if (o.insegna) {
    righe.push({ testo: o.insegna.toUpperCase(), taglia: "gigante", grassetto: true, centrato: true });
  }
  // ⚠️ L'ora e' scritta DUE volte, e non e' una svista. Sul ferma-comande i
  // ticket si vedono solo dalla prima riga: il resto lo copre quello davanti,
  // e per sapere quale va in forno adesso bisognerebbe sollevarli uno a uno.
  // Due caratteri qui costano niente; quella grossa, sotto, resta per chi il
  // ticket ce l'ha in mano.
  // ⚠️ `largo`, non `piccolo`. Era la riga piu' importante del ticket scritta
  // col carattere piu' piccolo che la stampante possiede (il Font B
  // condensato): sta in 64 colonne perche' e' stretto, non perche' serva.
  // Qui ci stanno 24 colonne e «#A1B2 · RITIRO 19:45» ne occupa 20.
  // Dove va: tavolo, nome o ora — vedi `doveVa`.
  const dove = doveVa(o);
  righe.push({
    // Conto aperto: «TAVOLO 7 · INVIO 2» — il numero dell'ordine non dice
    // niente, il numero dell'invio dice che e' un seguito.
    testo: o.invio ? `${dove.breve} · INVIO ${o.invio}` : `#${o.numero} · ${dove.breve}`,
    taglia: "largo", grassetto: true, centrato: true, linea: true,
  });

  // ⚠️ UN ALTRO GIORNO, in negativo e in grande: e' l'unica cosa che separa
  // questo foglio da un ordine di stasera (vedi `giorno`). Al tavolo non
  // succede: si mangia adesso.
  if (o.giorno && !dove.inSala) {
    righe.push({ testo: o.giorno, taglia: "gigante", grassetto: true, centrato: true, inverso: true });
  }

  // ⚠️ «DA INCASSARE» sta in ALTO, non in fondo. Chi prepara passa il
  // sacchetto a chi sta in cassa, e deve sapere prima di consegnarlo che quei
  // soldi non sono ancora entrati.
  if (o.daIncassare) {
    righe.push({ testo: "DA INCASSARE", taglia: "gigante", grassetto: true, centrato: true, inverso: true });
    // La cifra nella stessa fascia nera: e' la stessa informazione, e una
    // terza fascia altrove smetterebbe di essere un allarme.
    if (o.daIncassareCents) {
      righe.push({ testo: euroTicket(o.daIncassareCents), taglia: "gigante", grassetto: true, centrato: true, inverso: true });
    }
  } else if (o.pagato) {
    // ⚠️ PAGATO col totale (15/12/2026), allo stesso posto della fascia ma
    // NON in negativo: il nero resta l'allarme «fatti pagare». Qui si dice
    // solo che i soldi sono entrati, e quanti. `largo` = 24 colonne:
    // «PAGATO · 141,50 EUR» ne occupa 19.
    righe.push({
      testo: o.daIncassareCents ? `PAGATO · ${euroTicket(o.daIncassareCents)}` : "PAGATO",
      taglia: "largo", grassetto: true, centrato: true, linea: true,
    });
  }

  // ---- I piatti ----
  // ⚠️ Una riga vuota FRA un piatto e l'altro, non dopo ognuno: l'aria serve
  // a separare due piatti, e in fondo all'elenco non separa niente — allarga
  // il ticket e basta. A fine serata sono centimetri di carta.
  o.piatti.forEach((p, i) => {
    if (i) righe.push({ testo: "" });
    // ⚠️ `gigante`, e il nome lungo va a capo: e' il prezzo, ed e' quello
    // giusto. Con `grande` il piatto stava su una riga sola ma in lettere
    // strette e alte, che da due metri si leggono peggio di due righe larghe.
    // Chi prepara guarda il ticket in piedi, non seduto.
    righe.push({ testo: `${p.qty}x ${p.nome}`, taglia: "gigante", grassetto: true });
    if (p.variante) righe.push({ testo: `   ${p.variante}`, taglia: "largo" });
    // La nota del piatto e' il punto in cui si sbaglia un ordine: mai piccola.
    if (p.nota) righe.push({ testo: `   ${p.nota}`, taglia: "largo", grassetto: true });
  });
  righe.push({ testo: "", linea: true });

  // ⚠️ Prima del cliente, perche' riguarda la PREPARAZIONE: «questo non e'
  // tutto l'ordine». In fondo al foglio nessuno la leggerebbe.
  if (o.parte && o.parte.su > 1) {
    const altri = o.parte.altri.map((a) => `${a.righe}x ${a.nome}`).join(", ");
    righe.push({
      testo: altri ? `${o.parte.n}/${o.parte.su} — anche: ${altri}` : `${o.parte.n}/${o.parte.su}`,
      taglia: "normale",
      grassetto: true,
      linea: true,
    });
  }

  // ---- Conto aperto: chi ha preso cosa, per chi porta i piatti ----
  if (o.perPersona && o.perPersona.length > 0) {
    for (const p of o.perPersona) {
      righe.push({ testo: `${p.nome.toUpperCase()}: ${p.piatti.join(", ")}`, taglia: "normale", grassetto: true });
    }
    righe.push({ testo: "", linea: true });
  }

  // ---- L'ora (o il tavolo), e per chi e' ----
  /* ⚠️ La riga grossa in fondo e’ quella che si legge col ticket in mano,
     appoggiando il sacchetto o portando il piatto: dice DOVE va. Da asporto
     l’ora, col tavolo il tavolo, in sala senza tavoli il nome. */
  righe.push({ testo: dove.grande, taglia: "gigante", grassetto: true, centrato: true, linea: true });
  /* ⚠️ IL BLOCCO CLIENTE e' in `grande` (doppia ALTEZZA, 48 colonne), non in
     `largo` (13/11/2026, Enzo). In `largo` le righe sono di 24 colonne e
     l'indirizzo si spezzava dove capitava («Avenue des Cerisiers / 120/3,
     1200 / Woluwe-…»), con i rientri: si leggeva male proprio la parte che
     il fattorino si porta via. In `grande` nome, telefono, via e comune
     stanno interi, una cosa per riga. */
  // ⚠️ Un invio del conto non ha UN cliente: i nomi sono in `perPersona`.
  if (o.cliente) righe.push({ testo: o.cliente, taglia: "grande", grassetto: true });
  // La linea separa chi e' da dove va, quando c'e' un indirizzo.
  if (o.telefono) righe.push({ testo: o.telefono, taglia: "grande", linea: !!o.indirizzo });
  else if (o.indirizzo && o.cliente) righe[righe.length - 1].linea = true;
  // L'indirizzo sotto il telefono: via e numero, poi CAP e comune.
  const vie = o.indirizzoRighe ?? (o.indirizzo ? [o.indirizzo] : []);
  for (const v of vie) if (v) righe.push({ testo: v, taglia: "grande", grassetto: true });
  if (o.indirizzo && o.notaConsegna) righe.push({ testo: o.notaConsegna, taglia: "normale" });
  if (o.note) righe.push({ testo: o.note, taglia: "grande", grassetto: true });
  return righe;
}

/* ==========================================================================
   IL CONTO APERTO: un ticket per invio, e l'addizione
   ========================================================================== */

/**
 * I piatti di un invio SOMMATI: quattro amici che prendono il tiramisu' sono
 * «4x Tiramisu'», non quattro righe. La cucina deve sapere quanti farne, non
 * chi li mangia (per quello c'e' `perPersona`).
 * ⚠️ Si sommano solo i piatti UGUALI in tutto: nome, formato e nota. «Senza
 * cipolla» non si fonde con quello normale, o la cipolla torna nel piatto.
 */
export function sommaPiatti<T extends { qty: number; nome: string; variante?: string | null; nota?: string | null }>(piatti: T[]): T[] {
  const out: T[] = [];
  for (const p of piatti) {
    const uguale = out.find((q) => q.nome === p.nome && (q.variante ?? null) === (p.variante ?? null) && (q.nota ?? null) === (p.nota ?? null));
    if (uguale) uguale.qty += p.qty;
    else out.push({ ...p });
  }
  return out;
}

/** «2x Tiramisu'» per la riga di una persona (formato fra parentesi). */
export function piattoBreve(p: { qty: number; nome: string; variante?: string | null }): string {
  return `${p.qty}x ${p.nome}${p.variante ? ` (${p.variante})` : ""}`;
}

/** I tavoli di un invio, uniti: «01+02» quando gli amici erano su due tavoli
 *  uniti. Senza doppioni, nell'ordine in cui compaiono. */
export function tavoliInsieme(etichette: (string | null | undefined)[]): string {
  const visti: string[] = [];
  for (const e of etichette) {
    const t = String(e ?? "").trim();
    if (t && !visti.includes(t)) visti.push(t);
  }
  return visti.join("+");
}

/** Le parole dell'addizione stampata, che va in mano al CLIENTE: nella lingua
 *  pubblica del locale, non nell'italiano dei ticket di cucina. */
export const TESTI_ADDIZIONE: Record<string, { titolo: string; tavolo: string; totale: string; grazie: string; offerto: string; suppl: string; pagato: string; resto: string }> = {
  fr: { titolo: "ADDITION", tavolo: "Table", totale: "TOTAL", grazie: "Merci et à bientôt !", offerto: "offert", suppl: "suppl.", pagato: "Déjà payé", resto: "RESTE À PAYER" },
  en: { titolo: "BILL", tavolo: "Table", totale: "TOTAL", grazie: "Thank you, see you soon!", offerto: "on the house", suppl: "extra", pagato: "Already paid", resto: "LEFT TO PAY" },
  it: { titolo: "CONTO", tavolo: "Tavolo", totale: "TOTALE", grazie: "Grazie e a presto!", offerto: "offerto", suppl: "suppl.", pagato: "Già pagato", resto: "DA PAGARE" },
  nl: { titolo: "REKENING", tavolo: "Tafel", totale: "TOTAAL", grazie: "Bedankt en tot ziens!", offerto: "aangeboden", suppl: "suppl.", pagato: "Al betaald", resto: "NOG TE BETALEN" },
  es: { titolo: "CUENTA", tavolo: "Mesa", totale: "TOTAL", grazie: "¡Gracias y hasta pronto!", offerto: "invitación", suppl: "supl.", pagato: "Ya pagado", resto: "PENDIENTE" },
};

/**
 * LE RIGHE DI UN PIATTO NELL'ADDIZIONE (12/11/2026, Enzo). Il supplemento
 * del palmare (+1 € … +5 €, `extra_cents`) e' gia' DENTRO `price_cents`: sul
 * conto stampato pero' non va sommato al piatto, va sotto, sulla sua riga:
 *
 *     1x Margherita                    12,00 EUR
 *        suppl.                         2,00 EUR
 *
 * cosi' il cliente vede il prezzo della carta e quello che si e' aggiunto.
 * Con piu' porzioni tutte e due le righe sono moltiplicate per la quantita'.
 * Senza supplemento (o con un valore illeggibile) resta una riga sola, come
 * prima. ⚠️ Il totale non cambia: la somma delle due righe e' il prezzo di
 * sempre.
 */
export function righeAddizione(
  p: { qty: number; nome: string; variante?: string | null; price_cents: number; extra_cents?: unknown; offerto?: unknown; listino_cents?: unknown },
  lang: string,
): { testo: string; cents: number }[] {
  const qty = Math.max(1, Math.floor(Number(p.qty) || 1));
  /* OFFERTO (30/11/2026): il prezzo della carta, e sotto «offert» che lo
     toglie. Il cliente vede cosa gli e' stato regalato; il totale non cambia. */
  if (p.offerto === true) {
    const listino = Math.max(0, Math.round(Number(p.listino_cents) || 0));
    const tx = TESTI_ADDIZIONE[lang] ?? TESTI_ADDIZIONE.fr;
    const testo = piattoBreve({ qty, nome: p.nome, variante: p.variante });
    if (!listino) return [{ testo: `${testo} (${tx.offerto})`, cents: 0 }];
    return [
      { testo, cents: listino * qty },
      { testo: `   ${tx.offerto}`, cents: -listino * qty },
    ];
  }
  const prezzo = Number(p.price_cents) || 0;
  const extra = Math.max(0, Math.min(prezzo, Math.round(Number(p.extra_cents) || 0)));
  const testo = piattoBreve({ qty, nome: p.nome, variante: p.variante });
  if (!extra) return [{ testo, cents: prezzo * qty }];
  const tx = TESTI_ADDIZIONE[lang] ?? TESTI_ADDIZIONE.fr;
  return [
    { testo, cents: (prezzo - extra) * qty },
    { testo: `   ${tx.suppl}`, cents: extra * qty },
  ];
}

export interface AddizioneDaStampare {
  insegna?: string | null;
  tavolo: string;
  quando: string;
  persone: { nome: string; righe: { testo: string; cents: number }[]; totale: number }[];
  totale: number;
  lang: string;
  /**
   * Quello che e' gia' stato pagato (13/11/2026): online dal telefono, per
   * persona. Sotto il totale, e poi «RESTE À PAYER». ⚠️ Senza, il foglio
   * diceva 90,50 € al tavolo dove Sara aveva gia' pagato 22,50 €: il cliente
   * legge una cifra che non deve piu', e il cameriere la incassa.
   * L'importo senza la mancia: la mancia non e' una parte del conto.
   */
  pagati?: { nome: string; cents: number }[];
}

function euroTicket(c: number): string {
  return (c / 100).toFixed(2).replace(".", ",") + " EUR";
}

/** Una riga «nome ........ prezzo»: il prezzo va in `destra`, e la riga la
 *  compone `impagina` (vedi `RigaTicket.destra`). */
function rigaPrezzo(sinistra: string, cents: number, grassetto = false): RigaTicket {
  return { testo: sinistra, destra: euroTicket(cents), taglia: "normale", ...(grassetto ? { grassetto: true } : {}) };
}

/** L'ADDIZIONE stampata («Imprimer l'addition»): per persona, coi prezzi, e il
 *  totale. ⚠️ Non e' una fattura ne' uno scontrino fiscale: e' il conto da
 *  portare al tavolo. */
export function ticketAddizione(a: AddizioneDaStampare): RigaTicket[] {
  const tx = TESTI_ADDIZIONE[a.lang] ?? TESTI_ADDIZIONE.fr;
  // Il logo in testa come su ogni ticket (13/11/2026).
  const righe: RigaTicket[] = [RIGA_RESTOHUB];
  if (a.insegna) righe.push({ testo: a.insegna.toUpperCase(), taglia: "gigante", grassetto: true, centrato: true });
  righe.push({ testo: `${tx.titolo} · ${tx.tavolo} ${a.tavolo}`, taglia: "largo", grassetto: true, centrato: true });
  righe.push({ testo: a.quando, taglia: "normale", centrato: true, linea: true });
  for (const p of a.persone) {
    // Senza nome (la sessione del cameriere): solo i piatti, il totale e' sotto.
    if (!p.nome) {
      for (const r of p.righe) righe.push(rigaPrezzo(r.testo, r.cents));
      continue;
    }
    righe.push({ testo: p.nome.toUpperCase(), taglia: "normale", grassetto: true });
    for (const r of p.righe) righe.push(rigaPrezzo(`  ${r.testo}`, r.cents));
    righe.push(rigaPrezzo("", p.totale, true));
    righe.push({ testo: "" });
  }
  righe.push({ testo: "", linea: true });
  righe.push({ testo: `${tx.totale}  ${euroTicket(a.totale)}`, taglia: "largo", grassetto: true, centrato: true, linea: true });
  const pagati = (a.pagati ?? []).filter((p) => p.cents > 0);
  if (pagati.length) {
    righe.push({ testo: tx.pagato, taglia: "normale", grassetto: true });
    for (const p of pagati) righe.push(rigaPrezzo(`  ${p.nome || "-"}`, p.cents));
    const resto = Math.max(0, a.totale - pagati.reduce((t, p) => t + p.cents, 0));
    // In `largo` come il totale: e' la cifra da chiedere, la piu' importante del foglio.
    righe.push({ testo: "", linea: false });
    righe.push({ testo: tx.resto, destra: euroTicket(resto), taglia: "largo", grassetto: true, linea: true });
  }
  righe.push({ testo: tx.grazie, taglia: "normale", centrato: true });
  return righe;
}
