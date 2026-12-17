-- =====================================================================
-- Roommater — schema iniziale (MVP)
-- "La casa sceglie il coinquilino, il coinquilino sceglie la casa"
--
-- Concetti:
--   profiles       → ogni utente (cercatore o offerente)
--   houses         → la casa con la stanza libera, creata da un inquilino
--   house_members  → i coinquilini attuali di una casa
--   swipes         → like/pass: il cercatore su una casa, un coinquilino su un cercatore
--   matches        → like reciproco tra cercatore e casa
--   messages       → chat di gruppo del match (cercatore + coinquilini)
--
-- Regola di match per l'MVP: basta il like di UN coinquilino.
-- (Il "voto di tutta la casa" arriverà dopo: basterà cambiare handle_swipe.)
-- =====================================================================

-- ---------- Tipi ----------
create type public.user_role       as enum ('seeker', 'offerer');
create type public.swipe_direction as enum ('like', 'pass');
create type public.swipe_actor     as enum ('seeker', 'house');

-- ---------- Funzione di servizio: updated_at ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- =====================================================================
-- ZONE (quartieri)
-- =====================================================================
create table public.zones (
  id    smallint generated always as identity primary key,
  city  text not null default 'Torino',
  name  text not null,
  unique (city, name)
);

-- =====================================================================
-- PROFILI
-- =====================================================================
create table public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  role                  public.user_role not null,
  display_name          text not null check (char_length(display_name) between 2 and 40),
  birth_date            date,
  gender                text,
  occupation            text,            -- es. "studente Poli", "sviluppatore"
  bio                   text check (char_length(bio) <= 500),
  interests             text[] not null default '{}',   -- es. {tip tap, tennis, cucina}
  -- abitudini, es. {"pulizia":4,"orari":"notturno","fumo":false,"animali":true,"ospiti":"a volte"}
  habits                jsonb  not null default '{}'::jsonb,
  avatar_url            text,
  photos                text[] not null default '{}',
  -- solo per i cercatori
  budget_max            integer check (budget_max > 0),
  move_in_from          date,
  onboarding_completed  boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Zone in cui cerca un cercatore (nessuna riga = "tutta la città")
create table public.seeker_zones (
  profile_id  uuid     not null references public.profiles (id) on delete cascade,
  zone_id     smallint not null references public.zones (id) on delete cascade,
  primary key (profile_id, zone_id)
);

-- =====================================================================
-- CASE
-- =====================================================================
create table public.houses (
  id              uuid primary key default gen_random_uuid(),
  created_by      uuid not null references public.profiles (id) on delete cascade,
  title           text not null check (char_length(title) between 3 and 80),
  description     text check (char_length(description) <= 1000),
  zone_id         smallint references public.zones (id),
  address_hint    text,   -- solo indicativo ("zona Politecnico"), MAI l'indirizzo esatto
  rent_monthly    integer not null check (rent_monthly > 0),
  bills_included  boolean not null default false,
  room_type       text not null default 'singola' check (room_type in ('singola', 'doppia')),
  available_from  date,
  shared_dinners  text check (shared_dinners in ('spesso', 'a volte', 'mai')),
  house_rules     jsonb  not null default '{}'::jsonb,  -- es. {"fumo":false,"animali":true,"ospiti":"weekend"}
  photos          text[] not null default '{}',
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index houses_active_zone_idx on public.houses (zone_id) where is_active;

create trigger houses_updated_at
  before update on public.houses
  for each row execute function public.set_updated_at();

create table public.house_members (
  house_id    uuid not null references public.houses (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  is_admin    boolean not null default false,
  joined_at   timestamptz not null default now(),
  primary key (house_id, profile_id)
);

create index house_members_profile_idx on public.house_members (profile_id);

-- Chi crea la casa ne diventa automaticamente membro admin
create or replace function public.add_house_creator()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.house_members (house_id, profile_id, is_admin)
  values (new.id, new.created_by, true);
  return new;
end $$;

create trigger houses_add_creator
  after insert on public.houses
  for each row execute function public.add_house_creator();

-- Helper per le policy (security definer evita ricorsioni RLS)
create or replace function public.is_house_member(p_house uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.house_members
    where house_id = p_house and profile_id = auth.uid()
  );
$$;

create or replace function public.is_house_admin(p_house uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.house_members
    where house_id = p_house and profile_id = auth.uid() and is_admin
  );
$$;

-- =====================================================================
-- SWIPE E MATCH
-- =====================================================================
create table public.swipes (
  id                bigint generated always as identity primary key,
  house_id          uuid not null references public.houses (id) on delete cascade,
  seeker_id         uuid not null references public.profiles (id) on delete cascade,
  actor             public.swipe_actor not null,            -- chi ha swipato: il cercatore o la casa
  actor_profile_id  uuid not null references public.profiles (id) on delete cascade,
  direction         public.swipe_direction not null,
  created_at        timestamptz not null default now(),
  unique (house_id, seeker_id, actor_profile_id),
  -- se swipa il cercatore, l'attore è il cercatore stesso
  check (actor <> 'seeker' or actor_profile_id = seeker_id)
);

create index swipes_seeker_idx on public.swipes (seeker_id);

create table public.matches (
  id          uuid primary key default gen_random_uuid(),
  house_id    uuid not null references public.houses (id) on delete cascade,
  seeker_id   uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (house_id, seeker_id)
);

create index matches_seeker_idx on public.matches (seeker_id);

-- Quando arriva un like, controlla se c'è già il like dall'altra parte → match
create or replace function public.handle_swipe()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.direction <> 'like' then
    return new;
  end if;

  -- serializza i like sulla stessa coppia casa/cercatore (evita match persi
  -- se i due like arrivano nello stesso istante)
  perform pg_advisory_xact_lock(hashtext(new.house_id::text || new.seeker_id::text));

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

create trigger swipes_handle_match
  after insert on public.swipes
  for each row execute function public.handle_swipe();

create or replace function public.is_match_participant(p_match uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match
      and (
        m.seeker_id = auth.uid()
        or exists (
          select 1 from public.house_members hm
          where hm.house_id = m.house_id and hm.profile_id = auth.uid()
        )
      )
  );
$$;

-- =====================================================================
-- CHAT
-- =====================================================================
create table public.messages (
  id          bigint generated always as identity primary key,
  match_id    uuid not null references public.matches (id) on delete cascade,
  sender_id   uuid not null references public.profiles (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);

create index messages_match_idx on public.messages (match_id, created_at);

-- =====================================================================
-- FEED (le card da swipare)
-- =====================================================================

-- Case per il cercatore loggato: attive, nella sua zona e nel suo budget,
-- non ancora swipate, e non case di cui fa già parte.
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
  order by h.created_at desc
  limit p_limit;
$$;

-- Cercatori per una casa (vista da un coinquilino): cercatori con onboarding
-- completato, compatibili con zona e budget, non ancora swipati da ME.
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
  order by p.created_at desc
  limit p_limit;
$$;

-- =====================================================================
-- ROW LEVEL SECURITY
-- =====================================================================
alter table public.zones          enable row level security;
alter table public.profiles       enable row level security;
alter table public.seeker_zones   enable row level security;
alter table public.houses         enable row level security;
alter table public.house_members  enable row level security;
alter table public.swipes         enable row level security;
alter table public.matches        enable row level security;
alter table public.messages       enable row level security;

-- Zone: lettura per tutti
create policy "zone leggibili" on public.zones
  for select using (true);

-- Profili: visibili agli utenti loggati (servono per le card), modificabili solo dal proprietario
create policy "profili visibili" on public.profiles
  for select to authenticated using (true);
create policy "creo il mio profilo" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "modifico il mio profilo" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Zone del cercatore
create policy "zone cercatore visibili" on public.seeker_zones
  for select to authenticated using (true);
create policy "gestisco le mie zone" on public.seeker_zones
  for insert to authenticated with check (profile_id = auth.uid());
create policy "rimuovo le mie zone" on public.seeker_zones
  for delete to authenticated using (profile_id = auth.uid());

-- Case
create policy "case attive visibili" on public.houses
  for select to authenticated using (is_active or public.is_house_member(id));
create policy "creo una casa" on public.houses
  for insert to authenticated with check (created_by = auth.uid());
create policy "i coinquilini modificano la casa" on public.houses
  for update to authenticated using (public.is_house_member(id)) with check (public.is_house_member(id));
create policy "l'admin elimina la casa" on public.houses
  for delete to authenticated using (public.is_house_admin(id));

-- Membri della casa
create policy "membri visibili" on public.house_members
  for select to authenticated using (true);
create policy "l'admin aggiunge coinquilini" on public.house_members
  for insert to authenticated with check (public.is_house_admin(house_id));
create policy "esco o l'admin rimuove" on public.house_members
  for delete to authenticated using (profile_id = auth.uid() or public.is_house_admin(house_id));

-- Swipe: ognuno vede i propri; i coinquilini vedono gli swipe della propria casa
-- (i cercatori NON vedono chi li ha scartati)
create policy "vedo i miei swipe e quelli della mia casa" on public.swipes
  for select to authenticated
  using (actor_profile_id = auth.uid() or (actor = 'house' and public.is_house_member(house_id)));
create policy "swipo come cercatore o come coinquilino" on public.swipes
  for insert to authenticated
  with check (
    actor_profile_id = auth.uid()
    and (
      (actor = 'seeker' and seeker_id = auth.uid())
      or (actor = 'house' and public.is_house_member(house_id))
    )
  );

-- Match: li vede solo chi ne fa parte (si creano solo via trigger)
create policy "vedo i miei match" on public.matches
  for select to authenticated
  using (seeker_id = auth.uid() or public.is_house_member(house_id));

-- Messaggi
create policy "leggo la chat dei miei match" on public.messages
  for select to authenticated using (public.is_match_participant(match_id));
create policy "scrivo nella chat dei miei match" on public.messages
  for insert to authenticated
  with check (sender_id = auth.uid() and public.is_match_participant(match_id));

-- =====================================================================
-- REALTIME (chat e notifica di match in tempo reale)
-- =====================================================================
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.matches;

-- =====================================================================
-- SEED: quartieri di Torino
-- =====================================================================
insert into public.zones (name) values
  ('Centro'), ('Crocetta'), ('San Salvario'), ('Vanchiglia'), ('Aurora'),
  ('San Donato'), ('Cit Turin'), ('Borgo Po'), ('Lingotto'), ('Nizza Millefonti'),
  ('Santa Rita'), ('Mirafiori'), ('Pozzo Strada'), ('Borgo San Paolo'), ('Cenisia'),
  ('Parella'), ('Barriera di Milano'), ('Madonna di Campagna'), ('Regio Parco'), ('Campidoglio');
