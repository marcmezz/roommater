-- =====================================================================
-- Roommater — Inviti dei coinquilini
--
-- Chi vive in una casa genera un codice d'invito (es. "K7MQ2XRP") e lo
-- condivide come link. Chi lo apre entra nella casa come coinquilino.
--
-- La tabella non si scrive mai direttamente dall'app: tutto passa da tre
-- funzioni che controllano i permessi.
--   create_house_invite(casa)  → codice (riusa quello valido, se c'è)
--   get_invite_preview(codice) → anteprima della casa, per chi è invitato
--   accept_house_invite(codice)→ entra nella casa
-- =====================================================================

create table public.house_invites (
  code        text primary key,
  house_id    uuid not null references public.houses (id) on delete cascade,
  created_by  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '14 days',
  max_uses    integer not null default 5 check (max_uses between 1 and 20),
  uses        integer not null default 0
);

create index house_invites_house_idx on public.house_invites (house_id);

alter table public.house_invites enable row level security;

-- I coinquilini vedono gli inviti della propria casa. Nessuna policy di
-- scrittura: si passa solo dalle funzioni qui sotto.
create policy "i coinquilini vedono gli inviti della casa" on public.house_invites
  for select to authenticated using (public.is_house_member(house_id));

-- ---------------------------------------------------------------------
-- Crea (o riusa) un invito per una casa di cui faccio parte
-- ---------------------------------------------------------------------
create or replace function public.create_house_invite(p_house uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  -- 31 caratteri, senza quelli che si confondono (0/O, 1/I/L)
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes    bytea;
  v_code     text;
  i          integer;
begin
  if not public.is_house_member(p_house) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  -- Un invito ancora valido? Riusiamo quello
  select code into v_code
  from public.house_invites
  where house_id = p_house and expires_at > now() and uses < max_uses
  order by created_at desc
  limit 1;
  if v_code is not null then
    return v_code;
  end if;

  loop
    -- 8 caratteri casuali presi dai byte di un UUID casuale
    v_bytes := uuid_send(gen_random_uuid());
    v_code := '';
    foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
      v_code := v_code || substr(v_alphabet, 1 + (get_byte(v_bytes, i) % length(v_alphabet)), 1);
    end loop;

    begin
      insert into public.house_invites (code, house_id, created_by)
      values (v_code, p_house, auth.uid());
      return v_code;
    exception when unique_violation then
      -- codice già esistente (rarissimo): riproviamo
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Anteprima dell'invito: la casa, chi ci vive, e se ne faccio già parte.
-- Nessuna riga = invito inesistente, scaduto o esaurito.
-- ---------------------------------------------------------------------
create or replace function public.get_invite_preview(p_code text)
returns table (
  house_id       uuid,
  title          text,
  photo          text,
  rent_monthly   integer,
  zone_name      text,
  members        text[],
  already_member boolean
)
language sql stable security definer set search_path = public as $$
  select
    h.id,
    h.title,
    h.photos[1],
    h.rent_monthly,
    z.name,
    array(
      select p.display_name
      from public.house_members hm
      join public.profiles p on p.id = hm.profile_id
      where hm.house_id = h.id
      order by hm.joined_at
    ),
    exists (
      select 1 from public.house_members hm
      where hm.house_id = h.id and hm.profile_id = auth.uid()
    )
  from public.house_invites i
  join public.houses h on h.id = i.house_id
  left join public.zones z on z.id = h.zone_id
  where auth.uid() is not null
    and i.code = upper(trim(p_code))
    and i.expires_at > now()
    and i.uses < i.max_uses;
$$;

-- ---------------------------------------------------------------------
-- Accetta l'invito ed entra nella casa.
-- Se chi accetta era un cercatore, diventa coinquilino (l'app lo avvisa
-- prima) e le sue zone di ricerca vengono rimosse.
-- ---------------------------------------------------------------------
create or replace function public.accept_house_invite(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_invite public.house_invites;
  v_role   public.user_role;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select * into v_invite
  from public.house_invites
  where code = upper(trim(p_code))
  for update;

  if not found or v_invite.expires_at <= now() or v_invite.uses >= v_invite.max_uses then
    raise exception 'invalid_invite';
  end if;

  select role into v_role from public.profiles where id = auth.uid();
  if v_role is null then
    raise exception 'no_profile';
  end if;

  -- Già dentro? Nessun problema, e l'invito non si consuma
  if exists (
    select 1 from public.house_members
    where house_id = v_invite.house_id and profile_id = auth.uid()
  ) then
    return v_invite.house_id;
  end if;

  if v_role = 'seeker' then
    update public.profiles
    set role = 'offerer', budget_max = null, move_in_from = null
    where id = auth.uid();
    delete from public.seeker_zones where profile_id = auth.uid();
  end if;

  insert into public.house_members (house_id, profile_id)
  values (v_invite.house_id, auth.uid());

  update public.house_invites set uses = uses + 1 where code = v_invite.code;

  return v_invite.house_id;
end $$;

-- Le funzioni le usano solo gli utenti loggati
revoke execute on function public.create_house_invite(uuid) from public, anon;
revoke execute on function public.get_invite_preview(text) from public, anon;
revoke execute on function public.accept_house_invite(text) from public, anon;
grant execute on function public.create_house_invite(uuid) to authenticated;
grant execute on function public.get_invite_preview(text) to authenticated;
grant execute on function public.accept_house_invite(text) to authenticated;
