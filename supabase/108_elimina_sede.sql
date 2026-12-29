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
