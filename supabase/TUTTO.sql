-- ============================================================
-- RestoHub — TUTTE LE MIGRAZIONI, in ordine.
--
-- GENERATO DA `scripts/genera-tutto.mjs`. Non modificare a mano:
-- la prossima rigenerazione cancella tutto quello che scrivi qui.
-- Per aggiungere una migrazione: crea il .sql, aggiungi la riga in
-- MIGRATIONS.md, poi `node scripts/genera-tutto.mjs`.
--
-- USO: incollare tutto nell'SQL Editor di Supabase ed eseguire.
-- Le migrazioni sono idempotenti: si puo' rilanciare su un cliente che
-- ne ha gia' una parte, ed e' proprio il modo di recuperare quella che
-- ci si e' dimenticati.
--
-- NB: i bucket Storage possono non nascere da qui se l'SQL Editor
-- blocca l'insert su storage.buckets. In quel caso si creano dalla
-- dashboard (Storage → New bucket, Public ON): popups, menu, documents,
-- brand.
-- ============================================================


-- ------------------------------------------------------------
-- #1 — 001_schema.sql
-- ------------------------------------------------------------
-- ============================================================
-- #1 — RestoHub — Schema DB
-- Da lanciare nel SQL Editor del progetto Supabase del cliente.
-- Sicuro da rilanciare (idempotente): usa IF NOT EXISTS / ON CONFLICT.
-- ============================================================

-- gen_random_uuid() (di norma già attiva su Supabase)
create extension if not exists "pgcrypto";

-- ------------------------------------------------------------
-- 1. MENU_ITEMS — piatti del menu (vetrina + take-away)
--    available  = visibile nel menu vetrina (/menu)
--    orderable  = ordinabile in take-away (/order)
-- ------------------------------------------------------------
create table if not exists public.menu_items (
  id             uuid primary key default gen_random_uuid(),
  category       text    not null,
  category_order integer not null default 0,
  sort_order     integer not null default 0,
  name           text    not null,
  description    text,
  description_fr text,
  description_en text,
  allergens      integer[] not null default '{}',
  price_cents    integer not null check (price_cents >= 0),
  image_url      text,
  available      boolean not null default true,
  orderable      boolean not null default true,
  created_at     timestamptz not null default now()
);

create index if not exists idx_menu_items_order
  on public.menu_items (category_order, sort_order);

alter table public.menu_items enable row level security;

-- Lettura pubblica (il codice usa comunque la service key server-side;
-- questa policy replica il comportamento di Pizzeria 77).
drop policy if exists "menu_items lettura pubblica" on public.menu_items;
create policy "menu_items lettura pubblica"
  on public.menu_items for select
  to anon, authenticated
  using (true);

-- ------------------------------------------------------------
-- 2. SETTINGS — orari per giorno (due fasce: pranzo / cena)
--    Una riga per day_of_week: 0=domenica, 1=lunedì ... 6=sabato.
-- ------------------------------------------------------------
create table if not exists public.settings (
  day_of_week           integer primary key check (day_of_week between 0 and 6),
  lunch_active          boolean not null default false,
  lunch_open            time,
  lunch_close           time,
  dinner_active         boolean not null default false,
  dinner_open           time,
  dinner_close          time,
  prep_time_minutes     integer not null default 30 check (prep_time_minutes >= 0),
  slot_duration_minutes integer not null default 15 check (slot_duration_minutes > 0),
  exceptional_closures  jsonb   not null default '[]'::jsonb
);

alter table public.settings enable row level security;

drop policy if exists "settings lettura pubblica" on public.settings;
create policy "settings lettura pubblica"
  on public.settings for select
  to anon, authenticated
  using (true);

-- Seed: sette righe di PARTENZA, non gli orari di nessun ristorante vero.
-- Servizio spezzato 12:00-14:30 / 18:30-22:30, sette giorni su sette, prep 30',
-- slot 15'. Il ristoratore li corregge in Reglages -> Horaires al primo giro.
--
-- ⚠️ `do nothing`, NON un UPSERT, ed e' il punto di questo blocco. Prima era
-- `do update set`: rilanciare questo file su un cliente che gia' lavora — cosa
-- che si fa ogni volta che serve una colonna nuova — gli RISCRIVEVA i sette
-- giorni con quelli scritti qui. Nessun errore, nessuna riga nei log: la gente
-- si presenta in un giorno che il sito dice aperto e trova chiuso. Un seed
-- semina, non corregge: le riparazioni si fanno dall'admin.
insert into public.settings
  (day_of_week, lunch_active, lunch_open, lunch_close, dinner_active, dinner_open, dinner_close, prep_time_minutes, slot_duration_minutes)
values
  (0, true, '12:00', '14:30', true, '18:30', '22:30', 30, 15),  -- domenica
  (1, true, '12:00', '14:30', true, '18:30', '22:30', 30, 15),  -- lunedì
  (2, true, '12:00', '14:30', true, '18:30', '22:30', 30, 15),  -- martedì
  (3, true, '12:00', '14:30', true, '18:30', '22:30', 30, 15),  -- mercoledì
  (4, true, '12:00', '14:30', true, '18:30', '22:30', 30, 15),  -- giovedì
  (5, true, '12:00', '14:30', true, '18:30', '22:30', 30, 15),  -- venerdì
  (6, true, '12:00', '14:30', true, '18:30', '22:30', 30, 15)   -- sabato
on conflict (day_of_week) do nothing;

-- ------------------------------------------------------------
-- 3. ORDERS — ordini take-away
--    RLS attiva SENZA policy => accessibile SOLO con la service key
--    (server-side). anon/authenticated non vedono nulla.
-- ------------------------------------------------------------
create table if not exists public.orders (
  id                uuid primary key default gen_random_uuid(),
  status            text not null default 'pending'
                      check (status in ('pending','paid','cancelled')),
  pickup_time       timestamptz,
  customer_name     text,
  customer_email    text,
  customer_phone    text,
  items             jsonb   not null default '[]'::jsonb,
  total_cents       integer not null default 0 check (total_cents >= 0),
  lang              text    not null default 'fr' check (lang in ('fr','en')),
  stripe_session_id text,
  created_at        timestamptz not null default now()
);

create index if not exists idx_orders_status_pickup
  on public.orders (status, pickup_time);

alter table public.orders enable row level security;
-- (nessuna policy: solo service key)

-- ------------------------------------------------------------
-- 4. GRANT dei privilegi ai ruoli API
--    NECESSARIO perché "Automatically expose new tables" è OFF:
--    con quell'opzione Supabase NON concede i privilegi in automatico,
--    quindi vanno dati a mano o ogni query dà "permission denied" (42501).
-- ------------------------------------------------------------
grant select, insert, update, delete on public.menu_items to service_role;
grant select, insert, update, delete on public.settings   to service_role;
grant select, insert, update, delete on public.orders     to service_role;

grant select on public.menu_items to anon, authenticated;
grant select on public.settings   to anon, authenticated;


-- ------------------------------------------------------------
-- #2 — 002_app_config.sql
-- ------------------------------------------------------------
-- ============================================================
-- #2 — APP_CONFIG — coppie chiave/valore per configurazioni
-- modificabili dall'admin (es. email cucina).
-- RLS attiva SENZA policy => accesso solo via service key.
-- Idempotente: sicuro da rilanciare.
-- ============================================================
create table if not exists public.app_config (
  key   text primary key,
  value text not null default ''
);

alter table public.app_config enable row level security;

grant select, insert, update, delete on public.app_config to service_role;

-- ⚠️ Il valore resta VUOTO, ed e' voluto. Questo file nasce un cliente per
-- volta: un indirizzo scritto qui finirebbe nell'installazione di tutti, e
-- `app_config` BATTE la variabile d'ambiente, quindi i ticket degli ordini
-- andrebbero al ristorante sbagliato senza dare nessun errore. Vuoto =
-- `notifications.ts` ripiega su KITCHEN_EMAIL dell'.env finche' l'admin non
-- scrive il vero indirizzo in Reglages -> Cuisine.
insert into public.app_config (key, value)
values ('kitchen_email', '')
on conflict (key) do nothing;


-- ------------------------------------------------------------
-- #3 — 003_special_days.sql
-- ------------------------------------------------------------
-- ============================================================
-- #3 — SPECIAL_DAYS — giorni speciali che scavalcano gli orari settimanali:
--   type='closed' : chiuso in quelle date (ferie, festivi)
--   type='open'   : aperto eccezionalmente (es. un martedì specifico),
--                   con orari propri (lunch_* e opzionale dinner_*)
-- Range di date: date_from..date_to (giorno singolo = from = to).
-- RLS attiva SENZA policy => accesso solo via service key.
-- ============================================================
create table if not exists public.special_days (
  id          uuid primary key default gen_random_uuid(),
  type        text not null check (type in ('closed','open')),
  date_from   date not null,
  date_to     date not null,
  lunch_open  time,
  lunch_close time,
  dinner_open  time,
  dinner_close time,
  note        text not null default '',
  created_at  timestamptz not null default now(),
  check (date_to >= date_from)
);

create index if not exists idx_special_days_range
  on public.special_days (date_from, date_to);

alter table public.special_days enable row level security;

grant select, insert, update, delete on public.special_days to service_role;


-- ------------------------------------------------------------
-- #4 — 004_menu_categories.sql
-- ------------------------------------------------------------
-- ============================================================
-- #4 — MENU_CATEGORIES — le sezioni del menu come entità gestibile
-- dall'admin (creare/rinominare/riordinare/eliminare).
-- I piatti (menu_items) restano la fonte per il sito pubblico:
-- l'admin tiene sincronizzati category/category_order dei piatti.
-- Seed: importa le categorie già presenti nei piatti.
-- ============================================================
create table if not exists public.menu_categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  sort_order integer not null default 0
);

alter table public.menu_categories enable row level security;

grant select, insert, update, delete on public.menu_categories to service_role;

insert into public.menu_categories (name, sort_order)
select category, min(category_order)
from public.menu_items
group by category
on conflict (name) do nothing;


-- ------------------------------------------------------------
-- #5 — 005_menu_categories_kind.sql
-- ------------------------------------------------------------
-- ============================================================
-- #5 — Aggiunge alle sezioni il tipo: 'food' (cibo) o 'drink' (bevanda).
-- Seed: marca come 'drink' le sezioni bevande già esistenti.
-- Idempotente.
-- ============================================================
alter table public.menu_categories
  add column if not exists kind text not null default 'food'
  check (kind in ('food','drink'));

-- ⚠️ IL SEED GIRA UNA VOLTA SOLA, e qui c'e' scritto come se ne accorge.
-- Senza l'ultima condizione questo UPDATE e' ripetibile ma NON innocuo:
-- rilanciando il file su un cliente vivo rimetterebbe 'drink' a una sezione
-- che il ristoratore aveva spostato a 'food', e nessuno andrebbe a
-- ricontrollare le sezioni dopo una migrazione. `not exists` dice «qui non
-- ha ancora deciso nessuno»: la prima volta nessuna sezione e' 'drink' e il
-- seed passa, dalla seconda in poi non tocca piu' niente.
update public.menu_categories set kind = 'drink'
where name in (
  'Boissons chaudes','Softs','Apéritifs','Long drinks','Alcools',
  'Bières pression','Bières bouteilles','Vins du patron',
  'Vins rouges','Vins blancs','Vin rosé'
)
and not exists (select 1 from public.menu_categories where kind = 'drink');


-- ------------------------------------------------------------
-- #6 — 006_menu_discount.sql
-- ------------------------------------------------------------
-- ============================================================
-- #6 — Sconti sui piatti:
--   discount_type  : null (nessuno) | 'fixed' (riduzione fissa in
--                    centesimi) | 'percent' (percentuale intera)
--   discount_value : centesimi se fixed, 1-99 se percent
--   discount_scope : 'all' (ovunque) | 'online' (solo ordini online)
-- Idempotente.
-- ============================================================
alter table public.menu_items
  add column if not exists discount_type text check (discount_type in ('fixed','percent')),
  add column if not exists discount_value integer not null default 0,
  add column if not exists discount_scope text not null default 'all' check (discount_scope in ('all','online'));


-- ------------------------------------------------------------
-- #7 — 007_menu_flags.sql
-- ------------------------------------------------------------
-- ============================================================
-- #7 — Badge dei piatti:
--   is_bestseller : piatto in evidenza / più venduto
--   is_vegan      : piatto vegano
--   is_spicy      : piatto piccante
-- Booleani, default false. Idempotente.
-- I privilegi di tabella (service_role / anon) coprono già le
-- nuove colonne: nessun GRANT aggiuntivo necessario.
-- ============================================================
alter table public.menu_items
  add column if not exists is_bestseller boolean not null default false,
  add column if not exists is_vegan boolean not null default false,
  add column if not exists is_spicy boolean not null default false;


-- ------------------------------------------------------------
-- #8 — 008_menu_suggestion.sql
-- ------------------------------------------------------------
-- ============================================================
-- #8 — Badge "Suggestion" (suggestion du chef) sui piatti.
-- Colonna nuova su tabella già concessa: NIENTE nuovi GRANT.
-- Idempotente.
-- ============================================================
alter table public.menu_items
  add column if not exists is_suggestion boolean not null default false;


-- ------------------------------------------------------------
-- #9 — 009_menu_image.sql
-- ------------------------------------------------------------
-- ============================================================
-- #9 — Foto degli articoli del menu (admin → Menu).
-- Colonna opzionale `image_url` su menu_items: se NULL, l'admin
-- mostra un placeholder. Include il bucket Storage `menu` per le
-- foto caricate dall'admin (lettura pubblica, scrittura solo via
-- API admin con service key). Idempotente.
-- ============================================================
alter table public.menu_items add column if not exists image_url text;

insert into storage.buckets (id, name, public)
values ('menu', 'menu', true)
on conflict (id) do nothing;


-- ------------------------------------------------------------
-- #10 — 010_admin_notes.sql
-- ------------------------------------------------------------
-- ============================================================
-- #10 — ADMIN_NOTES — lavagnetta promemoria della Home admin.
-- Note interne dello staff (passaggio di consegne tra un giorno
-- e l'altro). RLS attiva SENZA policy pubblica => leggibili/scrivibili
-- solo con la service key server-side (come orders).
-- Idempotente.
-- ============================================================
create extension if not exists "pgcrypto";

create table if not exists public.admin_notes (
  id         uuid primary key default gen_random_uuid(),
  content    text not null,
  author     text,
  done       boolean not null default false,
  created_at timestamptz not null default now()
);

-- Ordine di lettura: attive prima, poi le fatte; nel gruppo, più recenti in cima.
create index if not exists idx_admin_notes_order
  on public.admin_notes (done, created_at desc);

alter table public.admin_notes enable row level security;
-- (nessuna policy: accessibile solo con la service key)

-- GRANT necessario (auto-expose OFF): senza, ogni query dà 42501.
grant select, insert, update, delete on public.admin_notes to service_role;


-- ------------------------------------------------------------
-- #11 — 011_order_status_done.sql
-- ------------------------------------------------------------
-- ============================================================
-- #11 — Aggiunge lo stato 'done' (ordine preparato/consegnato) agli ordini.
-- Stati: pending (Stripe non completato) → paid (attivo in cucina)
--        → done (terminato) | cancelled (annullato dallo staff).
-- Idempotente.
-- ============================================================
alter table public.orders drop constraint if exists orders_status_check;

alter table public.orders
  add constraint orders_status_check
  check (status in ('pending', 'paid', 'done', 'cancelled'));


-- ------------------------------------------------------------
-- #12 — 012_clients.sql
-- ------------------------------------------------------------
-- ============================================================
-- #12 — Tabella `clients` — clienti aggiunti/gestiti a mano dall'admin.
-- La pagina /admin/clients UNISCE questi ai clienti calcolati dagli
-- ordini (paid/done): un cliente manuale che poi ordina viene fuso
-- per email. Utile per registrare contatti (habitué, ordini al telefono).
-- Solo service key (come orders / admin_notes): nessuna lettura pubblica.
-- Idempotente.
-- ============================================================
create table if not exists public.clients (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  email      text,
  phone      text,
  created_at timestamptz not null default now()
);

-- Ricerca rapida per email (fusione con gli ordini)
create index if not exists idx_clients_email on public.clients (lower(email));

alter table public.clients enable row level security;
-- (nessuna policy: accesso solo con service key)

-- GRANT necessario perché "Automatically expose new tables" è OFF
grant select, insert, update, delete on public.clients to service_role;


-- ------------------------------------------------------------
-- #13 — 013_clients_hidden.sql
-- ------------------------------------------------------------
-- ============================================================
-- #13 — Colonna `hidden` sulla tabella clients.
-- Un cliente "cancellato" dall'admin che ha degli ordini non viene
-- eliminato davvero (gli ordini restano in contabilità): viene
-- nascosto dalla lista con hidden = true. Se rifà un ordine,
-- il webhook lo riattiva (hidden = false).
-- Idempotente.
-- ============================================================
alter table public.clients
  add column if not exists hidden boolean not null default false;


-- ------------------------------------------------------------
-- #14 — 014_coupons.sql
-- ------------------------------------------------------------
-- ============================================================
-- #14 — Tabella `coupons` — codici promo gestiti dall'admin
-- (Marketing → Coupons) e applicati al checkout take-away online.
--
-- Variabili di ogni coupon:
--  - code / code_norm : il codice digitato dal cliente (code_norm = lower(trim)
--                       per lookup case-insensitive, UNIQUE).
--  - discount_type    : 'percent' (1-100) | 'fixed' (montant en centimes).
--  - discount_value   : valore dello sconto (percentuale o centesimi).
--  - max_discount_cents : tetto massimo di sconto in centesimi (opz., vale sia
--                       per % che per fixed). Lo sconto non supera mai né questo
--                       tetto né il subtotale idoneo.
--  - min_spend_cents  : spesa minima del carrello per usarlo (opz.).
--  - schedule_kind    : 'always' | 'dates' | 'weekly' (come i pop-up).
--  - date_start/end   : validità a intervallo di date (schedule 'dates').
--  - days / hour_*    : giorni (0=dom..6=sab) + fascia oraria (schedule 'weekly').
--  - per_customer_limit : usi massimi per singolo cliente (per email; null = illimitato).
--  - global_limit     : usi massimi totali su tutti i clienti (null = illimitato).
--  - categories       : nomi delle sezioni menu a cui si applica (vuoto = tutte).
--  - combine_with_promo : 'stack' (si somma sui prezzi già scontati) |
--                       'exclude' (ignora i piatti già in promo) |
--                       'block' (coupon rifiutato se il carrello ha piatti in promo).
--  - new_customers_only : vale solo per chi non ha mai ordinato prima (per email).
--  - active           : attivo / in pausa.
--
-- Conteggio usi: si leggono gli ORDINI `paid` con quel coupon_id (colonne
-- aggiunte sotto a `orders`). Solo service key. Idempotente.
-- ============================================================
create table if not exists public.coupons (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null,
  code_norm           text not null unique,
  description         text,
  discount_type       text not null default 'percent'
                        check (discount_type in ('percent','fixed')),
  discount_value      integer not null check (discount_value > 0),
  max_discount_cents  integer check (max_discount_cents is null or max_discount_cents > 0),
  min_spend_cents     integer check (min_spend_cents is null or min_spend_cents >= 0),
  schedule_kind       text not null default 'always'
                        check (schedule_kind in ('always','dates','weekly')),
  date_start          date,
  date_end            date,
  days                int[],
  hour_start          text,
  hour_end            text,
  per_customer_limit  integer check (per_customer_limit is null or per_customer_limit > 0),
  global_limit        integer check (global_limit is null or global_limit > 0),
  categories          text[] not null default '{}',
  combine_with_promo  text not null default 'stack'
                        check (combine_with_promo in ('stack','exclude','block')),
  new_customers_only  boolean not null default false,
  active              boolean not null default true,
  created_at          timestamptz not null default now()
);

create index if not exists idx_coupons_code_norm on public.coupons (code_norm);

alter table public.coupons enable row level security;
-- (nessuna policy: accesso solo con service key)

grant select, insert, update, delete on public.coupons to service_role;

-- ------------------------------------------------------------
-- Colonne su ORDERS per registrare il coupon usato (conteggio usi).
-- Sicuro rilanciarle (IF NOT EXISTS). Non servono nuovi GRANT: i
-- privilegi di tabella coprono le colonne nuove.
-- ------------------------------------------------------------
alter table public.orders add column if not exists coupon_id uuid;
alter table public.orders add column if not exists coupon_code text;
alter table public.orders add column if not exists coupon_discount_cents integer not null default 0;

create index if not exists idx_orders_coupon on public.orders (coupon_id) where coupon_id is not null;


-- ------------------------------------------------------------
-- #15 — 015_popups.sql
-- ------------------------------------------------------------
-- ============================================================
-- #15 — Tabella `popups` — modali di comunicazione gestiti dall'admin
-- (Marketing → Pop-up) e mostrati sul sito pubblico.
-- Bilingue: i campi *_en sono la versione inglese. Il pop-up appare
-- su una versione del sito SOLO se il titolo di quella lingua è
-- compilato (niente fallback).
-- Dove: elenco di pagine (home, menu, order, ambiance, contact, links).
-- Quando: sempre / intervallo di date / giorni della settimana + fascia
-- oraria. Il visitatore lo vede al massimo `max_shows` volte
-- (conteggio in localStorage, lato client).
-- Include il bucket Storage `popups` per le immagini caricate
-- dall'admin. Solo service key per la tabella. Idempotente.
-- ============================================================
create table if not exists public.popups (
  id            uuid primary key default gen_random_uuid(),
  title         text,            -- titolo FR (il pop-up appare in FR solo se compilato)
  body          text,
  image_url     text,
  btn1_label    text,
  btn1_url      text,
  btn2_label    text,
  btn2_url      text,
  title_en      text,            -- titolo EN (il pop-up appare in EN solo se compilato)
  body_en       text,
  btn1_label_en text,
  btn2_label_en text,
  pages         text[] not null default '{home}',
  active        boolean not null default false,
  schedule_kind text not null default 'always', -- always | dates | weekly
  date_start    date,
  date_end      date,
  days          int[],           -- 0=dimanche … 6=samedi (come settings)
  hour_start    text,            -- "HH:MM"
  hour_end      text,            -- "HH:MM"
  max_shows     int not null default 3,
  created_at    timestamptz not null default now()
);

-- Colonne EN per chi avesse già creato la tabella nella prima versione
alter table public.popups add column if not exists title_en      text;
alter table public.popups add column if not exists body_en       text;
alter table public.popups add column if not exists btn1_label_en text;
alter table public.popups add column if not exists btn2_label_en text;
alter table public.popups alter column title drop not null;

alter table public.popups enable row level security;
-- (nessuna policy: accesso solo con service key)

-- GRANT necessario perché "Automatically expose new tables" è OFF
grant select, insert, update, delete on public.popups to service_role;

-- Bucket Storage per le immagini dei pop-up (lettura pubblica,
-- scrittura solo via API admin con service key)
insert into storage.buckets (id, name, public)
values ('popups', 'popups', true)
on conflict (id) do nothing;


-- ------------------------------------------------------------
-- #16 — 016_newsletter.sql
-- ------------------------------------------------------------
-- ============================================================
-- #16 — Newsletter (admin Marketing → Newsletter).
-- `newsletter_log`    — storico invii (per la quota mensile: la somma
--                        di `count` nel mese corrente non supera 1000).
-- `newsletter_optout` — email disiscritte tramite il link presente in
--                        ogni newsletter: mai più contattate.
-- Solo service key. Idempotente.
-- ============================================================
create table if not exists public.newsletter_log (
  id         uuid primary key default gen_random_uuid(),
  subject    text not null,
  count      int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.newsletter_optout (
  email      text primary key,
  created_at timestamptz not null default now()
);

alter table public.newsletter_log enable row level security;
alter table public.newsletter_optout enable row level security;
-- (nessuna policy: accesso solo con service key)

grant select, insert, update, delete on public.newsletter_log to service_role;
grant select, insert, update, delete on public.newsletter_optout to service_role;


-- ------------------------------------------------------------
-- #17 — 017_newsletter_credits.sql
-- ------------------------------------------------------------
-- ============================================================
-- #17 — Crediti newsletter acquistati (admin Marketing → Newsletter).
-- Ogni riga = un acquisto via Stripe MOODD. `status`:
--   pending = sessione creata, pagamento non ancora verificato
--   paid    = pagamento verificato, crediti attivi
-- I crediti NON scadono: si consumano solo quando la quota mensile
-- inclusa (1000) è esaurita. Solo service key. Idempotente.
-- ============================================================
create table if not exists public.newsletter_credits (
  id                 uuid primary key default gen_random_uuid(),
  pack               text not null,
  credits            int not null,
  amount_cents       int not null,
  stripe_session_id  text unique,
  status             text not null default 'pending',
  created_at         timestamptz not null default now()
);

alter table public.newsletter_credits enable row level security;
-- (nessuna policy: accesso solo con service key)

grant select, insert, update, delete on public.newsletter_credits to service_role;


-- ------------------------------------------------------------
-- #18 — 018_team.sql
-- ------------------------------------------------------------
-- ============================================================
-- #18 — Tabella `team` — rubrica delle persone che ruotano attorno al
-- ristorante (Réglages → tab Team): personale interno, fornitori,
-- tecnici, consulenti, contabile, partner, ecc.
--
-- Per ora è SOLO una rubrica di contatti (nessun login). I campi
-- `can_access` e `auth_user_id` sono PREDISPOSTI per il futuro: quando
-- si vorrà dare accesso al pannello a una persona, si collegherà il suo
-- utente Supabase Auth qui senza rifare la tabella.
--
-- Categorie (validate lato API, lista fissa): direction, cuisine, salle,
-- admin, fournisseurs, technique, marketing, consultants, partenaires.
-- Solo service key. Idempotente.
-- ============================================================
create table if not exists public.team (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  category     text not null default 'direction',
  role         text,               -- fonction / mansione (testo libero)
  is_employee  boolean not null default false,  -- dipendente interno vs esterno
  phone        text,
  email        text,
  phone2       text,               -- secondo contatto (es. fisso/cellulare)
  email2       text,
  company      text,               -- società / ditta (fornitori, consulenti)
  website      text,               -- sito / link utile
  photo_url    text,               -- foto della persona (fallback: iniziali)
  notes        text,
  active       boolean not null default true,
  sort_order   integer not null default 0,
  -- --- Predisposizione accesso futuro (per ora NON usati dall'UI) ---
  can_access   boolean not null default false,
  auth_user_id uuid,
  created_at   timestamptz not null default now()
);

-- Colonna aggiunta dopo la prima versione (sicuro rilanciarla).
alter table public.team add column if not exists photo_url text;

create index if not exists idx_team_category on public.team (category, sort_order, name);

alter table public.team enable row level security;
-- (nessuna policy: accesso solo con service key)

grant select, insert, update, delete on public.team to service_role;


-- ------------------------------------------------------------
-- #19 — 019_documents.sql
-- ------------------------------------------------------------
-- ============================================================
-- #19 — Bucket Storage `documents` (admin → Assets → Documents) :
-- PDF caricati dall'admin (menu stampabili, volantini, listini…).
-- Lettura pubblica, scrittura solo via API admin. Idempotente.
-- ============================================================
insert into storage.buckets (id, name, public)
values ('documents', 'documents', true)
on conflict (id) do nothing;


-- ------------------------------------------------------------
-- #20 — 020_reservations.sql
-- ------------------------------------------------------------
-- ============================================================
-- #20 — RÉSERVATIONS V1 (widget proprio, seme del prodotto MOODD).
-- Modello: conferma AUTOMATICA se c'è posto (capienza = somma dei
-- coperti delle sezioni in reservation_zones, meno le prenotazioni
-- confermate che occupano la fascia [heure, heure + hold_minutes]).
-- Il cliente può annullare dal link nell'email (cancel_token).
-- Solo service key (nessuna lettura pubblica diretta). Idempotente.
-- ============================================================
create table if not exists public.reservations (
  id           uuid primary key default gen_random_uuid(),
  date         date not null,
  heure        text not null,                 -- "HH:MM" (slot scelto)
  service_key  text,                          -- midi | soir | … (reservation_services)
  people       int  not null check (people >= 1 and people <= 100),
  zone         text,                          -- sezione scelta (null = indifferente/disattivata)
  first_name   text not null,
  last_name    text not null,
  phone        text not null,
  email        text not null,
  lang         text not null default 'fr',    -- lingua del widget al momento della richiesta
  high_chair   boolean not null default false,
  quiet        boolean not null default false,
  business     boolean not null default false,
  company      text,
  notes        text,
  status       text not null default 'confirmed', -- confirmed | cancelled | noshow ('pending' riservato a una futura modalità manuale)
  cancel_token uuid not null default gen_random_uuid(), -- per il link "Annuler ma réservation"
  created_at   timestamptz not null default now()
);

create index if not exists reservations_date_idx on public.reservations (date, status);

alter table public.reservations enable row level security;
-- (nessuna policy: accesso solo con service key)

-- GRANT necessario perché "Automatically expose new tables" è OFF
grant select, insert, update, delete on public.reservations to service_role;


-- ------------------------------------------------------------
-- #21 — 021_reservations_source.sql
-- ------------------------------------------------------------
-- #21 — Origine della prenotazione
-- 'web'    : widget del sito (default)
-- 'walkin' : cliente entrato dal ristorante (admin)
-- 'phone'  : prenotazione telefonica (admin)
-- 'google' : Reserve with Google (futuro)
alter table reservations
  add column if not exists source text not null default 'web'
  check (source in ('web', 'walkin', 'phone', 'google'));


-- ------------------------------------------------------------
-- #22 — 022_service_closures.sql
-- ------------------------------------------------------------
-- ============================================================
-- #22 — CHIUSURE DI SERVIZIO PER GIORNO (admin Réservations).
-- Il ristoratore chiude un service di una data (es. Soir di stasera):
-- il widget pubblico non proporrà più quel service quel giorno.
-- reason: 'full' = Complet | 'closed' = Fermeture exceptionnelle.
-- Solo service key (nessuna lettura pubblica diretta). Idempotente.
-- ============================================================
create table if not exists public.service_closures (
  id          uuid primary key default gen_random_uuid(),
  date        date not null,
  service_key text not null,                  -- midi | soir | … (reservation_services)
  reason      text not null default 'full' check (reason in ('full', 'closed')),
  created_at  timestamptz not null default now(),
  unique (date, service_key)
);

create index if not exists service_closures_date_idx on public.service_closures (date);

alter table public.service_closures enable row level security;
-- (nessuna policy: accesso solo con service key)

grant select, insert, update, delete on public.service_closures to service_role;


-- ------------------------------------------------------------
-- #23 — 023_zone_closures.sql
-- ------------------------------------------------------------
-- ============================================================
-- #23 — CHIUSURE DI SEZIONE PER GIORNO (admin Réservations).
-- Il ristoratore chiude una section per una data (es. Terrasse
-- per pioggia): quel giorno la section sparisce dal widget e i
-- suoi coperti non contano nella capienza.
-- reason: 'full' = Complet | 'closed' = Fermeture exceptionnelle.
-- Solo service key (nessuna lettura pubblica diretta). Idempotente.
-- ============================================================
create table if not exists public.zone_closures (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,
  zone       text not null,                   -- nome della section (reservation_zones)
  reason     text not null default 'closed' check (reason in ('full', 'closed')),
  created_at timestamptz not null default now(),
  unique (date, zone)
);

create index if not exists zone_closures_date_idx on public.zone_closures (date);

alter table public.zone_closures enable row level security;
-- (nessuna policy: accesso solo con service key)

grant select, insert, update, delete on public.zone_closures to service_role;


-- ------------------------------------------------------------
-- #24 — 024_reservations_review.sql
-- ------------------------------------------------------------
-- #24 — Email di recensione per le prenotazioni.
-- Salva l'id dell'email programmata su Resend, così un annullamento
-- o un no-show possono cancellarla prima dell'invio.
alter table reservations
  add column if not exists review_email_id text;


-- ------------------------------------------------------------
-- #25 — 025_reservations_options.sql
-- ------------------------------------------------------------
-- #25 · Opzioni prenotazione: Anniversaire + Événement spécial
-- Due nuove opzioni selezionabili nel widget pubblico e nel modale admin.

alter table public.reservations
  add column if not exists birthday      boolean not null default false,
  add column if not exists special_event boolean not null default false;


-- ------------------------------------------------------------
-- #26 — 026_reservations_seated.sql
-- ------------------------------------------------------------
-- #26 · Orario di arrivo al tavolo (timer "En cours")
-- Impostato quando lo staff mette manualmente lo stato "En cours" (seated):
-- il timer del tavolo parte dall'arrivo reale, non dall'ora prenotata.

alter table public.reservations
  add column if not exists seated_at timestamptz;


-- ------------------------------------------------------------
-- #27 — 027_reservations_table_time.sql
-- ------------------------------------------------------------
-- #27 · Durata reale del tavolo (minuti)
-- Valorizzata quando la prenotazione diventa "Fini":
--  · Fini manuale  → minuti reali dall'arrivo (seated_at, altrimenti heure) al click
--  · auto-Fini     → durée du service + 15 min (il manager ha lasciato correre)
--  · no-show / annulée / ritorno a Confirmée → azzerata (null)

alter table public.reservations
  add column if not exists table_minutes integer;


-- ------------------------------------------------------------
-- #28 — 028_reservations_spent.sql
-- ------------------------------------------------------------
-- #28 · Addition della prenotazione (centesimi)
-- Inserita dallo staff nel modale dettagli quando la prenotazione è "Fini".
-- Legata al cliente tramite email/telefono (come le statistiche visite).

alter table public.reservations
  add column if not exists spent_cents integer;


-- ------------------------------------------------------------
-- #29 — 029_orders_source.sql
-- ------------------------------------------------------------
-- #29 · Origine dell'ordine
-- 'web' = checkout dal sito (default) · 'manual' = creato dallo staff
-- nella pagina Commandes (link di pagamento inviato via email).

alter table public.orders
  add column if not exists source text not null default 'web';


-- ------------------------------------------------------------
-- #30 — 030_orders_cancel_token.sql
-- ------------------------------------------------------------
-- #30 · Token di annullamento dell'ordine (link "Annuler ma commande")
-- Usato nell'email col link di pagamento (ordini manuali): il cliente può
-- annullare finché l'ordine è 'pending' (non pagato).

alter table public.orders
  add column if not exists cancel_token uuid not null default gen_random_uuid();


-- ------------------------------------------------------------
-- #31 — 031_clients_photo.sql
-- ------------------------------------------------------------
-- #31 · Foto del cliente (modale di modifica nella pagina Clients)

alter table public.clients
  add column if not exists photo_url text;


-- ------------------------------------------------------------
-- #32 — 032_clients_block.sql
-- ------------------------------------------------------------
-- #32 · Blocco prenotazioni per cliente
-- blocked = true → il WIDGET pubblico rifiuta le prenotazioni con la sua
-- email o il suo telefono. Gli ordini dal sito restano permessi (paga subito).

alter table public.clients
  add column if not exists blocked boolean not null default false;


-- ------------------------------------------------------------
-- #33 — 033_special_days_services.sql
-- ------------------------------------------------------------
-- #33 · Servizi attivi nei jours spéciaux "ouvert"
-- null = tutti i servizi (retro-compatibile con i giorni già salvati)
-- []   = nessun servizio: giorno aperto SOLO per ordinare
-- ["soir|18:00-21:30", ...] = solo i servizi selezionati (token key|from-to)

alter table public.special_days
  add column if not exists services jsonb;


-- ------------------------------------------------------------
-- #34 — 034_admin_notes_tags.sql
-- ------------------------------------------------------------
-- #34 — Tag sulle note admin
-- Colonna jsonb: lista di tag TESTUALI LIBERI, es. ["important","metro"].
-- I tre tag storici (important / recurrent / fournisseur) sono solo quelli che
-- l'admin propone gia' pronti e traduce; la colonna non li conosce e non ha
-- nessun vincolo. ⚠️ Percio' aggiungere un tag nuovo NON e' una migrazione:
-- chi cerca qui la tabella dei tag non la trova perche' non esiste, ed e'
-- voluto — una lista chiusa in SQL vorrebbe dire una migrazione per ogni
-- parola che a un ristoratore viene in mente.
-- Tabella gia' concessa a service_role: nessun GRANT necessario.
alter table public.admin_notes add column if not exists tags jsonb;


-- ------------------------------------------------------------
-- #35 — 035_brand_bucket.sql
-- ------------------------------------------------------------
-- #35 — Bucket Storage "brand" (loghi + favicon del cliente, pubblici)
-- Caricati da Reglages -> General; URL salvati in app_config
-- (brand_logo, brand_logo_negative, brand_logo_mono, brand_favicon).
insert into storage.buckets (id, name, public)
values ('brand', 'brand', true)
on conflict (id) do nothing;


-- ------------------------------------------------------------
-- #36 — 036_restaurant_tables.sql
-- ------------------------------------------------------------
-- #36 — Plan de salle: tavoli disegnati per section (Reglages -> Reservations)
-- Coordinate in unita' astratte (canvas 1000x600). zone = nome della section
-- in reservation_zones (se rinomini una section, i tavoli restano legati al
-- vecchio nome: per ora vanno ridisegnati o aggiornati a mano).
create table if not exists public.restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  zone text not null,
  name text not null,
  seats int not null default 4,
  shape text not null default 'square' check (shape in ('round', 'square', 'rect')),
  x real not null default 0,
  y real not null default 0,
  w real not null default 100,
  h real not null default 100,
  created_at timestamptz not null default now()
);

alter table public.restaurant_tables enable row level security;
grant select, insert, update, delete on public.restaurant_tables to service_role;


-- ------------------------------------------------------------
-- #37 — 037_reservations_tables.sql
-- ------------------------------------------------------------
-- #37 -- Plan de salle fase 2: tavoli assegnati automaticamente alla prenotazione.
-- jsonb = array di uuid (id di restaurant_tables), es. ["a1...", "b2..."].
-- null = nessuna assegnazione (plan mode spento alla creazione, oppure
-- nessuna combinazione libera -> l'admin ha bypassato l'avviso).
-- L'assegnazione e' ricalcolata a ogni modifica di data/ora/persone/section.

alter table public.reservations
  add column if not exists tables jsonb;


-- ------------------------------------------------------------
-- #38 — 038_lunch_menus.sql
-- ------------------------------------------------------------
-- #38 -- LUNCH: formules del mezzogiorno (tab Lunch della pagina Menu admin).
-- courses jsonb  = portate attive in ordine canonico: ["entree","plat","dessert"]
--                  (solo ["plat"] = Plat du jour)
-- items jsonb    = { entree: [menu_item_id...], plat: [...], dessert: [...] }
--                  (piatti SCELTI dal menu esistente)
-- combos jsonb   = combinazioni MANUALI col prezzo:
--                  [{ parts: ["entree","plat"], price_cents: 1650 }, ...]
-- date_from/date_to = intervallo di validita'; null = senza limite
create table if not exists public.lunch_menus (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Lunch',
  courses jsonb not null default '["plat"]'::jsonb,
  date_from date,
  date_to date,
  items jsonb not null default '{}'::jsonb,
  combos jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.lunch_menus enable row level security;
-- (nessuna policy: accesso solo con service key)

-- GRANT necessario perche' "Automatically expose new tables" e' OFF
grant select, insert, update, delete on public.lunch_menus to service_role;


-- ------------------------------------------------------------
-- #39 — 039_newsletter_schedule.sql
-- ------------------------------------------------------------
-- #39 -- NEWSLETTER programmate e ricorrenti (Marketing → Newsletter).
-- send_at    = invio una tantum (UTC); null se ricorrente
-- recur      = 'weekly' | 'monthly'; null se una tantum
-- recur_dow  = 1-7 (lunedì=1), per le settimanali
-- recur_day  = 1-28, per le mensili
-- recur_heure= ora LOCALE del ristorante (0-23)
-- segment    = 'tous' | 'nouveaux' | 'fr' | 'en' | 'top50' | 'resa' | 'commande'
create table if not exists public.newsletter_schedule (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  message text not null,
  image_url text,
  btn_label text,
  btn_url text,
  btn2_label text,
  btn2_url text,
  draft boolean not null default false,
  segment text not null default 'tous',
  send_at timestamptz,
  recur text,
  recur_dow int,
  recur_day int,
  recur_heure int not null default 10,
  active boolean not null default true,
  last_sent_at timestamptz,
  created_at timestamptz not null default now()
);

-- Idempotenti: per chi ha lanciato la #39 prima di bouton 2 / brouillons
alter table public.newsletter_schedule add column if not exists btn2_label text;
alter table public.newsletter_schedule add column if not exists btn2_url text;
alter table public.newsletter_schedule add column if not exists draft boolean not null default false;

-- Log invii: dati extra per le card "Derniers envois" (idempotenti)
alter table public.newsletter_log add column if not exists image_url text;
alter table public.newsletter_log add column if not exists message text;
alter table public.newsletter_log add column if not exists segment text;
alter table public.newsletter_log add column if not exists btn_label text;
alter table public.newsletter_log add column if not exists btn_url text;
alter table public.newsletter_log add column if not exists btn2_label text;
alter table public.newsletter_log add column if not exists btn2_url text;

alter table public.newsletter_schedule enable row level security;
-- (nessuna policy: accesso solo con service key)

-- GRANT necessario perche' "Automatically expose new tables" e' OFF
grant select, insert, update, delete on public.newsletter_schedule to service_role;


-- ------------------------------------------------------------
-- #40 — 040_admin_docs_meta.sql
-- ------------------------------------------------------------
-- #40 -- METADATI dei documents dell'ADMIN (pagina Admin → tab Documents).
-- Una riga per documento (chiave = "categoria/nomefile.pdf" nel bucket
-- documents). Usata sopratutto per i CONTRATTI: email di riferimento,
-- data di scadenza e preavviso di recesso.
create table if not exists public.admin_docs_meta (
  path text primary key,
  email text,
  expires date,
  notice_value int,
  notice_unit text,               -- 'jours' | 'mois'
  resiliation_at timestamptz,     -- quando la disdetta e' stata richiesta via email
  updated_at timestamptz not null default now()
);

-- Idempotente: per chi ha lanciato la #40 prima del bottone di disdetta
alter table public.admin_docs_meta add column if not exists resiliation_at timestamptz;

alter table public.admin_docs_meta enable row level security;
-- (nessuna policy: accesso solo con service key)

-- GRANT necessario perche' "Automatically expose new tables" e' OFF
grant select, insert, update, delete on public.admin_docs_meta to service_role;


-- ------------------------------------------------------------
-- #41 — 041_orders_refund.sql
-- ------------------------------------------------------------
-- ============================================================
-- #41 — Rimborsi ordini (Stripe).
-- Traccia il totale già rimborsato (per rimborsi parziali cumulativi),
-- l'ora dell'ultimo rimborso e l'id dell'ultimo refund Stripe.
-- Evita doppi rimborsi e permette di mostrare lo stato "Remboursé".
-- Idempotente.
-- ============================================================
alter table public.orders add column if not exists refunded_cents integer not null default 0;
alter table public.orders add column if not exists refunded_at   timestamptz;
alter table public.orders add column if not exists last_refund_id text;


-- ------------------------------------------------------------
-- #42 — 042_reservations_client_action.sql
-- ------------------------------------------------------------
-- ============================================================
-- #42 — Traccia le azioni del CLIENTE sulle prenotazioni (annullo / modifica dal
-- link nell'email) per il toast live nell'admin: `client_action_at` viene
-- valorizzato SOLO dagli endpoint pubblici (/api/reservation DELETE e PUT),
-- mai dalle azioni dello staff. Il poller admin confronta questo timestamp
-- per avvisare "Réservation annulée / modifiée" e ricaricare la lista.
-- Colonna su tabella già concessa a service_role → nessun GRANT nuovo.
-- Idempotente.
-- ============================================================
alter table public.reservations
  add column if not exists client_action_at timestamptz;


-- ------------------------------------------------------------
-- #43 — 043_reservations_recontact.sql
-- ------------------------------------------------------------
-- #43 — Flag "à recontacter" sulle prenotazioni.
-- Valorizzato quando, chiudendo una SECTION (Fermeture exceptionnelle), il
-- ristoratore sceglie di richiamare a voce il cliente (non spostato, non annullato).
-- Colonna su tabella gia' concessa a service_role -> nessun GRANT nuovo. Idempotente.
alter table public.reservations
  add column if not exists recontact boolean not null default false;


-- ------------------------------------------------------------
-- #44 — 044_push_subscriptions.sql
-- ------------------------------------------------------------
-- #44 — Iscrizioni push (PWA admin). Ogni device/browser del ristoratore che
-- attiva le notifiche salva qui la sua subscription (endpoint + chiavi). Le
-- iscrizioni scadute (404/410) vengono ripulite in automatico all'invio.
-- Solo service key. Idempotente.
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_email text,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
grant select, insert, update, delete on public.push_subscriptions to service_role;


-- ------------------------------------------------------------
-- #45 — 045_gift_cards.sql
-- ------------------------------------------------------------
-- ============================================================
-- #45 — Buoni regalo (Marketing → Bons cadeaux)
--
-- Un buono regalo è VALORE PREPAGATO (non uno sconto come i coupons):
-- ha un saldo che si scala man mano, usabile ONLINE (al checkout) o
-- A MANO in sala (riscatto dall'admin). Fase 1: generati dall'admin.
-- Fase 2 (predisposta): acquisto online del cliente (buyer_email,
-- stripe_session_id, source='purchase').
--
--  - code / code_norm   : codice del buono (code_norm = lower(trim), UNIQUE
--                         per lookup case-insensitive).
--  - initial_cents      : valore iniziale in centesimi.
--  - balance_cents      : saldo residuo (parte = initial_cents, scala coi
--                         riscatti; 0 = esaurito). Fonte di verità = ledger.
--  - active             : attivo / sospeso (blocca l'uso senza cancellare).
--  - expires_at         : scadenza opzionale (null = nessuna).
--  - source             : 'admin' (generato) | 'purchase' (comprato online, fase 2).
--  - recipient_name/email, sender_name, message : dati del regalo (email opz.).
--  - buyer_email, stripe_session_id : fase 2 (acquisto online).
--  - created_by         : email admin che l'ha generato.
-- Solo service key. Idempotente.
-- ============================================================
create table if not exists public.gift_cards (
  id                uuid primary key default gen_random_uuid(),
  code              text not null,
  code_norm         text not null unique,
  initial_cents     integer not null check (initial_cents > 0),
  balance_cents     integer not null check (balance_cents >= 0),
  active            boolean not null default true,
  expires_at        date,
  source            text not null default 'admin'
                      check (source in ('admin','purchase')),
  recipient_name    text,
  recipient_email   text,
  recipient_phone   text,
  sender_name       text,
  sender_email      text,
  sender_phone      text,
  message           text,
  ship              boolean not null default false,
  ship_address      text,
  ship_zip          text,
  ship_city         text,
  ship_country      text,
  shipping_cents    integer not null default 0,
  payment_method    text not null default 'cash'
                      check (payment_method in ('cash','card','link')),
  paid              boolean not null default true,
  paid_at           timestamptz,
  pay_token         uuid not null default gen_random_uuid(),
  buyer_email       text,
  stripe_session_id text,
  created_by        text,
  created_at        timestamptz not null default now()
);
create index if not exists idx_gift_cards_code_norm on public.gift_cards (code_norm);
alter table public.gift_cards enable row level security;
grant select, insert, update, delete on public.gift_cards to service_role;
-- Colonna aggiunta dopo il primo rilascio: idempotente per tabelle già create.
alter table public.gift_cards add column if not exists recipient_phone text;
-- #70: lingue di mittente/destinatario (email + PDF). NULL = default sito pubblico.
alter table public.gift_cards add column if not exists sender_lang    text;
alter table public.gift_cards add column if not exists recipient_lang text;
alter table public.gift_cards add column if not exists sender_email text;
alter table public.gift_cards add column if not exists sender_phone text;
alter table public.gift_cards add column if not exists ship boolean not null default false;
alter table public.gift_cards add column if not exists ship_address text;
alter table public.gift_cards add column if not exists ship_zip text;
alter table public.gift_cards add column if not exists ship_city text;
alter table public.gift_cards add column if not exists ship_country text;
alter table public.gift_cards add column if not exists shipping_cents integer not null default 0;
alter table public.gift_cards add column if not exists payment_method text not null default 'cash';
alter table public.gift_cards add column if not exists paid boolean not null default true;
alter table public.gift_cards add column if not exists paid_at timestamptz;
alter table public.gift_cards add column if not exists pay_token uuid not null default gen_random_uuid();
create index if not exists idx_gift_cards_pay_token on public.gift_cards (pay_token);

-- ------------------------------------------------------------
-- Registro dei riscatti (ledger). Il saldo = initial - somma(amount).
-- kind 'online' = scalato a un ordine (order_id valorizzato); kind
-- 'manual' = riscatto in sala dall'admin (note libera). Idempotente.
-- ------------------------------------------------------------
create table if not exists public.gift_card_redemptions (
  id            uuid primary key default gen_random_uuid(),
  gift_card_id  uuid not null references public.gift_cards(id) on delete cascade,
  amount_cents  integer not null check (amount_cents > 0),
  kind          text not null default 'manual'
                  check (kind in ('online','manual')),
  order_id      uuid,
  note          text,
  created_by    text,
  created_at    timestamptz not null default now()
);
create index if not exists idx_gcr_card on public.gift_card_redemptions (gift_card_id);
alter table public.gift_card_redemptions enable row level security;
grant select, insert, update, delete on public.gift_card_redemptions to service_role;

-- ------------------------------------------------------------
-- Colonne su ORDERS per registrare il buono usato online (fase B),
-- come per i coupons. Sicuro rilanciarle (IF NOT EXISTS).
-- ------------------------------------------------------------
alter table public.orders add column if not exists gift_card_id uuid;
alter table public.orders add column if not exists gift_card_code text;
alter table public.orders add column if not exists gift_card_cents integer not null default 0;
create index if not exists idx_orders_gift on public.orders (gift_card_id) where gift_card_id is not null;


-- ------------------------------------------------------------
-- #46 — 046_gift_card_orders.sql
-- ------------------------------------------------------------
-- ============================================================
-- #46 — Ordini di BUONI FISICI acquistati dal ristoratore presso MOODD.
--
-- Il ristoratore compra dei cartoncini "bon cadeau" stampati da MOODD
-- (Marketing → Bons cadeaux → « Acheter des bons »). Il pagamento va sullo
-- Stripe di MOODD (MOODD_STRIPE_SECRET_KEY), come i crediti newsletter —
-- NON sullo Stripe del ristorante. L'indirizzo di spedizione è raccolto
-- da Stripe Checkout.
--
--  - qty / amount_cents  : quantità del pack e prezzo pagato.
--  - stripe_session_id   : sessione Checkout (UNIQUE = idempotenza).
--  - status              : 'pending' alla creazione → 'paid' alla conferma.
--  - shipped_at          : quando MOODD ha spedito (uso interno).
-- Solo service key. Idempotente.
-- ============================================================
create table if not exists public.gift_card_orders (
  id                uuid primary key default gen_random_uuid(),
  qty               integer not null check (qty > 0),
  amount_cents      integer not null check (amount_cents >= 0),
  stripe_session_id text unique,
  status            text not null default 'pending'
                      check (status in ('pending','paid','cancelled')),
  buyer_email       text,
  shipped_at        timestamptz,
  created_at        timestamptz not null default now()
);
create index if not exists idx_gc_orders_status on public.gift_card_orders (status);
alter table public.gift_card_orders enable row level security;
grant select, insert, update, delete on public.gift_card_orders to service_role;


-- ------------------------------------------------------------
-- #47 — 047_traffic.sql
-- ------------------------------------------------------------
-- ============================================================
-- #47 — Analytics interne (Statistiques → Google : Sources de trafic)
--
-- Analytics FIRST-PARTY, sans cookie et sans donnée personnelle : on
-- enregistre juste, à chaque ARRIVÉE sur le site public, la provenance
-- (Google / Facebook / Instagram / Direct / …) déduite du référent ou
-- du paramètre utm_source. Aucune IP, aucun identifiant → pas de
-- bandeau de consentement nécessaire.
--
-- Écrit UNIQUEMENT par /api/track (clé service). Les navigations
-- internes ne sont pas comptées (le client ne beacon que les entrées).
--   - source   : catégorie normalisée (google, facebook, instagram,
--                direct, tiktok, x, autre, …)
--   - ref_host : hôte brut du référent (pour détailler « autre »)
-- ============================================================

create table if not exists public.page_views (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  path        text        not null default '',
  source      text        not null default 'autre',
  ref_host    text        not null default ''
);

create index if not exists page_views_created_idx on public.page_views (created_at);
create index if not exists page_views_source_idx  on public.page_views (source);

-- RLS activé sans policy : seul le rôle service (clé serveur) peut lire/écrire.
alter table public.page_views enable row level security;

-- ⚠️ IL GRANT, che qui mancava (06/10/2026). In questi progetti Supabase
-- «Automatically expose new tables» e' SPENTO: senza questa riga `POST
-- /api/track` scrive nel vuoto con un 42501 e la pagina Trafic resta vuota
-- per sempre, senza un errore da nessuna parte. Stessa mancanza trovata su
-- `print_tickets`, in sala, con un ordine pagato davanti.
grant select, insert, update, delete on public.page_views to service_role;

-- Agrégation des sources sur une période (évite le plafond de 1000 lignes
-- d'un select côté client). Retourne source + nombre de visites.
create or replace function public.traffic_sources(since timestamptz)
returns table(source text, count bigint)
language sql
stable
as $$
  select pv.source, count(*)::bigint as count
  from public.page_views pv
  where pv.created_at >= since
  group by pv.source
  order by count desc
$$;


-- ------------------------------------------------------------
-- #48 — 048_reservation_reminder.sql
-- ------------------------------------------------------------
-- ============================================================
-- #48 — Rappel client 3 h avant la réservation
--
-- Un email de RAPPEL est envoyé au CLIENT ~3 h avant sa réservation,
-- UNIQUEMENT si elle a été prise pour un jour FUTUR (pas le jour même).
-- Rappel simple : aucun bouton modifier/annuler.
-- Envoi piloté par le cron /api/cron/reservation-reminders (lit toujours
-- l'état à jour → une résa annulée/modifiée n'envoie rien de faux).
--   - reminder_sent_at : horodatage de l'envoi (NULL = pas encore envoyé),
--                        empêche tout doublon.
-- ============================================================
alter table public.reservations
  add column if not exists reminder_sent_at timestamptz;


-- ------------------------------------------------------------
-- #49 — 049_orders_manual_payment.sql
-- ------------------------------------------------------------
-- #49 · Ordini manuali pagati di persona + lingue email estese
--
-- Due modifiche a orders, entrambe idempotenti:
--
-- 1) LINGUE. Toglie il vecchio check che limitava orders.lang a ('fr','en').
--    Ora le email d'ordine esistono in fr/en/it/nl/es (lingue pubbliche), come
--    già fa reservations.lang (che non ha alcun check). Senza questa modifica
--    un ordine con lang it/nl/es verrebbe RIFIUTATO dal database.
--
-- 2) PAGAMENTO. Aggiunge payment_method: come è stato pagato l'ordine.
--      'link' = link di pagamento Stripe inviato via email (flusso storico)
--      'cash' = contanti, pagato in cassa (ordine creato già 'paid')
--      'card' = carta, pagato in cassa (ordine creato già 'paid')
--      null   = ordini online/storici senza metodo registrato
--
-- Idempotente: si può rilanciare senza danni.

-- 1) Lingue: via il check fr/en (il nome del constraint è quello auto-generato
--    da Postgres per un check inline sulla colonna). "if exists" = nessun errore
--    se è già stato tolto.
alter table public.orders drop constraint if exists orders_lang_check;

-- 2) Metodo di pagamento.
alter table public.orders
  add column if not exists payment_method text
    check (payment_method in ('cash', 'card', 'link'));


-- ------------------------------------------------------------
-- #50 — 050_orders_modifica_diff.sql
-- ------------------------------------------------------------
-- ============================================================
-- #50 — Modifica ordini: differenza di importo dopo una modifica.
-- Quando lo staff modifica un ordine GIA' PAGATO ONLINE (sito o payment link):
--   - se il totale AUMENTA  -> supplement_due_cents = differenza da incassare
--     (mail al cliente con link Stripe; il webhook azzera e segna
--      supplement_paid_at quando il cliente paga il supplemento);
--   - se il totale DIMINUISCE -> refund_due_cents = differenza da rimborsare
--     (bottone "Rembourser la difference" sulla card, 1 clic).
-- Un solo lato e' attivo alla volta (netting nel PUT /api/admin/orders).
-- Idempotente.
-- ============================================================
alter table public.orders add column if not exists supplement_due_cents integer not null default 0;
alter table public.orders add column if not exists supplement_paid_at    timestamptz;
alter table public.orders add column if not exists refund_due_cents       integer not null default 0;


-- ------------------------------------------------------------
-- #51 — 051_lunch_hide_by_course.sql
-- ------------------------------------------------------------
-- #51 — Nascondere i piatti del lunch dal menu pubblico PER SINGOLA PORTATA.
-- Estende (senza sostituire) il vecchio flag globale hide_items:
--   { "entree": true, "plat": false, "dessert": true }
-- Se la colonna manca, il codice ricade automaticamente su hide_items
-- (degrada senza errori). I menù FISSI (set_menus) non hanno bisogno di
-- migrazione: il flag "hide" per portata viaggia dentro il JSON `courses`.
alter table lunch_menus add column if not exists hide_by_course jsonb;


-- ------------------------------------------------------------
-- #52 — 052_agenda_events.sql
-- ------------------------------------------------------------
-- ============================================================
-- #52 — Tabella `agenda_events` — Eventi / Agenda del ristorante
-- (admin RestoHub → Agenda). Ogni evento: titolo, immagine
-- principale, descrizione, galleria di immagini, data singola o
-- intervallo di date, link esterni e flag RSVP (inscriptions).
-- Le immagini usano il bucket Storage `popups` (già esistente).
-- Prima iterazione: solo gestione admin (nessun rendering pubblico).
-- Solo service key. Idempotente.
-- ============================================================
create table if not exists public.agenda_events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  body        text,                          -- descrizione / testo
  image_url   text,                          -- immagine principale
  gallery     jsonb not null default '[]',   -- ["url", ...]
  date_start  date not null,                 -- data (o inizio intervallo)
  date_end    date,                          -- fine intervallo (null = un solo giorno)
  links       jsonb not null default '[]',   -- [{ "label": "...", "url": "https://..." }]
  rsvp        boolean not null default false, -- inscriptions attive sì/no
  active      boolean not null default true,  -- pubblicato / bozza
  created_at  timestamptz not null default now()
);

-- Ordinamento tipico: per data dell'evento
create index if not exists agenda_events_date_idx on public.agenda_events (date_start);

alter table public.agenda_events enable row level security;
-- (nessuna policy: accesso solo con service key)

grant select, insert, update, delete on public.agenda_events to service_role;

-- Le immagini (principale + galleria) riusano il bucket `popups`
insert into storage.buckets (id, name, public)
values ('popups', 'popups', true)
on conflict (id) do nothing;


-- ------------------------------------------------------------
-- #53 — 053_agenda_events_i18n.sql
-- ------------------------------------------------------------
-- #53 — Traduzioni di titolo e descrizione degli eventi (agenda) per lingua del sito.
alter table public.agenda_events add column if not exists title_i18n jsonb;
alter table public.agenda_events add column if not exists body_i18n jsonb;

-- Descrizione LUNGA (per la pagina dettaglio) tradotta + numero max iscrizioni RSVP.
alter table public.agenda_events add column if not exists body_long_i18n jsonb;
alter table public.agenda_events add column if not exists rsvp_max int;


-- ------------------------------------------------------------
-- #54 — 054_clients_lang.sql
-- ------------------------------------------------------------
-- #54 — Colonna lingua del cliente (per le email di conferma nella lingua giusta
-- e per la colonna/i filtri Lingua nella pagina Clienti).
-- Idempotente: sicura da rilanciare.
alter table public.clients add column if not exists lang text;


-- ------------------------------------------------------------
-- #55 — 055_menu_sold_out.sql
-- ------------------------------------------------------------
-- #55 — Stato "esaurito" di un piatto (temporaneamente non disponibile).
-- Distinto da `available` (visibile sul sito) e `orderable` (ordinabile):
-- un piatto esaurito resta in carta ma è segnalato come non disponibile.
-- Idempotente.
alter table public.menu_items add column if not exists sold_out boolean not null default false;


-- ------------------------------------------------------------
-- #56 — 056_menu_i18n.sql
-- ------------------------------------------------------------
-- #56 — Traduzioni per i piatti nelle lingue del sito pubblico.
-- name_i18n / desc_i18n = { "fr": "...", "en": "...", "it": "..." } (solo lingue attive).
-- `name` resta il nome canonico (lingua predefinita, usato in ordini/cucina).
-- description_fr / description_en restano allineate (retro-compatibilità menu pubblico legacy).
-- Idempotente.
alter table public.menu_items add column if not exists name_i18n jsonb not null default '{}'::jsonb;
alter table public.menu_items add column if not exists desc_i18n jsonb not null default '{}'::jsonb;


-- ------------------------------------------------------------
-- #57 — 057_menu_subcategories.sql
-- ------------------------------------------------------------
-- #57 — Sotto-categorie del menu (fino a 3 livelli sotto la categoria radice).
-- Gerarchia su menu_categories: parent_id (null = radice) + depth (0..3).
-- I piatti restano collegati alla sezione per NOME (menu_items.category),
-- quindi i nomi delle sezioni restano UNICI (constraint esistente invariata).
-- Idempotente.
alter table public.menu_categories
  add column if not exists parent_id uuid references public.menu_categories(id) on delete restrict;
alter table public.menu_categories
  add column if not exists depth integer not null default 0;
create index if not exists idx_menu_categories_parent on public.menu_categories(parent_id);


-- ------------------------------------------------------------
-- #58 — 058_menu_categories_i18n.sql
-- ------------------------------------------------------------
-- #58 — Traduzioni del nome delle sezioni/categorie per lingua del sito pubblico.
-- Per le categorie STANDARD viene riempito dal dizionario (fisso); per quelle
-- personalizzate lo inserisce il ristoratore.
alter table public.menu_categories add column if not exists name_i18n jsonb;


-- ------------------------------------------------------------
-- #59 — 059_lunch_i18n.sql
-- ------------------------------------------------------------
-- #59 — Traduzioni del nome del lunch (formule del mezzogiorno) per lingua del sito pubblico.
-- Chiavi = codici lingua (fr,en,it,nl,es); valori = nome tradotto.
alter table lunch_menus add column if not exists name_i18n jsonb;


-- ------------------------------------------------------------
-- #60 — 060_lunch_hide_items.sql
-- ------------------------------------------------------------
-- #60 — Switch per nascondere dal menu pubblico i piatti inseriti in un lunch/formula.
-- Quando true e il lunch è attivo (e nel range di date), i suoi piatti non
-- compaiono più nella lista del menu pubblico.
alter table lunch_menus add column if not exists hide_items boolean default false;


-- ------------------------------------------------------------
-- #61 — 061_set_menus.sql
-- ------------------------------------------------------------
-- #61 — Menù fissi (tab « Menù » della pagina Menu admin) — menu à prix fixe.
-- Prezzo unico + eventuale supplemento vini; portate personalizzabili (nomi
-- liberi), ognuna con piatti a scelta (id di menu_items). Traduzioni nome e
-- descrizione per lingua del sito pubblico. hide_items: nasconde dal menu
-- pubblico i piatti inseriti (come il lunch).
create table if not exists public.set_menus (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Menu',
  name_i18n jsonb,
  desc_i18n jsonb,
  image_url text,
  courses jsonb not null default '[]'::jsonb,   -- [{ "name": "...", "items": ["uuid", ...] }]
  price_cents int not null default 0,
  wine_supplement_cents int,
  date_from date,
  date_to date,
  active boolean not null default true,
  hide_items boolean not null default false,
  is_draft boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.set_menus enable row level security;
-- (nessuna policy: accesso solo con service key)

-- GRANT necessario perche' "Automatically expose new tables" e' OFF
grant select, insert, update, delete on public.set_menus to service_role;


-- ------------------------------------------------------------
-- #62 — 062_set_menus_draft.sql
-- ------------------------------------------------------------
-- #62 — Stato bozza per i menù fissi: consente di salvare e continuare più tardi
-- un menù incompleto (non pubblicato). is_draft=true => bozza.
alter table set_menus add column if not exists is_draft boolean default false;


-- ------------------------------------------------------------
-- #63 — 063_set_menus_grant.sql
-- ------------------------------------------------------------
-- #63 — La tabella set_menus è stata creata senza GRANT: senza questo, ogni query
-- del service_role dà "permission denied for table set_menus" (SQLSTATE 42501),
-- perché nel progetto "Automatically expose new tables" è OFF.
alter table public.set_menus enable row level security;
grant select, insert, update, delete on public.set_menus to service_role;


-- ------------------------------------------------------------
-- #64 — 064_menu_seasonal.sql
-- ------------------------------------------------------------
-- #64 — Badge "stagionale" per piatti e bevande. Idempotente.
alter table public.menu_items add column if not exists is_seasonal boolean not null default false;


-- ------------------------------------------------------------
-- #65 — 065_popups_i18n.sql
-- ------------------------------------------------------------
-- #65 — Pop-up multilingua: traduzioni per lingua del sito (stesso schema di agenda_events).
alter table public.popups add column if not exists title_i18n      jsonb;
alter table public.popups add column if not exists body_i18n       jsonb;
alter table public.popups add column if not exists btn1_label_i18n jsonb;
alter table public.popups add column if not exists btn2_label_i18n jsonb;

-- Migra i dati FR/EN esistenti nelle mappe i18n (una tantum, idempotente).
update public.popups set
  title_i18n = coalesce(title_i18n, '{}'::jsonb)
    || case when coalesce(title,'')    <> '' then jsonb_build_object('fr', title)    else '{}'::jsonb end
    || case when coalesce(title_en,'') <> '' then jsonb_build_object('en', title_en) else '{}'::jsonb end,
  body_i18n = coalesce(body_i18n, '{}'::jsonb)
    || case when coalesce(body,'')     <> '' then jsonb_build_object('fr', body)     else '{}'::jsonb end
    || case when coalesce(body_en,'')  <> '' then jsonb_build_object('en', body_en)  else '{}'::jsonb end,
  btn1_label_i18n = coalesce(btn1_label_i18n, '{}'::jsonb)
    || case when coalesce(btn1_label,'')    <> '' then jsonb_build_object('fr', btn1_label)    else '{}'::jsonb end
    || case when coalesce(btn1_label_en,'') <> '' then jsonb_build_object('en', btn1_label_en) else '{}'::jsonb end,
  btn2_label_i18n = coalesce(btn2_label_i18n, '{}'::jsonb)
    || case when coalesce(btn2_label,'')    <> '' then jsonb_build_object('fr', btn2_label)    else '{}'::jsonb end
    || case when coalesce(btn2_label_en,'') <> '' then jsonb_build_object('en', btn2_label_en) else '{}'::jsonb end
where title_i18n is null;


-- ------------------------------------------------------------
-- #66 — 066_popups_position.sql
-- ------------------------------------------------------------
-- #66 — Posizione del pop-up sullo schermo: center | bottom-left | bottom-center | bottom-right
alter table public.popups add column if not exists position text not null default 'center';


-- ------------------------------------------------------------
-- #67 — 067_google_reviews.sql
-- ------------------------------------------------------------
-- #67 — Recensioni Google importate dalla scheda Business Profile del cliente.
-- Cache locale: la pagina admin legge SEMPRE da qui (istantaneo); la
-- sincronizzazione con Google avviene "Sincronizza ora" + cron orario.
-- Idempotente: rilanciarla e' sicuro.
create table if not exists public.google_reviews (
  review_id     text primary key,          -- id stabile della recensione
  name          text not null,             -- resource name v4 completo (accounts/../locations/../reviews/..)
  author        text,
  photo         text,
  rating        int,                        -- 1..5
  comment       text,
  create_time   timestamptz,
  update_time   timestamptz,
  reply_comment text,                        -- risposta del ristorante (null = da rispondere)
  reply_time    timestamptz,
  synced_at     timestamptz default now()
);

create index if not exists google_reviews_create_idx on public.google_reviews (create_time desc);

alter table public.google_reviews enable row level security;
grant select, insert, update, delete on public.google_reviews to service_role;

-- Chiavi usate in app_config (testo):
--   google_location        -> "accounts/{id}/locations/{id}" (percorso v4)
--   google_location_title  -> nome leggibile della scheda
--   google_rating          -> voto medio (es. "4.6")
--   google_review_count    -> numero totale recensioni
--   google_reviews_synced_at -> ISO ultima sincronizzazione


-- ------------------------------------------------------------
-- #68 — 068_print_orders.sql
-- ------------------------------------------------------------
-- ============================================================
-- #68 — PRINT_ORDERS — ordini di prodotti stampati che il ristoratore
-- acquista da MOODD (menu, biglietti da visita, ecc.).
--
-- Pagato sullo Stripe di MOODD (MOODD_STRIPE_SECRET_KEY), come i buoni
-- fisici e i crediti newsletter — NON sullo Stripe del ristorante.
-- L'indirizzo di spedizione è raccolto da Stripe Checkout.
--
--  - product_slug/label : snapshot del prodotto al momento dell'ordine.
--  - qty                : quantità del lotto scelto (es. 100 copie).
--  - amount_cents       : prezzo pagato per il lotto (snapshot).
--  - meta               : caratteristiche (formato/pagine/carta/colore) snapshot.
--  - stripe_session_id  : sessione Checkout (UNIQUE = idempotenza).
--  - status             : 'pending' alla creazione → 'paid' alla conferma.
--  - shipped_at         : quando MOODD ha spedito (uso interno).
-- Solo service key. Idempotente.
-- ============================================================
create table if not exists public.print_orders (
  id                uuid primary key default gen_random_uuid(),
  product_slug      text not null,
  product_label     text not null,
  qty               integer not null check (qty > 0),
  amount_cents      integer not null check (amount_cents >= 0),
  meta              jsonb not null default '{}'::jsonb,
  stripe_session_id text unique,
  status            text not null default 'pending'
                      check (status in ('pending','paid','cancelled')),
  buyer_email       text,
  paid_at           timestamptz,
  shipped_at        timestamptz,
  created_at        timestamptz not null default now()
);
create index if not exists idx_print_orders_status on public.print_orders (status);
alter table public.print_orders enable row level security;
grant select, insert, update, delete on public.print_orders to service_role;


-- ------------------------------------------------------------
-- #69 — 069_reservations_extra_minutes.sql
-- ------------------------------------------------------------
-- ============================================================
-- #69 — reservations.extra_minutes — minuti di ESTENSIONE del tavolo aggiunti
-- dal ristoratore dal modale (+15/+30/+45). La finestra effettiva del
-- tavolo diventa: heure + durée(service) + extra_minutes.
-- Usato da: fase/timer (admin), auto-Fini, disponibilità pubblica, piano sala.
-- Idempotente.
-- ============================================================
alter table public.reservations
  add column if not exists extra_minutes integer not null default 0;


-- ------------------------------------------------------------
-- #70 — 070_gift_cards_langs.sql
-- ------------------------------------------------------------
-- ============================================================
-- #70 — Lingua di MITTENTE e DESTINATARIO su un buono regalo.
--
-- Le email dei buoni (offrant/destinataire) e il PDF stampabile vanno
-- inviati nella LINGUA DELLA PERSONA, scelta nel modale di creazione.
-- Il PDF è generato ON-DEMAND (/api/bon-pdf, quando il destinatario apre
-- il link), quindi la lingua del destinatario DEVE essere persistita qui,
-- non basta al momento dell'invio.
--
--  - sender_lang    : lingua dell'email all'offrant (chi offre).
--  - recipient_lang : lingua dell'email al destinataire E del PDF.
-- NULL = usa la lingua predefinita del sito pubblico (public_lang_default).
-- Valori attesi = codici lingua pubblici (fr/en/it/nl/es). Idempotente.
-- ============================================================
alter table public.gift_cards
  add column if not exists sender_lang    text,
  add column if not exists recipient_lang text;


-- ------------------------------------------------------------
-- #71 — 071_menu_variants.sql
-- ------------------------------------------------------------
-- ============================================================
-- #71 — MENU_ITEMS.variants — formati/varianti di un piatto
--
-- Un piatto può essere venduto in più formati mutuamente esclusivi
-- (pizza 30/40 cm, vino calice/bottiglia, porzione piccola/grande).
-- Il cliente ne sceglie UNO. Ogni formato ha il PROPRIO prezzo.
--
-- Forma del jsonb (array, ordine = ordine di visualizzazione):
--   [
--     { "key": "30",
--       "label_i18n": { "fr": "30 cm", "en": "30 cm", "it": "30 cm" },
--       "price_cents": 1200,
--       "orderable": true,
--       "sold_out": false },
--     { "key": "40", "label_i18n": { "fr": "40 cm" }, "price_cents": 1600,
--       "orderable": true, "sold_out": false }
--   ]
--
-- Regole:
--  - variants = []  -> comportamento invariato: il piatto ha un prezzo unico
--                      (price_cents). Nessun cliente esistente cambia.
--  - variants ≠ []  -> price_cents diventa il prezzo "a partire da" e il
--                      prezzo incassato è SEMPRE quello della variante scelta,
--                      risolto lato server (il browser manda solo la chiave).
--  - "orderable": false -> il formato si vede nel menu vetrina ma non è
--                      ordinabile online (come orderable sul piatto).
--  - "sold_out": true  -> finito adesso: resta in carta col badge «Épuisé»,
--                      il bottone è disattivato e il checkout lo rifiuta.
--                      Stesso significato di menu_items.sold_out (#55).
--  - "key" è stabile e unica dentro il piatto: è ciò che viaggia negli ordini.
--
-- Idempotente.
-- ============================================================

alter table public.menu_items
  add column if not exists variants jsonb not null default '[]'::jsonb;

-- Deve essere un array (mai un oggetto o uno scalare).
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'menu_items_variants_array'
  ) then
    alter table public.menu_items
      add constraint menu_items_variants_array
      check (jsonb_typeof(variants) = 'array');
  end if;
end $$;


-- ------------------------------------------------------------
-- #72 — 072_admin_docs_lang.sql
-- ------------------------------------------------------------
-- ============================================================
-- #72 — ADMIN_DOCS_META.lang : lingua della lettera di disdetta
--
-- La richiesta formale di résiliation di un contratto parte dall'admin e
-- arriva al FORNITORE, non al ristoratore. Quindi non segue `admin_lang`:
-- segue la lingua del destinatario, che si sceglie sul documento stesso
-- (Réglages -> Documents -> contratto -> "Lingua della lettera").
--
-- NULL / colonna assente = comportamento storico: la lettera parte nella
-- lingua dell'admin. Nessun documento esistente cambia.
--
-- Idempotente.
-- ============================================================

alter table public.admin_docs_meta
  add column if not exists lang text;


-- ------------------------------------------------------------
-- #73 — 073_locations.sql
-- ------------------------------------------------------------
-- ============================================================
-- #73 — MULTI-SEDE, passo 1: lo SCHEMA. Nessun cambiamento visibile.
--
-- Disegno (deciso 08/09/2026, dettagliato 13/09/2026):
--   UNA sola installazione, `location_id` su tutte le tabelle,
--   e **NULL significa «vale per tutte le sedi»**.
--
-- Conseguenza che rende questa migrazione sicura: la colonna nasce
-- NULLABLE e senza default, quindi le righe che esistono oggi restano
-- tutte a NULL. Per un cliente con un punto solo NULL e' la verita', e
-- niente cambia comportamento. Chi ha una sede sola non se ne accorge.
--
-- ⚠️ `location_id` resta nullable ANCHE sulle tabelle che sono sempre di
-- una sede (orders, reservations…). Verrebbe voglia di metterle NOT NULL
-- per farsi proteggere dal database, ma le righe dei quattro clienti
-- attuali sono a NULL e sono corrette cosi'. La disciplina sta nel
-- codice, in un punto solo, non nel vincolo.
--
-- NON tocca nessuna chiave primaria. Le due tabelle la cui PK e' un
-- identificatore naturale (`app_config.key`, `settings.day_of_week`)
-- restano intatte: la variante per sede vive in una tabella di
-- SOVRASCRITTURA (in fondo). Stessa forma che avra' l'esaurito del menu:
-- riga assente = vale quella del marchio.
--
-- Idempotente: rilanciarla e' sicuro.
-- ============================================================

-- ------------------------------------------------------------
-- 1. LOCATIONS — le sedi. Vuota = installazione a sede unica.
--    Una sede non e' un nome: e' una societa' con un indirizzo, un
--    fuso, una scheda Google e uno slug sul sito pubblico.
-- ------------------------------------------------------------
create table if not exists public.locations (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,              -- «Jourdan»
  slug               text not null unique,       -- «jourdan» → URL pubblico
  address            text    not null default '',
  postcode           text    not null default '',
  city               text    not null default '',
  phone              text    not null default '',
  email              text    not null default '',
  timezone           text    not null default 'Europe/Brussels',
  company_name       text    not null default '', -- societa' che fattura qui
  company_vat        text    not null default '',
  google_location    text,                        -- "accounts/../locations/.." della SUA scheda
  image_url          text,                        -- foto o logo della sede (bucket `brand`, cartella sedi/)
  sort_order         integer not null default 0,
  active             boolean not null default true,
  created_at         timestamptz not null default now()
);

-- Aggiunta dopo la prima esecuzione: chi aveva gia' lanciato questo file
-- (450 Gradi, 13/09) lo rilancia e si prende solo la colonna nuova.
alter table public.locations add column if not exists image_url text;

create index if not exists locations_order_idx on public.locations (sort_order, name);

alter table public.locations enable row level security;
grant select, insert, update, delete on public.locations to service_role;

-- ------------------------------------------------------------
-- 2. location_id SU TUTTE LE TABELLE
--    `on delete restrict`: cancellare una sede NON deve portarsi via
--    i suoi ordini. Prima si spostano o si archiviano, poi si cancella.
--    app_config e settings sono ESCLUSE di proposito (punto 5).
-- ------------------------------------------------------------
do $$
declare
  t text;
  tabelle text[] := array[
    'admin_docs_meta', 'admin_notes', 'agenda_events', 'clients', 'coupons',
    'gift_card_orders', 'gift_card_redemptions', 'gift_cards', 'google_reviews',
    'lunch_menus', 'menu_categories', 'menu_items', 'newsletter_credits',
    'newsletter_log', 'newsletter_optout', 'newsletter_schedule', 'orders',
    'page_views', 'popups', 'print_orders', 'push_subscriptions', 'reservations',
    'restaurant_tables', 'service_closures', 'set_menus', 'special_days',
    'team', 'zone_closures'
  ];
begin
  foreach t in array tabelle loop
    -- La tabella puo' non esistere: alcune arrivano da migrazioni
    -- opzionali (#45 buoni, #47 traffico, #68 stampa). Si salta.
    if to_regclass('public.' || t) is null then
      raise notice 'salto %: tabella assente', t;
      continue;
    end if;
    execute format(
      'alter table public.%I add column if not exists location_id uuid
         references public.locations(id) on delete restrict', t);
    execute format(
      'create index if not exists %I on public.%I (location_id)',
      t || '_location_idx', t);
  end loop;
end $$;

-- ------------------------------------------------------------
-- 3. I VINCOLI UNICI CHE CONTENGONO UNA DATA
--    `service_closures unique (date, service_key)` e
--    `zone_closures unique (date, zone)` oggi impediscono il doppione.
--    Con piu' sedi devono diventare per sede, o Jourdan non potrebbe
--    chiudere una data gia' chiusa altrove.
--
--    ⚠️ Il punto delicato: in SQL standard NULL non e' uguale a NULL,
--    quindi un `unique (location_id, date, service_key)` normale
--    NON protegge piu' le righe a NULL — cioe' proprio i quattro
--    clienti attuali, che perderebbero in silenzio la protezione dal
--    doppione che hanno oggi. `NULLS NOT DISTINCT` (Postgres 15+)
--    tratta i NULL come uguali ed e' esattamente quello che serve.
--    Sotto la 15 si ripiega su un indice su coalesce().
-- ------------------------------------------------------------

-- 3a. Via i vecchi vincoli a due colonne, trovati per struttura e non
--     per nome: il nome e' generato da Postgres e indovinarlo male
--     vorrebbe dire lasciare in piedi il vincolo sbagliato in silenzio.
do $$
declare
  c record;
begin
  for c in
    select con.conname, rel.relname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace ns on ns.oid = rel.relnamespace
     where ns.nspname = 'public'
       and con.contype = 'u'
       and rel.relname in ('service_closures', 'zone_closures')
       and array_length(con.conkey, 1) = 2
  loop
    execute format('alter table public.%I drop constraint %I', c.relname, c.conname);
    raise notice 'rimosso vincolo % su %', c.conname, c.relname;
  end loop;
end $$;

-- 3b. I nuovi indici unici, per sede.
do $$
declare
  moderno boolean := current_setting('server_version_num')::int >= 150000;
  vuoto   constant text := '00000000-0000-0000-0000-000000000000';
begin
  -- Guardia come al punto 2: una tabella assente non deve far abortire la
  -- migrazione a meta', lasciando le colonne aggiunte e i vincoli no.
  if to_regclass('public.service_closures') is null
     or to_regclass('public.zone_closures') is null then
    raise notice 'salto i vincoli: chiusure di servizio/zona assenti';
    return;
  end if;
  if moderno then
    execute 'create unique index if not exists service_closures_sede_date_key
               on public.service_closures (location_id, date, service_key) nulls not distinct';
    execute 'create unique index if not exists zone_closures_sede_date_key
               on public.zone_closures (location_id, date, zone) nulls not distinct';
  else
    execute format('create unique index if not exists service_closures_sede_date_key
               on public.service_closures (coalesce(location_id, %L::uuid), date, service_key)', vuoto);
    execute format('create unique index if not exists zone_closures_sede_date_key
               on public.zone_closures (coalesce(location_id, %L::uuid), date, zone)', vuoto);
    raise notice 'Postgres < 15: usati indici su coalesce()';
  end if;
end $$;

-- ------------------------------------------------------------
-- 4. GOOGLE_REVIEWS — nessun problema di chiave
--    `review_id` e' l'id che Google assegna alla recensione ed e' unico
--    fra tutte le schede: tre sedi non collidono. La colonna
--    `location_id` aggiunta sopra serve solo a sapere di chi e'.
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- 5. LE DUE TABELLE CON LA CHIAVE NATURALE — sovrascrittura, non chirurgia
--
--    `app_config` ha `key` come chiave primaria, `settings` ha
--    `day_of_week`. In Postgres le colonne di una primary key sono NOT
--    NULL per definizione: `location_id` nullable li' dentro non ci
--    entra. Rifare quelle due chiavi vorrebbe dire toccare tabelle che
--    tutti e quattro i clienti usano a ogni richiesta, e riscrivere
--    ogni upsert.
--
--    Invece: le tabelle di oggi restano il livello del MARCHIO, e le
--    due tabelle qui sotto contengono SOLO le righe di una sede che
--    sovrascrivono quel livello. `location_id` qui e' NOT NULL, quindi
--    la chiave composta funziona senza trucchi.
--
--    Lettura, sempre: cerca la riga della sede; se non c'e', usa quella
--    del marchio. Per un cliente a sede unica queste tabelle restano
--    vuote e non viene letta nemmeno una riga in piu'.
-- ------------------------------------------------------------

-- 5a. Configurazioni per sede (fuso, email cucina, parametri prenotazione…).
--     Le chiavi di marchio (tema, lingue, brand_*) restano in app_config.
create table if not exists public.location_config (
  location_id uuid not null references public.locations(id) on delete cascade,
  key         text not null,
  value       text not null default '',
  primary key (location_id, key)
);

alter table public.location_config enable row level security;
grant select, insert, update, delete on public.location_config to service_role;

-- 5b. Orari per sede. Stesse colonne di `settings`: la riga sovrascrive
--     il giorno INTERO, non un campo. Riga assente = orari del marchio.
create table if not exists public.location_settings (
  location_id           uuid not null references public.locations(id) on delete cascade,
  day_of_week           integer not null check (day_of_week between 0 and 6),
  lunch_active          boolean not null default false,
  lunch_open            time,
  lunch_close           time,
  dinner_active         boolean not null default false,
  dinner_open           time,
  dinner_close          time,
  prep_time_minutes     integer not null default 30 check (prep_time_minutes >= 0),
  slot_duration_minutes integer not null default 15 check (slot_duration_minutes > 0),
  exceptional_closures  jsonb   not null default '[]'::jsonb,
  primary key (location_id, day_of_week)
);

alter table public.location_settings enable row level security;
grant select, insert, update, delete on public.location_settings to service_role;

-- 5c. SEGRETI per sede — tabella SEPARATA, di proposito.
--
--     450 Gradi sono tre societa' con tre conti: ogni sede incassa sul
--     suo Stripe. La chiave quindi non puo' piu' stare nell'ambiente
--     (una per installazione), deve stare per sede.
--
--     ⚠️ Perche' non dentro `location_config`: quella e' la chiave/valore
--     generica, e prima o poi esistera' una lettura «dammi tutta la
--     configurazione di questa sede» che finisce nell'admin. Il giorno
--     che qualcuno la usa senza pensarci, le chiavi Stripe partono verso
--     il browser. Tenendole qui, quella lettura non le vede proprio:
--     l'unico codice che tocca questa tabella e' la fabbrica del client
--     Stripe, lato server.
--
--     Chiavi previste: stripe_secret_key, stripe_webhook_secret.
--
--     ⚠️ `value` e' CIFRATO (AES-256-GCM, vedi src/lib/segreti.ts), con una
--     chiave madre che resta nel .env (`SECRETS_KEY`). Un database non e' un
--     posto piu' sicuro di un file: e' replicato, finisce nei backup e si
--     esporta dal pannello. Un valore senza il prefisso `v1.` e' in chiaro:
--     scritto prima della cifratura, si rilegge com'e' e diventa cifrato
--     alla prima riscrittura.
--     (`resend_from` NON e' un segreto e sta in location_config.)
--
--     Sede assente o chiave assente = si ripiega sull'ambiente, cioe' il
--     comportamento di oggi per tutti e quattro i clienti attuali.
create table if not exists public.location_secrets (
  location_id uuid not null references public.locations(id) on delete cascade,
  key         text not null,
  value       text not null,
  updated_at  timestamptz not null default now(),
  primary key (location_id, key)
);

alter table public.location_secrets enable row level security;
-- Nessuna policy, e nessun grant ad anon/authenticated: solo service key.
grant select, insert, update, delete on public.location_secrets to service_role;

-- ------------------------------------------------------------
-- 6. DOCUMENTI — la separazione sta nel percorso, non nella chiave
--    `admin_docs_meta.path` e' la chiave primaria e ricalca il percorso
--    nel bucket (`categoria/nome.pdf`). Con piu' sedi il bucket va
--    separato comunque, quindi il percorso diventa
--    `sede/<slug>/categoria/nome.pdf` e la chiave continua a funzionare
--    cosi' com'e'. Niente da cambiare qui: e' una regola del codice.
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- 7. L'interruttore `multi_location` (on|off) vive in `app_config` ed e'
--    scritto dal super admin: non lo crea questa migrazione. Assente o
--    'off' = installazione a sede unica, che e' lo stato di tutti oggi.
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- 8. SNELLIMENTO di `locations` (deciso 13/09/2026)
--
--    La scheda Sedi vive in /admin/super, dove il ristoratore NON entra.
--    Indirizzo, telefono, email, ragione sociale e IVA sono suoi: li
--    cambia lui, quindi devono stare in Réglages → Général, non qui.
--    Stessa cosa per la scheda Google, che si sceglie in Intégrations.
--
--    Di conseguenza quelle colonne non hanno piu' nessuno che le scrive:
--    se restassero sarebbero il doppione che stiamo togliendo, solo
--    spostato nel database. Vanno in `location_config` con le STESSE
--    chiavi che Général usa gia' (`company_street`, `public_phone`, …),
--    cosi' la pagina non impara niente di nuovo: legge `app_config` e ci
--    sovrappone la riga della sede. Riga assente = vale il marchio.
--
--    `locations` resta l'IDENTITA' della sede: nome, slug, foto, fuso,
--    ordine, attiva. Il fuso resta una colonna di proposito — non e' un
--    dato di mestiere, decide come si calcola ogni data, e se ripiegasse
--    in silenzio su un valore sbagliato sbaglierebbero slot e chiusure.
--
--    Prima TRAVASA quello che e' gia' stato scritto, poi lascia cadere le
--    colonne. Idempotente: la seconda volta le colonne non ci sono piu' e
--    il blocco non fa niente.
-- ------------------------------------------------------------
do $$
declare
  coppie constant text[][] := array[
    ['address',      'company_street'],
    ['postcode',     'company_zip'],
    ['city',         'company_city'],
    ['phone',        'public_phone'],
    ['email',        'public_email'],
    ['company_name', 'company_name'],
    ['company_vat',  'company_vat'],
    ['google_location', 'google_location']
  ];
  colonna text;
  chiave  text;
  i       int;
begin
  if to_regclass('public.locations') is null or to_regclass('public.location_config') is null then
    raise notice 'salto lo snellimento: locations/location_config assenti';
    return;
  end if;
  for i in 1 .. array_length(coppie, 1) loop
    colonna := coppie[i][1];
    chiave  := coppie[i][2];
    if exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'locations' and column_name = colonna
    ) then
      -- Solo i valori davvero scritti: una stringa vuota non e' una
      -- sovrascrittura, e' l'assenza di sovrascrittura.
      execute format(
        'insert into public.location_config (location_id, key, value)
           select id, %L, %I from public.locations
            where %I is not null and btrim(%I) <> %L
         on conflict (location_id, key) do nothing',
        chiave, colonna, colonna, colonna, ''
      );
      execute format('alter table public.locations drop column %I', colonna);
    end if;
  end loop;
end $$;

-- ------------------------------------------------------------
-- 9. Il FUSO in un posto solo (deciso 14/09/2026)
--
--    La sezione 8 aveva lasciato `timezone` come colonna di `locations`,
--    col ragionamento che e' strutturale e non un dato di mestiere.
--    Il ragionamento cade nel momento in cui Réglages → Général diventa
--    per sede: da li' il fuso si scrive in `location_config.timezone`, e
--    la colonna diventa una SECONDA sorgente per lo stesso fatto. Due
--    sorgenti che dicono ore diverse non danno errore — danno slot
--    sbagliati, e nessuno sa quale delle due ha vinto.
--
--    Quindi: travaso e via. Chi non ha ancora scritto niente ricade sul
--    fuso dell'installazione (`app_config.timezone`), che e' il valore
--    giusto per un gruppo tutto nello stesso paese.
--
--    Idempotente: la seconda volta la colonna non c'e' piu'.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.locations') is null or to_regclass('public.location_config') is null then
    raise notice 'salto il fuso: locations/location_config assenti';
    return;
  end if;
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'locations' and column_name = 'timezone'
  ) then
    -- Solo i fusi DIVERSI da quello dell'installazione: copiare anche gli
    -- uguali riempirebbe `location_config` di righe che non dicono niente
    -- e che poi nessuno sa se sono una scelta o un residuo.
    insert into public.location_config (location_id, key, value)
      select l.id, 'timezone', l.timezone
        from public.locations l
       where coalesce(btrim(l.timezone), '') <> ''
         and l.timezone is distinct from (
               select c.value from public.app_config c where c.key = 'timezone'
             )
      on conflict (location_id, key) do nothing;
    alter table public.locations drop column timezone;
  end if;
end $$;

-- ------------------------------------------------------------
-- 10. MENU — cosa e' del gruppo e cosa del punto (deciso 14/09/2026)
--
--     La carta e' UNA per tutte le sedi. Tre cose pero' sono del punto:
--
--     a) IL PIATTO INTERO puo' essere di una sede sola — il dolce che fa
--        solo Schaerbeek. Non serve niente di nuovo: `menu_items` ha gia'
--        `location_id` (sezione 2) ed e' classificata «mista», quindi
--        NULL = di tutti, id = di quel punto. Serve solo l'interruttore
--        nel modale del piatto.
--
--     b) IL FORMATO (la «variante») puo' essere di una sede sola — la
--        pizza in teglia che fa solo Stockel. I formati NON sono righe:
--        sono un array JSON dentro `menu_items.variants`. Quindi la sede
--        se la porta dentro il formato stesso, con la stessa regola:
--        `{"key":"teglia", …, "location_id":"<uuid>"}`; campo assente =
--        vale per tutti. Nessuna tabella nuova, nessuna colonna nuova.
--        Il filtro vive in `variantiDelPunto()` (src/lib/pricing.ts), che
--        e' gia' il punto di verita' condiviso fra sito, checkout e admin.
--
--     c) L'ESAURITO e' un'altra cosa, ed e' per questo che ha una tabella
--        sua. Non e' una DEFINIZIONE ma uno STATO: cambia dieci volte a
--        settimana, lo tocca chi sta in cucina, e non deve entrare nella
--        carta. Se stesse dentro `menu_items`, ogni «finita la burrata»
--        sarebbe una modifica al menu del GRUPPO.
--
--        Riga assente = disponibile. `variants_off` tiene i formati finiti
--        (la burrata e' finita solo nel formato grande).
-- ------------------------------------------------------------
create table if not exists public.menu_sold_out (
  location_id  uuid not null references public.locations(id) on delete cascade,
  item_id      uuid not null references public.menu_items(id) on delete cascade,
  sold_out     boolean not null default true,
  variants_off text[]  not null default '{}',
  updated_at   timestamptz not null default now(),
  primary key (location_id, item_id)
);

alter table public.menu_sold_out enable row level security;
grant select, insert, update, delete on public.menu_sold_out to service_role;

-- ------------------------------------------------------------
-- 11. LO STORICO ORFANO (deciso 14/09/2026)
--
--     La sezione 2 AGGIUNGE `location_id` ma non la riempie: quando
--     gira, le sedi non esistono ancora. Quindi ogni riga creata prima
--     resta a NULL — e per una tabella «sede» il filtro e'
--     `location_id = <id>`, che NULL non soddisfa. Risultato: acceso il
--     multi-sede, tutto lo storico sparisce da OGNI punto e riappare
--     solo nell'aggregato.
--
--     Non e' un fastidio estetico. Fra le tabelle colpite ci sono i
--     TAVOLI: il ristorante si ritroverebbe il piano sala vuoto e le
--     prenotazioni non assegnabili.
--
--     ⚠️ Si toccano SOLO le tabelle «sede». Sulle MISTE (menu_items,
--     special_days, popups, team, agenda_events) NULL vuol dire «vale per tutte le
--     sedi» ed e' un valore legittimo: riempirlo qui trasformerebbe il
--     menu del gruppo nel menu di un punto solo. Sulle tabelle di
--     MARCHIO NULL e' l'unico valore possibile. L'elenco qui sotto deve
--     restare uguale a `CLASSIFICA` in `src/lib/admin/sedeRegole.ts`:
--     un test lo verifica.
-- ------------------------------------------------------------
create or replace function public.tabelle_di_sede()
returns text[] language sql immutable as $$
  -- Le tabelle «sede» che possono avere righe storiche a NULL.
  -- Escluse quelle nate dopo (location_config, location_settings,
  -- location_secrets, menu_sold_out): li' `location_id` e' NOT NULL.
  select array[
    -- ⚠️ `agenda_events` NON c'e' piu' (16/09/2026): e' diventata «mista»,
    -- quindi NULL vuol dire «evento di tutto il gruppo» ed e' un valore
    -- legittimo. Riempirlo trasformerebbe il calendario del marchio nel
    -- calendario di un punto solo.
    'admin_docs_meta', 'admin_notes', 'gift_card_redemptions',
    'google_reviews', 'orders', 'print_orders', 'push_subscriptions',
    'reservations', 'restaurant_tables', 'service_closures', 'zone_closures'
  ]::text[];
$$;

-- Quante righe orfane, tabella per tabella. Sola lettura: la usa il
-- super admin per DIRE quante ne sta per spostare prima di chiedere.
create or replace function public.storico_senza_sede()
returns table(tabella text, n bigint)
language plpgsql security definer set search_path = public, pg_temp as $$
declare t text; c bigint;
begin
  foreach t in array public.tabelle_di_sede() loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('select count(*) from public.%I where location_id is null', t) into c;
    if c > 0 then tabella := t; n := c; return next; end if;
  end loop;
end $$;

-- Assegna lo storico orfano a una sede. IDEMPOTENTE: tocca solo i NULL,
-- quindi la seconda volta non fa niente.
--
-- ⚠️ `service_closures` e `zone_closures` hanno un indice unico per
-- (sede, data, servizio). Se qualcuno ha spento e riacceso il multi, una
-- chiusura scritta a NULL nel frattempo puo' scontrarsi con una gia'
-- assegnata: quelle righe si SALTANO invece di far morire tutto il
-- travaso, e il conteggio le riporta.
create or replace function public.assegna_storico_sede(sede uuid)
returns table(assegnate bigint, saltate bigint)
language plpgsql security definer set search_path = public, pg_temp as $$
declare t text; n bigint; r record;
begin
  assegnate := 0; saltate := 0;
  if sede is null then
    raise exception 'assegna_storico_sede: sede obbligatoria';
  end if;
  if not exists (select 1 from public.locations where id = sede) then
    raise exception 'assegna_storico_sede: sede inesistente %', sede;
  end if;

  foreach t in array public.tabelle_di_sede() loop
    if to_regclass('public.' || t) is null then continue; end if;
    begin
      execute format('update public.%I set location_id = %L where location_id is null', t, sede);
      get diagnostics n = row_count;
      assegnate := assegnate + n;
    exception when unique_violation then
      -- Una riga sola fa fallire tutto il blocco: si ripassa riga per
      -- riga e si salta quella che si scontra.
      for r in execute format('select ctid from public.%I where location_id is null', t) loop
        begin
          execute format('update public.%I set location_id = %L where ctid = %L', t, sede, r.ctid);
          assegnate := assegnate + 1;
        exception when unique_violation then
          saltate := saltate + 1;
        end;
      end loop;
    end;
  end loop;
  return next;
end $$;

revoke all on function public.tabelle_di_sede() from public;
revoke all on function public.storico_senza_sede() from public;
revoke all on function public.assegna_storico_sede(uuid) from public;
grant execute on function public.tabelle_di_sede() to service_role;
grant execute on function public.storico_senza_sede() to service_role;
grant execute on function public.assegna_storico_sede(uuid) to service_role;

-- ------------------------------------------------------------
-- 12. I BUONI REGALO — chi ha incassato e chi ha servito
--     (deciso 16/09/2026)
--
--     Il buono si compra ovunque e si spende ovunque: e' la decisione del
--     cliente, e resta tale. Quindi `gift_cards` NON diventa una tabella
--     di sede — se lo diventasse, un buono comprato a Jourdan risulterebbe
--     inesistente a Stockel, e il cliente si sentirebbe dire che il suo
--     codice non esiste senza che nessun errore compaia da nessuna parte.
--
--     Ma con tre societa' il denaro attraversa un confine: chi vende
--     incassa, chi serve consegna, e non sono la stessa persona giuridica.
--     Servono due fatti, non uno:
--
--       gift_cards.sold_at_location          — CHI HA INCASSATO
--       gift_card_redemptions.location_id    — CHI HA SERVITO (gia' c'e',
--                                              sezione 2, tabella «sede»)
--
--     ⚠️ Il nome `sold_at_location` e' deliberatamente DIVERSO da
--     `location_id`. Ovunque altrove `location_id` vuol dire «di chi e'
--     questa riga» ed e' la colonna su cui si filtra. Qui la domanda e'
--     un'altra — «chi ha preso i soldi» — e la risposta non deve MAI
--     diventare un filtro. Due domande diverse, due nomi diversi: cosi'
--     nessuna macchina generica, e nessuno che passi di qui fra un anno,
--     puo' scambiarle. La `location_id` che la sezione 2 ha aggiunto a
--     `gift_cards` resta a NULL: il buono e' del marchio.
--
--     NULLABLE e senza travaso: i buoni gia' venduti non hanno un punto
--     di vendita ricostruibile, e inventarlo sarebbe peggio del vuoto.
--     Compariranno nel conto sotto «senza sede», che e' la verita'.
--
--     `on delete restrict`: cancellare una sede non deve portarsi via il
--     buono di un cliente che non c'entra niente.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.gift_cards') is null or to_regclass('public.locations') is null then
    raise notice 'salto i buoni: gift_cards/locations assenti';
    return;
  end if;
  alter table public.gift_cards
    add column if not exists sold_at_location uuid
      references public.locations(id) on delete restrict;
  create index if not exists gift_cards_sold_at_idx
    on public.gift_cards (sold_at_location);
end $$;

-- ------------------------------------------------------------
-- 13. I COUPON — in quali punti vale un codice (deciso 16/09/2026)
--
--     Un codice promo puo' valere in tutti e tre i punti, in due, o in uno
--     solo. Con tre societa' non e' un dettaglio di presentazione: lo
--     sconto lo paga la cassa di chi serve, e un codice pensato per
--     Stockel che funziona anche a Jourdan e' denaro che esce da una
--     societa' che non ha deciso niente.
--
--     ⚠️ Un ARRAY e non una colonna `location_id`, e il motivo e' «due su
--     tre»: «Jourdan e Stockel ma non Schaerbeek» non si scrive con una
--     colonna sola. Il modello NULL-o-un-id, che regge tutto il resto del
--     multi-sede, qui non basta — ed e' l'unico posto in cui non basta.
--
--     ⚠️ `coupons` resta «marchio» in CLASSIFICA: la riga e' del gruppo, e'
--     la sua VALIDITA' a essere ristretta. Se diventasse di sede, il
--     responsabile di un punto non vedrebbe piu' i codici del gruppo e ne
--     creerebbe di doppi con lo stesso nome — e `code_norm` e' unico, cosi'
--     il secondo fallirebbe con un errore che non spiega niente.
--
--     VUOTO o NULL = tutte le sedi. E' anche lo stato di tutti i coupon che
--     esistono oggi, quindi non serve nessun travaso: continuano a valere
--     ovunque, che e' quello che valevano ieri.
--
--     Niente chiave esterna: Postgres non sa mettere un `references` su un
--     elemento di array. Se una sede viene cancellata, il suo id resta
--     nell'elenco come un valore che non corrisponde a niente — e
--     `couponValePer` lo tratta per quello che e': un punto che non e'
--     questo. Il codice continua a valere dove valeva.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.coupons') is null then
    raise notice 'salto i coupon: tabella assente';
    return;
  end if;
  alter table public.coupons add column if not exists locations uuid[];
end $$;


-- ------------------------------------------------------------
-- #74 — 074_reservations_source_canali.sql
-- ------------------------------------------------------------
-- #74 — Altri canali di provenienza: instagram e qr
--
-- La #21 aveva creato `source` con quattro valori. Il link della scheda
-- Google Business (?ref=google) ne ha aperti altri: la bio di Instagram e il
-- QR sui tavoli e sui volantini.
--
-- ⚠️ Il `check` va RIFATTO, non allargato: PostgreSQL non sa modificare un
-- vincolo esistente. Si toglie e si rimette. Finche' non si lancia questo
-- file, `?ref=instagram` farebbe fallire l'inserimento — cioe' una
-- prenotazione persa, non una statistica sbagliata: per questo il codice
-- ripiega su 'web' e c'e' una prova che confronta i due elenchi.
--
-- `qr` resta un valore a se' anche se nell'admin porta l'icona del sito:
-- il QR sui tavoli e il sito sono la stessa esperienza per chi guarda la
-- lista, ma sono due canali diversi per chi decide dove spendere.
--
-- Idempotente: si puo' rilanciare.

do $$
begin
  if to_regclass('public.reservations') is null then
    raise notice 'reservations non esiste: niente da fare';
    return;
  end if;

  alter table public.reservations drop constraint if exists reservations_source_check;

  alter table public.reservations
    add constraint reservations_source_check
    check (source in ('web', 'walkin', 'phone', 'google', 'instagram', 'qr'));

  raise notice 'source: ammessi web, walkin, phone, google, instagram, qr';
end $$;


-- ------------------------------------------------------------
-- #75 — 075_orders_onsite_payment.sql
-- ------------------------------------------------------------
-- ============================================================
-- #75 — `orders.payment_method` accetta 'onsite'
--
-- ⚠️ SENZA QUESTA MIGRAZIONE L'ORDINE NON NASCE. Dal 29/09 un locale puo'
-- spegnere il pagamento con carta e far pagare al ritiro: il checkout salva
-- allora `payment_method = 'onsite'`. La colonna pero' nasce dalla #49 con
--     check (payment_method in ('cash', 'card', 'link'))
-- e PostgreSQL rifiuta l'insert. Il cliente riempie il carrello, preme
-- «Ordina» e si sente rispondere «Impossibile creare l'ordine»: nessuna riga
-- nel database, nessun avviso in cucina, nessun errore nei log.
--
-- E' lo stesso guasto della #74 — `reservations.source` allargato a
-- `instagram` e `qr` — ma sugli ordini: il codice impara un valore nuovo e il
-- `check` resta indietro. Li' la lezione era gia' scritta, e non e' bastata:
-- da oggi `tests/ordini.test.mjs` confronta i valori scritti dal codice con
-- l'elenco di questo vincolo, e diventa rosso prima del rilascio.
--
-- Il vincolo si rifa' (drop + add): PostgreSQL non lo sa modificare sul posto.
-- Idempotente: si puo' rilanciare.
-- ============================================================

-- ⚠️ L'ELENCO E' QUELLO DI OGGI, non quello del 29/09 (26/10/2026). TUTTO.sql
-- rilancia le migrazioni in ordine su clienti che ne hanno gia' una parte:
-- su un cliente col conto aperto (#87) esistono gia' ordini `tab`, e un
-- vincolo che non conosce `tab` falliva qui («violated by some row») e
-- fermava TUTTO.sql prima di arrivare alla #87 che lo riallarga. Chi
-- ridefinisce questo vincolo scrive SEMPRE l'elenco completo.

alter table public.orders drop constraint if exists orders_payment_method_check;

alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('cash', 'card', 'link', 'onsite', 'tab'));


-- ------------------------------------------------------------
-- #76 — 076_print_tickets.sql
-- ------------------------------------------------------------
-- ============================================================
-- #76 — `print_tickets`: la coda dei ticket da stampare
--
-- ⚠️ PERCHE' UNA CODA E NON UNA CHIAMATA DIRETTA. Il ticket esce da una
-- stampante che sta in cucina, dall'altra parte di internet. Quando l'ordine
-- viene pagato quella stampante puo' essere spenta, senza carta, o il tablet
-- puo' essersi addormentato. Senza una riga che aspetta, quel ticket e' perso
-- e nessuno lo sa: in cucina semplicemente non arriva niente, e l'ordine si
-- scopre quando il cliente si presenta al banco.
--
-- Con la coda, la riga resta `queued` e riparte da sola appena la stampante
-- torna viva. Ed e' anche l'unico modo di distinguere «stampato» da «mai
-- uscito»: lo stato diventa `printed` solo quando il servizio di stampa lo
-- conferma, non quando noi abbiamo spedito.
--
-- ⚠️ L'INDICE UNICO E' LA PROTEZIONE DAL DOPPIO TICKET. Un ordine pagato puo'
-- essere visto piu' volte (webhook Stripe ripetuto, polling, modifica),
-- e ogni volta si proverebbe a mettere in coda lo stesso ticket. In cucina
-- due comande uguali vogliono dire due pizze. L'indice vale solo per le righe
-- `auto`: le ristampe chieste a mano sono righe nuove, e devono poter essere
-- quante se ne vogliono.
--
-- `location_id` NULL = cliente a sede unica, come in tutte le altre tabelle.
-- Idempotente: si puo' rilanciare.
-- ============================================================

create table if not exists public.print_tickets (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders(id) on delete cascade,
  location_id uuid null references public.locations(id) on delete restrict,
  -- Oggi solo la cucina. `customer` esiste perche' il giorno che serve lo
  -- scontrino cliente non si tocchi ne' la tabella ne' l'indice.
  kind        text not null default 'kitchen' check (kind in ('kitchen', 'customer')),
  origin      text not null default 'auto'    check (origin in ('auto', 'manual')),
  status      text not null default 'queued'  check (status in ('queued', 'sent', 'printed', 'failed')),
  -- Chiave della pagina pubblica del ticket: e' l'unica cosa che protegge i
  -- dati del cliente, perche' quella pagina la deve poter leggere il servizio
  -- di stampa, che non sa fare login.
  token       text not null unique,
  -- Id del lavoro restituito dal servizio di stampa: serve a ricollegare la
  -- sua conferma a questa riga.
  job_id      text,
  attempts    int  not null default 0,
  last_error  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  sent_at     timestamptz,
  printed_at  timestamptz
);

create unique index if not exists print_tickets_auto_unico
  on public.print_tickets (order_id, kind) where origin = 'auto';

create index if not exists print_tickets_da_fare
  on public.print_tickets (status, created_at) where status in ('queued', 'sent');

create index if not exists print_tickets_order on public.print_tickets (order_id);

-- ⚠️ IL GRANT, che qui mancava (06/10/2026). In questi progetti Supabase
-- «Automatically expose new tables» e' SPENTO: una tabella nuova nasce senza
-- privilegi per i ruoli dell'API, e il service_role — la chiave del server —
-- non ci puo' nemmeno scrivere. L'insert torna `42501 permission denied for
-- table print_tickets`, e `accodaTicket` lo inghiotte come inghiotte tutto
-- (la stampa non deve far fallire un ordine): la tabella c'e', la stampante
-- funziona, la prova di stampa esce, e dell'ordine vero non arriva niente.
-- Visto su 450 Gradi, in sala, con un ordine pagato davanti.
grant select, insert, update, delete on public.print_tickets to service_role;


-- ------------------------------------------------------------
-- #77 — 077_print_tickets_dest.sql
-- ------------------------------------------------------------
-- ============================================================
-- #77 — `print_tickets.dest`: un ticket per STAMPANTE, non per ordine
--
-- ⚠️ PERCHE' SERVE. La #76 protegge dal doppio ticket con un indice unico su
-- `(order_id, kind) where origin = 'auto'`. Con una stampante sola e' giusto.
-- Con tre destinazioni — pizze al forno, bibite al bar, freddi ai freddi —
-- quell'indice VIETA esattamente cio' che serve: il secondo e il terzo
-- ticket dello stesso ordine li rifiuta il database, e in cucina non arriva
-- niente. Scoprirlo qui costa una riga; scoprirlo in servizio costa le
-- bibite di una serata.
--
-- `dest` e' il NOME della destinazione (''=la principale). Non un id: le
-- destinazioni vivono in `location_config` come configurazione, non come
-- tabella, e un nome e' quello che si legge nel pannello e sul ticket.
--
-- Idempotente: si puo' rilanciare.
-- ============================================================

alter table public.print_tickets
  add column if not exists dest text not null default '';

-- L'indice vecchio non vale piu': sostituito, non affiancato. Due indici
-- unici che dicono cose diverse sullo stesso fatto sono un modo di non
-- sapere piu' quale regola vale.
drop index if exists print_tickets_auto_unico;

create unique index if not exists print_tickets_auto_unico
  on public.print_tickets (order_id, kind, dest) where origin = 'auto';


-- ------------------------------------------------------------
-- #78 — 078_admin_notes_done_at.sql
-- ------------------------------------------------------------
-- #78 — `done_at` sulle note admin: QUANDO una nota e' stata spuntata.
--
-- La colonna `done` sa solo che e' fatta. «Quante ne abbiamo chiuse questa
-- settimana» non e' una domanda difficile: e' una domanda IMPOSSIBILE senza
-- questa colonna, e lo resta anche per il passato — nessuna query potra' mai
-- ricostruire quando e' stata spuntata una nota gia' spuntata.
--
-- ⚠️ Le note gia' fatte restano a NULL, ed e' giusto: «non si sa» e «fatta il
-- 3 marzo» sono due cose diverse, e riempirle con `created_at` o con `now()`
-- avrebbe inventato una data — l'unico modo di avere una statistica
-- sbagliata che sembra vera. Il conto parte da oggi.
--
-- Si azzera alla riapertura: una nota rimessa fra quelle da fare non e' piu'
-- stata fatta in nessun giorno.
alter table public.admin_notes add column if not exists done_at timestamptz;


-- ------------------------------------------------------------
-- #79 — 079_admin_notes_done_by.sql
-- ------------------------------------------------------------
-- ============================================================
-- #79 — `done_by` sulle note admin: CHI ha spuntato una nota.
--
-- `author` dice chi l'ha SCRITTA, ed e' un'altra domanda. In una lavagnetta
-- di squadra chi scrive «chiamare il fornitore» e chi lo chiama non sono la
-- stessa persona quasi mai: contare gli autori e chiamarlo «chi fa le cose»
-- sarebbe una classifica plausibile e sbagliata — il tipo di numero che
-- nessuno va a verificare perche' sembra giusto.
--
-- ⚠️ Si riempie solo da adesso: le note gia' spuntate restano a NULL. Chi le
-- ha chiuse non e' scritto da nessuna parte e non si puo' indovinare.
--
-- Si azzera alla riapertura, come `done_at` (#78): una nota rimessa fra
-- quelle da fare non e' piu' stata fatta da nessuno.
--
-- Il NOME, non l'id: la riga deve restare leggibile anche dopo che quella
-- persona ha lasciato il locale e il suo account non c'e' piu'.
-- ============================================================
alter table public.admin_notes add column if not exists done_by text;


-- ------------------------------------------------------------
-- #80 — 080_admin_notes_scadenza.sql
-- ------------------------------------------------------------
-- ============================================================
-- #80 — Scadenza e ricorrenza sulle note admin.
--
--   due_at  timestamptz  quando va fatta (NULL = nessuna scadenza)
--   repeat  jsonb        la regola, o NULL per una nota che si fa una volta
--
-- FORMA DI `repeat` — una sola, descritta qui e provata in
-- `tests/ricorrenza.test.mjs`:
--   { "ogni": "giorno",   "ora": "09:00" }
--   { "ogni": "settimana","ora": "09:00", "dow": 1 }   -- 1 = lunedi', 7 = domenica
--   { "ogni": "mese",     "ora": "09:00", "dom": 15 }  -- 1..31
--   { "ogni": "anno",     "ora": "09:00", "mese": 9, "dom": 1 }
--
-- ⚠️ `jsonb` e non cinque colonne: quattro regole su cinque lascerebbero
-- sempre tre colonne vuote, e la quinta regola che qualcuno vorra' domani
-- sarebbe una migrazione. Nessun vincolo in SQL — la forma la fa rispettare
-- l'API, che e' l'unica a scriverla; un `check` qui vorrebbe dire una
-- migrazione per ogni regola nuova, cioe' il problema di prima con piu'
-- passaggi.
--
-- ⚠️ `timestamptz` per la scadenza, non `date`: «tutti i giorni alle 9»
-- esiste, e un'ora senza fuso in un pannello che gira su tre sedi e' un'ora
-- che cambia da sola.
-- ============================================================
alter table public.admin_notes add column if not exists due_at timestamptz;
alter table public.admin_notes add column if not exists repeat jsonb;

-- Le note da fare si leggono per scadenza: chi scade prima, prima.
create index if not exists idx_admin_notes_due
  on public.admin_notes (due_at) where done = false;


-- ------------------------------------------------------------
-- #81 — 081_admin_notes_assegnata.sql
-- ------------------------------------------------------------
-- ============================================================
-- #81 — `assigned_to` / `assigned_name` sulle note admin.
--
--   assigned_to    uuid  la persona in `team` (NULL = nessuno)
--   assigned_name  text  il suo nome AL MOMENTO dell'assegnazione
--
-- ⚠️ DUE COLONNE PER UNA COSA SOLA, ed e' voluto. L'id serve a sapere a chi
-- riscrivere quando la nota ricorrente torna; il nome serve a leggere la nota
-- fra sei mesi, quando quella persona magari non lavora piu' qui e la sua
-- riga in `team` non c'e' piu'. Con il solo id, una nota di marzo diventa
-- «assegnata a (nessuno)»; con il solo nome, non si sa piu' a chi scrivere.
--
-- ⚠️ `assigned_to` NON ha una foreign key verso `team`. Cancellando una
-- persona dalla rubrica, un vincolo obbligherebbe a scegliere fra rifiutare
-- la cancellazione e cancellare anche le note: due comportamenti sbagliati
-- per lo stesso fatto. Senza vincolo l'id resta e non trova nessuno —
-- l'assegnazione diventa storia, che e' cio' che e'. Il nome, salvato
-- accanto, continua a dire di chi si trattava.
--
-- ⚠️ Non tutta la rubrica si puo' assegnare: `team` contiene anche
-- fornitori, tecnici e consulenti. La regola di chi e' assegnabile sta in
-- `src/lib/admin/teamRegole.ts`, in UN posto, e la applicano sia l'elenco che
-- si vede sia l'email che parte. Un vincolo qui direbbe la stessa cosa in un
-- secondo posto, e il giorno in cui si aggiunge una categoria sarebbe una
-- migrazione.
-- ============================================================
alter table public.admin_notes add column if not exists assigned_to uuid;
alter table public.admin_notes add column if not exists assigned_name text;

-- «Che cosa tocca a Marco»: la domanda che questa colonna rende possibile.
create index if not exists idx_admin_notes_assigned
  on public.admin_notes (assigned_to) where done = false;


-- ------------------------------------------------------------
-- #82 — 082_orders_service_tavolo.sql
-- ------------------------------------------------------------
-- ============================================================
-- #82 — Ordinare DAL TAVOLO: `service`, il tavolo, la prenotazione.
--
--   service        text  'pickup' (da asporto) | 'table' (al tavolo)
--   table_id       uuid  il tavolo in `restaurant_tables` (NULL se da asporto)
--   table_label    text  come si chiamava QUEL tavolo quel giorno
--   reservation_id uuid  la prenotazione `seated` aperta per questo tavolo
--
-- ⚠️ `service` ESISTE PERCHE' `pickup_time` NON BASTA PIU'. Un ordine al
-- tavolo non ha un'ora di ritiro, ma quella colonna la legge mezzo motore: la
-- colonna della Accueil, il ticket, il bottone del ritardo, le email. E
-- soprattutto il semaforo dei ritardatari (`ncLivelloRitardo`), che diventa
-- giallo cinque minuti dopo l'ora di ritiro e ROSSO dopo un quarto d'ora:
-- scrivendoci «adesso», ogni tavolo diventerebbe rosso mentre la gente mangia,
-- e la lista della sera sarebbe tutta rossa. Chi legge `pickup_time` adesso
-- puo' chiedere di che servizio si tratta, invece di indovinarlo.
--
-- ⚠️ DUE COLONNE PER IL TAVOLO, come per le note assegnate (#81). L'id serve
-- a collegare, il nome a LEGGERE: un tavolo rinominato da «7» a «Terrasse 2»,
-- o tolto dalla sala d'inverno, lascerebbe gli ordini di marzo senza un
-- numero da dire a voce. Il nome salvato accanto continua a dire dov'era
-- seduto quel cliente.
--
-- ⚠️ `table_id` NON ha una foreign key verso `restaurant_tables`. Un vincolo
-- costringerebbe a scegliere fra rifiutare la rimozione di un tavolo e
-- cancellare gli ordini che ci sono passati: due comportamenti sbagliati per
-- lo stesso fatto. Senza vincolo l'id resta e non trova piu' niente —
-- l'ordine diventa storia, che e' cio' che e'.
--
-- ⚠️ `reservation_id` INVECE ce l'ha, con `on delete set null`: li' la
-- semantica e' chiara. La prenotazione `seated` e' il tavolo di stasera, e se
-- qualcuno la cancella l'ordine resta — era un incasso vero — ma smette di
-- puntare a una riga che non c'e'. Serve a due cose: mostrare «tavolo 7, 4
-- persone» sulla card, e far ritrovare al secondo giro la stessa
-- prenotazione invece di aprirne un'altra.
--
-- ⚠️ `service` ha un `check` e un `default`, e tutti e due contano. Il
-- default tiene veri i milioni di righe gia' scritte: erano tutte da asporto.
-- Il check impedisce che un terzo valore entri senza che nessuno decida cosa
-- deve farne il ticket, il semaforo e le statistiche.
-- ============================================================
alter table public.orders add column if not exists service        text not null default 'pickup';
alter table public.orders add column if not exists table_id       uuid;
alter table public.orders add column if not exists table_label    text;
alter table public.orders add column if not exists reservation_id uuid references public.reservations(id) on delete set null;

-- ⚠️ Il vincolo si aggiunge a parte e in modo idempotente: `add column if not
-- exists` non lo porta con se' quando la colonna c'e' gia' (installazione che
-- ripassa le migrazioni), e un `check` perso non si vede finche' qualcuno non
-- scrive un valore storto.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_service_check' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_service_check check (service in ('pickup', 'table'));
  end if;
end $$;

-- «Chi c'e' ai tavoli adesso»: la domanda che la pagina Commandes fa a ogni
-- aggiornamento. Solo i tavoli, perche' i ritiri hanno gia' il loro indice su
-- (status, pickup_time).
create index if not exists idx_orders_table
  on public.orders (table_id, created_at) where service = 'table';


-- ------------------------------------------------------------
-- #83 — 083_table_calls.sql
-- ------------------------------------------------------------
-- ============================================================
-- #83 — «APPELER LE SERVEUR»: il tavolo chiama, il tablet suona.
--
--   location_id  uuid  la sede (NULL a sede unica, come gli ordini)
--   table_id     uuid  il tavolo in `restaurant_tables` (NULL = sala senza tavoli)
--   table_label  text  come si chiamava QUEL tavolo in quel momento
--   caller_name  text  il nome di chi chiama, dove la sala non ha tavoli
--   status       text  'open' (nessuno ci e' ancora andato) | 'done'
--   created_at   quando ha chiamato
--   done_at      quando qualcuno ha toccato il toast per dire «ci vado»
--
-- ⚠️ UNA TABELLA E NON UNA RIGA IN `reservations`. La chiamata non e' una
-- sessione: la puo' fare chi non ha ancora ordinato niente — anzi, e' il
-- caso piu' comune («possiamo avere la carta dei vini?»). Attaccarla alla
-- prenotazione vorrebbe dire aprire un conto a chi chiede un bicchiere
-- d'acqua, e un coperto in piu' nel piano sala per ogni domanda.
--
-- ⚠️ DUE COLONNE PER IL TAVOLO, come gli ordini (#82): l'id collega, il nome
-- si LEGGE — un tavolo rinominato stasera lascerebbe il toast senza numero.
-- Nessuna foreign key su `table_id`, per la stessa ragione della #82.
--
-- ⚠️ DOVE LA SALA NON HA TAVOLI si chiama col NOME («Marc appelle le
-- serveur»): e' lo stesso modo in cui ordina chi e' li' (#82, ticket col
-- nome). Per questo `table_id` e' facoltativo e c'e' `caller_name`. Una riga
-- ha sempre l'uno o l'altro: lo pretende la rotta, che e' l'unica a scrivere.
--
-- ⚠️ `location_id` NULLABLE come in `orders`: un cliente a sede unica scrive
-- NULL, e NULL li' vuol dire «l'unico punto che c'e'».
--
-- ⚠️ IL GRANT AL service_role E' OBBLIGATORIO: in questi progetti le tabelle
-- nuove nascono senza privilegi per l'API, e senza GRANT il server non ci
-- puo' scrivere — la campanella suonerebbe sul telefono del cliente e su
-- nessun tablet (il guasto di `print_tickets`, 06/10/2026).
--
-- Idempotente: rilanciarla e' sicuro.
-- ============================================================

create table if not exists public.table_calls (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid null references public.locations(id) on delete restrict,
  table_id    uuid,
  table_label text not null default '',
  caller_name text not null default '',
  status      text not null default 'open' check (status in ('open', 'done')),
  created_at  timestamptz not null default now(),
  done_at     timestamptz
);

-- ⚠️ Per chi aveva gia' lanciato la prima versione di questo file (tavolo
-- obbligatorio, nessun nome): `create table if not exists` non tocca una
-- tabella che c'e' gia', quindi le due differenze si portano qui, idempotenti.
alter table public.table_calls alter column table_id drop not null;
alter table public.table_calls add column if not exists caller_name text not null default '';

-- «Chi sta chiamando adesso?»: la domanda che ogni tablet fa ogni pochi
-- secondi. Solo le aperte: le chiuse sono storia e nessuno le cerca.
create index if not exists table_calls_aperte
  on public.table_calls (location_id, created_at) where status = 'open';

grant select, insert, update, delete on public.table_calls to service_role;


-- ------------------------------------------------------------
-- #84 — 084_orders_delivery.sql
-- ------------------------------------------------------------
-- ============================================================
-- #84 — LA CONSEGNA: un terzo servizio, e l'indirizzo dove portarla.
--
--   service           text   'pickup' | 'table' | 'delivery'
--   delivery_address  jsonb  { via, numero, box, cap, comune, note }
--
-- ⚠️ IL `check` SU `service` VA ALLARGATO, e non e' un dettaglio: la #82 lo
-- ha scritto apposta per non far entrare un terzo valore «senza che nessuno
-- decida cosa deve farne il ticket, il semaforo e le statistiche». Ora lo si
-- decide: la consegna stampa «CONSEGNA» e l'indirizzo, non manda l'email «c'e'
-- pronto, venite a prenderlo», e il semaforo dei ritardi resta quello del
-- ritiro (l'ora c'e', ed e' una promessa).
-- Senza questa migrazione un ordine con consegna NON entra: il checkout lo
-- rifiuta invece di salvarlo come un ritiro — un sacchetto che resterebbe sul
-- banco mentre il cliente lo aspetta a casa.
--
-- ⚠️ L'INDIRIZZO E' UN OGGETTO, NON UNA RIGA DI TESTO. Il fattorino legge la
-- riga composta, ma le zone di consegna (i codici postali serviti) e il costo
-- per zona dovranno leggere il CAP da solo: tagliarlo fuori da una stringa
-- libera e' il modo in cui «1050» diventa il numero civico di qualcuno.
-- La forma la fa rispettare l'API (`lib/consegnaRegole.ts`), che e' l'unica a
-- scriverla: nessun `check` sul JSON, come per `repeat` delle note (#80).
--
-- ⚠️ NESSUN DEFAULT su `delivery_address`: NULL vuol dire «non e' una
-- consegna», e tutte le righe gia' scritte lo sono.
-- ============================================================
alter table public.orders add column if not exists delivery_address jsonb;

-- Il vincolo si rifa' per intero: un `check` non si allarga, si sostituisce.
-- Idempotente — su un'installazione che ripassa le migrazioni lo ritrova gia'
-- largo e lo riscrive uguale.
alter table public.orders drop constraint if exists orders_service_check;
alter table public.orders
  add constraint orders_service_check check (service in ('pickup', 'table', 'delivery'));


-- ------------------------------------------------------------
-- #85 — 085_orders_delivery_fee.sql
-- ------------------------------------------------------------
-- ============================================================
-- #85 — IL COSTO DELLA CONSEGNA, scritto sull'ordine.
--
--   delivery_fee_cents  integer  quanto e' costata la consegna (0 = gratis,
--                                o non e' una consegna)
--
-- ⚠️ UNA COLONNA E NON UNA RIGA FINTA IN `items`. Una riga «Livraison» fra i
-- piatti finirebbe sul ticket della cucina, nei conteggi dei piatti venduti e
-- — soprattutto — sparirebbe alla prima modifica dell'ordine dal pannello,
-- che ricostruisce `items` dai piatti scelti: il totale scenderebbe del costo
-- di consegna e il pannello proporrebbe di RIMBORSARLO.
--
-- ⚠️ `total_cents` RESTA IL TOTALE INCASSATO, consegna compresa: e' la cifra
-- che Stripe ha preso o che la cassa deve chiedere. Questa colonna dice quanta
-- parte di quel totale non e' cucina.
--
-- ⚠️ Il costo si salva com'era AL MOMENTO DELL'ORDINE: il ristoratore che
-- domani lo alza non deve cambiare il conto di ieri.
-- Default 0 e `not null`: tutte le righe gia' scritte non avevano consegna.
-- ============================================================
alter table public.orders add column if not exists delivery_fee_cents integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_delivery_fee_check' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_delivery_fee_check check (delivery_fee_cents >= 0);
  end if;
end $$;


-- ------------------------------------------------------------
-- #86 — 086_orders_tip.sql
-- ------------------------------------------------------------
-- ============================================================
-- #86 — LA MANCIA, scritta sull'ordine.
--
--   tip_cents  integer  la mancia lasciata pagando online (0 = nessuna)
--
-- ⚠️ COME IL COSTO DELLA CONSEGNA (#85), UNA COLONNA E NON UNA RIGA IN
-- `items`: fra i piatti finirebbe sul ticket e nei conteggi, e sparirebbe
-- alla prima modifica dell'ordine dal pannello — che proporrebbe di
-- rimborsarla.
--
-- ⚠️ `total_cents` RESTA IL TOTALE INCASSATO, mancia compresa: e' la cifra
-- che Stripe ha preso. Questa colonna dice quanta parte di quel totale non e'
-- cucina, e le statistiche la potranno togliere dal fatturato.
-- Default 0 e `not null`: tutte le righe gia' scritte non avevano mance.
-- ============================================================
alter table public.orders add column if not exists tip_cents integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_tip_check' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_tip_check check (tip_cents >= 0);
  end if;
end $$;


-- ------------------------------------------------------------
-- #87 — 087_conto_aperto.sql
-- ------------------------------------------------------------
-- ============================================================
-- #87 — IL CONTO APERTO AL TAVOLO (disegno: progetto, conto-aperto.md)
--
-- Si ordina dal tavolo senza pagare subito: il primo invio lo valida il
-- personale, gli altri partono da soli, si paga alla fine.
--
-- ⚠️ IL CONTO E' LA SESSIONE DEL TAVOLO CHE ESISTE GIA': la prenotazione
-- «seated» che `/api/table-session` apre al primo ordine dal QR. Non una
-- tabella nuova: il piano sala, i coperti e `table_minutes` la conoscono gia',
-- e un conto in un posto diverso sarebbe una seconda verita' sullo stesso
-- tavolo. Qui le si aggiunge solo cio' che serve al conto:
--
--   reservations.tab_status        NULL = nessun conto (ordine «a ogni giro»,
--                                  o prenotazione normale) |
--                                  'pending' (aperto, primo invio da validare) |
--                                  'open' (validato) | 'closed'
--   reservations.tab_code          il codice a 2 cifre per unirsi («07»)
--   reservations.tab_table_id      il tavolo su cui e' stato aperto
--   reservations.tab_people        le persone dichiarate all'apertura
--   reservations.tab_validated_at  quando il personale ha validato
--   reservations.tab_closed_at     quando il conto e' stato chiuso
--   reservations.tab_fails         tentativi di codice sbagliati di fila…
--   reservations.tab_fails_at      …e l'ora dell'ultimo: oltre un tetto ci si
--                                  blocca per qualche minuto (100 codici si
--                                  proverebbero tutti in un attimo)
--
-- ⚠️ UN SOLO CONTO APERTO PER TAVOLO, GARANTITO QUI e non nella pagina: due
-- amici che premono «Ouvrir un compte» nello stesso secondo devono trovare
-- un vincitore, e solo il database lo sa decidere. Il secondo riceve
-- «gia' aperto» e si unisce col codice. Indice unico PARZIALE: i conti
-- chiusi non contano, il tavolo si riapre la sera dopo.
--
--   table_rounds   GLI INVII: un ticket per invio al tavolo, non per ordine.
--                  Quattro amici che ordinano ognuno dal suo telefono fanno
--                  quattro ordini (chi ha preso cosa, chi paga cosa) e UN
--                  ticket. Il primo invio aspetta la validazione
--                  (`release_at` NULL); gli altri partono alla fine della
--                  finestra di raggruppamento (`orders_table_batch`).
--   orders.round_id   l'invio a cui l'ordine appartiene
--   orders.payment_method   accetta 'tab': non pagato, sul conto. ⚠️ Un
--                  valore SUO e non 'onsite': un 'onsite' in attesa esce
--                  subito in cucina (`daStampare`), e il primo invio di un
--                  conto non deve uscire prima della validazione.
--
-- ⚠️ IL GRANT AL service_role E' OBBLIGATORIO (vedi #83): senza, il server
-- non puo' scrivere gli invii.
--
--   table_calls.reason   perche' il tavolo chiama: 'call' (il cameriere,
--                  com'era) | 'bill' («Demander l'addition»). Default 'call':
--                  le righe gia' scritte erano tutte chiamate.
--
-- I pagamenti del conto (parti uguali, «tout le reste») arriveranno con la
-- loro migrazione nella fase del pagamento online.
--
-- Idempotente: rilanciarla e' sicuro.
-- ============================================================

alter table public.reservations
  add column if not exists tab_status       text,
  add column if not exists tab_code         text,
  add column if not exists tab_table_id     uuid,
  add column if not exists tab_people       integer,
  add column if not exists tab_validated_at timestamptz,
  add column if not exists tab_closed_at    timestamptz,
  add column if not exists tab_fails        integer not null default 0,
  add column if not exists tab_fails_at     timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint
                 where conname = 'reservations_tab_status_check' and conrelid = 'public.reservations'::regclass) then
    alter table public.reservations
      add constraint reservations_tab_status_check
      check (tab_status is null or tab_status in ('pending', 'open', 'closed'));
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'reservations_tab_code_check' and conrelid = 'public.reservations'::regclass) then
    alter table public.reservations
      add constraint reservations_tab_code_check
      check (tab_code is null or tab_code ~ '^[0-9]{2}$');
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'reservations_tab_people_check' and conrelid = 'public.reservations'::regclass) then
    alter table public.reservations
      add constraint reservations_tab_people_check
      check (tab_people is null or (tab_people >= 1 and tab_people <= 100));
  end if;
end $$;

-- Un solo conto aperto (o da validare) per tavolo.
create unique index if not exists reservations_un_conto_per_tavolo
  on public.reservations (tab_table_id) where tab_status in ('pending', 'open');

create table if not exists public.table_rounds (
  id             uuid primary key default gen_random_uuid(),
  location_id    uuid null references public.locations(id) on delete restrict,
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  number         integer not null check (number >= 1),
  status         text not null default 'waiting' check (status in ('waiting', 'released')),
  -- Quando parte: NULL = aspetta la validazione (primo invio); altrimenti la
  -- fine della finestra di raggruppamento.
  release_at     timestamptz,
  released_at    timestamptz,
  created_at     timestamptz not null default now(),
  unique (reservation_id, number)
);

-- «Quali invii devono partire adesso?»: solo quelli in attesa.
create index if not exists table_rounds_in_attesa
  on public.table_rounds (release_at) where status = 'waiting';

grant select, insert, update, delete on public.table_rounds to service_role;

alter table public.orders
  add column if not exists round_id uuid references public.table_rounds(id) on delete set null;

create index if not exists orders_round on public.orders (round_id) where round_id is not null;

-- Il vincolo si rifa' (drop + add): PostgreSQL non lo sa allargare sul posto.
alter table public.orders drop constraint if exists orders_payment_method_check;

alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('cash', 'card', 'link', 'onsite', 'tab'));

-- «Demander l'addition» passa dalla campanella: la stessa coda, un motivo in piu'.
alter table public.table_calls add column if not exists reason text not null default 'call';

do $$
begin
  if not exists (select 1 from pg_constraint
                 where conname = 'table_calls_reason_check' and conrelid = 'public.table_calls'::regclass) then
    alter table public.table_calls
      add constraint table_calls_reason_check check (reason in ('call', 'bill'));
  end if;
end $$;


-- ------------------------------------------------------------
-- #88 — 088_conto_pagamenti.sql
-- ------------------------------------------------------------
-- ============================================================
-- #88 — I PAGAMENTI DEL CONTO APERTO (fase 4, conto-aperto.md)
--
-- Si paga l'addizione dal telefono: «Ce que j'ai commandé», «Une part
-- égale», «Tout le reste». ⚠️ Le parti uguali e il resto NON corrispondono a
-- ordini precisi: un pagamento non e' un ordine, ed e' una riga sua.
--
--   table_payments   un pagamento sul conto (la prenotazione «seated»)
--     kind           'mine' (i propri ordini) | 'share' (una parte uguale) |
--                    'rest' (tutto il resto) | 'staff' (incassato dal
--                    personale, contanti o carta, alla chiusura)
--     method         'online' | 'cash' | 'card'
--     status         'pending' (pagamento online in corso: l'importo e'
--                    PRENOTATO fino a `hold_until`) | 'paid' | 'cancelled'
--     amount_cents   quanto copre del conto, mancia ESCLUSA
--     tip_cents      la mancia, a parte: non paga piatti
--     order_ids      per 'mine': gli ordini che copre (cosi' «ce que j'ai
--                    commandé» non si paga due volte)
--     token          lo conosce solo il telefono che paga: serve ad annullare
--                    tornando indietro da Stripe
--     hold_until     = la scadenza della sessione Stripe. Dopo, la sessione
--                    non si puo' piu' pagare, e l'importo torna libero.
--
-- ⚠️ DUE PERSONE CHE PAGANO NELLO STESSO ISTANTE: la parte che una sta
-- pagando e' prenotata, e l'altra paga solo cio' che resta. Chi decide e'
-- `reservations.tab_pay_lock`, un contatore che ogni prenotazione fa
-- avanzare SOLO se nessuno l'ha mosso nel frattempo (`… where tab_pay_lock
-- = v`). Chi perde annulla la sua riga e ricalcola.
--
--   reservations.tab_pay_lock    il contatore qui sopra
--   reservations.tab_receipt_at  la ricevuta unica e' partita (una volta sola)
--
-- ⚠️ IL GRANT AL service_role E' OBBLIGATORIO (vedi #83).
-- Idempotente: rilanciarla e' sicuro.
-- ============================================================

create table if not exists public.table_payments (
  id                uuid primary key default gen_random_uuid(),
  location_id       uuid null references public.locations(id) on delete restrict,
  reservation_id    uuid not null references public.reservations(id) on delete cascade,
  kind              text not null check (kind in ('mine', 'share', 'rest', 'staff')),
  method            text not null check (method in ('online', 'cash', 'card')),
  status            text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  amount_cents      integer not null check (amount_cents > 0),
  tip_cents         integer not null default 0 check (tip_cents >= 0),
  payer_name        text,
  payer_email       text,
  order_ids         uuid[] not null default '{}',
  stripe_session_id text,
  token             uuid not null default gen_random_uuid(),
  hold_until        timestamptz,
  created_at        timestamptz not null default now(),
  paid_at           timestamptz
);

create index if not exists table_payments_conto on public.table_payments (reservation_id);
create unique index if not exists table_payments_sessione
  on public.table_payments (stripe_session_id) where stripe_session_id is not null;
create unique index if not exists table_payments_token on public.table_payments (token);

grant select, insert, update, delete on public.table_payments to service_role;

alter table public.reservations
  add column if not exists tab_pay_lock   integer not null default 0,
  add column if not exists tab_receipt_at timestamptz;


-- ------------------------------------------------------------
-- #89 — 089_orders_ready.sql
-- ------------------------------------------------------------
-- ============================================================
-- #89 — «PRÊT» SU UN ORDINE ANCORA DA INCASSARE
--
-- Il fast-food: si ordina, la cucina prepara, il cliente viene CHIAMATO
-- («c'est prêt») e paga al banco. L'avviso parte prima dell'incasso, quindi
-- l'ordine resta `pending` + `onsite` (non e' pagato) ma deve ricordarsi di
-- essere pronto: per non rimandare l'email, e perche' all'incasso si chiuda
-- subito (`done`) invece di tornare «in corso».
--
--   orders.ready_at   quando e' stato segnato pronto (e il cliente avvisato)
--
-- Senza, «Prêt» su un ordine da incassare non si puo' segnare: il pannello
-- lo dice. Il resto (pagati, «Terminée») funziona come prima.
-- Idempotente: rilanciarla e' sicuro.
-- ============================================================

alter table public.orders add column if not exists ready_at timestamptz;


-- ------------------------------------------------------------
-- #90 — 090_orders_cameriere.sql
-- ------------------------------------------------------------
-- ============================================================
-- #90 — CHI HA PRESO L'ORDINE (il palmare dei camerieri)
--
-- Sulla scheda del tavolo, accanto a ogni ordine, la faccina e il nome del
-- cameriere che l'ha preso (Enzo, 23/10/2026): «Walk-in» non dice niente,
-- «Marco» si'. Due colonne per una cosa sola, come le note assegnate (#81)
-- e il tavolo (#82): l'id collega alla persona del Team (per la foto), il
-- nome si legge fra sei mesi quando quella persona non lavora piu' qui.
--
--   orders.taken_by_id    la persona in `team` (NULL = palmare del locale
--                         senza dipendente, o ordine dal QR / dal sito)
--   orders.taken_by_name  il nome com'era al momento dell'ordine
--
-- Nessuna foreign key: cancellare una persona dal Team non deve toccare gli
-- incassi. Senza questa migrazione il palmare salva l'ordine lo stesso,
-- solo senza il nome del cameriere.
-- Idempotente: rilanciarla e' sicuro.
-- ============================================================

alter table public.orders add column if not exists taken_by_id uuid;
alter table public.orders add column if not exists taken_by_name text;


-- ------------------------------------------------------------
-- #91 — 091_pagamenti_articoli.sql
-- ------------------------------------------------------------
-- ============================================================
-- #91 — QUALI ARTICOLI HA PAGATO OGNUNO (il palmare, «Scegli»)
--
-- Il palmare incassa un tavolo in tre modi (Enzo, 26/10/2026): tutto,
-- diviso per persona, o scegliendo gli articoli. I pagamenti parziali
-- stanno in `table_payments` (#88, la stessa tabella del conto aperto del
-- QR); per «Scegli» bisogna ricordare QUALI articoli sono gia' pagati, per
-- barrarli e non farli pagare due volte.
--
--   table_payments.items  jsonb: [{ "o": order_id, "i": riga, "u": unita' }]
--
-- Senza questa migrazione «Tutto» e «Dividi» funzionano lo stesso (con la
-- #88); «Scegli» non compare. Idempotente: rilanciarla e' sicuro.
-- ============================================================

-- ⚠️ Richiede la #88 (la tabella `table_payments`): senza, qui si ferma con
-- un messaggio che lo dice, invece di «relation does not exist».
do $$
begin
  if to_regclass('public.table_payments') is null then
    raise exception 'Manca la migrazione #88 (088_conto_pagamenti.sql): lanciala prima (o lancia TUTTO.sql), poi questa.';
  end if;
end $$;

alter table public.table_payments add column if not exists items jsonb not null default '[]'::jsonb;


-- ------------------------------------------------------------
-- #92 — 092_tavoli_pentagono_rotazione.sql
-- ------------------------------------------------------------
-- ============================================================
-- #92 — I TAVOLI: PENTAGONO E ROTAZIONE (Réglages → piano della sala)
--
-- Enzo, 2/11/2026: un bottone solo «+ Tavolo» (rotondo o quadrato si
-- sceglie nel tavolo), una forma nuova a PENTAGONO e i tavoli si girano a
-- passi di 15 gradi.
--
--   restaurant_tables.shape     accetta anche 'pentagon'
--   restaurant_tables.rotation  smallint, 0–345 a passi di 15 (gradi, in
--                               senso orario attorno al centro del tavolo)
--
-- Senza questa migrazione il piano funziona come prima: il pentagono e il
-- bottone per girare non compaiono. Idempotente: rilanciarla e' sicuro.
-- ============================================================

-- La forma: si tolgono i vecchi controlli su `shape` (il nome lo sceglie
-- Postgres, quindi si cercano) e se ne mette uno col pentagono.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.restaurant_tables'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%shape%'
  loop
    execute format('alter table public.restaurant_tables drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.restaurant_tables
  add constraint restaurant_tables_shape_check
  check (shape in ('round', 'square', 'rect', 'pentagon'));

-- La rotazione.
alter table public.restaurant_tables
  add column if not exists rotation smallint not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.restaurant_tables'::regclass and conname = 'restaurant_tables_rotation_check'
  ) then
    alter table public.restaurant_tables
      add constraint restaurant_tables_rotation_check
      check (rotation >= 0 and rotation < 360 and rotation % 15 = 0);
  end if;
end $$;


-- ------------------------------------------------------------
-- #93 — 093_documenti_privati.sql
-- ------------------------------------------------------------
-- ============================================================
-- #93 — I DOCUMENTI DELL'ADMIN IN UN BUCKET PRIVATO (audit 3/11/2026)
--
-- Contratti, fatture, ricevute (Réglages → Documents) stavano nel bucket
-- `documents`, PUBBLICO perche' serve anche i PDF del sito (Assets →
-- Documents). Un link a un contratto restava aperto per sempre.
--
--   storage bucket `admin_docs`  privato: si legge solo con un link firmato
--                                che scade dopo un'ora (lib/admin/bucketDocs.ts)
--
-- I file gia' caricati si spostano da soli alla prima apertura di Réglages →
-- Documents (stessi percorsi: i metadati non cambiano). Il bucket `documents`
-- resta pubblico per i PDF del sito.
--
-- Senza questa migrazione tutto funziona come prima. Idempotente.
-- ============================================================
insert into storage.buckets (id, name, public)
values ('admin_docs', 'admin_docs', false)
on conflict (id) do update set public = false;


-- ------------------------------------------------------------
-- #94 — 094_registro_migrazioni.sql
-- ------------------------------------------------------------
-- ============================================================
-- #94 — IL REGISTRO DELLE MIGRAZIONI (Intégrations → Supabase, 5/11/2026)
--
-- Una riga per ogni migrazione applicata dalla casella Supabase del super
-- admin: e' cosi' che la casella sa quali mancano. La crea anche il codice
-- prima di applicare qualunque cosa (`SQL_REGISTRO` in
-- src/lib/admin/supabaseRegole.ts): questo file e' la stessa cosa, per chi
-- lancia `TUTTO.sql` a mano. Senza, tutto funziona come prima; la casella
-- dice solo «registre absent». Idempotente.
-- ============================================================
create table if not exists public.restohub_migrazioni (
  numero integer primary key,
  file text not null,
  applicata_il timestamptz not null default now()
);
alter table public.restohub_migrazioni enable row level security;
grant select, insert, update, delete on public.restohub_migrazioni to service_role;


-- ------------------------------------------------------------
-- #95 — 095_resend_casella.sql
-- ------------------------------------------------------------
-- ============================================================
-- #95 — LA CASELLA RESEND (Intégrations → Resend, 5/11/2026)
--
-- 1. `brand_secrets`: i segreti del MARCHIO (uno per installazione, non per
--    sede). Il primo e' la chiave Resend del cliente, scritta dal super
--    admin nella casella invece che nel `.env`. Il valore e' CIFRATO
--    (AES-256-GCM con `SECRETS_KEY`, src/lib/segreti.ts): il database da
--    solo non basta a leggerla. Nessuna policy e nessun grant ad
--    anon/authenticated: solo la service key.
-- 2. `email_counter`: quante email transazionali (conferme, avvisi,
--    promemoria…) sono partite, mese per mese. Le newsletter si contano gia'
--    in `newsletter_log`. Si incrementa con `email_counter_bump`, che fa
--    l'insert-o-somma in un colpo solo: due email nello stesso istante non
--    si mangiano a vicenda il conteggio.
--
-- Senza, tutto come prima: la chiave resta quella del `.env` e la casella
-- non mostra il conteggio. Idempotente.
-- ============================================================
create table if not exists public.brand_secrets (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.brand_secrets enable row level security;
grant select, insert, update, delete on public.brand_secrets to service_role;

create table if not exists public.email_counter (
  month      text primary key, -- 'YYYY-MM', nel fuso dell'installazione
  sent       integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.email_counter enable row level security;
grant select, insert, update, delete on public.email_counter to service_role;

create or replace function public.email_counter_bump(p_month text, p_n integer default 1)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.email_counter (month, sent) values (p_month, greatest(p_n, 0))
  on conflict (month) do update
    set sent = public.email_counter.sent + excluded.sent, updated_at = now();
$$;
revoke all on function public.email_counter_bump(text, integer) from public, anon, authenticated;
grant execute on function public.email_counter_bump(text, integer) to service_role;


-- ------------------------------------------------------------
-- #96 — 096_stripe_conti.sql
-- ------------------------------------------------------------
-- ============================================================
-- #96 — PIU' CONTI STRIPE (Intégrations → Stripe, 5/11/2026)
--
-- Un ristorante puo' avere piu' conti Stripe (il conto di MOODD e il suo,
-- per esempio) e scegliere da Réglages su quale incassare. Il conto
-- PRINCIPALE resta dov'e' (location_secrets / brand_secrets / .env); qui
-- stanno gli ALTERNATIVI, quanti se ne vuole.
--
--   location_id NULL = conto del marchio (lo vedono anche le sedi che non
--   hanno un conto principale loro); altrimenti della sede.
--   secret_key / webhook_secret: CIFRATI con SECRETS_KEY (src/lib/segreti.ts),
--   mai in chiaro.
--
-- La scelta del conto attivo e' la chiave `stripe_conto_attivo` della
-- configurazione (app_config / location_config): "principale" o l'id di
-- una riga qui. Nessuna policy, nessun grant ad anon/authenticated: solo la
-- service key. Senza, tutto come prima: un conto solo. Idempotente.
-- ============================================================
create table if not exists public.stripe_accounts (
  id             uuid primary key default gen_random_uuid(),
  location_id    uuid references public.locations(id) on delete cascade,
  name           text not null,
  secret_key     text not null,
  webhook_secret text,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  updated_by     text
);
create index if not exists stripe_accounts_location_idx on public.stripe_accounts (location_id);
alter table public.stripe_accounts enable row level security;
grant select, insert, update, delete on public.stripe_accounts to service_role;


-- ------------------------------------------------------------
-- #97 — 097_menu_prezzo_del_giorno.sql
-- ------------------------------------------------------------
-- ============================================================
-- #97 — PREZZO DEL GIORNO (9/11/2026)
--
-- L'interruttore «Prix du jour» sotto il prezzo, nella scheda del piatto.
--   · acceso e prezzo a 0 → sul sito «Prix du jour» al posto della cifra, e
--     il piatto NON si ordina (online, al tavolo, dallo staff): non si fa
--     pagare una cifra che non c'e';
--   · acceso e prezzo scritto → la cifra con l'etichetta «du jour», e si
--     ordina a quel prezzo.
-- Il prezzo resta un NUMERO (`price_cents`): il carrello, Stripe, gli
-- sconti e le stampe non cambiano. Senza questa colonna, tutto come prima.
-- Idempotente.
-- ============================================================
alter table public.menu_items add column if not exists daily_price boolean not null default false;


-- ------------------------------------------------------------
-- #98 — 098_menu_kind_sottosezioni.sql
-- ------------------------------------------------------------
-- ============================================================
-- #98 — IL TIPO DELLE SOTTO-SEZIONI SEGUE LA MADRE (11/11/2026)
--
-- «+ sotto» nell'editor delle sezioni creava la sotto-sezione col tipo di
-- default (food) anche sotto una sezione bevande: «Vin Maison» sotto «Vins»
-- finiva tra i piatti. Il modale del piatto filtrava le sezioni per tipo,
-- quindi la lista si mescolava e una parte delle sezioni non compariva.
-- Il codice ora tiene il tipo della radice su tutto il ramo (creazione,
-- spostamento, cambio di tipo); questo file ripara le righe gia' scritte.
-- Senza, tutto come prima: il codice legge comunque il tipo della radice.
-- Idempotente.
-- ============================================================
with recursive albero as (
  select id, kind as kind_radice
    from public.menu_categories
   where parent_id is null
  union all
  select c.id, a.kind_radice
    from public.menu_categories c
    join albero a on c.parent_id = a.id
)
update public.menu_categories m
   set kind = a.kind_radice
  from albero a
 where m.id = a.id
   and m.kind is distinct from a.kind_radice;


-- ------------------------------------------------------------
-- #99 — 099_registro_giri.sql
-- ------------------------------------------------------------
-- ============================================================
-- #99 — IL REGISTRO DEI GIRI DEI JOB (admin.restohub.cloud, 19/11/2026)
--
-- Una riga per job (`/api/cron/*`): quando e' passato l'ultima volta, con
-- che risposta, quanto ci ha messo, e l'ultima volta che e' andato bene. La
-- scrive il middleware del motore, solo per le chiamate con la chiave giusta
-- (`x-cron-key`). La legge `/api/restohub/stato`, cioe' la scheda del
-- cliente nell'admin di RestoHub.
--
-- Perche' qui e non in `cron.job_run_details`: quella dice solo che pg_cron
-- ha lanciato la richiesta, non come ha risposto il sito; e si legge solo
-- col token di gestione, che sui server non c'e'.
--
-- Senza, tutto come prima: la scheda dice «registro assente». Idempotente.
-- ============================================================
create table if not exists public.restohub_giri (
  job        text primary key,
  ultimo     timestamptz not null default now(),
  esito      integer not null,
  ms         integer not null default 0,
  ultimo_ok  timestamptz
);
alter table public.restohub_giri enable row level security;
grant select, insert, update, delete on public.restohub_giri to service_role;


-- ------------------------------------------------------------
-- #100 — 100_rls_tavolo_stampa.sql
-- ------------------------------------------------------------
-- ============================================================
-- #100 — RLS SULLE QUATTRO TABELLE CHE NON L'AVEVANO (audit 26/11/2026)
--
-- `print_tickets` (#76), `table_calls` (#83), `table_rounds` (#87) e
-- `table_payments` (#88) sono nate senza «enable row level security».
-- Oggi non si vedono dall'API pubblica solo perche' in questi progetti le
-- tabelle nuove nascono senza privilegi per anon e authenticated: e' un
-- interruttore del progetto Supabase, non una regola scritta qui. Un
-- progetto con «Automatically expose new tables» acceso, o un GRANT dato a
-- mano un giorno, aprirebbe chiamate, conti e pagamenti dei tavoli a
-- chiunque abbia la chiave anon (che sta nel browser).
--
-- Con RLS accesa e nessuna policy: anon e authenticated non leggono e non
-- scrivono niente; il server usa il service_role, che RLS la salta. Quindi
-- per il motore non cambia nulla. Idempotente.
-- ============================================================
alter table if exists public.print_tickets  enable row level security;
alter table if exists public.table_calls    enable row level security;
alter table if exists public.table_rounds   enable row level security;
alter table if exists public.table_payments enable row level security;


-- ------------------------------------------------------------
-- #101 — 101_orders_annuncio.sql
-- ------------------------------------------------------------
-- ============================================================
-- #101 — L'ANNUNCIO IN CUCINA ALL'APERTURA (27/11/2026)
--
-- Un ordine preso a locale CHIUSO per un altro giorno (stanotte per domani
-- sera, o stamattina prima dell'apertura) non fa uscire il ticket e non fa
-- suonare RestoHub quando arriva: lo fa all'apertura del giorno del ritiro.
-- Le email (conferma al cliente, «Nouvelle commande» al ristorante) partono
-- subito come sempre.
--
--   orders.announce_at   quando annunciarlo in cucina (ticket, suono,
--                        notifica). NULL = gia' annunciato, o subito: tutti
--                        gli ordini di prima e quelli presi a locale aperto.
--
-- Lo scrive il checkout solo per l'ordine che deve aspettare; lo rimette a
-- NULL il job `annuncia-ordini` (ogni 5 minuti) quando stampa e avvisa.
-- Senza questa migrazione tutto come prima: ticket e suono all'ordine.
-- Idempotente: rilanciarla e' sicuro.
-- ============================================================

alter table public.orders add column if not exists announce_at timestamptz;

-- Il job cerca solo le righe in attesa: poche, e un indice parziale le trova
-- senza leggere tutti gli ordini.
create index if not exists orders_announce_at_idx
  on public.orders (announce_at)
  where announce_at is not null;


-- ------------------------------------------------------------
-- #102 — 102_reservations_cassa.sql
-- ------------------------------------------------------------
-- ============================================================
-- #102 — «PAGAMENTO IN CASSA» CHE LIBERA IL TAVOLO (27/11/2026)
--
-- Il cameriere tocca «Pagamento in cassa» sul palmare: esce l'addizione e il
-- tavolo diventa blu. Venti minuti dopo il tavolo si libera da solo e gli
-- ordini ancora da incassare si chiudono come pagati in cassa. Un nuovo
-- ordine nei venti minuti (il caffe') ristampa l'addizione e fa ripartire
-- il tempo.
--
--   reservations.desk_at   l'ultimo «Pagamento in cassa» (o l'ultimo ordine
--                          arrivato dopo). NULL = mai chiesto.
--
-- Lo libera il job `annuncia-ordini` (ogni 5 minuti), e di riserva il
-- palmare e RestoHub aperti.
-- Senza questa migrazione tutto come prima: il tavolo resta blu finche'
-- qualcuno non incassa. Idempotente: rilanciarla e' sicuro.
-- ============================================================

alter table public.reservations add column if not exists desk_at timestamptz;

-- Il job cerca solo i tavoli seduti col conto chiesto: pochi.
create index if not exists reservations_desk_at_idx
  on public.reservations (desk_at)
  where desk_at is not null and status = 'seated';


-- ------------------------------------------------------------
-- #103 — 103_reservations_cassa_fine.sql
-- ------------------------------------------------------------
-- ============================================================
-- #103 — QUANDO SI LIBERA IL TAVOLO DOPO «PAGAMENTO IN CASSA» (28/11/2026)
--
-- Completa la #102. `desk_at` resta il momento in cui il conto e' stato
-- chiesto (la pillola blu del palmare dice «da 5 min»); questa colonna dice
-- quando il tavolo si libera («tra 15 min»). Separate perche' il cameriere
-- puo' aggiungere dieci minuti toccando la pillola.
--
--   reservations.desk_until   quando il tavolo si libera da solo. NULL =
--                             desk_at + 20 minuti, come con la sola #102.
--
-- Senza questa migrazione: «+10 min» sposta `desk_at`, e la pillola conta
-- da quel momento. Idempotente: rilanciarla e' sicuro.
-- ============================================================

alter table public.reservations add column if not exists desk_until timestamptz;

create index if not exists reservations_desk_until_idx
  on public.reservations (desk_until)
  where desk_until is not null and status = 'seated';


-- ------------------------------------------------------------
-- #104 — 104_google_reviews_contesta.sql
-- ------------------------------------------------------------
-- ============================================================
-- #104 — CONTESTARE UNA RECENSIONE GOOGLE (30/11/2026)
--
-- Google toglie solo le recensioni che violano le sue regole, e si segnalano
-- dal suo strumento (l'API non lo fa). Il motore tiene il filo:
--
--   google_reviews.report_reason   il motivo scelto (fuoritema, spam,
--                                  conflitto, volgare, molestie, odio,
--                                  personali — `contestaRegole.ts`)
--   google_reviews.report_state    segnalata → rifiutata → ricorso → tolta
--   google_reviews.report_at       quando e' cambiato lo stato l'ultima volta
--
-- «tolta» la scrive il sync: una recensione contestata che Google non manda
-- piu' e' stata rimossa. Senza questa migrazione il bottone «Contesta» apre
-- lo strumento di Google ma non ricorda niente. Idempotente.
-- ============================================================

alter table public.google_reviews add column if not exists report_reason text;
alter table public.google_reviews add column if not exists report_state text;
alter table public.google_reviews add column if not exists report_at timestamptz;

create index if not exists google_reviews_report_idx
  on public.google_reviews (report_state)
  where report_state is not null;


-- ------------------------------------------------------------
-- #105 — 105_service_closure_ranges.sql
-- ------------------------------------------------------------
-- ============================================================
-- #105 — FASCE ORARIE CHIUSE DENTRO UN SERVICE (13/12/2026)
--
-- Il ristoratore chiude solo una parte di un service di una data («stasera
-- niente prenotazioni dalle 19 alle 21, poi si riapre»), senza spegnere il
-- service intero: quello resta `service_closures` (#22).
--
--   date         il giorno
--   service_key  il service (midi | soir | … di reservation_services)
--   start_time   inizio della fascia, incluso
--   end_time     fine della fascia, ESCLUSA: 19:00–21:00 lascia libero 21:00
--   reason       'full' = gli orari restano visibili come «complet»
--                'closed' = gli orari spariscono dal widget
--   pickup       vale anche per gli orari di ritiro dell'asporto
--   location_id  la sede (NULL a sede unica, come gli ordini)
--
-- ⚠️ UNA TABELLA A PARTE e non due colonne in `service_closures`: quella ha
-- un indice unico (sede, data, service), e un service puo' avere piu' fasce
-- nello stesso giorno. Allargare l'indice avrebbe cambiato il senso delle
-- chiusure di oggi.
--
-- ⚠️ IL GRANT AL service_role E' OBBLIGATORIO: in questi progetti le tabelle
-- nuove nascono senza privilegi per l'API (il guasto di `print_tickets`).
--
-- Senza questa migrazione: nessuna fascia, il resto come prima (le letture
-- danno errore e il motore lo tratta come «nessuna fascia»). Idempotente.
-- ============================================================

create table if not exists public.service_closure_ranges (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid null references public.locations(id) on delete restrict,
  date        date not null,
  service_key text not null,
  start_time  time not null,
  end_time    time not null,
  reason      text not null default 'full' check (reason in ('full', 'closed')),
  pickup      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint service_closure_ranges_ordine check (end_time > start_time)
);

create index if not exists service_closure_ranges_date_idx
  on public.service_closure_ranges (date);
create index if not exists service_closure_ranges_location_idx
  on public.service_closure_ranges (location_id);

alter table public.service_closure_ranges enable row level security;
-- (nessuna policy: accesso solo con service key)

grant select, insert, update, delete on public.service_closure_ranges to service_role;


-- ------------------------------------------------------------
-- #106 — 106_gift_cards_online.sql
-- ------------------------------------------------------------
-- ============================================================
-- #106 — BUONI REGALO VENDUTI SUL SITO (17/12/2026)
--
-- La pagina pubblica `/bon-cadeau` (components/BonCadeau.astro): il cliente
-- sceglie l'importo, scrive per chi e da parte di chi, paga con Stripe e il
-- buono parte da solo. Le regole della vendita stanno in `app_config`
-- (chiave `gift_shop`, Marketing → Bons cadeaux → «Vente en ligne»).
--
--   send_at            il GIORNO in cui il buono va al destinatario (ora
--                      locale del ristorante, dalle 8:00). NULL = subito.
--   recipient_sent_at  quando e' partita l'email al destinatario. NULL con
--                      un `recipient_email` e un `send_at` = in attesa: la
--                      manda il giro orario di `/api/cron/daily-brief`.
--
-- Il buono comprato online e' una riga di `gift_cards` come le altre:
-- `source = 'purchase'`, `payment_method = 'link'`, `paid = false` finche'
-- Stripe non conferma. L'admin non mostra quelli mai pagati (carrello
-- abbandonato).
--
-- Senza questa migrazione: la vendita funziona, ma il buono va al
-- destinatario subito invece che alla data scelta. Idempotente.
-- ============================================================

alter table public.gift_cards add column if not exists send_at date;
alter table public.gift_cards add column if not exists recipient_sent_at timestamptz;

create index if not exists idx_gift_cards_da_inviare
  on public.gift_cards (send_at)
  where recipient_sent_at is null and send_at is not null;


-- ------------------------------------------------------------
-- #107 — 107_gift_cards_spedito.sql
-- ------------------------------------------------------------
-- ============================================================
-- #107 — BUONI DA SPEDIRE PER POSTA (17/12/2026)
--
-- La colonna «Bons cadeaux» della Accueil elenca i buoni pagati con
-- l'invio postale (`ship = true`) che il ristoratore deve ancora mettere in
-- busta. Il bottone «Envoyé» scrive qui quando: da quel momento il buono
-- esce dall'elenco.
--
--   shipped_at   quando il buono stampato e' partito. NULL = da spedire.
--
-- Senza questa migrazione: la colonna mostra i buoni da spedire ma il
-- bottone «Envoyé» non li toglie. Idempotente.
-- ============================================================

alter table public.gift_cards add column if not exists shipped_at timestamptz;

create index if not exists idx_gift_cards_da_spedire
  on public.gift_cards (created_at)
  where ship = true and shipped_at is null;


-- ------------------------------------------------------------
-- #108 — 108_elimina_sede.sql
-- ------------------------------------------------------------
-- ============================================================
-- #108 — ELIMINARE UNA SEDE CHE HA DATI COLLEGATI (29/12/2026)
--
-- Fino a oggi il cestino di Super admin → Points de vente rispondeva
-- «données liées : désactive-la» appena la sede aveva anche un solo
-- ordine: le colonne `location_id` sono `on delete restrict` (#73), ed e'
-- giusto — cancellare una sede non deve portarsi via i suoi ordini senza
-- che nessuno l'abbia deciso.
--
-- Adesso lo si decide. Il modale chiede, per ogni tipo di dato, se
-- SPOSTARLO in un'altra sede o CANCELLARLO, e queste due funzioni fanno il
-- lavoro:
--
--   dati_di_sede(sede)            sola lettura: quante righe puntano alla
--                                 sede, colonna per colonna
--   elimina_sede(sede, verso, piano)
--                                 sposta, stacca e cancella come dice il
--                                 piano, poi cancella la sede. TUTTO O
--                                 NIENTE: e' una funzione sola, quindi una
--                                 transazione sola. Se un passo fallisce
--                                 non e' cambiato niente.
--
-- ⚠️ LE COLONNE NON SONO SCRITTE QUI: si leggono dai vincoli. Una tabella
-- nuova con `location_id ... on delete restrict` entra da sola nel conto,
-- e il piano DEVE dire cosa farne — se manca la sua scelta la funzione si
-- ferma (`elimina_sede:scelta:<tabella.colonna>`) invece di decidere lei.
-- Le colonne `on delete cascade` / `set null` (location_config,
-- location_settings, location_secrets, menu_sold_out, stripe_accounts…)
-- si arrangiano da sole quando la sede sparisce.
--
-- Il piano e' un oggetto { "tabella.colonna": "sposta" | "stacca" | "cancella" }:
--   sposta    location → verso (la sede di arrivo)
--   stacca    location → NULL (le tabelle del MARCHIO: clienti, buoni,
--             newsletter… sono di tutto il ristorante, non di un punto)
--   cancella  le righe se ne vanno
-- Chi compone il piano e' `src/lib/admin/sedeEliminaRegole.ts`.
--
-- Senza questa migrazione: il cestino funziona come prima (sede vuota si
-- cancella, sede con dati no) e il modale dice di lanciare la #108.
-- Idempotente: solo `create or replace function`.
-- ============================================================

-- Le colonne che puntano a una sede e la bloccano (restrict / no action).
create or replace function public.colonne_di_sede()
returns table(tabella text, colonna text)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.relname::text, a.attname::text
  from pg_constraint k
  join pg_class c on c.oid = k.conrelid
  join pg_namespace s on s.oid = c.relnamespace and s.nspname = 'public'
  join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
  where k.contype = 'f'
    and k.confrelid = 'public.locations'::regclass
    and k.confdeltype in ('r', 'a')
    and array_length(k.conkey, 1) = 1
  order by 1, 2;
$$;

-- Quante righe, colonna per colonna. Sola lettura: il modale la usa per
-- DIRE cosa c'e' prima di chiedere cosa farne.
create or replace function public.dati_di_sede(sede uuid)
returns table(tabella text, colonna text, n bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r record; c bigint;
begin
  for r in select * from public.colonne_di_sede() loop
    execute format('select count(*) from public.%I where %I = $1', r.tabella, r.colonna) into c using sede;
    if c > 0 then tabella := r.tabella; colonna := r.colonna; n := c; return next; end if;
  end loop;
end $$;

create or replace function public.elimina_sede(sede uuid, verso uuid, piano jsonb)
returns table(spostate bigint, staccate bigint, cancellate bigint)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record;
  chiave text;
  az text;
  n bigint;
  c bigint;
  resto text[];
  da_cancellare text[] := '{}';
  t text;
begin
  spostate := 0; staccate := 0; cancellate := 0;
  if sede is null or not exists (select 1 from public.locations where id = sede) then
    raise exception 'elimina_sede:sede';
  end if;
  if verso is not null and (verso = sede or not exists (select 1 from public.locations where id = verso)) then
    raise exception 'elimina_sede:verso';
  end if;

  -- 1. SPOSTA e STACCA, colonna per colonna. Ogni colonna con delle righe
  --    deve avere la sua scelta: il piano e' stato fatto su un conteggio, e
  --    se nel frattempo e' comparsa una tabella nuova ci si ferma.
  for r in select * from public.colonne_di_sede() loop
    execute format('select count(*) from public.%I where %I = $1', r.tabella, r.colonna) into c using sede;
    if c = 0 then continue; end if;
    chiave := r.tabella || '.' || r.colonna;
    az := piano ->> chiave;
    if az is null then
      raise exception 'elimina_sede:scelta:%', chiave;
    elsif az = 'sposta' then
      if verso is null then raise exception 'elimina_sede:verso'; end if;
      begin
        execute format('update public.%I set %I = $1 where %I = $2', r.tabella, r.colonna, r.colonna) using verso, sede;
        get diagnostics n = row_count;
        spostate := spostate + n;
      exception when unique_violation then
        -- Nella sede di arrivo c'e' gia' una riga uguale (lo stesso tavolo,
        -- la stessa chiusura…). Non si sceglie al posto del super admin.
        raise exception 'elimina_sede:conflitto:%', r.tabella;
      end;
    elsif az = 'stacca' then
      begin
        execute format('update public.%I set %I = null where %I = $1', r.tabella, r.colonna, r.colonna) using sede;
        get diagnostics n = row_count;
        staccate := staccate + n;
      exception when not_null_violation then
        raise exception 'elimina_sede:stacca:%', r.tabella;
      end;
    elsif az = 'cancella' then
      da_cancellare := da_cancellare || chiave;
    else
      raise exception 'elimina_sede:scelta:%', chiave;
    end if;
  end loop;

  -- 2. CANCELLA, in piu' giri. L'ordine giusto non si conosce a priori (una
  --    tabella puo' essere referenziata da un'altra che si cancella anche
  --    lei): chi non passa al primo giro riprova al secondo. Se un giro non
  --    cancella piu' niente, qualcosa che si TIENE punta a qualcosa che si
  --    cancella, e ci si ferma dicendo cosa. (`on delete restrict` da' 23001,
  --    `no action` 23503: si prendono tutti e due.)
  while coalesce(array_length(da_cancellare, 1), 0) > 0 loop
    resto := '{}';
    foreach t in array da_cancellare loop
      begin
        execute format('delete from public.%I where %I = $1', split_part(t, '.', 1), split_part(t, '.', 2)) using sede;
        get diagnostics n = row_count;
        cancellate := cancellate + n;
      exception when foreign_key_violation or restrict_violation then
        resto := resto || t;
      end;
    end loop;
    if coalesce(array_length(resto, 1), 0) = array_length(da_cancellare, 1) then
      raise exception 'elimina_sede:bloccata:%', array_to_string(resto, ',');
    end if;
    da_cancellare := resto;
  end loop;

  -- 3. LA SEDE. Le tabelle `on delete cascade` (configurazione, segreti,
  --    esauriti, conti Stripe della sede) se ne vanno con lei.
  begin
    delete from public.locations where id = sede;
  exception when foreign_key_violation or restrict_violation then
    raise exception 'elimina_sede:bloccata:locations';
  end;
  return next;
end $$;

revoke all on function public.colonne_di_sede() from public, anon, authenticated;
revoke all on function public.dati_di_sede(uuid) from public, anon, authenticated;
revoke all on function public.elimina_sede(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.colonne_di_sede() to service_role;
grant execute on function public.dati_di_sede(uuid) to service_role;
grant execute on function public.elimina_sede(uuid, uuid, jsonb) to service_role;

