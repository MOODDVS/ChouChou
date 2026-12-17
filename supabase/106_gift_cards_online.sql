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
