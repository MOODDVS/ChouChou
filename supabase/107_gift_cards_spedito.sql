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
