-- TimeSync: komplette Datenbank in einer Datei.
--
-- Im Supabase SQL Editor ausführen. Funktioniert in einem leeren Projekt und
-- in der bestehenden Datenbank; mehrfaches Ausführen ist unproblematisch.
-- Bestehende Daten bleiben erhalten.
--
-- Grenzen (die App zeigt dazu passende Meldungen):
--   Titel 100, Beschreibung 300, Name 40, PIN 6 Zeichen   -> ts_too_long
--   höchstens 40 Personen pro Space                        -> ts_group_full
--   höchstens 30 neue Spaces pro Stunde, 2000 insgesamt     -> ts_too_many_spaces
--   höchstens 750 Tage mit Stimmen pro Person              -> ts_vote_limit
--   Tage höchstens 5 Jahre in der Zukunft                  -> ts_date_too_far
--   20 falsche PINs pro Space in 15 Minuten                -> locked

create extension if not exists pg_cron;

begin;

-- =====================================================================
-- 1. Tabellen
-- =====================================================================

create table if not exists public.spaces (
  id               uuid primary key default gen_random_uuid(),
  slug             text unique not null,
  title            text not null,
  description      text default '',
  pin              text default '',
  start_month      text not null,
  created_at       timestamptz default now(),
  last_activity_at timestamptz not null default now(),
  -- Zähler gegen das Durchprobieren von PINs
  pin_failures     integer not null default 0,
  pin_window_start timestamptz
);

create table if not exists public.participants (
  id         uuid primary key default gen_random_uuid(),
  space_id   uuid not null references public.spaces(id) on delete cascade,
  name       text not null,
  created_at timestamptz default now(),
  unique (space_id, name)
);

-- Eine Stimme pro Person, Tag und Stunde (Stunde 18 = 18:00–19:00)
create table if not exists public.votes (
  id             uuid primary key default gen_random_uuid(),
  space_id       uuid not null references public.spaces(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  date_iso       text not null,
  hour           smallint not null,
  status         text not null check (status in ('preferred', 'maybe', 'unavailable')),
  updated_at     timestamptz default now(),
  constraint votes_hour_range check (hour between 0 and 23),
  constraint votes_space_participant_date_hour_key unique (space_id, participant_id, date_iso, hour)
);

-- Eingaben prüfen. "not valid": gilt für neue und geänderte Zeilen, alte Daten
-- werden nicht geprüft. Die Namen landen in der Fehlermeldung, daran erkennt
-- die App "ts_too_long".
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('public.spaces',       'ts_too_long_title',       'char_length(title) <= 100'),
      ('public.spaces',       'ts_too_long_description', 'char_length(coalesce(description, '''')) <= 300'),
      ('public.spaces',       'ts_too_long_pin',         'char_length(coalesce(pin, '''')) <= 6'),
      ('public.participants', 'ts_too_long_name',        'char_length(name) between 1 and 40'),
      ('public.spaces',       'ts_bad_slug',             'slug ~ ''^[a-z0-9-]{1,80}$'''),
      ('public.spaces',       'ts_bad_start_month',      'start_month ~ ''^[0-9]{4}-(0[1-9]|1[0-2])$'''),
      ('public.votes',        'ts_bad_date',
        'date_iso ~ ''^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$''')
    ) as t(tbl, name, expr)
  loop
    if not exists (select 1 from pg_constraint
                   where conrelid = r.tbl::regclass and conname = r.name) then
      execute format('alter table %s add constraint %I check (%s) not valid',
                     r.tbl, r.name, r.expr);
    end if;
  end loop;
end;
$$;

-- Überflüssig: die unique-Indizes beginnen schon mit slug bzw. space_id
drop index if exists public.idx_spaces_slug;
drop index if exists public.idx_participants_space;
drop index if exists public.idx_votes_space;

-- Live-Sync läuft über Broadcast, nicht über Tabellenänderungen
do $$
declare
  t text;
begin
  foreach t in array array['participants', 'votes'] loop
    if exists (select 1 from pg_publication_tables
               where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end;
$$;

-- =====================================================================
-- 2. Kein direkter Tabellenzugriff aus dem Browser, nur über die Funktionen
-- =====================================================================

alter table public.spaces       enable row level security;
alter table public.participants enable row level security;
alter table public.votes        enable row level security;
revoke all on public.spaces, public.participants, public.votes from public, anon, authenticated;

drop policy if exists "Public read spaces"        on public.spaces;
drop policy if exists "Public insert spaces"      on public.spaces;
drop policy if exists "Public read participants"  on public.participants;
drop policy if exists "Public insert participants" on public.participants;
drop policy if exists "Public read votes"         on public.votes;
drop policy if exists "Public insert votes"       on public.votes;
drop policy if exists "Public update votes"       on public.votes;
drop policy if exists "Public delete votes"       on public.votes;

-- =====================================================================
-- 3. Alte Trigger und Funktionen entfernen (werden unten neu angelegt)
-- =====================================================================

do $$
declare
  r record;
begin
  for r in
    select t.tgname, t.tgrelid::regclass as tbl
    from pg_trigger t
    where not t.tgisinternal
      and t.tgrelid in ('public.spaces'::regclass, 'public.participants'::regclass, 'public.votes'::regclass)
  loop
    execute format('drop trigger %I on %s', r.tgname, r.tbl);
  end loop;

  for r in
    select p.oid::regprocedure as fn
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and (p.proname like 'ts\_%' or p.proname in ('get_space', 'create_space', 'join_space', 'set_votes'))
  loop
    execute format('drop function %s', r.fn);
  end loop;
end;
$$;

-- =====================================================================
-- 4. Interne Funktionen
-- =====================================================================

-- PIN prüfen: NULL = ok, sonst Fehlercode. Sperrt die Space-Zeile bis zum Ende
-- der Transaktion, damit gleichzeitige Aufrufe nacheinander laufen.
create function public.ts_check_pin(p_space_id uuid, p_pin text)
returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  s public.spaces;
begin
  select * into s from public.spaces where id = p_space_id for update;
  if coalesce(s.pin, '') = '' then
    return null;
  end if;

  if s.pin_window_start is null or s.pin_window_start < now() - interval '15 minutes' then
    update public.spaces set pin_failures = 0, pin_window_start = now() where id = s.id;
    s.pin_failures := 0;
  end if;

  if s.pin_failures >= 20 then
    return 'locked';
  end if;

  if s.pin = btrim(coalesce(p_pin, '')) then
    return null;
  end if;

  -- Kein "raise": sonst würde der Zähler zurückgerollt
  update public.spaces set pin_failures = pin_failures + 1 where id = s.id;
  return 'bad_pin';
end;
$$;

-- Trigger: Tage höchstens 5 Jahre in der Zukunft
create function public.ts_limit_votes()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.date_iso > to_char(current_date + interval '5 years', 'YYYY-MM-DD') then
    raise exception 'ts_date_too_far';
  end if;
  return new;
end;
$$;

-- Trigger: neue Teilnehmer und Stimmen zählen als Aktivität (für das Aufräumen)
create function public.ts_touch_space()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_space_id uuid;
begin
  if tg_op = 'DELETE' then
    v_space_id := old.space_id;
  else
    v_space_id := new.space_id;
  end if;

  -- "< now()": bei vielen Stimmen auf einmal wird der Space nur einmal geschrieben
  update public.spaces set last_activity_at = now()
  where id = v_space_id and last_activity_at < now();
  return null;
end;
$$;

create trigger ts_limit_votes before insert or update on public.votes
  for each row execute function public.ts_limit_votes();
create trigger ts_touch_space after insert on public.participants
  for each row execute function public.ts_touch_space();
create trigger ts_touch_space after insert or update or delete on public.votes
  for each row execute function public.ts_touch_space();

-- =====================================================================
-- 5. Öffentliche Funktionen (die App ruft nur diese vier auf)
-- =====================================================================

-- Lesen: nur wer den Slug (Link) kennt. Die PIN wird nie ausgeliefert.
-- Stimmen kompakt pro Person und Tag, z. B. {"18": "p", "19": "m"}
-- (p = bevorzugt, m = notfalls, u = kann nicht)
create function public.get_space(p_slug text)
returns jsonb
language sql stable security definer set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', s.id,
    'slug', s.slug,
    'title', s.title,
    'description', s.description,
    'start_month', s.start_month,
    'has_pin', coalesce(s.pin, '') <> '',
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.created_at, p.id)
      from public.participants p where p.space_id = s.id
    ), '[]'::jsonb),
    'votes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'date_iso', g.date_iso, 'participant_id', g.participant_id, 'hours', g.hours))
      from (
        select v.date_iso, v.participant_id,
               jsonb_object_agg(v.hour::text, left(v.status, 1)) as hours
        from public.votes v
        where v.space_id = s.id
        group by v.date_iso, v.participant_id
      ) g
    ), '[]'::jsonb)
  )
  from public.spaces s
  where s.slug = p_slug;
$$;

create function public.create_space(
  p_slug text, p_title text, p_description text, p_pin text, p_start_month text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if btrim(coalesce(p_title, '')) = '' then
    raise exception 'title required';
  end if;

  -- Schutz gegen massenhaft angelegte Spaces: höchstens 30 pro Stunde, 2000 insgesamt.
  -- Gleichzeitige Anfragen nacheinander zählen.
  perform pg_advisory_xact_lock(hashtext('ts_limit_spaces'));
  if (select count(*) from public.spaces where created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.spaces) >= 2000 then
    raise exception 'ts_too_many_spaces';
  end if;

  -- Länge, Slug und Monat prüfen die Regeln an der Tabelle
  insert into public.spaces (slug, title, description, pin, start_month)
  values (p_slug, btrim(p_title), btrim(coalesce(p_description, '')),
          btrim(coalesce(p_pin, '')), p_start_month);

  return public.get_space(p_slug);
end;
$$;

-- Beitreten: Name ohne Wildcards vergleichen (nur Groß-/Kleinschreibung egal).
-- Ein bekannter Name meldet als diese Person an.
create function public.join_space(p_slug text, p_pin text, p_name text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_space_id uuid;
  v_error text;
  v_name text := btrim(coalesce(p_name, ''));
  v_participant public.participants;
begin
  select id into v_space_id from public.spaces where slug = p_slug;
  if v_space_id is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  v_error := public.ts_check_pin(v_space_id, p_pin);
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;

  if v_name = '' then
    return jsonb_build_object('error', 'bad_name');
  end if;

  select * into v_participant from public.participants
  where space_id = v_space_id and lower(name) = lower(v_name)
  order by created_at limit 1;

  if not found then
    if (select count(*) from public.participants where space_id = v_space_id) >= 40 then
      raise exception 'ts_group_full';
    end if;

    insert into public.participants (space_id, name)
    values (v_space_id, v_name)
    returning * into v_participant;
  end if;

  return jsonb_build_object('participant',
    jsonb_build_object('id', v_participant.id, 'name', v_participant.name));
end;
$$;

-- Stimmen setzen: alle Kombinationen aus Tagen und Stunden (p_status = NULL löscht)
create function public.set_votes(
  p_slug text, p_pin text, p_participant_id uuid, p_dates text[], p_hours int[], p_status text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_space_id uuid;
  v_error text;
  v_days_before integer;
  v_days_after integer;
begin
  select id into v_space_id from public.spaces where slug = p_slug;
  if v_space_id is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  v_error := public.ts_check_pin(v_space_id, p_pin);
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;

  if not exists (select 1 from public.participants
                 where id = p_participant_id and space_id = v_space_id) then
    return jsonb_build_object('error', 'unknown_participant');
  end if;

  if cardinality(p_dates) > 1000 or cardinality(p_hours) > 24 then
    raise exception 'too many dates';
  end if;

  if p_status is null then
    delete from public.votes
    where space_id = v_space_id and participant_id = p_participant_id
      and date_iso = any(p_dates) and hour = any(p_hours);
    return jsonb_build_object('ok', true);
  end if;

  select count(distinct date_iso) into v_days_before from public.votes
  where space_id = v_space_id and participant_id = p_participant_id;

  -- Datum und Stunde prüfen die Regeln an der Tabelle
  insert into public.votes (space_id, participant_id, date_iso, hour, status, updated_at)
  select v_space_id, p_participant_id, d, h, p_status, now()
  from (select distinct unnest(p_dates) as d) dates
  cross join (select distinct unnest(p_hours) as h) hours
  on conflict (space_id, participant_id, date_iso, hour)
  do update set status = excluded.status, updated_at = excluded.updated_at;

  -- Höchstens 750 Tage pro Person; bereits eingetragene Tage ändern geht immer
  select count(distinct date_iso) into v_days_after from public.votes
  where space_id = v_space_id and participant_id = p_participant_id;
  if v_days_after > 750 and v_days_after > v_days_before then
    raise exception 'ts_vote_limit';
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- =====================================================================
-- 6. Rechte: nur die vier öffentlichen Funktionen sind aufrufbar
-- =====================================================================

revoke execute on function public.ts_check_pin(uuid, text)                             from public, anon, authenticated;
revoke execute on function public.ts_limit_votes()                                     from public, anon, authenticated;
revoke execute on function public.ts_touch_space()                                     from public, anon, authenticated;
revoke execute on function public.get_space(text)                                      from public;
revoke execute on function public.create_space(text, text, text, text, text)           from public;
revoke execute on function public.join_space(text, text, text)                         from public;
revoke execute on function public.set_votes(text, text, uuid, text[], int[], text)    from public;
grant execute on function public.get_space(text)                                      to anon, authenticated;
grant execute on function public.create_space(text, text, text, text, text)           to anon, authenticated;
grant execute on function public.join_space(text, text, text)                         to anon, authenticated;
grant execute on function public.set_votes(text, text, uuid, text[], int[], text)    to anon, authenticated;

-- =====================================================================
-- 7. Nächtliches Aufräumen (gleicher Name = bestehender Job wird ersetzt).
--    Gelöscht wird nur, wenn 90 Tage nichts passiert ist UND kein
--    eingetragener Tag mehr in der Zukunft liegt.
-- =====================================================================

select cron.schedule(
  'cleanup-old-spaces',
  '0 3 * * *',
  $job$
    delete from public.spaces s
    where s.last_activity_at < now() - interval '90 days'
      and not exists (
        select 1 from public.votes v
        where v.space_id = s.id
          and v.date_iso >= to_char(current_date, 'YYYY-MM-DD')
      );
  $job$
);

commit;

-- Damit die API die Funktionen sofort kennt
notify pgrst, 'reload schema';
