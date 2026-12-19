-- =====================================================================
-- Roommater — Sicurezza per utenti veri
--
--  1. Blocca / segnala: tra un cercatore e una casa. Chi blocca fa sparire
--     la chat (il match) per tutti, e i due non si rivedono più nei feed.
--     La segnalazione conserva una copia degli ultimi messaggi, così il
--     moderatore (tu, dalla dashboard di Supabase) ha le prove.
--  2. Elimina account: cancella l'utente e tutto ciò che è solo suo.
--  3. Case "sane": se esce l'ultimo admin ne nomina un altro; se esce
--     l'ultimo coinquilino la casa viene eliminata; se il creatore della
--     casa cancella l'account la casa NON sparisce per gli altri.
-- Si può rilanciare senza errori (è quella eseguita su Supabase in 3 pezzi).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 3. Case sane
-- ---------------------------------------------------------------------

-- Prima: cancellare l'account del creatore cancellava l'intera casa
alter table public.houses alter column created_by drop not null;
alter table public.houses drop constraint if exists houses_created_by_fkey;
alter table public.houses
  add constraint houses_created_by_fkey
  foreign key (created_by) references public.profiles (id) on delete set null;

create or replace function public.after_member_left()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.house_members where house_id = old.house_id) then
    -- Non ci vive più nessuno: la casa sparisce (anche dal feed)
    delete from public.houses where id = old.house_id;
  elsif not exists (
    select 1 from public.house_members where house_id = old.house_id and is_admin
  ) then
    -- Nessun admin rimasto: lo diventa chi ci vive da più tempo
    update public.house_members set is_admin = true
    where (house_id, profile_id) = (
      select house_id, profile_id from public.house_members
      where house_id = old.house_id
      order by joined_at, profile_id
      limit 1
    );
  end if;
  return null;
end $$;

drop trigger if exists house_members_after_leave on public.house_members;
create trigger house_members_after_leave
  after delete on public.house_members
  for each row execute function public.after_member_left();

-- ---------------------------------------------------------------------
-- 1. Blocchi e segnalazioni
-- ---------------------------------------------------------------------
create table if not exists public.blocks (
  house_id    uuid not null references public.houses (id) on delete cascade,
  seeker_id   uuid not null references public.profiles (id) on delete cascade,
  blocked_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (house_id, seeker_id)
);

-- Nessuna regola di lettura: nessuno può scoprire chi l'ha bloccato
alter table public.blocks enable row level security;

create table if not exists public.reports (
  id               bigint generated always as identity primary key,
  reporter_id      uuid references public.profiles (id) on delete set null,
  -- chi è stato segnalato: la casa (se segnala il cercatore) o il cercatore
  reported_side    text not null check (reported_side in ('house', 'seeker')),
  house_id         uuid references public.houses (id) on delete set null,
  seeker_id        uuid references public.profiles (id) on delete set null,
  -- copie "fotografate" al momento della segnalazione (restano anche se poi
  -- la casa o l'account vengono eliminati)
  house_title      text,
  seeker_name      text,
  reason           text not null check (reason in ('fake', 'offensive', 'spam', 'scam', 'other')),
  details          text check (char_length(details) <= 1000),
  messages         jsonb not null default '[]'::jsonb,
  handled          boolean not null default false,
  created_at       timestamptz not null default now()
);

-- Solo la dashboard (o le funzioni qui sotto) leggono e scrivono le segnalazioni
alter table public.reports enable row level security;

create or replace function public.is_blocked(p_house uuid, p_seeker uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.blocks b where b.house_id = p_house and b.seeker_id = p_seeker);
$$;

-- Blocca (e se c'è un motivo, segnala) la coppia casa/cercatore.
-- Può chiamarla il cercatore stesso o un coinquilino della casa.
create or replace function public.block_pair(
  p_house uuid,
  p_seeker uuid,
  p_reason text default null,
  p_details text default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_match uuid;
  v_side text;
begin
  if v_me is null then
    raise exception 'not_authenticated';
  end if;

  if v_me = p_seeker then
    v_side := 'house';            -- il cercatore segnala la casa
  elsif public.is_house_member(p_house) then
    v_side := 'seeker';           -- un coinquilino segnala il cercatore
  else
    raise exception 'not_allowed';
  end if;

  select id into v_match from public.matches where house_id = p_house and seeker_id = p_seeker;

  if p_reason is not null then
    insert into public.reports (reporter_id, reported_side, house_id, seeker_id, house_title, seeker_name, reason, details, messages)
    select
      v_me, v_side, p_house, p_seeker,
      (select title from public.houses where id = p_house),
      (select display_name from public.profiles where id = p_seeker),
      p_reason,
      nullif(btrim(p_details), ''),
      coalesce((
        select jsonb_agg(jsonb_build_object('at', x.created_at, 'from', x.sender_name, 'text', x.body) order by x.created_at)
        from (
          select m.created_at, p.display_name as sender_name, m.body
          from public.messages m
          left join public.profiles p on p.id = m.sender_id
          where m.match_id = v_match
          order by m.created_at desc
          limit 50
        ) x
      ), '[]'::jsonb);
  end if;

  insert into public.blocks (house_id, seeker_id, blocked_by)
  values (p_house, p_seeker, v_me)
  on conflict (house_id, seeker_id) do nothing;

  -- La chat sparisce per tutti
  if v_match is not null then
    delete from public.matches where id = v_match;
  end if;
end $$;

revoke execute on function public.block_pair(uuid, uuid, text, text) from public, anon;
grant execute on function public.block_pair(uuid, uuid, text, text) to authenticated;
revoke execute on function public.is_blocked(uuid, uuid) from public, anon;
grant execute on function public.is_blocked(uuid, uuid) to authenticated;

-- Niente match tra chi si è bloccato
create or replace function public.handle_swipe()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.direction <> 'like' then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext(new.house_id::text || new.seeker_id::text));

  if public.is_blocked(new.house_id, new.seeker_id) then
    return new;
  end if;

  if exists (
    select 1 from public.swipes s
    where s.house_id  = new.house_id
      and s.seeker_id = new.seeker_id
      and s.direction = 'like'
      and s.actor    <> new.actor
  ) then
    insert into public.matches (house_id, seeker_id)
    values (new.house_id, new.seeker_id)
    on conflict (house_id, seeker_id) do nothing;
  end if;

  return new;
end $$;

-- Feed: chi è bloccato non compare più
create or replace function public.get_seeker_feed(p_limit int default 20)
returns setof public.houses
language sql stable set search_path = public as $$
  select h.*
  from public.houses h
  join public.profiles me on me.id = auth.uid()
  where h.is_active
    and (me.budget_max is null or h.rent_monthly <= me.budget_max)
    and (
      not exists (select 1 from public.seeker_zones sz where sz.profile_id = me.id)
      or h.zone_id in (select sz.zone_id from public.seeker_zones sz where sz.profile_id = me.id)
    )
    and not exists (
      select 1 from public.swipes s
      where s.house_id = h.id and s.actor_profile_id = me.id
    )
    and not exists (
      select 1 from public.house_members hm
      where hm.house_id = h.id and hm.profile_id = me.id
    )
    and not public.is_blocked(h.id, me.id)
  order by h.created_at desc
  limit p_limit;
$$;

create or replace function public.get_house_feed(p_house uuid, p_limit int default 20)
returns setof public.profiles
language sql stable set search_path = public as $$
  select p.*
  from public.profiles p
  join public.houses h on h.id = p_house
  where public.is_house_member(p_house)
    and p.role = 'seeker'
    and p.onboarding_completed
    and p.id <> auth.uid()
    and (p.budget_max is null or p.budget_max >= h.rent_monthly)
    and (
      not exists (select 1 from public.seeker_zones sz where sz.profile_id = p.id)
      or h.zone_id in (select sz.zone_id from public.seeker_zones sz where sz.profile_id = p.id)
    )
    and not exists (
      select 1 from public.swipes s
      where s.house_id = p_house and s.seeker_id = p.id and s.actor_profile_id = auth.uid()
    )
    and not public.is_blocked(p_house, p.id)
  order by p.created_at desc
  limit p_limit;
$$;

-- ---------------------------------------------------------------------
-- 2. Elimina il mio account
--
-- Le foto (avatar e case dove vivi da solo) le cancella l'app prima di
-- chiamare questa funzione. Qui: via l'utente → a cascata profilo, swipe,
-- messaggi, iscrizioni push… Le case condivise restano agli altri
-- coinquilini (con un nuovo admin se serve), quelle dove vivevi da solo
-- spariscono grazie al trigger qui sopra.
-- ---------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'not_authenticated';
  end if;
  delete from auth.users where id = v_me;
end $$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
