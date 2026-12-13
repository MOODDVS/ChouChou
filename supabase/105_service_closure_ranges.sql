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
