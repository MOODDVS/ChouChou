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
