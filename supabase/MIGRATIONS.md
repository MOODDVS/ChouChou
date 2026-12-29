# Migrazioni Supabase — ordine di esecuzione

Tutte idempotenti (`create table if not exists`, `add column if not exists`,
`on conflict do nothing`): rilanciarle non fa danni. SQL Editor di Supabase.

⚠️ **«Idempotente» deve valere anche per i dati, non solo per lo schema.** Una
CREATE che non fa niente la seconda volta e' facile; un UPDATE di seed che
rigira riscrive scelte che il ristoratore ha fatto mesi dopo, e nessuno va a
ricontrollare le sezioni del menu dopo aver lanciato uno script. Il 05/10/2026
`005_menu_categories_kind.sql` rimetteva «bevanda» a una sezione spostata a
«cibo». Da allora **ogni UPDATE di una migrazione dice come si accorge di
essere il secondo giro** — `where <colonna> is null`, `not exists (...)` o
`is distinct from` — e `tests/migrazioni.test.mjs` lo pretende.

## Il nome del file porta il numero: `078_admin_notes_done_at.sql`

Il numero di una migrazione viveva solo in questa tabella, cioè **fuori dal
file**. Finché le due cose non si toccano sembra a posto; il guaio è il momento
in cui qualcuno dice «lancia la #78» e chi deve lanciarla ha davanti una
cartella di nomi senza numeri: si apre questo file, si cerca, e nel frattempo
si sbaglia riga — e una migrazione lanciata al posto di un'altra non si disfa.

Tre cifre e non una: `78_` e `9_` messi in fila da un `ls` danno 1, 10, 11, 2…
cioè l'ordine sbagliato proprio nel momento in cui lo si guarda per sapere
l'ordine.

Il numero è scritto **anche in testa al file** (`-- #78 — …`): il nome resta
nella cartella, la prima riga viaggia col testo quando lo si incolla
nell'editor SQL di Supabase, dove il nome del file non esiste più.
`tests/migrazioni.test.mjs` pretende tutti e due, e che dicano lo stesso
numero di questa tabella.

## Cliente nuovo, o dubbio su cosa è stato lanciato → `TUTTO.sql`

`supabase/TUTTO.sql` è **tutte le migrazioni in un file solo**, nell'ordine di
questa tabella: si incolla nell'SQL Editor e si esegue. Vale sia per un
Supabase appena creato, sia per «non ricordo se avevo lanciato la #57» —
essendo idempotenti, quelle già applicate non fanno niente.

⚠️ **È generato, non si modifica a mano.** Quando aggiungi una migrazione:
crea il `.sql`, aggiungi la riga qui sotto, poi `node scripts/genera-tutto.mjs`.
`tests/migrazioni.test.mjs` lo ricalcola e lo confronta, quindi se te ne
dimentichi il test diventa rosso — prima che un cliente nuovo si prenda uno
schema a metà, che è un guasto che si manifesta settimane dopo.
NB: se l'insert su `storage.buckets` è bloccato dal SQL Editor, crea i bucket
dalla dashboard (Storage → New bucket, **Public** ON): `popups`, `menu`, `documents`.

| # | File | Cosa crea |
|---|---|---|
| 1 | `001_schema.sql` | Base: `menu_items`, `settings`, `orders` + GRANT |
| 2 | `002_app_config.sql` | Store chiave/valore `app_config` (orari cucina, link, Général, réservations…) |
| 3 | `003_special_days.sql` | Giorni speciali (chiusure/aperture eccezionali) |
| 4 | `004_menu_categories.sql` | Sezioni del menu |
| 5 | `005_menu_categories_kind.sql` | Tipo sezione: food / drink |
| 6 | `006_menu_discount.sql` | Sconti per piatto (`discount_*`) |
| 7 | `007_menu_flags.sql` | Badge: bestseller / vegan / spicy |
| 8 | `008_menu_suggestion.sql` | Badge Suggestion |
| 9 | `009_menu_image.sql` | Foto piatti (`image_url`) + bucket `menu` |
| 10 | `010_admin_notes.sql` | Note della dashboard admin |
| 11 | `011_order_status_done.sql` | Stato ordine `done` |
| 12 | `012_clients.sql` | Rubrica clienti |
| 13 | `013_clients_hidden.sql` | Flag `hidden` sui clienti |
| 14 | `014_coupons.sql` | Codici promo + colonne coupon su `orders` |
| 15 | `015_popups.sql` | Pop-up marketing (bilingue) + bucket `popups` |
| 16 | `016_newsletter.sql` | Storico invii + disiscritti |
| 17 | `017_newsletter_credits.sql` | Crediti newsletter acquistati (Stripe MOODD) |
| 18 | `018_team.sql` | Rubrica Team (contatti, foto, predisposizione accessi) |
| 19 | `019_documents.sql` | Bucket `documents` (PDF, admin → Assets) |
| 20 | `020_reservations.sql` | Prenotazioni V1 (widget proprio, conferma automatica, cancel_token) |
| 21 | `021_reservations_source.sql` | Colonna `source` (web / walkin / phone / google) |
| 22 | `022_service_closures.sql` | Chiusure di servizio per giorno (Complet / Fermeture exceptionnelle) |
| 23 | `023_zone_closures.sql` | Chiusure di section per giorno (Terrasse fermée, ecc.) |
| 24 | `024_reservations_review.sql` | Email di recensione: id Resend per poterla annullare |
| 25 | `025_reservations_options.sql` | Opzioni `birthday` + `special_event` (Anniversaire / Événement spécial) |
| 26 | `026_reservations_seated.sql` | `seated_at`: arrivo reale al tavolo (timer En cours) |
| 27 | `027_reservations_table_time.sql` | `table_minutes`: durata reale del tavolo (Fini manuale = tempo reale; auto-Fini = durée+15; no-show = azzerata) |
| 28 | `028_reservations_spent.sql` | `spent_cents`: addition inserita dallo staff a fine tavolo (modale dettagli) |
| 29 | `029_orders_source.sql` | `source` su orders: 'web' (sito) / 'manual' (ordine creato dallo staff con link di pagamento) |
| 30 | `030_orders_cancel_token.sql` | `cancel_token` su orders: link « Annuler ma commande » nell'email di pagamento |
| 31 | `031_clients_photo.sql` | `photo_url` su clients: foto del cliente (modale di modifica) |
| 32 | `032_clients_block.sql` | `blocked` su clients: blocco delle prenotazioni dal widget (ordini sempre permessi) |
| 33 | `033_special_days_services.sql` | `services` su special_days: switch dei servizi attivi nei giorni speciali "ouvert" |
| 34 | `034_admin_notes_tags.sql` | `tags` su admin_notes: etichette Important / Récurrent / Fournisseur sulle note |
| 35 | `035_brand_bucket.sql` | Bucket Storage `brand`: loghi (normale/negativo/1 colore) + favicon da Réglages → Général |
| 36 | `036_restaurant_tables.sql` | Plan de salle: tavoli per section (nome, posti, forma, posizione) disegnati nei Réglages |
| 37 | `037_reservations_tables.sql` | `tables` su reservations: tavoli assegnati automaticamente (plan de salle fase 2) |
| 38 | `038_lunch_menus.sql` | Formules Lunch: portate, intervallo date, piatti dal menu, combinazioni con prezzo |
| 39 | `039_newsletter_schedule.sql` | Newsletter programmate/ricorrenti: contenuto, segmento, una-tantum o weekly/monthly |
| 40 | `040_admin_docs_meta.sql` | Metadati documents admin: email riferimento, scadenza e preavviso dei contratti |
| 41 | `041_orders_refund.sql` | Rimborsi Stripe su orders: totale rimborsato, data, id ultimo refund |
| 42 | `042_reservations_client_action.sql` | `client_action_at` su reservations: annullo/modifica dal cliente (toast live admin) |
| 43 | `043_reservations_recontact.sql` | Flag `recontact` su reservations: "à recontacter" alla chiusura d'une section |
| 44 | `044_push_subscriptions.sql` | Iscrizioni push PWA admin (endpoint + chiavi p256dh/auth) |
| 45 | `045_gift_cards.sql` | Buoni regalo: valore prepagato con saldo scalabile (uso online + riscatto manuale in sala) + registro riscatti + colonne `gift_card_*` su orders |
| 46 | `046_gift_card_orders.sql` | Acquisto di buoni FISICI dal ristoratore presso MOODD (pagamento su Stripe MOODD, come i crediti newsletter) |
| 47 | `047_traffic.sql` | Analytics interno cookieless: tabella `page_views` (provenance des visites) + RPC `traffic_sources` (agrégation par source) |
| 48 | `048_reservation_reminder.sql` | `reminder_sent_at` su reservations: rappel client ~3h avant (jour futur uniquement, anti-doublon) |
| 49 | `049_orders_manual_payment.sql` | orders: toglie il check lang fr/en (ora fr/en/it/nl/es come reservations) + colonna `payment_method` (cash/card/link) per ordini pagati di persona in cassa |
| 50 | `050_orders_modifica_diff.sql` | orders: `supplement_due_cents`/`supplement_paid_at`/`refund_due_cents` per la differenza d'importo dopo una modifica (link supplemento se aumenta, bottone rimborso se diminuisce) |
| 51 | `051_lunch_hide_by_course.sql` | `hide_by_course` (jsonb) su lunch_menus: nascondi i piatti del lunch dal menu pubblico PER PORTATA (estende hide_items; fallback automatico se manca). I menù fissi usano il flag `hide` dentro il JSON `courses` (no migrazione). |
| 52 | `052_agenda_events.sql` | Tabella `agenda_events` (eventi/agenda): titolo, testo, immagine + galleria jsonb, data singola o intervallo, link jsonb, rsvp, active (pubblicato/bozza). Bucket immagini = `popups`. |
| 53 | `053_agenda_events_i18n.sql` | `title_i18n`/`body_i18n`/`body_long_i18n` (jsonb) + `rsvp_max` (int) su agenda_events: testi evento nelle lingue pubbliche + descrizione lunga rich-text + tetto iscrizioni. |
| 54 | `054_clients_lang.sql` | `lang` (text) su clients: lingua del cliente salvata (unica fonte, non più derivata dalle prenotazioni). Catturata dal widget web se assente, o impostata a mano nel modale. |
| 55 | `055_menu_sold_out.sql` | `sold_out` (bool) su menu_items: piatto segnalato «Esaurito» (resta in carta ma non disponibile). Distinto da available (visibile) e orderable (ordinabile). |
| 56 | `056_menu_i18n.sql` | `name_i18n`/`desc_i18n` (jsonb) su menu_items: nome e descrizione del piatto nelle lingue pubbliche. `name` resta il nome canonico (ordini/cucina) = lingua predefinita. |
| 57 | `057_menu_subcategories.sql` | `parent_id` (uuid, FK self) + `depth` (int) su menu_categories: sotto-categorie fino a 3 livelli (gerarchia sulle sezioni; nomi ancora unici → link piatti per nome invariato). + indice parent. |
| 58 | `058_menu_categories_i18n.sql` | `name_i18n` (jsonb) su menu_categories: nome della sezione/categoria nelle lingue pubbliche (titoli tradotti nel menu pubblico). |
| 59 | `059_lunch_i18n.sql` | `name_i18n` (jsonb) su lunch_menus: nome del menu lunch nelle lingue pubbliche. |
| 60 | `060_lunch_hide_items.sql` | `hide_items` (bool) su lunch_menus: flag GLOBALE per nascondere i piatti del lunch dal menu pubblico. Poi esteso per-portata dalla #51 (`hide_by_course`, con fallback a questo flag). |
| 61 | `061_set_menus.sql` | Tabella `set_menus` (menù fissi / prix fixe): name + name_i18n/desc_i18n, immagine, `courses` jsonb (portate con lista piatti), prezzo, supplemento vini, date_from/to, active, hide_items, is_draft. RLS + grant service_role. |
| 62 | `062_set_menus_draft.sql` | `is_draft` (bool) su set_menus: incrementale per i DB dove la tabella esisteva prima che la #61 includesse la colonna nel create (idempotente). |
| 63 | `063_set_menus_grant.sql` | RLS + GRANT (select/insert/update/delete a service_role) su set_menus: incrementale per i DB dove la tabella esisteva prima dei grant nel create (idempotente). |
| 64 | `064_menu_seasonal.sql` | `is_seasonal` (bool) su menu_items: badge «stagionale» sul piatto. |
| 65 | `065_popups_i18n.sql` | `title_i18n`/`body_i18n`/`btn1_label_i18n`/`btn2_label_i18n` (jsonb) su popups + backfill dei campi fr/en esistenti: contenuto del pop-up nelle lingue pubbliche. |
| 66 | `066_popups_position.sql` | `position` (text, default 'center') su popups: posizione del pop-up (center/bottom-left/bottom-center/bottom-right). |
| 67 | `067_google_reviews.sql` | Tabella `google_reviews` (sync recensioni Google Business Profile API v4): review_id, resource name, autore/foto/rating/commento, create/update_time, `reply_comment`/`reply_time` (risposta ristorante), synced_at + indice per data. NB: distinta da `/api/reviews` (cache Places API del sito pubblico). |
| 68 | `068_print_orders.sql` | Tabella `print_orders` (ordini di prodotti stampati acquistati dal ristoratore presso MOODD, pagati sullo Stripe MOODD): product_slug/label + qty + amount_cents + meta (snapshot), stripe_session_id UNIQUE (idempotenza), status pending/paid/cancelled, buyer_email, paid_at/shipped_at + indice per status. |
| 69 | `069_reservations_extra_minutes.sql` | `extra_minutes` (int, default 0) su reservations: minuti di estensione del tavolo (+15/+30/+45 dal modale). Finestra tavolo = heure + durée + extra_minutes; usata da fase/timer, auto-Fini, disponibilità pubblica e piano sala. |
| 70 | `070_gift_cards_langs.sql` | `sender_lang` + `recipient_lang` (text) su gift_cards: lingua dell'email all'offrant e lingua dell'email al destinataire + del PDF. NULL = lingua predefinita del sito pubblico. Il PDF (on-demand) legge `recipient_lang`. Idempotente. |
| 71 | `071_menu_variants.sql` | `variants` (jsonb, default `[]`) su menu_items: formati/varianti di un piatto con prezzo proprio (pizza 30/40 cm, calice/bottiglia, porzione). Array di `{ key, label_i18n, price_cents, orderable, sold_out }`. Vuoto = comportamento invariato (prezzo unico); pieno = `price_cents` diventa «a partire da» e il prezzo incassato è quello della variante, risolto lato server. Vincolo: deve essere un array. Idempotente. |
| 72 | `072_admin_docs_lang.sql` | `lang` (text) su admin_docs_meta: lingua della LETTERA DI DISDETTA di un contratto. Non segue `admin_lang` perché l'email va al FORNITORE, non al ristoratore: si sceglie per documento in Réglages → Documents. NULL = lingua dell'admin (comportamento storico). L'API ripiega da sola se la colonna manca. Idempotente. |
| 73 | `073_locations.sql` | **Multi-sede, passo 1 (solo schema, nessun effetto visibile).** Tabella `locations` (nome, slug, foto, fuso, ordine, attiva — **solo l'identità della sede**) + colonna `location_id uuid null references locations(id) on delete restrict` su 28 tabelle, con indice. **NULL = «vale per tutte le sedi»**: le righe esistenti restano a NULL, quindi per un cliente a sede unica non cambia niente. Nessuna chiave primaria toccata — `app_config` e `settings` hanno una chiave naturale e restano il livello del MARCHIO, sovrascritto per sede da due tabelle nuove, `location_config` e `location_settings` (riga assente = vale quella del marchio). Terza tabella `location_secrets`, **separata di proposito** dalla chiave/valore generica: ci vanno `stripe_secret_key` e `stripe_webhook_secret` (tre società = tre conti), e la lettura generica della configurazione non le vede mai. Assente = si ripiega sull'ambiente, cioè il comportamento di oggi. I vincoli `unique (date, service_key)` e `unique (date, zone)` diventano per sede con `NULLS NOT DISTINCT` (PG 15+, ripiego su `coalesce()` sotto), altrimenti i clienti a sede unica perderebbero in silenzio la protezione dal doppione. **Sezione 8 (aggiunta il 13/09):** indirizzo, CAP, città, telefono, email, ragione sociale, IVA e scheda Google escono da `locations` e finiscono in `location_config` con le chiavi che Réglages → Général usa già (`company_street`, `company_zip`, `public_phone`… vedi il file). Motivo: la scheda Sedi sta in `/admin/super`, dove il ristoratore non entra, e quei dati sono suoi — li scrive lui da Général sulla sede scelta in alto. Il travaso avviene prima del `drop column`, quindi quello che era già stato scritto non si perde, e le stringhe vuote non diventano sovrascritture. **Chi ha già lanciato la #73 la rilancia** e si prende solo la sezione 8. Idempotente. |
| 74 | `074_reservations_source_canali.sql` | Allarga il `check` di `reservations.source` a **`instagram`** e **`qr`**, oltre a `web`/`walkin`/`phone`/`google`. Serve al `?ref=` dei link esterni (scheda Google Business, bio Instagram, QR sui tavoli). Il vincolo si rifà (drop + add): PostgreSQL non sa modificarlo sul posto. **Finché non si lancia, `?ref=instagram` farebbe fallire l'insert** — prenotazione persa, non statistica sbagliata; per questo il codice ripiega su `web` e `tests/sorgente.test.mjs` confronta l'elenco del codice con questo `check`. `qr` resta un valore distinto anche se nell'admin mostra l'icona del sito: stessa esperienza per chi guarda la lista, due canali diversi per chi decide dove spendere. Idempotente. |
| 75 | `075_orders_onsite_payment.sql` | Allarga il `check` di `orders.payment_method` a **`onsite`** (ordine fatto online e pagato al ritiro), oltre a `cash`/`card`/`link`. **Finche' non si lancia, un locale col pagamento in cassa acceso NON crea nessun ordine**: il checkout risponde «Impossibile creare l'ordine», il carrello si svuota e in cucina non arriva niente. Stesso guasto della #74 sulle prenotazioni — il codice impara un valore nuovo e il vincolo resta indietro — percio' da oggi `tests/ordini.test.mjs` confronta i valori scritti dal codice con questo `check`. Il vincolo si rifa' (drop + add): PostgreSQL non lo sa modificare sul posto. Idempotente. |
| 76 | `076_print_tickets.sql` | **La coda dei ticket di cucina.** Tabella `print_tickets` (ordine, sede, tipo, origine, stato, token, job, tentativi). Il ticket esce da una stampante che sta in cucina, dall'altra parte di internet: quando l'ordine viene pagato quella stampante puo' essere spenta o senza carta, e senza una riga che aspetta il ticket e' perso **in silenzio** — nessun errore, in cucina non arriva niente, l'ordine si scopre quando il cliente si presenta. Con la coda la riga resta `queued` e riparte da sola. Lo stato diventa `printed` solo quando il servizio di stampa lo conferma, non quando noi abbiamo spedito: e' l'unico modo di distinguere «stampato» da «mai uscito». **Indice unico su (order_id, kind) solo per le righe `auto`**: lo stesso ordine puo' essere visto piu' volte (webhook ripetuto, modifica) e due comande uguali in cucina sono due pizze; le ristampe a mano sono righe `manual` e restano illimitate. `location_id` NULL = sede unica. Idempotente. |
| 77 | `077_print_tickets_dest.sql` | Un ticket per STAMPANTE: colonna `dest` e indice unico `(order_id, kind, dest)`. L'indice della #76 vietava il secondo e il terzo ticket dello stesso ordine, cioe' proprio le bibite al bar. |
| 78 | `078_admin_notes_done_at.sql` | `done_at` (timestamptz) su admin_notes: QUANDO una nota e' stata spuntata. `done` sa solo *se* e' fatta, quindi «quante ne abbiamo chiuse questa settimana» non e' una domanda difficile — e' impossibile, e lo resta per sempre anche sul passato. Le note gia' fatte restano a NULL: «non si sa» e «fatta il 3 marzo» sono due cose diverse, e riempirle con `created_at` avrebbe inventato una data, cioe' una statistica sbagliata che sembra vera. Si azzera alla riapertura. L'API ripiega da sola se la colonna manca. Idempotente. |
| 79 | `079_admin_notes_done_by.sql` | `done_by` (text) su admin_notes: CHI ha spuntato una nota. `author` dice chi l'ha *scritta*, ed e' un'altra domanda: in una lavagnetta di squadra chi scrive «chiamare il fornitore» e chi lo chiama non sono la stessa persona quasi mai, e contare gli autori chiamandolo «chi fa le cose» sarebbe una classifica plausibile e sbagliata. Si riempie da adesso (le note gia' spuntate restano NULL: chi le ha chiuse non e' scritto da nessuna parte). Si azzera alla riapertura, come la #78. Il NOME e non l'id, cosi' la riga resta leggibile dopo che la persona ha lasciato il locale. L'API ripiega da sola se la colonna manca. Idempotente. |
| 80 | `080_admin_notes_scadenza.sql` | `due_at` (timestamptz) e `repeat` (jsonb) su admin_notes: quando va fatta una nota e ogni quanto torna. `repeat` ha quattro forme — giorno / settimana / mese / anno — descritte in testa al file e provate da `tests/ricorrenza.test.mjs`. Nessun `check` in SQL: la forma la fa rispettare l'API, che e' l'unica a scriverla, se no ogni regola nuova sarebbe una migrazione. Indice su `due_at` per le sole note da fare. Una nota ricorrente, quando la si spunta, NON diventa fatta: il server le sposta avanti la scadenza e la lascia fra quelle da fare. L'API ripiega da sola se le colonne mancano. Idempotente. |
| 81 | `081_admin_notes_assegnata.sql` | `assigned_to` (uuid, la persona in `team`) e `assigned_name` (text, il suo nome al momento) su admin_notes. Due colonne per una cosa sola, e ci vogliono entrambe: l'id serve a sapere a chi riscrivere quando una nota ricorrente torna, il nome a leggere la nota fra sei mesi quando quella persona non lavora piu' qui. Nessuna foreign key: cancellando una persona dalla rubrica un vincolo costringerebbe a scegliere fra rifiutare la cancellazione e cancellare le note. Chi e' assegnabile lo decide `src/lib/admin/teamRegole.ts` — `team` e' una rubrica e contiene anche fornitori e consulenti. L'API ripiega da sola se le colonne mancano. Idempotente. |
| 82 | `082_orders_service_tavolo.sql` | `service` ('pickup' | 'table'), `table_id`, `table_label` e `reservation_id` su orders: ordinare dal tavolo. `service` esiste perche' un ordine al tavolo non ha un'ora di ritiro, e `pickup_time` la legge mezzo motore — compreso il semaforo dei ritardatari, che diventa rosso un quarto d'ora dopo l'ora di ritiro e farebbe sembrare in ritardo ogni tavolo mentre la gente mangia. Due colonne per il tavolo come per le note assegnate (#81): l'id collega, il nome si legge fra sei mesi quando quel tavolo e' stato rinominato o tolto. Nessuna foreign key su `table_id` (un vincolo costringerebbe a scegliere fra rifiutare la rimozione di un tavolo e cancellarne gli ordini); `reservation_id` ce l'ha con `on delete set null`, perche' l'incasso resta anche se la prenotazione sparisce. Il `check` si aggiunge a parte, idempotente: `add column if not exists` non lo riporta su un'installazione che ripassa le migrazioni. Default 'pickup': tutte le righe gia' scritte erano da asporto. Idempotente. |
| 83 | `083_table_calls.sql` | Tabella `table_calls`: il bottone «Appeler le serveur» della pagina del tavolo. `table_id` + `table_label` (l'id collega, il nome si legge, come la #82) oppure `caller_name` dove la sala non ha tavoli (si chiama col nome, come si ordina), `status` 'open' | 'done', `created_at`, `done_at`. Una tabella sua e non una riga in `reservations`: chiama anche chi non ha ancora ordinato niente, e aprirgli un conto vorrebbe dire un coperto in piu' nel piano sala per ogni bicchiere d'acqua. `location_id` nullable come gli ordini. Indice parziale sulle sole aperte (i tablet lo chiedono ogni pochi secondi). GRANT al service_role. Senza questa migrazione la campanella risponde 503 e lo scrive nei log. Idempotente. |
| 84 | `084_orders_delivery.sql` | La consegna: `service` accetta anche 'delivery' (il `check` della #82 si sostituisce per intero, perche' un vincolo non si allarga) e `delivery_address` (jsonb: `via`, `numero`, `box`, `cap`, `comune`, `note`) su orders. Un oggetto e non una riga di testo: le zone di consegna e il costo per zona dovranno leggere il codice postale da solo. La forma la impone l'API (`lib/consegnaRegole.ts`), nessun `check` sul JSON. Nessun default: NULL = non e' una consegna, come tutte le righe gia' scritte. Senza questa migrazione il checkout RIFIUTA un ordine con consegna invece di salvarlo come ritiro. Idempotente. |
| 85 | `085_orders_delivery_fee.sql` | `delivery_fee_cents` (integer, default 0, `check >= 0`) su orders: quanto e' costata la consegna, com'era al momento dell'ordine. Una colonna e non una riga finta in `items`: sul ticket sembrerebbe un piatto, e alla prima modifica dal pannello (che ricostruisce `items`) il totale perderebbe la consegna e si proporrebbe di rimborsarla. `total_cents` resta il totale incassato, consegna compresa. Réglages non lascia mettere un costo di consegna senza questa colonna. Idempotente. |
| 86 | `086_orders_tip.sql` | `tip_cents` (integer, default 0, `check >= 0`) su orders: la mancia lasciata pagando online. Una colonna e non una riga in `items`, per le stesse ragioni della #85 (ticket, conteggi, modifica dal pannello). `total_cents` resta il totale incassato, mancia compresa. Réglages non lascia accendere le mance senza questa colonna. Idempotente. |
| 87 | `087_conto_aperto.sql` | Il conto aperto al tavolo (disegno nel progetto: conto-aperto.md). Il conto e' la sessione del tavolo che esiste gia' (la prenotazione `seated` del QR): su `reservations` `tab_status` (NULL = nessun conto, 'pending' = primo invio da validare, 'open', 'closed'), `tab_code` (2 cifre per unirsi), `tab_table_id`, `tab_people`, `tab_validated_at`, `tab_closed_at`, `tab_fails`/`tab_fails_at` (tentativi di codice sbagliati, per bloccare chi li prova tutti). Indice unico parziale: UN SOLO conto aperto per tavolo — decide il database quando due persone aprono nello stesso secondo. Tabella `table_rounds` (gli invii: un ticket per invio, non per ordine; `release_at` NULL = aspetta la validazione) con GRANT al service_role. `table_calls.reason` ('call' | 'bill': «Demander l'addition» passa dalla campanella). `orders.round_id`, e `payment_method` accetta 'tab' (un valore suo e non 'onsite': un 'onsite' in attesa esce subito in cucina). Réglages non lascia accendere «Ouvrir un compte» senza questa migrazione. Idempotente. |
| 88 | `088_conto_pagamenti.sql` | I pagamenti del conto aperto (fase 4: si paga l'addizione dal telefono). Tabella `table_payments` con GRANT al service_role: un pagamento sul conto, NON un ordine — una parte uguale o «tout le reste» non corrispondono a ordini precisi. `kind` ('mine' / 'share' / 'rest' / 'staff'), `method` ('online' / 'cash' / 'card'), `status` ('pending' = online in corso, importo prenotato fino a `hold_until`, la scadenza della sessione Stripe / 'paid' / 'cancelled'), `amount_cents` (mancia esclusa), `tip_cents`, `order_ids` (per 'mine'), `token` (annullare tornando da Stripe), `stripe_session_id` unico. Su `reservations`: `tab_pay_lock` (il contatore che decide chi prenota quando due pagano nello stesso istante) e `tab_receipt_at` (la ricevuta unica, una volta sola). Senza, «Payer l'addition» non compare: si paga al cameriere come con le fasi 1–3. Idempotente. |
| 89 | `089_orders_ready.sql` | `ready_at` (timestamptz) su orders: «Prêt» su un ordine ancora da incassare (pagato al banco quando chiamano, il fast-food). L'ordine resta `pending` + `onsite`, il cliente e' avvisato una volta, e all'incasso si chiude subito (`done`). Senza, «Prêt» su un ordine da incassare non si segna; il resto funziona come prima. Idempotente. |
| 90 | `090_orders_cameriere.sql` | `taken_by_id` (uuid, la persona in `team`) e `taken_by_name` (text) su orders: CHI ha preso l'ordine col palmare. La scheda del tavolo mostra la faccina e il nome del cameriere accanto a ogni ordine invece di «Walk-in». Due colonne come la #81: l'id per la foto, il nome per leggerlo quando la persona non lavora piu' li'. Nessuna foreign key. Senza, il palmare salva l'ordine lo stesso, senza il cameriere. Idempotente. |
| 91 | `091_pagamenti_articoli.sql` | `items` (jsonb) su `table_payments`: quali articoli ha pagato ognuno quando il palmare incassa con «Scegli» (gli altri due modi, «Tutto» e «Dividi», non ne hanno bisogno). Senza, «Scegli» non compare. Idempotente. |
| 92 | `092_tavoli_pentagono_rotazione.sql` | I tavoli del piano: `shape` accetta anche 'pentagon' (il vecchio controllo su `shape` si cerca e si toglie, il nome lo sceglie Postgres) e `rotation` (smallint, 0–345 a passi di 15, gradi in senso orario attorno al centro). Réglages: un bottone solo «+ Tavolo», nel tavolo rotondo / quadrato / pentagono e il bottone per girarlo. Senza, il piano funziona come prima: pentagono e rotazione non compaiono. Idempotente. |
| 93 | `093_documenti_privati.sql` | Bucket Storage `admin_docs` PRIVATO per i documenti dell'admin (Réglages → Documents: contratti, fatture, ricevute). Si leggono solo con un link firmato che scade dopo un'ora (`lib/admin/bucketDocs.ts`). I file gia' caricati nel bucket pubblico `documents` si spostano da soli alla prima apertura della lista (stessi percorsi, i metadati non cambiano). `documents` resta pubblico per i PDF del sito (Assets → Documents). Senza, tutto come prima. Idempotente. |
| 94 | `094_registro_migrazioni.sql` | Tabella `restohub_migrazioni` (numero, file, applicata_il): il registro delle migrazioni applicate dalla casella Supabase del super admin (Intégrations). La crea anche il codice prima di applicare; questo file serve a chi lancia `TUTTO.sql` a mano. Senza, tutto come prima: la casella dice «registre absent». Idempotente. |
| 95 | `095_resend_casella.sql` | Tabella `brand_secrets` (key, value cifrato, updated_at, updated_by): i segreti del marchio, il primo e' la chiave Resend scritta dal super admin nella casella Resend di Intégrations (cifrata con `SECRETS_KEY`). Tabella `email_counter` (month 'YYYY-MM', sent) + funzione `email_counter_bump` (solo service_role): il conteggio mensile delle email transazionali mostrato nella casella. Senza, tutto come prima: chiave dal `.env`, niente conteggio. Idempotente. |
| 96 | `096_stripe_conti.sql` | Tabella `stripe_accounts` (location_id NULL = marchio, name, secret_key e webhook_secret CIFRATI, sort_order): i conti Stripe ALTERNATIVI aggiunti dalla casella Stripe di Intégrations, quanti se ne vuole. L'admin del ristorante sceglie su quale incassare in Réglages → Commandes (`stripe_conto_attivo` in app_config / location_config). Rimborsi e verifiche cercano la sessione su tutti i conti. Senza, tutto come prima: un conto solo. Idempotente. |
| 97 | `097_menu_prezzo_del_giorno.sql` | Colonna `menu_items.daily_price` (boolean, default false): l'interruttore «Prix du jour» della scheda del piatto. Acceso con prezzo 0 = sul sito «Prix du jour» al posto della cifra e piatto NON ordinabile (online, tavolo, staff); acceso con prezzo = cifra con l'etichetta «du jour», ordinabile. Senza, tutto come prima. Idempotente. |
| 98 | `098_menu_kind_sottosezioni.sql` | Nessuna colonna nuova: ripara `menu_categories.kind` delle sotto-sezioni, che prende il tipo (food/drink) della radice del ramo. «+ sotto» le creava sempre food, anche sotto una sezione bevande, e il modale del piatto ne nascondeva una parte. Il codice ora lo tiene allineato da solo. Senza, tutto come prima. Idempotente. |
| 99 | `099_registro_giri.sql` | Tabella `restohub_giri` (job, ultimo, esito, ms, ultimo_ok): l'ultimo giro di ogni job `/api/cron/*`, scritto dal middleware solo per le chiamate con la chiave giusta. Lo legge `/api/restohub/stato` (la scheda del cliente in admin.restohub.cloud). Senza, tutto come prima: la scheda dice «registro assente». Idempotente. |
| 100 | `100_rls_tavolo_stampa.sql` | Nessuna colonna nuova: accende la RLS su `print_tickets`, `table_calls`, `table_rounds`, `table_payments`, nate senza. Il server usa il service_role e non cambia niente; anon e authenticated restano fuori anche se un giorno il progetto desse loro i privilegi. Idempotente. |
| 101 | `101_orders_annuncio.sql` | Colonna `orders.announce_at` (+ indice parziale): un ordine preso a locale chiuso per un altro giorno aspetta l'apertura del giorno del ritiro per far uscire il ticket e suonare RestoHub (job `annuncia-ordini`, ogni 5 minuti). Le email partono subito. Senza, tutto come prima: ticket e suono all'ordine. Idempotente. |
| 102 | `102_reservations_cassa.sql` | Colonna `reservations.desk_at` (+ indice parziale): l'ultimo «Pagamento in cassa» del palmare. Venti minuti dopo il tavolo si libera da solo e gli ordini da incassare si chiudono come pagati in cassa (`done`, metodo `onsite`); un nuovo ordine nei venti minuti ristampa l'addizione e fa ripartire il tempo (job `annuncia-ordini`, palmare, RestoHub). Senza, tutto come prima: il tavolo resta blu finche' qualcuno non incassa. Idempotente. |
| 103 | `103_reservations_cassa_fine.sql` | Colonna `reservations.desk_until` (+ indice parziale): quando il tavolo si libera dopo «Pagamento in cassa». `desk_at` resta l'ora della richiesta (la pillola blu dice «da 5 min»), `desk_until` l'ora in cui si libera («tra 15 min»): separate perché il cameriere può aggiungere 10 minuti toccando la pillola. Senza, la fine è `desk_at` + 20 minuti e «+10 min» sposta `desk_at`. Idempotente. |
| 104 | `104_google_reviews_contesta.sql` | Colonne `google_reviews.report_reason`, `report_state`, `report_at` (+ indice parziale): il bottone «Contesta» della pagina Google ricorda il motivo e lo stato della segnalazione (segnalata → rifiutata → ricorso → tolta; «tolta» la scrive il sync quando Google non manda più la recensione). Senza, il bottone apre lo strumento di Google e non ricorda niente. Idempotente. |
| 105 | `105_service_closure_ranges.sql` | Tabella `service_closure_ranges`: le fasce orarie chiuse dentro un service di una data (es. Soir 19:00–21:00, «Complet» o «Fermé»), dal modale «Services» delle prenotazioni. Il widget e `/api/reservation` non propongono e non accettano quegli orari; con `pickup` spariscono anche dagli orari di ritiro dell'asporto. Senza, nessuna fascia e tutto come prima. Idempotente. |
| 106 | `106_gift_cards_online.sql` | Colonne `gift_cards.send_at` (date) e `recipient_sent_at` (+ indice parziale): i buoni comprati sul sito (`/bon-cadeau`) vanno al destinatario il giorno scelto dall'acquirente, dalle 8:00 ora del ristorante (giro orario di `/api/cron/daily-brief`). Senza, la vendita online funziona ma il buono parte subito. Idempotente. |
| 107 | `107_gift_cards_spedito.sql` | Colonna `gift_cards.shipped_at` (+ indice parziale): i buoni da spedire per posta nella colonna «Bons cadeaux» della Accueil escono dall'elenco col bottone «Envoyé». Senza, l'elenco si vede ma il bottone non li toglie. Idempotente. |
| 108 | `108_elimina_sede.sql` | Funzioni `colonne_di_sede()`, `dati_di_sede(sede)` ed `elimina_sede(sede, verso, piano)`: il cestino di Super admin → Points de vente su una sede con dati collegati apre un modale (disattivare, spostare i dati in un'altra sede, cancellare tutto) e il lavoro sulle righe si fa tutto o niente. Le colonne si leggono dai vincoli `on delete restrict` verso `locations`. Senza, la sede con dati non si cancella (come prima) e il modale chiede questa migrazione. Idempotente. |

Manca ancora nel repo: `menu_seed.sql` (i 182 piatti La Molisana — solo per questo cliente).

## Variabili d'ambiente richieste

| Variabile | Dove | A cosa serve |
|---|---|---|
| `PUBLIC_SUPABASE_URL` | .env + host | Supabase (client browser: login admin) |
| `PUBLIC_SUPABASE_ANON_KEY` | .env + host | Supabase (client browser) |
| `SUPABASE_URL` | .env + host | Supabase lato server |
| `SUPABASE_ANON_KEY` | .env + host | Supabase lato server (letture pubbliche) |
| `SUPABASE_SERVICE_KEY` | .env + host | Supabase service role (API admin, Storage, token HMAC disiscrizione) |
| `SUPABASE_ACCESS_TOKEN` | .env + host (piattaforma) | Token dell'organizzazione MOODD su Supabase, uguale per tutti i clienti. Lo usa la casella Supabase di Intégrations (super admin) per migrazioni, estensioni e job pg_cron. Senza, la casella controlla e basta. |
| `PUBLIC_SITE_URL` | .env + host | URL pubblico (logo email, link disiscrizione) |
| `STRIPE_SECRET_KEY` | .env + host | Stripe del CLIENTE (ordini) |
| `STRIPE_WEBHOOK_SECRET` | .env + host | Webhook `checkout.session.completed` |
| `MOODD_STRIPE_SECRET_KEY` | .env + host | Stripe MOODD (crediti newsletter) |
| `RESEND_API_KEY` | .env + host | Invio email. Ripiego: vale solo se la casella Resend (super admin → Intégrations) non ha una chiave sua (#95) |
| `RESEND_FROM` | .env + host | Mittente email (dominio verificato). Ripiego del mittente scritto nella casella Resend |
| `KITCHEN_EMAIL` | .env + host | Fallback email cucina (prio: app_config) |
| `CRON_SECRET` | .env + host | Protegge i cron: /api/cron/daily-brief, /api/cron/newsletter, /api/cron/reservation-reminders |
| `RESTOHUB_STATO_KEY` | .env + host | La chiave di `/api/restohub/stato`: il riassunto per admin.restohub.cloud (migrazioni, job, Stripe, attivita'). Uguale per tutti i clienti e nell'admin; la scrive `scripts/chiave-stato.sh` del repo RestoHubAdmin. Senza, l'endpoint risponde 503 e il resto funziona. |
| `GOOGLE_CLIENT_ID` | opzionale (host) | OAuth app **MOODD** (Business Profile API). Serve per il collegamento della scheda Google dall'admin (`admin/google`). Uguale per tutti i clienti; il refresh token del singolo ristoratore finisce in `app_config.google_oauth_refresh`. Redirect da registrare su Google Cloud: `{PUBLIC_SITE_URL}/api/google/callback`. |
| `GOOGLE_CLIENT_SECRET` | opzionale (host) | Secret dell'app OAuth MOODD (coppia con `GOOGLE_CLIENT_ID`). |
| `GOOGLE_SA_KEY_B64` | opzionale (host) | Base64 del JSON del service account Google (Search Console → onglet Visibilité). Robot da aggiungere come utente nella Search Console di ogni cliente. |
| `GOOGLE_PLACES_API_KEY` | opzionale (host) | Google Places API (New) per le recensioni pubbliche (`/api/reviews` del sito). Richiede anche `google_place_id` in `app_config`. |
